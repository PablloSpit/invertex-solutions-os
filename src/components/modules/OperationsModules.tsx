"use client";
import { displayLabel, friendlyError } from "@/lib/domain/display-text";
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
  addAgendaDays, agendaBuckets, groupTasksByDay, isSlaBreached,
  isTaskOverdue, onboardingProgress, saoPauloDayKey,
  DELIVERABLE_STATUS_LABELS, ONBOARDING_SERVICE_LABELS,
  OPPORTUNITY_KIND_LABELS, OPPORTUNITY_STATUS_LABELS, PRIORITIES,
  PRIORITY_LABELS, TASK_STATUSES, TASK_STATUS_LABELS,
  TICKET_CATEGORIES, TICKET_CATEGORY_LABELS, TICKET_STATUSES,
  TICKET_STATUS_LABELS,
} from "@/lib/domain/operations";
import { Accordion, brl, ModuleState, useModuleLoad } from "./shared";
import { ScrollableTabRow } from "@/components/ui";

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
      {fb.error && <p className="alert alert-error" role="alert">{friendlyError(fb.error)}</p>}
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
                        {displayLabel(c.status)} · {brl(Number(c.total_amount ?? 0))} · {dateBr(c.created_at)}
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
                            {" · "}{displayLabel(item.kind)}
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

type AgendaView = "agenda" | "semana" | "mes" | "todas";

const agendaDayLabel = (dayKey: string, todayKey: string) => {
  if (dayKey === todayKey) return "Hoje";
  if (dayKey === addAgendaDays(todayKey, 1)) return "Amanhã";
  return new Intl.DateTimeFormat("pt-BR", {
    weekday: "long", day: "numeric", month: "long", timeZone: "UTC",
  }).format(new Date(`${dayKey}T12:00:00Z`));
};

const agendaWeekdayShort = (dayKey: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    weekday: "short", timeZone: "UTC",
  }).format(new Date(`${dayKey}T12:00:00Z`)).replace(".", "");

const agendaTime = (iso: string | null) => iso
  ? new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo",
  }).format(new Date(iso))
  : "Sem prazo";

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

  const [view, setView] = useState<AgendaView>("agenda");
  const [statusFilter, setStatusFilter] = useState("abertas");
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [query, setQuery] = useState("");
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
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
    id ? data.people.find((p) => p.id === id)?.fullName ?? "—" : "Sem responsável";
  const clientName = (id: string | null) =>
    id ? data.clients.find((c) => c.id === id)?.company_name ?? "" : "";
  const projectName = (id: string | null) =>
    id ? data.projects.find((p) => p.id === id)?.name ?? "" : "";

  const normalizedQuery = query.trim().toLocaleLowerCase("pt-BR");
  const scopedTasks = data.tasks.filter((task) => {
    if (assigneeFilter && task.assignee_person_id !== assigneeFilter) {
      return false;
    }
    if (!normalizedQuery) return true;
    return [
      task.title, task.description ?? "", personName(task.assignee_person_id),
      clientName(task.client_id), projectName(task.project_id),
    ].join(" ").toLocaleLowerCase("pt-BR").includes(normalizedQuery);
  });
  const agenda = agendaBuckets(
    scopedTasks.map((task) => ({
      ...task, dueAt: task.due_at, completedAt: task.completed_at,
    })), now);
  const todayKey = agenda.todayKey;
  const activeDay = selectedDay ?? todayKey;
  const todayLabel = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
  const dayTotal = agenda.today.length + agenda.completedToday.length;
  const dayProgress = dayTotal === 0
    ? 0 : Math.round((agenda.completedToday.length / dayTotal) * 100);

  const matchesStatus = (task: TaskRow) => {
    if (statusFilter === "abertas") {
      return !["concluida", "cancelada"].includes(task.status);
    }
    return statusFilter === "todas" || task.status === statusFilter;
  };
  const visibleTasks = scopedTasks.filter(matchesStatus);
  const visibleAgenda = agendaBuckets(
    visibleTasks.map((task) => ({
      ...task, dueAt: task.due_at, completedAt: task.completed_at,
    })), now);
  const selectedDayTasks = visibleTasks
    .filter((task) => task.due_at
      && saoPauloDayKey(task.due_at) === activeDay)
    .sort((a, b) => Date.parse(a.due_at ?? "") - Date.parse(b.due_at ?? ""));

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
    fb.setBusy(true); fb.setError(null); fb.setMessage(null);
    const result = await ops.setTaskStatus(task.id, status);
    fb.setBusy(false);
    if (result.error) fb.setError(result.error);
    else {
      fb.setMessage(status === "concluida"
        ? `“${task.title}” concluída.`
        : `Tarefa ${TASK_STATUS_LABELS[status] ?? status}.`);
      state.reload();
    }
  }

  const renderTask = (task: TaskRow, compact = false) => {
    const overdue = isTaskOverdue(task.status, task.due_at, now);
    const done = task.status === "concluida";
    const cancelled = task.status === "cancelada";
    const subtasks = data.tasks.filter((t) => t.parent_task_id === task.id);
    const comments = data.comments.filter((c) => c.task_id === task.id);
    const attachments = data.attachments.filter((a) => a.task_id === task.id);
    const expanded = expandedTaskId === task.id;
    const meta = [
      personName(task.assignee_person_id),
      clientName(task.client_id), projectName(task.project_id),
      subtasks.length > 0 ? `${subtasks.length} subtarefa(s)` : "",
    ].filter(Boolean);

    return (
      <li key={task.id}
        className={`agenda-task${overdue ? " is-overdue" : ""}`
          + `${done ? " is-done" : ""}${cancelled ? " is-cancelled" : ""}`
          + `${task.parent_task_id ? " is-subtask" : ""}`}>
        <button type="button" className="agenda-check"
          disabled={fb.busy || cancelled}
          aria-label={done
            ? `Reabrir tarefa ${task.title}`
            : `Concluir tarefa ${task.title}`}
          title={done ? "Reabrir" : "Concluir com um toque"}
          onClick={() => void setStatus(task, done ? "pendente" : "concluida")}>
          <span aria-hidden="true">{done ? "✓" : ""}</span>
        </button>
        <div className="agenda-task-main">
          <div className="agenda-task-top">
            <span className="agenda-time">{agendaTime(task.due_at)}</span>
            <strong>{task.parent_task_id ? "↳ " : ""}{task.title}</strong>
          </div>
          {!compact && (
            <div className="agenda-task-meta">
              <span className={`agenda-priority is-${task.priority}`}>
                <i aria-hidden="true" />
                {PRIORITY_LABELS[task.priority] ?? task.priority}
              </span>
              <span>{TASK_STATUS_LABELS[task.status] ?? task.status}</span>
              {meta.map((item, index) => <span key={`${item}-${index}`}>{item}</span>)}
              {overdue && <span className="agenda-overdue-label">Atrasada</span>}
            </div>
          )}
          {compact && meta.length > 0 && (
            <small className="agenda-task-compact-meta">{meta[0]}</small>
          )}
          {!compact && expanded && (
            <div className="agenda-task-details">
              {task.description && <p>{task.description}</p>}
              {task.due_at && (
                <p className="note">
                  Prazo: {dateBr(task.due_at)} às {agendaTime(task.due_at)}
                </p>
              )}
              {comments.map((comment) => (
                <p key={comment.id} className="agenda-comment">
                  <small>{dateBr(comment.created_at)}</small> {comment.body}
                </p>
              ))}
              {attachments.map((attachment) => (
                <p key={attachment.id}>
                  <a href={attachment.url} target="_blank" rel="noreferrer">
                    {attachment.name}
                  </a>
                </p>
              ))}
              <div className="agenda-detail-actions">
                <label className="field">Status
                  <select aria-label={`Status de ${task.title}`}
                    value={task.status} disabled={fb.busy}
                    onChange={(e) => void setStatus(task, e.target.value)}>
                    {TASK_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {TASK_STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">Comentário
                  <input aria-label={`Comentário em ${task.title}`}
                    placeholder="Escreva um comentário"
                    value={commentDraft[task.id] ?? ""}
                    onChange={(e) => setCommentDraft({
                      ...commentDraft, [task.id]: e.target.value,
                    })} />
                </label>
                <button type="button" className="btn btn-ghost"
                  disabled={fb.busy}
                  onClick={async () => {
                    const body = (commentDraft[task.id] ?? "").trim();
                    if (!body) return;
                    const result = await ops.addTaskComment(task.id, body);
                    if (result.error) fb.setError(result.error);
                    else {
                      setCommentDraft({ ...commentDraft, [task.id]: "" });
                      state.reload();
                    }
                  }}>
                  Comentar
                </button>
                <label className="field">Anexo por link
                  <input aria-label={`Anexo (link) em ${task.title}`}
                    placeholder="https://…"
                    value={attachmentDraft[task.id] ?? ""}
                    onChange={(e) => setAttachmentDraft({
                      ...attachmentDraft, [task.id]: e.target.value,
                    })} />
                </label>
                <button type="button" className="btn btn-ghost"
                  disabled={fb.busy}
                  onClick={async () => {
                    const url = (attachmentDraft[task.id] ?? "").trim();
                    if (!url.startsWith("https://")) {
                      fb.setError("Anexo precisa ser link https válido.");
                      return;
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
              </div>
            </div>
          )}
        </div>
        {!compact && (
          <div className="agenda-task-actions">
            {!done && !cancelled && (
              <button type="button" className="btn btn-primary btn-sm"
                disabled={fb.busy}
                onClick={() => void setStatus(task, "concluida")}>
                Concluir
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-sm"
              aria-expanded={expanded}
              onClick={() => setExpandedTaskId(expanded ? null : task.id)}>
              {expanded ? "Fechar" : "Detalhes"}
            </button>
          </div>
        )}
      </li>
    );
  };

  const renderSection = (
    title: string, tasks: TaskRow[], emptyText: string,
    tone = "",
  ) => (
    <section className={`agenda-section${tone ? ` is-${tone}` : ""}`}
      aria-label={title}>
      <div className="agenda-section-head">
        <h2>{title}</h2>
        <span className="badge">{tasks.length}</span>
      </div>
      {tasks.length > 0
        ? <ul className="agenda-task-list">{tasks.map((task) => renderTask(task))}</ul>
        : <p className="agenda-empty">{emptyText}</p>}
    </section>
  );

  const nextGroups = groupTasksByDay(
    [...visibleAgenda.nextSevenDays, ...visibleAgenda.later]
      .map((task) => ({ ...task, dueAt: task.due_at })));

  const [monthYear, monthNumber] = todayKey.split("-").map(Number);
  const firstMonthDay = `${todayKey.slice(0, 8)}01`;
  const monthDays = new Date(Date.UTC(monthYear, monthNumber, 0)).getUTCDate();
  const monthStartOffset =
    (new Date(`${firstMonthDay}T12:00:00Z`).getUTCDay() + 6) % 7;
  const monthCells = [
    ...Array.from({ length: monthStartOffset }, () => null),
    ...Array.from({ length: monthDays }, (_, index) =>
      addAgendaDays(firstMonthDay, index)),
  ];
  const monthLabel = new Intl.DateTimeFormat("pt-BR", {
    month: "long", year: "numeric", timeZone: "UTC",
  }).format(new Date(`${firstMonthDay}T12:00:00Z`));

  const summary = [
    {
      label: "Vencidas", value: agenda.overdue.length,
      hint: agenda.overdue.length ? "resolver primeiro" : "nada atrasado",
      tone: "danger",
      action: () => { setView("agenda"); setStatusFilter("abertas"); },
    },
    {
      label: "Hoje", value: agenda.today.length,
      hint: dayTotal
        ? `${agenda.completedToday.length} de ${dayTotal} concluídas`
        : "nenhuma tarefa para hoje",
      tone: "today",
      action: () => {
        setView("agenda"); setStatusFilter("abertas"); setSelectedDay(todayKey);
      },
    },
    {
      label: "Próximos 7 dias", value: agenda.nextSevenDays.length,
      hint: "de amanhã em diante", tone: "next",
      action: () => { setView("semana"); setStatusFilter("abertas"); },
    },
    {
      label: "Sem prazo", value: agenda.noDue.length,
      hint: agenda.noDue.length ? "definir uma data" : "tudo com prazo",
      tone: "neutral",
      action: () => { setView("agenda"); setStatusFilter("abertas"); },
    },
  ];

  return (
    <div className="page agenda-page">
      <header className="page-head agenda-head">
        <div>
          <p className="eyebrow">Operação · {todayLabel}</p>
          <h1>Agenda e Tarefas</h1>
          <p className="lead">
            {agenda.overdue.length > 0
              ? `${agenda.overdue.length} vencida(s) pedem atenção. `
              : "Nada vencido. "}
            {agenda.today.length > 0
              ? `${agenda.today.length} tarefa(s) para hoje.`
              : "O dia está livre por enquanto."}
          </p>
        </div>
        <div className="agenda-day-progress" aria-label="Progresso de hoje">
          <strong>{dayProgress}%</strong>
          <span>do dia concluído</span>
          <div className="agenda-progress-bar" role="progressbar"
            aria-valuenow={dayProgress} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${dayProgress}%` }} />
          </div>
        </div>
      </header>
      <ModuleState {...state} />
      <Feedback fb={fb} />
      {!state.loading && state.configured && !state.error && (
        <>
          <section className="agenda-summary" aria-label="Resumo da agenda">
            {summary.map((item) => (
              <button key={item.label} type="button"
                className={`agenda-summary-card is-${item.tone}`}
                onClick={item.action}>
                <span>{item.label}</span>
                <strong>{item.value}</strong>
                <small>{item.hint}</small>
              </button>
            ))}
          </section>

          <section className="card agenda-toolbar" aria-label="Filtros da agenda">
            <div className="tabs agenda-view-tabs" role="tablist"
              aria-label="Visão da agenda">
              {([
                ["agenda", "Agenda"], ["semana", "Semana"],
                ["mes", "Mês"], ["todas", "Todas"],
              ] as [AgendaView, string][]).map(([value, label]) => (
                <button key={value} type="button" role="tab"
                  aria-selected={view === value}
                  className={`tab${view === value ? " active" : ""}`}
                  onClick={() => setView(value)}>
                  {label}
                </button>
              ))}
            </div>
            <div className="agenda-filters">
              <label className="field">Buscar
                <input value={query} placeholder="Tarefa, cliente ou projeto"
                  onChange={(e) => setQuery(e.target.value)} />
              </label>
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
            <p className="note agenda-calendar-note">
              Google Calendar ainda não está conectado; esta agenda usa
              somente as tarefas reais do sistema.
            </p>
          </section>

          {view === "agenda" && (
            <div className="agenda-layout">
              <div className="agenda-main">
                {visibleAgenda.overdue.length > 0 && renderSection(
                  "Vencidas", visibleAgenda.overdue,
                  "Nenhuma tarefa vencida.", "danger")}
                {renderSection(
                  "Hoje", visibleAgenda.today,
                  "Nenhuma tarefa aberta para hoje.", "today")}
                <section className="agenda-section" aria-label="Próximos dias">
                  <div className="agenda-section-head">
                    <h2>Próximos dias</h2>
                    <span className="badge">
                      {visibleAgenda.nextSevenDays.length
                        + visibleAgenda.later.length}
                    </span>
                  </div>
                  {nextGroups.length === 0
                    ? <p className="agenda-empty">Nada agendado depois de hoje.</p>
                    : nextGroups.map((group) => (
                      <div key={group.day} className="agenda-day-group">
                        <h3>
                          {agendaDayLabel(group.day, todayKey)}
                          <small>{dateBr(group.day)}</small>
                        </h3>
                        <ul className="agenda-task-list">
                          {group.tasks.map((task) => renderTask(task))}
                        </ul>
                      </div>
                    ))}
                </section>
                {visibleAgenda.noDue.length > 0 && renderSection(
                  "Sem prazo", visibleAgenda.noDue,
                  "Toda tarefa aberta tem prazo.", "neutral")}
                {(statusFilter === "todas" || statusFilter === "concluida"
                  || statusFilter === "cancelada")
                  && visibleAgenda.closed.length > 0 && renderSection(
                    "Concluídas e canceladas", visibleAgenda.closed,
                    "Nenhuma tarefa encerrada.", "closed")}
              </div>

              <aside className="card agenda-week-card"
                aria-label="Calendário dos próximos sete dias">
                <div className="card-head">
                  <div>
                    <h2>Próximos 7 dias</h2>
                    <p className="card-sub">Toque em um dia para ver a lista.</p>
                  </div>
                </div>
                <div className="agenda-mini-days">
                  {agenda.days.map((day) => (
                    <button key={day.day} type="button"
                      className={`agenda-mini-day${day.day === activeDay ? " is-selected" : ""}`
                        + `${day.day === todayKey ? " is-today" : ""}`}
                      aria-pressed={day.day === activeDay}
                      onClick={() => setSelectedDay(day.day)}>
                      <small>{agendaWeekdayShort(day.day)}</small>
                      <strong>{Number(day.day.slice(8, 10))}</strong>
                      <span>{day.tasks.length || "—"}</span>
                    </button>
                  ))}
                </div>
                <h3 className="agenda-selected-title">
                  {agendaDayLabel(activeDay, todayKey)}
                  <small>{dateBr(activeDay)}</small>
                </h3>
                {selectedDayTasks.length > 0
                  ? (
                    <ul className="agenda-task-list is-compact">
                      {selectedDayTasks.map((task) => renderTask(task, true))}
                    </ul>
                  )
                  : <p className="agenda-empty">Nenhuma tarefa neste dia.</p>}
              </aside>
            </div>
          )}

          {view === "semana" && (
            <section className="card agenda-calendar-card"
              aria-label="Agenda da semana">
              <div className="card-head">
                <div>
                  <h2>Semana</h2>
                  <p className="card-sub">Hoje e os próximos seis dias.</p>
                </div>
                {agenda.overdue.length > 0 && (
                  <span className="badge badge-danger">
                    {agenda.overdue.length} vencida(s)
                  </span>
                )}
              </div>
              <div className="agenda-week-grid">
                {agenda.days.map((day) => {
                  const dayTasks = visibleTasks.filter((task) => task.due_at
                    && saoPauloDayKey(task.due_at) === day.day);
                  return (
                    <article key={day.day}
                      className={`agenda-week-day${day.day === todayKey ? " is-today" : ""}`}>
                      <header>
                        <small>{agendaWeekdayShort(day.day)}</small>
                        <strong>{Number(day.day.slice(8, 10))}</strong>
                        <span>{dayTasks.length} tarefa(s)</span>
                      </header>
                      {dayTasks.length > 0
                        ? (
                          <ul className="agenda-task-list is-compact">
                            {dayTasks.map((task) => renderTask(task, true))}
                          </ul>
                        )
                        : <p className="agenda-empty">Livre</p>}
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {view === "mes" && (
            <div className="agenda-layout">
              <section className="card agenda-calendar-card"
                aria-label={`Calendário de ${monthLabel}`}>
                <div className="card-head">
                  <div>
                    <h2>{monthLabel}</h2>
                    <p className="card-sub">Toque em um dia para abrir a lista.</p>
                  </div>
                </div>
                <div className="agenda-month-weekdays" aria-hidden="true">
                  {["seg", "ter", "qua", "qui", "sex", "sáb", "dom"]
                    .map((day) => <span key={day}>{day}</span>)}
                </div>
                <div className="agenda-month-grid">
                  {monthCells.map((day, index) => {
                    if (!day) {
                      return <span key={`blank-${index}`}
                        className="agenda-month-blank" aria-hidden="true" />;
                    }
                    const dayTasks = visibleTasks.filter((task) => task.due_at
                      && saoPauloDayKey(task.due_at) === day);
                    return (
                      <button key={day} type="button"
                        className={`agenda-month-day${day === todayKey ? " is-today" : ""}`
                          + `${day === activeDay ? " is-selected" : ""}`}
                        aria-pressed={day === activeDay}
                        aria-label={`${dateBr(day)}: ${dayTasks.length} tarefa(s)`}
                        onClick={() => setSelectedDay(day)}>
                        <strong>{Number(day.slice(8, 10))}</strong>
                        {dayTasks.length > 0 && (
                          <>
                            <span className="agenda-month-count">
                              {dayTasks.length}
                            </span>
                            <small>{dayTasks[0].title}</small>
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
              <aside className="card agenda-week-card"
                aria-label="Tarefas do dia selecionado">
                <h2>{agendaDayLabel(activeDay, todayKey)}</h2>
                <p className="card-sub">{dateBr(activeDay)}</p>
                {selectedDayTasks.length > 0
                  ? (
                    <ul className="agenda-task-list">
                      {selectedDayTasks.map((task) => renderTask(task))}
                    </ul>
                  )
                  : <p className="agenda-empty">Nenhuma tarefa neste dia.</p>}
              </aside>
            </div>
          )}

          {view === "todas" && (
            <section className="agenda-section" aria-label="Todas as tarefas">
              <div className="agenda-section-head">
                <h2>Todas as tarefas</h2>
                <span className="badge">{visibleTasks.length}</span>
              </div>
              {visibleTasks.length > 0
                ? (
                  <ul className="agenda-task-list">
                    {[...visibleTasks]
                      .sort((a, b) => Date.parse(a.due_at ?? "9999-12-31")
                        - Date.parse(b.due_at ?? "9999-12-31"))
                      .map((task) => renderTask(task))}
                  </ul>
                )
                : <p className="agenda-empty">Nenhuma tarefa neste recorte.</p>}
            </section>
          )}

          <Accordion title="Nova tarefa"
            hint="Título, responsável, cliente, projeto e prazo">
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
                      <small> · {displayLabel(project.status)}</small></span>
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
          <ScrollableTabRow label="Atendimento" activeKey={tab}>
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
          </ScrollableTabRow>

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
