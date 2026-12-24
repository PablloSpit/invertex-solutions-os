"use client";
import { useMemo, useState } from "react";
import {
  createModulesData, type ContractRow, type PersonOption,
  type ProjectRow,
} from "@/lib/data/modules";
import {
  createOperationsData, type DeliverableRow, type OnboardingItemRow,
  type OnboardingRow, type OnboardingTemplateItemRow,
  type OnboardingTemplateRow, type OpsClientRow, type OpportunityRow,
  type SlaRow, type TaskAttachmentRow, type TaskCommentRow, type TaskRow,
  type TicketMessageRow, type TicketRow,
} from "@/lib/data/operations";
import {
  groupTasksByDay, isSlaBreached, isTaskOverdue, onboardingProgress,
  DELIVERABLE_STATUS_LABELS, ONBOARDING_SERVICE_LABELS,
  OPPORTUNITY_KIND_LABELS, OPPORTUNITY_STATUS_LABELS, PRIORITIES,
  PRIORITY_LABELS, TASK_STATUSES, TASK_STATUS_LABELS,
  TICKET_CATEGORIES, TICKET_CATEGORY_LABELS, TICKET_STATUSES,
  TICKET_STATUS_LABELS,
} from "@/lib/domain/operations";
import { Accordion, brl, ModuleState, useModuleLoad } from "./shared";

const dateBr = (iso: string | null) => {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
};

function useFeedback() {
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return { error, setError, message, setMessage, busy, setBusy };
}

function Feedback({ fb }: { fb: ReturnType<typeof useFeedback> }) {
  return (
    <>
      {fb.error && <p className="alert alert-error" role="alert">{fb.error}</p>}
      {fb.message && <p className="alert alert-ok" role="status">{fb.message}</p>}
    </>
  );
}

const personOptions = (people: PersonOption[]) => (
  <>
    <option value="">Sem responsável</option>
    {people.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
  </>
);

/* ------------------------------------------------------------- onboarding */

export function OnboardingModule() {
  const db = useMemo(() => createModulesData(), []);
  const ops = useMemo(() => createOperationsData(), []);
  const fb = useFeedback();
  const state = useModuleLoad<{
    templates: OnboardingTemplateRow[];
    templateItems: OnboardingTemplateItemRow[];
    onboardings: OnboardingRow[]; items: OnboardingItemRow[];
    clients: OpsClientRow[]; contracts: ContractRow[];
    people: PersonOption[];
  }>(async () => {
    const [templates, templateItems, onboardings, items, clients,
      contracts, people] = await Promise.all([
      ops.listOnboardingTemplates(), ops.listOnboardingTemplateItems(),
      ops.listOnboardings(), ops.listOnboardingItems(),
      ops.listOpsClients(), db.listContracts(), db.listPeople(),
    ]);
    return {
      data: {
        templates: templates.data, templateItems: templateItems.data,
        onboardings: onboardings.data, items: items.data,
        clients: clients.data, contracts: contracts.data,
        people: people.data,
      },
      configured: onboardings.configured, error: onboardings.error,
    };
  }, {
    templates: [], templateItems: [], onboardings: [], items: [],
    clients: [], contracts: [], people: [],
  });

  const [clientId, setClientId] = useState("");
  const [contractId, setContractId] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const data = state.data;
  const clientName = (id: string) =>
    data.clients.find((c) => c.id === id)?.company_name ?? "Cliente";
  const personName = (id: string | null) =>
    id ? data.people.find((p) => p.id === id)?.fullName ?? "—" : "—";

  async function start() {
    const template = data.templates.find((t) => t.id === templateId)
      ?? data.templates[0];
    if (!clientId || !template) {
      fb.setError("Selecione cliente e tipo de serviço."); return;
    }
    fb.setBusy(true); fb.setError(null); fb.setMessage(null);
    const result = await ops.startOnboarding({
      clientId, contractId: contractId || null, template,
      templateItems: data.templateItems.filter(
        (i) => i.template_id === template.id),
      ownerPersonId: ownerId || null,
    });
    fb.setBusy(false);
    if (result.error) fb.setError(result.error);
    else {
      fb.setMessage("Onboarding iniciado com checklist do modelo.");
      state.reload();
    }
  }

  async function setItem(item: OnboardingItemRow, status: string) {
    fb.setBusy(true);
    const result = await ops.setOnboardingItem(item.id, {
      status,
      completed_at: status === "concluido" ? new Date().toISOString() : null,
    });
    fb.setBusy(false);
    if (result.error) fb.setError(result.error);
    else state.reload();
  }

  async function complete(onboarding: OnboardingRow) {
    if (!window.confirm(
      "Concluir onboarding e criar projeto e tarefas vinculados?")) return;
    fb.setBusy(true); fb.setError(null); fb.setMessage(null);
    const result = await ops.completeOnboarding(onboarding.id);
    fb.setBusy(false);
    if (result.error) fb.setError(result.error);
    else {
      fb.setMessage("Onboarding concluído: projeto e tarefas criados.");
      state.reload();
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Coleta por tipo de serviço, sem pedir senha</p>
        <h1>Onboarding</h1>
        <p className="lead">Checklist com responsável, prazo e pendências.</p>
      </header>
      <ModuleState {...state} />
      <Feedback fb={fb} />
      {!state.loading && state.configured && !state.error && (
        <>
          <Accordion title="Iniciar onboarding" defaultOpen>
            <div className="form-grid">
              <label className="field">Cliente
                <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
                  <option value="">Selecione…</option>
                  {data.clients.map((c) => (
                    <option key={c.id} value={c.id}>{c.company_name}</option>
                  ))}
                </select></label>
              <label className="field">Contrato (opcional)
                <select value={contractId}
                  onChange={(e) => setContractId(e.target.value)}>
                  <option value="">Sem contrato</option>
                  {data.contracts
                    .filter((c) => !clientId || c.client_id === clientId)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.status} · {brl(Number(c.total_amount ?? 0))} · {dateBr(c.created_at)}
                      </option>
                    ))}
                </select></label>
              <label className="field">Tipo de serviço
                <select value={templateId}
                  onChange={(e) => setTemplateId(e.target.value)}>
                  {data.templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {ONBOARDING_SERVICE_LABELS[t.service_type] ?? t.name}
                    </option>
                  ))}
                </select></label>
              <label className="field">Responsável
                <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                  {personOptions(data.people)}
                </select></label>
            </div>
            <p className="note">
              Acesso do cliente só por gerenciador/convite — nunca senha em
              texto aberto.
            </p>
            <button type="button" className="btn btn-primary" disabled={fb.busy}
              onClick={() => void start()}>
              Iniciar com checklist
            </button>
          </Accordion>

          <section className="card">
            <h2>Onboardings ({data.onboardings.length})</h2>
            {data.onboardings.length === 0 && (
              <p className="note">Nenhum onboarding ainda.</p>
            )}
            {data.onboardings.map((onboarding) => {
              const items = data.items.filter(
                (i) => i.onboarding_id === onboarding.id);
              const progress = onboardingProgress(items);
              return (
                <Accordion key={onboarding.id}
                  title={`${clientName(onboarding.client_id)} — `
                    + `${ONBOARDING_SERVICE_LABELS[onboarding.service_type] ?? onboarding.service_type} `
                    + `(${progress.done}/${progress.total})`}
                  hint={`${onboarding.status} · responsável: ${personName(onboarding.owner_person_id)}`}>
                  <p className="note">
                    Progresso: {progress.percent}%
                    {onboarding.project_id ? " · projeto vinculado" : ""}
                  </p>
                  <ul className="rows">
                    {items.map((item) => (
                      <li key={item.id} className="row">
                        <span>
                          <strong>{item.label}</strong>
                          <small>
                            {" · "}{item.kind}
                            {item.required ? " · obrigatório" : " · opcional"}
                            {" · prazo "}{dateBr(item.due_on)}
                            {" · "}{personName(item.owner_person_id)}
                          </small>
                        </span>
                        <span className="actions">
                          <select aria-label={`Status de ${item.label}`}
                            value={item.status} disabled={fb.busy}
                            onChange={(e) => void setItem(item, e.target.value)}>
                            <option value="pendente">Pendente</option>
                            <option value="aguardando">Aguardando</option>
                            <option value="concluido">Concluído</option>
                            <option value="nao_aplicavel">Não se aplica</option>
                          </select>
                        </span>
                      </li>
                    ))}
                  </ul>
                  {onboarding.status !== "concluido" && (
                    <button type="button" className="btn btn-primary"
                      disabled={fb.busy || !progress.canComplete}
                      onClick={() => void complete(onboarding)}>
                      Concluir e criar projeto/tarefas
                    </button>
                  )}
                  {!progress.canComplete && onboarding.status !== "concluido" && (
                    <p className="note">
                      Conclusão liberada quando os itens obrigatórios
                      estiverem concluídos.
                    </p>
                  )}
                </Accordion>
              );
            })}
          </section>
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- tarefas */

export function TasksModule() {
  const db = useMemo(() => createModulesData(), []);
  const ops = useMemo(() => createOperationsData(), []);
  const fb = useFeedback();
  const state = useModuleLoad<{
    tasks: TaskRow[]; comments: TaskCommentRow[];
    attachments: TaskAttachmentRow[]; clients: OpsClientRow[];
    projects: ProjectRow[]; people: PersonOption[];
  }>(async () => {
    const [tasks, comments, attachments, clients, projects, people] =
      await Promise.all([
        ops.listTasks(), ops.listTaskComments(), ops.listTaskAttachments(),
        ops.listOpsClients(), db.listProjects(), db.listPeople(),
      ]);
    return {
      data: {
        tasks: tasks.data, comments: comments.data,
        attachments: attachments.data, clients: clients.data,
        projects: projects.data, people: people.data,
      },
      configured: tasks.configured, error: tasks.error,
    };
  }, {
    tasks: [], comments: [], attachments: [], clients: [], projects: [],
    people: [],
  });

  const [view, setView] = useState<"lista" | "dia" | "semana" | "mes">("lista");
  const [statusFilter, setStatusFilter] = useState("abertas");
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [form, setForm] = useState({
    title: "", description: "", priority: "normal", assignee: "",
    clientId: "", projectId: "", parentId: "", due: "",
  });
  const [commentDraft, setCommentDraft] = useState<Record<string, string>>({});
  const [attachmentDraft, setAttachmentDraft] =
    useState<Record<string, string>>({});

  const data = state.data;
  const now = new Date().toISOString();
  const personName = (id: string | null) =>
    id ? data.people.find((p) => p.id === id)?.fullName ?? "—" : "—";
  const clientName = (id: string | null) =>
    id ? data.clients.find((c) => c.id === id)?.company_name ?? "" : "";
  const projectName = (id: string | null) =>
    id ? data.projects.find((p) => p.id === id)?.name ?? "" : "";

  const visible = data.tasks.filter((task) => {
    if (statusFilter === "abertas"
      && ["concluida", "cancelada"].includes(task.status)) return false;
    if (statusFilter !== "todas" && statusFilter !== "abertas"
      && task.status !== statusFilter) return false;
    if (assigneeFilter && task.assignee_person_id !== assigneeFilter) {
      return false;
    }
    if (view !== "lista" && task.due_at) {
      const due = new Date(task.due_at).getTime();
      const start = new Date(); start.setHours(0, 0, 0, 0);
      const days = view === "dia" ? 1 : view === "semana" ? 7 : 31;
      if (due < start.getTime()
        || due >= start.getTime() + days * 86_400_000) return false;
    }
    return true;
  });
  const overdueCount = data.tasks.filter((t) =>
    isTaskOverdue(t.status, t.due_at, now)).length;

  async function create() {
    if (!form.title.trim()) { fb.setError("Informe o título da tarefa."); return; }
    fb.setBusy(true); fb.setError(null); fb.setMessage(null);
    const result = await ops.createTask({
      title: form.title, description: form.description,
      priority: form.priority, assigneePersonId: form.assignee || null,
      clientId: form.clientId || null, projectId: form.projectId || null,
      parentTaskId: form.parentId || null,
      dueAt: form.due ? new Date(form.due).toISOString() : null,
    });
    fb.setBusy(false);
    if (result.error) fb.setError(result.error);
    else {
      fb.setMessage("Tarefa criada.");
      setForm({ ...form, title: "", description: "", parentId: "" });
      state.reload();
    }
  }

  async function setStatus(task: TaskRow, status: string) {
    fb.setBusy(true);
    const result = await ops.setTaskStatus(task.id, status);
    fb.setBusy(false);
    if (result.error) fb.setError(result.error);
    else {
      fb.setMessage(`Tarefa ${TASK_STATUS_LABELS[status] ?? status}.`);
      state.reload();
    }
  }

  const renderTask = (task: TaskRow) => {
    const overdue = isTaskOverdue(task.status, task.due_at, now);
    const subtasks = data.tasks.filter((t) => t.parent_task_id === task.id);
    const comments = data.comments.filter((c) => c.task_id === task.id);
    const attachments = data.attachments.filter((a) => a.task_id === task.id);
    return (
      <li key={task.id} className="row">
        <span>
          <strong>{task.parent_task_id ? "↳ " : ""}{task.title}</strong>
          <small>
            {" · "}{TASK_STATUS_LABELS[task.status] ?? task.status}
            {" · "}{PRIORITY_LABELS[task.priority] ?? task.priority}
            {" · "}{personName(task.assignee_person_id)}
            {task.due_at ? ` · prazo ${dateBr(task.due_at)}` : ""}
            {overdue ? " · ATRASADA" : ""}
            {clientName(task.client_id) ? ` · ${clientName(task.client_id)}` : ""}
            {projectName(task.project_id) ? ` · ${projectName(task.project_id)}` : ""}
            {subtasks.length > 0 ? ` · ${subtasks.length} subtarefa(s)` : ""}
          </small>
          {comments.map((comment) => (
            <small key={comment.id} className="note">
              <br />{dateBr(comment.created_at)} — {comment.body}
            </small>
          ))}
          {attachments.map((attachment) => (
            <small key={attachment.id}>
              <br /><a href={attachment.url} target="_blank" rel="noreferrer">
                {attachment.name}
              </a>
            </small>
          ))}
          <span className="actions">
            <input aria-label={`Comentário em ${task.title}`}
              placeholder="Comentário"
              value={commentDraft[task.id] ?? ""}
              onChange={(e) => setCommentDraft({
                ...commentDraft, [task.id]: e.target.value,
              })} />
            <button type="button" className="btn btn-ghost" disabled={fb.busy}
              onClick={async () => {
                const body = (commentDraft[task.id] ?? "").trim();
                if (!body) return;
                const result = await ops.addTaskComment(task.id, body);
                if (result.error) fb.setError(result.error);
                else { setCommentDraft({ ...commentDraft, [task.id]: "" }); state.reload(); }
              }}>
              Comentar
            </button>
            <input aria-label={`Anexo (link) em ${task.title}`}
              placeholder="Link do anexo (https://…)"
              value={attachmentDraft[task.id] ?? ""}
              onChange={(e) => setAttachmentDraft({
                ...attachmentDraft, [task.id]: e.target.value,
              })} />
            <button type="button" className="btn btn-ghost" disabled={fb.busy}
              onClick={async () => {
                const url = (attachmentDraft[task.id] ?? "").trim();
                if (!url.startsWith("https://")) {
                  fb.setError("Anexo precisa ser link https válido."); return;
                }
                const result = await ops.addTaskAttachment(
                  task.id, "Anexo", url);
                if (result.error) fb.setError(result.error);
                else {
                  setAttachmentDraft({ ...attachmentDraft, [task.id]: "" });
                  state.reload();
                }
              }}>
              Anexar link
            </button>
          </span>
        </span>
        <span className="actions">
          {overdue && <span className="badge badge-danger">Atrasada</span>}
          <select aria-label={`Status de ${task.title}`} value={task.status}
            disabled={fb.busy}
            onChange={(e) => void setStatus(task, e.target.value)}>
            {TASK_STATUSES.map((status) => (
              <option key={status} value={status}>
                {TASK_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </span>
      </li>
    );
  };

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Agenda sem duplicar tarefa e compromisso</p>
        <h1>Agenda e Tarefas</h1>
        <p className="lead">
          {overdueCount > 0
            ? `${overdueCount} tarefa(s) atrasada(s).`
            : "Prazos, responsáveis e prioridades."}
        </p>
      </header>
      <ModuleState {...state} />
      <Feedback fb={fb} />
      {!state.loading && state.configured && !state.error && (
        <>
          <section className="card">
            <div className="form-grid">
              <label className="field">Visão
                <select value={view}
                  onChange={(e) => setView(e.target.value as typeof view)}>
                  <option value="lista">Lista</option>
                  <option value="dia">Hoje</option>
                  <option value="semana">Semana</option>
                  <option value="mes">Mês</option>
                </select></label>
              <label className="field">Status
                <select value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="abertas">Abertas</option>
                  <option value="todas">Todas</option>
                  {TASK_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {TASK_STATUS_LABELS[status]}
                    </option>
                  ))}
                </select></label>
              <label className="field">Responsável
                <select value={assigneeFilter}
                  onChange={(e) => setAssigneeFilter(e.target.value)}>
                  <option value="">Todos</option>
                  {data.people.map((p) => (
                    <option key={p.id} value={p.id}>{p.fullName}</option>
                  ))}
                </select></label>
            </div>
            <p className="note">
              Google Calendar: pendente de configuração (OAuth não
              conectado). Nada é sincronizado ainda.
            </p>
            {visible.length === 0 ? (
              <p className="note">Nenhuma tarefa neste recorte.</p>
            ) : view === "lista" ? (
              <ul className="rows">{visible.map(renderTask)}</ul>
            ) : (
              groupTasksByDay(visible.map((t) => ({ ...t, dueAt: t.due_at })))
                .map((group) => (
                  <div key={group.day}>
                    <h3>{group.day === "sem-prazo" ? "Sem prazo" : dateBr(group.day)}</h3>
                    <ul className="rows">
                      {group.tasks.map((t) => renderTask(t as TaskRow))}
                    </ul>
                  </div>
                ))
            )}
          </section>

          <Accordion title="Nova tarefa" defaultOpen>
            <div className="form-grid">
              <label className="field">Título
                <input value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
              <label className="field">Descrição
                <input value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
              <label className="field">Prioridade
                <select value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>
                  ))}
                </select></label>
              <label className="field">Responsável
                <select value={form.assignee}
                  onChange={(e) => setForm({ ...form, assignee: e.target.value })}>
                  {personOptions(data.people)}
                </select></label>
              <label className="field">Cliente
                <select value={form.clientId}
                  onChange={(e) => setForm({ ...form, clientId: e.target.value })}>
                  <option value="">Sem cliente</option>
                  {data.clients.map((c) => (
                    <option key={c.id} value={c.id}>{c.company_name}</option>
                  ))}
                </select></label>
              <label className="field">Projeto
                <select value={form.projectId}
                  onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
                  <option value="">Sem projeto</option>
                  {data.projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select></label>
              <label className="field">Subtarefa de
                <select value={form.parentId}
                  onChange={(e) => setForm({ ...form, parentId: e.target.value })}>
                  <option value="">Tarefa principal</option>
                  {data.tasks.filter((t) => !t.parent_task_id).map((t) => (
                    <option key={t.id} value={t.id}>{t.title}</option>
                  ))}
                </select></label>
              <label className="field">Prazo
                <input type="datetime-local" value={form.due}
                  onChange={(e) => setForm({ ...form, due: e.target.value })} /></label>
            </div>
            <button type="button" className="btn btn-primary" disabled={fb.busy}
              onClick={() => void create()}>
              Criar tarefa
            </button>
          </Accordion>
        </>
      )}
    </div>
  );
}

/* -------------------------------------------------------------- aprovações */

export function ApprovalsModule() {
  const db = useMemo(() => createModulesData(), []);
  const ops = useMemo(() => createOperationsData(), []);
  const fb = useFeedback();
  const state = useModuleLoad<{
    deliverables: DeliverableRow[]; projects: ProjectRow[];
    clients: OpsClientRow[]; people: PersonOption[];
  }>(async () => {
    const [deliverables, projects, clients, people] = await Promise.all([
      ops.listDeliverables(), db.listProjects(), ops.listOpsClients(),
      db.listPeople(),
    ]);
    return {
      data: {
        deliverables: deliverables.data, projects: projects.data,
        clients: clients.data, people: people.data,
      },
      configured: deliverables.configured, error: deliverables.error,
    };
  }, { deliverables: [], projects: [], clients: [], people: [] });

  const [form, setForm] = useState({
    projectId: "", title: "", description: "", url: "", dueOn: "",
    ownerId: "",
  });
  const [commentDraft, setCommentDraft] = useState<Record<string, string>>({});
  const data = state.data;
  const projectName = (id: string) =>
    data.projects.find((p) => p.id === id)?.name ?? "Projeto";
  const today = new Date().toISOString().slice(0, 10);

  async function create() {
    const project = data.projects.find((p) => p.id === form.projectId);
    if (!project || !form.title.trim()) {
      fb.setError("Selecione o projeto e informe o entregável."); return;
    }
    if (form.url && !form.url.startsWith("https://")) {
      fb.setError("Link do entregável precisa começar com https://"); return;
    }
    const version = Math.max(0, ...data.deliverables
      .filter((d) => d.project_id === project.id && d.title === form.title)
      .map((d) => d.version)) + 1;
    fb.setBusy(true); fb.setError(null); fb.setMessage(null);
    const result = await ops.createDeliverable({
      projectId: project.id, clientId: project.client_id,
      title: form.title, description: form.description, version,
      url: form.url, ownerPersonId: form.ownerId || null,
      dueOn: form.dueOn || null,
    });
    fb.setBusy(false);
    if (result.error) fb.setError(result.error);
    else {
      fb.setMessage(`Entregável enviado para revisão (v${version}).`);
      setForm({ ...form, title: "", description: "", url: "" });
      state.reload();
    }
  }

  async function decide(deliverable: DeliverableRow, decision: string) {
    const comment = (commentDraft[deliverable.id] ?? "").trim();
    if (decision !== "aprovado" && !comment) {
      fb.setError("Comente o motivo da alteração/rejeição."); return;
    }
    if (!window.confirm(
      `${DELIVERABLE_STATUS_LABELS[decision]}: ${deliverable.title} v${deliverable.version}?`)) {
      return;
    }
    fb.setBusy(true); fb.setError(null); fb.setMessage(null);
    const result = await ops.decideDeliverable(
      deliverable.id, decision, comment);
    fb.setBusy(false);
    if (result.error) fb.setError(result.error);
    else {
      fb.setMessage(result.warning
        ?? `Decisão registrada: ${DELIVERABLE_STATUS_LABELS[decision]}.`);
      state.reload();
    }
  }

  async function closeProject(project: ProjectRow) {
    if (!window.confirm(
      `Encerrar ${project.name} e iniciar o pós-venda (tarefa + oportunidade de renovação)?`)) {
      return;
    }
    fb.setBusy(true); fb.setError(null); fb.setMessage(null);
    const result = await ops.closeProject(project.id);
    fb.setBusy(false);
    if (result.error) fb.setError(result.error);
    else {
      fb.setMessage("Projeto entregue; pós-venda iniciado.");
      state.reload();
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Revisão interna com versão e comentário</p>
        <h1>Aprovações</h1>
        <p className="lead">Entregável aprovado, alterado ou rejeitado com registro.</p>
      </header>
      <ModuleState {...state} />
      <Feedback fb={fb} />
      {!state.loading && state.configured && !state.error && (
        <>
          <section className="card">
            <h2>Entregáveis ({data.deliverables.length})</h2>
            {data.deliverables.length === 0 && (
              <p className="note">Nenhum entregável em revisão ainda.</p>
            )}
            <ul className="rows">
              {data.deliverables.map((deliverable) => {
                const late = deliverable.due_on
                  && deliverable.due_on < today
                  && deliverable.status === "em_revisao";
                return (
                  <li key={deliverable.id} className="row">
                    <span>
                      <strong>{deliverable.title} v{deliverable.version}</strong>
                      <small>
                        {" · "}{projectName(deliverable.project_id)}
                        {" · "}{DELIVERABLE_STATUS_LABELS[deliverable.status]
                          ?? deliverable.status}
                        {deliverable.due_on
                          ? ` · prazo ${dateBr(deliverable.due_on)}` : ""}
                        {late ? " · ATRASADO" : ""}
                        {deliverable.decision_comment
                          ? ` · decisão: ${deliverable.decision_comment}` : ""}
                      </small>
                      {deliverable.status === "em_revisao" && (
                        <span className="actions">
                          <input
                            aria-label={`Comentário em ${deliverable.title}`}
                            placeholder="Comentário da decisão"
                            value={commentDraft[deliverable.id] ?? ""}
                            onChange={(e) => setCommentDraft({
                              ...commentDraft,
                              [deliverable.id]: e.target.value,
                            })} />
                        </span>
                      )}
                    </span>
                    <span className="actions">
                      {late && <span className="badge badge-danger">Atrasado</span>}
                      {deliverable.url && (
                        <a className="btn btn-ghost" href={deliverable.url}
                          target="_blank" rel="noreferrer">Abrir</a>
                      )}
                      {deliverable.status === "em_revisao" && (
                        <>
                          <button type="button" className="btn btn-primary"
                            disabled={fb.busy}
                            onClick={() => void decide(deliverable, "aprovado")}>
                            Aprovar
                          </button>
                          <button type="button" className="btn btn-secondary"
                            disabled={fb.busy}
                            onClick={() => void decide(
                              deliverable, "alteracao_solicitada")}>
                            Pedir alteração
                          </button>
                          <button type="button" className="btn btn-ghost"
                            disabled={fb.busy}
                            onClick={() => void decide(deliverable, "rejeitado")}>
                            Rejeitar
                          </button>
                        </>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="note">
              Aprovação pelo cliente externo entra no portal da Fase 4;
              aqui a revisão é interna.
            </p>
          </section>

          <Accordion title="Enviar entregável para revisão" defaultOpen>
            <div className="form-grid">
              <label className="field">Projeto
                <select value={form.projectId}
                  onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
                  <option value="">Selecione…</option>
                  {data.projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} — {p.status}</option>
                  ))}
                </select></label>
              <label className="field">Entregável
                <input value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Ex.: Home do site" /></label>
              <label className="field">Link (https://…)
                <input value={form.url}
                  onChange={(e) => setForm({ ...form, url: e.target.value })} /></label>
              <label className="field">Prazo de revisão
                <input type="date" value={form.dueOn}
                  onChange={(e) => setForm({ ...form, dueOn: e.target.value })} /></label>
              <label className="field">Responsável
                <select value={form.ownerId}
                  onChange={(e) => setForm({ ...form, ownerId: e.target.value })}>
                  {personOptions(data.people)}
                </select></label>
            </div>
            <button type="button" className="btn btn-primary" disabled={fb.busy}
              onClick={() => void create()}>
              Enviar para revisão
            </button>
          </Accordion>

          <Accordion title="Encerrar projeto e iniciar pós-venda">
            <ul className="rows">
              {data.projects
                .filter((p) => p.status !== "entregue" && p.status !== "arquivado")
                .map((project) => (
                  <li key={project.id} className="row">
                    <span><strong>{project.name}</strong>
                      <small> · {project.status}</small></span>
                    <button type="button" className="btn btn-secondary"
                      disabled={fb.busy}
                      onClick={() => void closeProject(project)}>
                      Entregar e iniciar pós-venda
                    </button>
                  </li>
                ))}
            </ul>
          </Accordion>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- atendimento */

export function SupportModule() {
  const db = useMemo(() => createModulesData(), []);
  const ops = useMemo(() => createOperationsData(), []);
  const fb = useFeedback();
  const state = useModuleLoad<{
    tickets: TicketRow[]; messages: TicketMessageRow[];
    opportunities: OpportunityRow[]; clients: OpsClientRow[];
    projects: ProjectRow[]; people: PersonOption[]; sla: SlaRow[];
  }>(async () => {
    const [tickets, messages, opportunities, clients, projects, people,
      sla] = await Promise.all([
      ops.listTickets(), ops.listTicketMessages(), ops.listOpportunities(),
      ops.listOpsClients(), db.listProjects(), db.listPeople(),
      ops.listSlaPolicies(),
    ]);
    return {
      data: {
        tickets: tickets.data, messages: messages.data,
        opportunities: opportunities.data, clients: clients.data,
        projects: projects.data, people: people.data, sla: sla.data,
      },
      configured: tickets.configured, error: tickets.error,
    };
  }, {
    tickets: [], messages: [], opportunities: [], clients: [],
    projects: [], people: [], sla: [],
  });

  const [tab, setTab] = useState<"chamados" | "oportunidades">("chamados");
  const [form, setForm] = useState({
    clientId: "", projectId: "", serviceLabel: "", category: "suporte",
    priority: "normal", subject: "", description: "", assignee: "",
  });
  const [oppForm, setOppForm] = useState({
    clientId: "", kind: "novo_servico", title: "", justification: "",
    estimated: "", owner: "", dueOn: "",
  });
  const [messageDraft, setMessageDraft] = useState<Record<string, string>>({});
  const [attachmentDraft, setAttachmentDraft] =
    useState<Record<string, string>>({});

  const data = state.data;
  const now = new Date().toISOString();
  const slaHours = Object.fromEntries(data.sla.map((s) => [s.priority, s.hours]));
  const clientName = (id: string) =>
    data.clients.find((c) => c.id === id)?.company_name ?? "Cliente";
  const personName = (id: string | null) =>
    id ? data.people.find((p) => p.id === id)?.fullName ?? "—" : "—";
  const breached = data.tickets.filter((t) => isSlaBreached({
    status: t.status, slaDueAt: t.sla_due_at, resolvedAt: t.resolved_at,
    nowIso: now,
  })).length;

  async function createTicket() {
    if (!form.clientId || !form.subject.trim()) {
      fb.setError("Selecione o cliente e informe o assunto."); return;
    }
    fb.setBusy(true); fb.setError(null); fb.setMessage(null);
    const result = await ops.createTicket({
      clientId: form.clientId, projectId: form.projectId || null,
      serviceLabel: form.serviceLabel, category: form.category,
      priority: form.priority, subject: form.subject,
      description: form.description, assigneePersonId: form.assignee || null,
      slaHours,
    });
    fb.setBusy(false);
    if (result.error) fb.setError(result.error);
    else {
      fb.setMessage(`Chamado ${result.data?.number ?? ""} aberto com SLA.`);
      setForm({ ...form, subject: "", description: "" });
      state.reload();
    }
  }

  async function setTicketStatus(ticket: TicketRow, status: string) {
    let resolution: string | undefined;
    if (status === "resolvido") {
      resolution = window.prompt("Resolução do chamado:") ?? undefined;
      if (!resolution) return;
    }
    fb.setBusy(true);
    const result = await ops.setTicketStatus(ticket.id, status, resolution);
    fb.setBusy(false);
    if (result.error) fb.setError(result.error);
    else {
      fb.setMessage(`Chamado ${ticket.number}: ${TICKET_STATUS_LABELS[status]}.`);
      state.reload();
    }
  }

  async function createOpportunity() {
    if (!oppForm.clientId || !oppForm.title.trim()
      || !oppForm.justification.trim()) {
      fb.setError("Cliente, título e justificativa são obrigatórios."); return;
    }
    fb.setBusy(true); fb.setError(null); fb.setMessage(null);
    const result = await ops.createOpportunity({
      clientId: oppForm.clientId, kind: oppForm.kind,
      title: oppForm.title, justification: oppForm.justification,
      estimatedAmount: oppForm.estimated ? Number(oppForm.estimated) : null,
      ownerPersonId: oppForm.owner || null, dueOn: oppForm.dueOn || null,
    });
    fb.setBusy(false);
    if (result.error) fb.setError(result.error);
    else {
      fb.setMessage("Oportunidade registrada para revisão humana.");
      setOppForm({ ...oppForm, title: "", justification: "", estimated: "" });
      state.reload();
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Chamados com SLA, pós-venda e renovações</p>
        <h1>Atendimento</h1>
        <p className="lead">
          {breached > 0
            ? `${breached} chamado(s) fora do SLA.`
            : "Histórico ligado ao cliente e ao projeto."}
        </p>
      </header>
      <ModuleState {...state} />
      <Feedback fb={fb} />
      {!state.loading && state.configured && !state.error && (
        <>
          <div className="tabs" role="tablist" aria-label="Atendimento">
            <button type="button" role="tab" aria-selected={tab === "chamados"}
              className={tab === "chamados" ? "tab active" : "tab"}
              onClick={() => setTab("chamados")}>
              Chamados<span className="tab-count">{data.tickets.length}</span>
            </button>
            <button type="button" role="tab"
              aria-selected={tab === "oportunidades"}
              className={tab === "oportunidades" ? "tab active" : "tab"}
              onClick={() => setTab("oportunidades")}>
              Renovações e oportunidades
              <span className="tab-count">{data.opportunities.length}</span>
            </button>
          </div>

          {tab === "chamados" && (
            <>
              <section className="card">
                <p className="note">
                  SLA configurável: {data.sla.map((s) =>
                    `${PRIORITY_LABELS[s.priority] ?? s.priority} ${s.hours}h`)
                    .join(" · ") || "padrão do sistema"}.
                  WhatsApp Business API: pendente de configuração.
                </p>
                {data.tickets.length === 0 && (
                  <p className="note">Nenhum chamado aberto ainda.</p>
                )}
                <ul className="rows">
                  {data.tickets.map((ticket) => {
                    const late = isSlaBreached({
                      status: ticket.status, slaDueAt: ticket.sla_due_at,
                      resolvedAt: ticket.resolved_at, nowIso: now,
                    });
                    const messages = data.messages.filter(
                      (m) => m.ticket_id === ticket.id);
                    return (
                      <li key={ticket.id} className="row">
                        <span>
                          <strong>{ticket.number} — {ticket.subject}</strong>
                          <small>
                            {" · "}{clientName(ticket.client_id)}
                            {" · "}{TICKET_CATEGORY_LABELS[ticket.category]
                              ?? ticket.category}
                            {" · "}{PRIORITY_LABELS[ticket.priority]}
                            {" · "}{TICKET_STATUS_LABELS[ticket.status]
                              ?? ticket.status}
                            {" · "}{personName(ticket.assignee_person_id)}
                            {ticket.sla_due_at
                              ? ` · SLA até ${dateBr(ticket.sla_due_at)}` : ""}
                            {late ? " · FORA DO SLA" : ""}
                            {ticket.resolution
                              ? ` · resolução: ${ticket.resolution}` : ""}
                          </small>
                          {messages.map((message) => (
                            <small key={message.id} className="note">
                              <br />{dateBr(message.created_at)} — {message.body}
                            </small>
                          ))}
                          <span className="actions">
                            <input
                              aria-label={`Mensagem no chamado ${ticket.number}`}
                              placeholder="Mensagem interna"
                              value={messageDraft[ticket.id] ?? ""}
                              onChange={(e) => setMessageDraft({
                                ...messageDraft,
                                [ticket.id]: e.target.value,
                              })} />
                            <button type="button" className="btn btn-ghost"
                              disabled={fb.busy}
                              onClick={async () => {
                                const body = (messageDraft[ticket.id] ?? "").trim();
                                if (!body) return;
                                const result = await ops.addTicketMessage(
                                  ticket.id, body);
                                if (result.error) fb.setError(result.error);
                                else {
                                  setMessageDraft({
                                    ...messageDraft, [ticket.id]: "",
                                  });
                                  state.reload();
                                }
                              }}>
                              Registrar
                            </button>
                            <input
                              aria-label={`Anexo no chamado ${ticket.number}`}
                              placeholder="Link do anexo (https://…)"
                              value={attachmentDraft[ticket.id] ?? ""}
                              onChange={(e) => setAttachmentDraft({
                                ...attachmentDraft,
                                [ticket.id]: e.target.value,
                              })} />
                            <button type="button" className="btn btn-ghost"
                              disabled={fb.busy}
                              onClick={async () => {
                                const url = (attachmentDraft[ticket.id] ?? "").trim();
                                if (!url.startsWith("https://")) {
                                  fb.setError("Anexo precisa ser link https válido.");
                                  return;
                                }
                                const result = await ops.addTicketAttachment(
                                  ticket.id, "Anexo", url);
                                if (result.error) fb.setError(result.error);
                                else {
                                  fb.setMessage("Anexo registrado.");
                                  setAttachmentDraft({
                                    ...attachmentDraft, [ticket.id]: "",
                                  });
                                }
                              }}>
                              Anexar link
                            </button>
                          </span>
                        </span>
                        <span className="actions">
                          {late && <span className="badge badge-danger">SLA</span>}
                          <select aria-label={`Status do chamado ${ticket.number}`}
                            value={ticket.status} disabled={fb.busy}
                            onChange={(e) => void setTicketStatus(
                              ticket, e.target.value)}>
                            {TICKET_STATUSES.map((status) => (
                              <option key={status} value={status}>
                                {TICKET_STATUS_LABELS[status]}
                              </option>
                            ))}
                          </select>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>

              <Accordion title="Abrir chamado" defaultOpen>
                <div className="form-grid">
                  <label className="field">Cliente
                    <select value={form.clientId}
                      onChange={(e) => setForm({ ...form, clientId: e.target.value })}>
                      <option value="">Selecione…</option>
                      {data.clients.map((c) => (
                        <option key={c.id} value={c.id}>{c.company_name}</option>
                      ))}
                    </select></label>
                  <label className="field">Projeto
                    <select value={form.projectId}
                      onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
                      <option value="">Sem projeto</option>
                      {data.projects.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select></label>
                  <label className="field">Serviço
                    <input value={form.serviceLabel}
                      onChange={(e) => setForm({ ...form, serviceLabel: e.target.value })} /></label>
                  <label className="field">Categoria
                    <select value={form.category}
                      onChange={(e) => setForm({ ...form, category: e.target.value })}>
                      {TICKET_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {TICKET_CATEGORY_LABELS[c]}
                        </option>
                      ))}
                    </select></label>
                  <label className="field">Prioridade
                    <select value={form.priority}
                      onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                      {PRIORITIES.map((p) => (
                        <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>
                      ))}
                    </select></label>
                  <label className="field">Responsável
                    <select value={form.assignee}
                      onChange={(e) => setForm({ ...form, assignee: e.target.value })}>
                      {personOptions(data.people)}
                    </select></label>
                  <label className="field">Assunto
                    <input value={form.subject}
                      onChange={(e) => setForm({ ...form, subject: e.target.value })} /></label>
                  <label className="field">Descrição
                    <input value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
                </div>
                <button type="button" className="btn btn-primary"
                  disabled={fb.busy} onClick={() => void createTicket()}>
                  Abrir chamado
                </button>
              </Accordion>
            </>
          )}

          {tab === "oportunidades" && (
            <>
              <section className="card">
                <h2>Renovações e oportunidades ({data.opportunities.length})</h2>
                <p className="note">
                  Sugestão para revisão humana — nenhuma venda automática.
                </p>
                <ul className="rows">
                  {data.opportunities.map((opportunity) => (
                    <li key={opportunity.id} className="row">
                      <span>
                        <strong>{opportunity.title}</strong>
                        <small>
                          {" · "}{clientName(opportunity.client_id)}
                          {" · "}{OPPORTUNITY_KIND_LABELS[opportunity.kind]
                            ?? opportunity.kind}
                          {" · "}{OPPORTUNITY_STATUS_LABELS[opportunity.status]
                            ?? opportunity.status}
                          {" · "}{personName(opportunity.owner_person_id)}
                          {opportunity.due_on
                            ? ` · prazo ${dateBr(opportunity.due_on)}` : ""}
                          {opportunity.estimated_amount
                            ? ` · ${brl(Number(opportunity.estimated_amount))}` : ""}
                          <br />{opportunity.justification}
                          {opportunity.result
                            ? <><br />Resultado: {opportunity.result}</> : null}
                        </small>
                      </span>
                      <span className="actions">
                        <select
                          aria-label={`Status de ${opportunity.title}`}
                          value={opportunity.status} disabled={fb.busy}
                          onChange={async (e) => {
                            const status = e.target.value;
                            const resultText = ["ganha", "perdida"].includes(status)
                              ? window.prompt("Resultado:") ?? undefined
                              : undefined;
                            if (["ganha", "perdida"].includes(status)
                              && !resultText) return;
                            const result = await ops.setOpportunityStatus(
                              opportunity.id, status, resultText);
                            if (result.error) fb.setError(result.error);
                            else state.reload();
                          }}>
                          {Object.entries(OPPORTUNITY_STATUS_LABELS)
                            .map(([value, label]) => (
                              <option key={value} value={value}>{label}</option>
                            ))}
                        </select>
                      </span>
                    </li>
                  ))}
                </ul>
                {data.opportunities.length === 0 && (
                  <p className="note">Nenhuma oportunidade registrada ainda.</p>
                )}
              </section>

              <Accordion title="Registrar oportunidade" defaultOpen>
                <div className="form-grid">
                  <label className="field">Cliente
                    <select value={oppForm.clientId}
                      onChange={(e) => setOppForm({ ...oppForm, clientId: e.target.value })}>
                      <option value="">Selecione…</option>
                      {data.clients.map((c) => (
                        <option key={c.id} value={c.id}>{c.company_name}</option>
                      ))}
                    </select></label>
                  <label className="field">Tipo
                    <select value={oppForm.kind}
                      onChange={(e) => setOppForm({ ...oppForm, kind: e.target.value })}>
                      {Object.entries(OPPORTUNITY_KIND_LABELS)
                        .map(([value, label]) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                    </select></label>
                  <label className="field">Título
                    <input value={oppForm.title}
                      onChange={(e) => setOppForm({ ...oppForm, title: e.target.value })} /></label>
                  <label className="field">Justificativa
                    <input value={oppForm.justification}
                      onChange={(e) => setOppForm({
                        ...oppForm, justification: e.target.value,
                      })} /></label>
                  <label className="field">Valor estimado (R$)
                    <input type="number" min={0} step="0.01"
                      value={oppForm.estimated}
                      onChange={(e) => setOppForm({
                        ...oppForm, estimated: e.target.value,
                      })} /></label>
                  <label className="field">Responsável
                    <select value={oppForm.owner}
                      onChange={(e) => setOppForm({ ...oppForm, owner: e.target.value })}>
                      {personOptions(data.people)}
                    </select></label>
                  <label className="field">Prazo
                    <input type="date" value={oppForm.dueOn}
                      onChange={(e) => setOppForm({ ...oppForm, dueOn: e.target.value })} /></label>
                </div>
                <button type="button" className="btn btn-primary"
                  disabled={fb.busy} onClick={() => void createOpportunity()}>
                  Registrar
                </button>
              </Accordion>
            </>
          )}
        </>
      )}
    </div>
  );
}
