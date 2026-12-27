"use client";
import { displayLabel, parseReais, reaisInput } from "@/lib/domain/display-text";
import { useMemo, useState } from "react";
import {
  AUDIT_ANSWER_LABELS, AUDIT_CRITERIA, DRIVE_SUBFOLDERS, MONTHLY_PLAN_LABELS,
  MONTHLY_PLAN_STATUSES, ONBOARDING_SECTIONS, OTIMIZACAO_CHECKLIST,
  OTIMIZACAO_PAYMENT_LABELS, OTIMIZACAO_PAYMENT_STATUSES, OTIMIZACAO_PROJECT_STATUSES,
  OTIMIZACAO_STATUS_LABELS, OTIMIZACAO_TASK_LABELS, OTIMIZACAO_TASK_STATUSES,
  auditPriorities, auditScore, buildBaseTexts, buildClientMessages, buildFinalReport,
  checklistProgress, currentPeriod, driveFolderName, nextActionsAndQuestions,
  onboardingCompleteness, periodLabel, snapshotLines, summarizeOtimizacao,
  validateOtimizacaoProject, type OnboardingAnswers, type ProfileSnapshot,
} from "@/lib/domain/otimizacao-google";
import { whatsappMessageLink } from "@/lib/domain/messages";
import { createClient } from "@/lib/supabase/client";
import {
  createOtimizacaoData, EMPTY_OTIMIZACAO_BUNDLE,
  type OtimizacaoBundle, type OtimizacaoProjectRow,
} from "@/lib/data/otimizacaoGoogle";
import {
  Accordion, ModuleState, brl, downloadText, useModuleLoad,
} from "./shared";

const dateBR = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("pt-BR") : "—";
// Ponto pode ser decimal: "297.5" lido como milhar virava 2975 ao regravar.
const moneyInput = parseReais;
/** Texto que não é número avisa antes de gravar, em vez de apagar o valor. */
const invalidMoney = (...values: string[]) =>
  values.some((value) => value.trim() !== "" && parseReais(value) === null)
    ? "Confira os valores. Exemplo: 1.500,00." : null;

function CopyButton({ text, label = "Copiar" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button type="button" className="btn btn-ghost btn-sm" onClick={async () => {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch { setCopied(false); }
    }}>{copied ? "Copiado" : label}</button>
  );
}

function statusTone(status: string): string {
  if (["concluido", "entregue"].includes(status)) return "badge badge-ok";
  if (["cancelado", "pausado"].includes(status)) return "badge badge-danger";
  if (["interessado", "aguardando_acesso_google", "aguardando_dados"].includes(status)) {
    return "badge badge-warn";
  }
  return "badge";
}

export function OtimizacaoGoogleModule() {
  const db = useMemo(() => createOtimizacaoData(createClient()), []);
  const state = useModuleLoad<OtimizacaoBundle>(
    () => db.loadBundle(), EMPTY_OTIMIZACAO_BUNDLE);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("todos");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Formulário de interesse/diagnóstico (manual, fora da busca).
  const [interest, setInterest] = useState({
    companyName: "", contactName: "", whatsapp: "", email: "", city: "",
    state: "", niche: "", mainService: "", mapsUrl: "", attendanceType: "",
    website: "", instagram: "", objective: "", howFound: "",
  });

  const bundle = state.data;
  const summary = useMemo(() => summarizeOtimizacao(
    bundle.projects.map((p) => ({
      status: p.status, paymentStatus: p.payment_status,
      contractedAmount: p.contracted_amount, deadline: p.deadline,
      deliveredAt: p.delivered_at, createdAt: p.created_at,
      monthlyPlanStatus: p.monthly_plan_status, monthlyAmount: p.monthly_amount,
    })), new Date().toISOString()), [bundle.projects]);

  const filtered = bundle.projects.filter((project) => {
    if (statusFilter !== "todos" && project.status !== statusFilter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${project.code} ${project.company_name} ${project.city ?? ""} ${project.niche ?? ""}`
      .toLowerCase().includes(q);
  });
  const selected = bundle.projects.find((p) => p.id === selectedId) ?? null;

  async function createInterest() {
    const invalid = validateOtimizacaoProject({ companyName: interest.companyName });
    if (invalid) { setFeedback({ kind: "error", text: invalid }); return; }
    if (!interest.whatsapp.trim()) {
      setFeedback({ kind: "error", text: "Informe o WhatsApp do estabelecimento." });
      return;
    }
    setBusy(true);
    const result = await db.createFromInterest(interest);
    setBusy(false);
    if (result.error) {
      setFeedback({ kind: "error", text: result.error });
      return;
    }
    setFeedback({
      kind: result.warning ? "error" : "ok",
      text: `Ficha ${result.data?.code ?? ""} criada e ligada ao CRM/planilha.${result.warning ? ` ${result.warning}` : ""}`,
    });
    if (result.data) setSelectedId(result.data.id);
    state.reload();
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Operação</p>
        <h1>Otimização Google</h1>
        <p className="card-sub">
          Central do Perfil da Empresa no Google, interligada com Otimização
          Buscar, contratos, financeiro, Dashboard e planilha mestre. Lead
          interessado ou fechado cai aqui sozinho, com avaliações e problemas
          do perfil. Acesso ao perfil só por gerenciador — nunca senha.
        </p>
      </header>

      {feedback && (
        <p className={`alert ${feedback.kind === "ok" ? "alert-ok" : "alert-error"}`} role="status">
          {feedback.text}
        </p>
      )}
      <ModuleState loading={state.loading} configured={state.configured}
        error={state.error} reload={state.reload} />

      {!state.loading && state.configured && !state.error && (
        <>
          <section className="grid stats-grid" aria-label="Números da operação">
            {[
              { label: "Clientes na operação", value: String(summary.total), hint: `${summary.interessados} interessado(s) em diagnóstico/proposta` },
              { label: "Em onboarding", value: String(summary.emOnboarding), hint: `${summary.aguardandoAcesso} aguardando acesso Google` },
              { label: "Em execução", value: String(summary.emExecucao), hint: summary.atrasados ? `${summary.atrasados} com prazo vencido` : "nenhum prazo vencido" },
              { label: "Concluídos no mês", value: String(summary.concluidosNoMes), hint: `vendido no mês: ${brl(summary.vendidoNoMes)}` },
              { label: "Ticket médio", value: summary.ticketMedio != null ? brl(summary.ticketMedio) : "—", hint: "só contratos com valor real" },
              { label: "Plano mensal", value: `${summary.mensalAtivos} ativo(s)`, hint: `recorrente: ${brl(summary.mensalRecorrente)}/mês` },
            ].map((metric) => (
              <article key={metric.label} className="card metric-card">
                <p className="metric-label">{metric.label}</p>
                <p className="metric-value">{metric.value}</p>
                <p className="metric-hint">{metric.hint}</p>
              </article>
            ))}
          </section>

          <Accordion title="Novo interessado / diagnóstico"
            hint="Formulário de interesse: cria o lead no CRM e a ficha aqui, já ligados à planilha">
            <div className="form-grid">
              <label className="field">Nome da empresa *
                <input value={interest.companyName}
                  onChange={(e) => setInterest({ ...interest, companyName: e.target.value })} />
              </label>
              <label className="field">Nome do responsável
                <input value={interest.contactName}
                  onChange={(e) => setInterest({ ...interest, contactName: e.target.value })} />
              </label>
              <label className="field">WhatsApp *
                <input value={interest.whatsapp} inputMode="tel"
                  onChange={(e) => setInterest({ ...interest, whatsapp: e.target.value })} />
              </label>
              <label className="field">E-mail
                <input value={interest.email} type="email"
                  onChange={(e) => setInterest({ ...interest, email: e.target.value })} />
              </label>
              <label className="field">Cidade
                <input value={interest.city}
                  onChange={(e) => setInterest({ ...interest, city: e.target.value })} />
              </label>
              <label className="field">UF
                <input value={interest.state} maxLength={2}
                  onChange={(e) => setInterest({ ...interest, state: e.target.value })} />
              </label>
              <label className="field">Nicho
                <input value={interest.niche}
                  onChange={(e) => setInterest({ ...interest, niche: e.target.value })} />
              </label>
              <label className="field">Principal serviço oferecido
                <input value={interest.mainService}
                  onChange={(e) => setInterest({ ...interest, mainService: e.target.value })} />
              </label>
              <label className="field">Link do Perfil no Google Maps
                <input value={interest.mapsUrl} type="url"
                  onChange={(e) => setInterest({ ...interest, mapsUrl: e.target.value })} />
              </label>
              <label className="field">Atende onde?
                <select value={interest.attendanceType}
                  onChange={(e) => setInterest({ ...interest, attendanceType: e.target.value })}>
                  <option value="">Selecione</option>
                  <option>Endereço físico</option>
                  <option>Vai até o cliente</option>
                  <option>Ambos</option>
                </select>
              </label>
              <label className="field">Site
                <input value={interest.website} type="url"
                  onChange={(e) => setInterest({ ...interest, website: e.target.value })} />
              </label>
              <label className="field">Instagram
                <input value={interest.instagram}
                  onChange={(e) => setInterest({ ...interest, instagram: e.target.value })} />
              </label>
              <label className="field">Principal objetivo
                <select value={interest.objective}
                  onChange={(e) => setInterest({ ...interest, objective: e.target.value })}>
                  <option value="">Selecione</option>
                  <option>Mais ligações</option>
                  <option>Mais WhatsApp</option>
                  <option>Mais orçamentos</option>
                  <option>Mais agendamentos</option>
                  <option>Mais visitas na loja</option>
                </select>
              </label>
              <label className="field">Como conheceu o serviço?
                <input value={interest.howFound}
                  onChange={(e) => setInterest({ ...interest, howFound: e.target.value })} />
              </label>
            </div>
            <span className="actions">
              <button type="button" className="btn btn-primary" disabled={busy}
                onClick={() => void createInterest()}>
                {busy ? "Criando…" : "Criar ficha do interessado"}
              </button>
            </span>
          </Accordion>

          <section className="card" aria-label="Clientes de otimização">
            <div className="card-head">
              <h2>Clientes</h2>
              <span className="badge badge-neutral">{filtered.length} de {bundle.projects.length}</span>
            </div>
            <div className="form-grid">
              <label className="field">Buscar por empresa, cidade, nicho ou código
                <input value={query} onChange={(e) => setQuery(e.target.value)} />
              </label>
              <label className="field">Status do projeto
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="todos">Todos</option>
                  {OTIMIZACAO_PROJECT_STATUSES.map((status) => (
                    <option key={status} value={status}>{OTIMIZACAO_STATUS_LABELS[status]}</option>
                  ))}
                </select>
              </label>
            </div>
            {filtered.length === 0 ? (
              <p>Nenhum cliente aqui ainda. Quando um lead do Otimização Buscar
                mostrar interesse ou fechar, a ficha aparece automaticamente —
                ou cadastre pelo formulário de interesse acima.</p>
            ) : (
              <ul className="lead-list">
                {filtered.map((project) => {
                  const snapshot = (project.profile_snapshot ?? {}) as unknown as ProfileSnapshot;
                  const checklist = bundle.checklist.filter((i) => i.project_id === project.id);
                  const progress = checklistProgress(checklist);
                  const overdue = project.deadline &&
                    project.deadline.slice(0, 10) < new Date().toISOString().slice(0, 10) &&
                    !["entregue", "concluido", "cancelado"].includes(project.status);
                  return (
                    <li key={project.id} className="lead-item">
                      <button type="button" className="lead-summary"
                        aria-expanded={selectedId === project.id}
                        onClick={() => setSelectedId(selectedId === project.id ? null : project.id)}>
                        <span className="lead-summary-main">
                          <span className="lead-name">
                            {project.code} · {project.official_name || project.company_name}
                          </span>
                          <span className="lead-meta">
                            {[project.city && `${project.city}${project.state ? `/${project.state}` : ""}`,
                              project.niche,
                              snapshot.avaliacoes != null ? `${snapshot.avaliacoes} avaliações` : null,
                              `checklist ${progress.percent}%`,
                              project.deadline ? `prazo ${dateBR(project.deadline)}` : null,
                            ].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                        <span className="lead-badges">
                          <span className={statusTone(project.status)}>
                            {OTIMIZACAO_STATUS_LABELS[project.status] ?? project.status}
                          </span>
                          {overdue && <span className="badge badge-danger">Prazo vencido</span>}
                          {project.monthly_plan_status === "ativo" && (
                            <span className="badge badge-ok">Mensal ativo</span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {selected && (
            <ProjectDetail
              key={`${selected.id}:${selected.updated_at}`}
              project={selected}
              bundle={bundle}
              onFeedback={setFeedback}
              reload={state.reload}
            />
          )}
        </>
      )}
    </div>
  );
}

function ProjectDetail({ project, bundle, onFeedback, reload }: {
  project: OtimizacaoProjectRow;
  bundle: OtimizacaoBundle;
  onFeedback: (feedback: { kind: "ok" | "error"; text: string }) => void;
  reload: () => void;
}) {
  const db = useMemo(() => createOtimizacaoData(createClient()), []);
  const [busy, setBusy] = useState(false);
  const [senderName, setSenderName] = useState("Pablo");

  const onboardingRow = bundle.onboarding.find((r) => r.project_id === project.id);
  const accessRow = bundle.access.find((r) => r.project_id === project.id);
  const auditRow = bundle.audits.find((r) => r.project_id === project.id);
  const checklist = bundle.checklist.filter((i) => i.project_id === project.id);
  const files = bundle.files.filter((f) => f.project_id === project.id);
  const pendencias = bundle.pendencias.filter((p) => p.project_id === project.id);
  const reports = bundle.reports.filter((r) => r.project_id === project.id);
  const events = bundle.events.filter((e) => e.project_id === project.id);
  const monthlyTasks = bundle.monthlyTasks.filter((t) => t.project_id === project.id);
  const monthlyCharges = bundle.monthlyCharges.filter((c) => c.project_id === project.id);
  const snapshot = (project.profile_snapshot ?? {}) as unknown as ProfileSnapshot;
  const period = currentPeriod();
  const periodTasks = monthlyTasks.filter((t) => t.period === period);

  const [answers, setAnswers] = useState<OnboardingAnswers>(onboardingRow?.answers ?? {});
  const [ficha, setFicha] = useState({
    officialName: project.official_name ?? "",
    contactName: project.contact_name ?? "",
    whatsapp: project.whatsapp ?? "",
    email: project.email ?? "",
    city: project.city ?? "",
    state: project.state ?? "",
    niche: project.niche ?? "",
    mapsUrl: project.maps_url ?? "",
    status: project.status,
    paymentStatus: project.payment_status,
    proposedAmount: reaisInput(project.proposed_amount),
    discountAmount: reaisInput(project.discount_amount),
    contractedAmount: reaisInput(project.contracted_amount),
    paymentMethod: project.payment_method ?? "",
    deadline: project.deadline?.slice(0, 10) ?? "",
    nextContact: project.next_contact_at?.slice(0, 10) ?? "",
    driveFolderUrl: project.drive_folder_url ?? "",
    reportUrl: project.report_url ?? "",
    notes: project.notes ?? "",
  });
  const [subfolders, setSubfolders] = useState<Record<string, string>>(
    Object.fromEntries(DRIVE_SUBFOLDERS.map((folder) => [
      folder.key, project.drive_subfolders?.[folder.key]?.url ?? "",
    ])));
  const [access, setAccess] = useState({
    profileVerified: accessRow?.profile_verified ?? "",
    ownerKnown: accessRow?.owner_known ?? "",
    inviteSent: accessRow?.invite_sent ?? false,
    inviteAccepted: accessRow?.invite_accepted ?? false,
    managerConfirmed: accessRow?.manager_confirmed ?? false,
    duplicated: accessRow?.duplicated ?? false,
    suspended: accessRow?.suspended ?? false,
    pendingNote: accessRow?.pending_note ?? "",
  });
  const [criteria, setCriteria] = useState<Record<string, string>>(auditRow?.criteria ?? {});
  const [auditExtra, setAuditExtra] = useState({
    priorities: auditRow?.priorities ?? "",
    competitors: auditRow?.competitors ?? "",
    notes: auditRow?.notes ?? "",
    fotos: String((auditRow?.metrics?.fotos as number | undefined) ?? snapshot.fotos ?? ""),
    nota: String((auditRow?.metrics?.nota as number | undefined) ?? snapshot.nota ?? ""),
    avaliacoes: String((auditRow?.metrics?.avaliacoes as number | undefined) ?? snapshot.avaliacoes ?? ""),
  });
  const [newFile, setNewFile] = useState({ kind: "foto", folderKey: "03_fotos_originais", title: "", url: "", note: "" });
  const [newPendencia, setNewPendencia] = useState({ kind: "dados", description: "", fileUrl: "", urgency: "normal" });
  const [monthly, setMonthly] = useState({
    status: project.monthly_plan_status,
    amount: reaisInput(project.monthly_amount),
    day: project.monthly_day?.toString() ?? "10",
    notes: project.monthly_notes ?? "",
  });
  const [charge, setCharge] = useState({
    period, amount: reaisInput(project.monthly_amount),
    method: "", paymentLink: "", status: "pendente",
  });

  const completeness = onboardingCompleteness(answers);
  const progress = checklistProgress(checklist);
  const { actions, questions } = nextActionsAndQuestions({
    project: {
      status: project.status, paymentStatus: project.payment_status,
      deadline: project.deadline, driveFolderUrl: project.drive_folder_url,
      driveSubfolders: project.drive_subfolders,
      monthlyPlanStatus: project.monthly_plan_status,
      nextContactAt: project.next_contact_at,
    },
    answers,
    access: accessRow ? {
      status: accessRow.status, inviteSent: accessRow.invite_sent,
      managerConfirmed: accessRow.manager_confirmed,
      duplicated: accessRow.duplicated, suspended: accessRow.suspended,
    } : null,
    auditDone: Boolean(auditRow?.audited_at),
    checklist,
    filesCount: files.length,
    openPendencias: pendencias.filter((p) => p.status === "aberta").length,
    monthlyPendingTasks: periodTasks.filter((t) =>
      !["concluida", "nao_aplicavel"].includes(t.status)).length,
    todayIso: new Date().toISOString(),
  });
  const clientInfo = {
    code: project.code, companyName: project.company_name,
    officialName: project.official_name, city: project.city, state: project.state,
    niche: project.niche, contactName: project.contact_name, status: project.status,
    contractedAmount: project.contracted_amount, deadline: project.deadline,
    mapsUrl: project.maps_url, driveFolderUrl: project.drive_folder_url,
  };
  const messages = buildClientMessages({ client: clientInfo, senderName, missingQuestions: questions });
  const folderName = driveFolderName(project.code, project.company_name, project.city);

  async function run(
    action: () => Promise<{ error?: string; warning?: string }>,
    okText: string,
  ) {
    setBusy(true);
    try {
      const result = await action();
      if (result.error) onFeedback({ kind: "error", text: result.error });
      else {
        onFeedback({
          kind: result.warning ? "error" : "ok",
          text: result.warning ? `${okText} ${result.warning}` : okText,
        });
        reload();
      }
    } catch (error) {
      onFeedback({ kind: "error", text: error instanceof Error ? error.message : "Falha inesperada." });
    } finally {
      setBusy(false);
    }
  }

  const waPendencias = whatsappMessageLink(project.whatsapp, messages.pendencias);
  const waBoasVindas = whatsappMessageLink(project.whatsapp, messages.boasVindas);
  const waGerenciador = whatsappMessageLink(project.whatsapp, messages.instrucaoGerenciador);

  return (
    <section className="card" aria-label={`Ficha ${project.code}`}>
      <div className="card-head">
        <h2>{project.code} · {project.official_name || project.company_name}</h2>
        <span className={statusTone(project.status)}>
          {OTIMIZACAO_STATUS_LABELS[project.status] ?? project.status}
        </span>
      </div>
      <p>
        {[project.city && `${project.city}${project.state ? `/${project.state}` : ""}`,
          project.niche,
          project.contracted_amount != null ? brl(project.contracted_amount) : null,
          `pagamento: ${OTIMIZACAO_PAYMENT_LABELS[project.payment_status] ?? project.payment_status}`,
          project.deadline ? `prazo ${dateBR(project.deadline)}` : null,
          `checklist ${progress.done}/${progress.total} (${progress.percent}%)`,
          `onboarding ${completeness.requiredPercent}% do obrigatório`,
        ].filter(Boolean).join(" · ")}
      </p>
      {snapshotLines(snapshot).length > 0 && (
        <p><strong>Perfil na busca:</strong> {snapshotLines(snapshot).join(" · ")}</p>
      )}
      <span className="actions">
        {project.maps_url && (
          <a className="btn btn-ghost btn-sm" href={project.maps_url} target="_blank" rel="noreferrer">
            Abrir perfil no Maps
          </a>
        )}
        {project.drive_folder_url && (
          <a className="btn btn-ghost btn-sm" href={project.drive_folder_url} target="_blank" rel="noreferrer">
            Abrir pasta do cliente no Drive
          </a>
        )}
        {project.contract_id && (
          <a className="btn btn-ghost btn-sm" href="/contratos">Ver contrato/financeiro</a>
        )}
        <a className="btn btn-ghost btn-sm" href="/leads">Ver no CRM</a>
      </span>

      <Accordion title="Próximas ações e perguntas ao cliente"
        hint="Gerado do estado real da ficha — o que fazer, o que falta e o que perguntar"
        defaultOpen>
        {actions.length === 0 ? <p>Nenhuma ação pendente. Ficha em dia.</p> : (
          <ul className="rows">
            {actions.map((action, index) => (
              <li key={index} className="row">
                <span className={action.priority === "critica"
                  ? "badge badge-danger"
                  : action.priority === "alta" ? "badge badge-warn" : "badge badge-neutral"}>
                  {displayLabel(action.priority)}
                </span>{" "}
                {action.label} <span className="badge badge-neutral">
                  {action.owner === "cliente" ? "depende do cliente" : "equipe"}
                </span>
              </li>
            ))}
          </ul>
        )}
        <h3>Perguntas pendentes ao cliente</h3>
        {questions.length === 0 ? <p>Nada a perguntar agora.</p> : (
          <>
            <pre className="markdown-preview">{messages.pendencias}</pre>
            <span className="actions">
              <CopyButton text={messages.pendencias} label="Copiar perguntas" />
              {waPendencias && (
                <a className="btn btn-secondary btn-sm" href={waPendencias}
                  target="_blank" rel="noreferrer">Enviar pelo WhatsApp</a>
              )}
            </span>
          </>
        )}
        <div className="form-grid">
          <label className="field">Assinatura das mensagens
            <input value={senderName} onChange={(e) => setSenderName(e.target.value)} />
          </label>
        </div>
        <h3>Mensagens prontas</h3>
        <p><strong>Boas-vindas / onboarding</strong></p>
        <pre className="markdown-preview">{messages.boasVindas}</pre>
        <span className="actions">
          <CopyButton text={messages.boasVindas} />
          {waBoasVindas && (
            <a className="btn btn-ghost btn-sm" href={waBoasVindas}
              target="_blank" rel="noreferrer">WhatsApp</a>
          )}
        </span>
        <p><strong>Como adicionar gerenciador (nunca pedir senha)</strong></p>
        <pre className="markdown-preview">{messages.instrucaoGerenciador}</pre>
        <span className="actions">
          <CopyButton text={messages.instrucaoGerenciador} />
          {waGerenciador && (
            <a className="btn btn-ghost btn-sm" href={waGerenciador}
              target="_blank" rel="noreferrer">WhatsApp</a>
          )}
        </span>
      </Accordion>

      <Accordion title="Ficha do cliente" hint="Status, valores, prazo, pasta Drive e observações">
        <div className="form-grid">
          <label className="field">Nome comercial oficial
            <input value={ficha.officialName}
              onChange={(e) => setFicha({ ...ficha, officialName: e.target.value })} />
          </label>
          <label className="field">Responsável
            <input value={ficha.contactName}
              onChange={(e) => setFicha({ ...ficha, contactName: e.target.value })} />
          </label>
          <label className="field">WhatsApp
            <input value={ficha.whatsapp} inputMode="tel"
              onChange={(e) => setFicha({ ...ficha, whatsapp: e.target.value })} />
          </label>
          <label className="field">E-mail
            <input value={ficha.email} type="email"
              onChange={(e) => setFicha({ ...ficha, email: e.target.value })} />
          </label>
          <label className="field">Cidade
            <input value={ficha.city}
              onChange={(e) => setFicha({ ...ficha, city: e.target.value })} />
          </label>
          <label className="field">UF
            <input value={ficha.state} maxLength={2}
              onChange={(e) => setFicha({ ...ficha, state: e.target.value })} />
          </label>
          <label className="field">Nicho
            <input value={ficha.niche}
              onChange={(e) => setFicha({ ...ficha, niche: e.target.value })} />
          </label>
          <label className="field">Link do Perfil no Google Maps
            <input value={ficha.mapsUrl} type="url"
              onChange={(e) => setFicha({ ...ficha, mapsUrl: e.target.value })} />
          </label>
          <label className="field">Status do projeto
            <select value={ficha.status}
              onChange={(e) => setFicha({ ...ficha, status: e.target.value })}>
              {OTIMIZACAO_PROJECT_STATUSES.map((status) => (
                <option key={status} value={status}>{OTIMIZACAO_STATUS_LABELS[status]}</option>
              ))}
            </select>
          </label>
          <label className="field">Status do pagamento
            <select value={ficha.paymentStatus}
              onChange={(e) => setFicha({ ...ficha, paymentStatus: e.target.value })}>
              {OTIMIZACAO_PAYMENT_STATUSES.map((status) => (
                <option key={status} value={status}>{OTIMIZACAO_PAYMENT_LABELS[status]}</option>
              ))}
            </select>
          </label>
          <label className="field">Valor proposto (R$)
            <input value={ficha.proposedAmount} inputMode="decimal"
              onChange={(e) => setFicha({ ...ficha, proposedAmount: e.target.value })} />
          </label>
          <label className="field">Desconto (R$)
            <input value={ficha.discountAmount} inputMode="decimal"
              onChange={(e) => setFicha({ ...ficha, discountAmount: e.target.value })} />
          </label>
          <label className="field">Valor contratado (R$)
            <input value={ficha.contractedAmount} inputMode="decimal"
              onChange={(e) => setFicha({ ...ficha, contractedAmount: e.target.value })} />
          </label>
          <label className="field">Forma de pagamento
            <input value={ficha.paymentMethod} placeholder="Pix, link Cakto, Infinity Pay…"
              onChange={(e) => setFicha({ ...ficha, paymentMethod: e.target.value })} />
          </label>
          <label className="field">Prazo de entrega
            <input value={ficha.deadline} type="date"
              onChange={(e) => setFicha({ ...ficha, deadline: e.target.value })} />
          </label>
          <label className="field">Próximo contato
            <input value={ficha.nextContact} type="date"
              onChange={(e) => setFicha({ ...ficha, nextContact: e.target.value })} />
          </label>
          <label className="field">Link da pasta do cliente no Drive
            <input value={ficha.driveFolderUrl} type="url"
              placeholder={`Pasta: ${folderName}`}
              onChange={(e) => setFicha({ ...ficha, driveFolderUrl: e.target.value })} />
          </label>
          <label className="field">Link do relatório final
            <input value={ficha.reportUrl} type="url"
              onChange={(e) => setFicha({ ...ficha, reportUrl: e.target.value })} />
          </label>
        </div>
        <label className="field">Observações internas
          <textarea value={ficha.notes}
            onChange={(e) => setFicha({ ...ficha, notes: e.target.value })} />
        </label>
        <h3>Subpastas do cliente no Drive</h3>
        <p>Pasta esperada em 01 - CLIENTES ATIVOS: <strong>{folderName}</strong>.
          Cole o link de cada subpasta; ao concluir, mova para 02 - CLIENTES CONCLUIDOS.</p>
        <div className="form-grid">
          {DRIVE_SUBFOLDERS.map((folder) => (
            <label key={folder.key} className="field">{folder.label}
              <input value={subfolders[folder.key] ?? ""} type="url" placeholder="Link da subpasta"
                onChange={(e) => setSubfolders({ ...subfolders, [folder.key]: e.target.value })} />
            </label>
          ))}
        </div>
        <span className="actions">
          <button type="button" className="btn btn-primary" disabled={busy}
            onClick={() => void run(async () => {
              const invalid = invalidMoney(ficha.proposedAmount,
                ficha.discountAmount, ficha.contractedAmount,
              ) ?? validateOtimizacaoProject({
                companyName: project.company_name,
                contractedAmount: moneyInput(ficha.contractedAmount),
              });
              if (invalid) return { error: invalid };
              return db.updateProject(project, {
                official_name: ficha.officialName || null,
                contact_name: ficha.contactName || null,
                whatsapp: ficha.whatsapp || null,
                email: ficha.email || null,
                city: ficha.city || null,
                state: ficha.state || null,
                niche: ficha.niche || null,
                maps_url: ficha.mapsUrl || null,
                status: ficha.status,
                payment_status: ficha.paymentStatus,
                proposed_amount: moneyInput(ficha.proposedAmount),
                discount_amount: moneyInput(ficha.discountAmount),
                contracted_amount: moneyInput(ficha.contractedAmount),
                payment_method: ficha.paymentMethod || null,
                deadline: ficha.deadline || null,
                next_contact_at: ficha.nextContact
                  ? new Date(`${ficha.nextContact}T12:00:00`).toISOString() : null,
                drive_folder_url: ficha.driveFolderUrl || null,
                drive_subfolders: Object.fromEntries(
                  Object.entries(subfolders).map(([key, url]) => [key, { url: url || null }])),
                report_url: ficha.reportUrl || null,
                notes: ficha.notes || null,
              });
            }, "Ficha gravada. A planilha será atualizada em seguida.")}>
            Salvar ficha
          </button>
        </span>
      </Accordion>

      <Accordion title={`Onboarding do cliente (${completeness.requiredPercent}% do obrigatório)`}
        hint="Formulário completo A–F, adaptado ao estabelecimento; respostas vão para a planilha mestre">
        {completeness.missingRequired.length > 0 && (
          <p className="alert alert-warn" role="status">
            Faltam obrigatórios: {completeness.missingRequired.map((f) => f.label).join("; ")}
          </p>
        )}
        {ONBOARDING_SECTIONS.map((section) => (
          <div key={section.key}>
            <h3>{section.title}</h3>
            <div className="form-grid">
              {section.fields.map((field) => (
                <label key={field.key} className="field">
                  {field.label}{field.required ? " *" : ""}
                  {field.type === "textarea" ? (
                    <textarea value={answers[field.key] ?? ""}
                      placeholder={field.hint}
                      onChange={(e) => setAnswers({ ...answers, [field.key]: e.target.value })} />
                  ) : field.type === "select" ? (
                    <select value={answers[field.key] ?? ""}
                      onChange={(e) => setAnswers({ ...answers, [field.key]: e.target.value })}>
                      <option value="">Selecione</option>
                      {(field.options ?? []).map((option) => (
                        <option key={option} value={option}>{option}</option>
                      ))}
                    </select>
                  ) : (
                    <input value={answers[field.key] ?? ""} placeholder={field.hint}
                      type={field.type === "url" ? "url" : field.type === "email" ? "email" : field.type === "tel" ? "tel" : "text"}
                      onChange={(e) => setAnswers({ ...answers, [field.key]: e.target.value })} />
                  )}
                </label>
              ))}
            </div>
          </div>
        ))}
        <span className="actions">
          <button type="button" className="btn btn-primary" disabled={busy}
            onClick={() => void run(
              () => db.saveOnboarding(project, answers, access.managerConfirmed),
              "Onboarding gravado e ficha atualizada. A planilha será atualizada em seguida.")}>
            Salvar onboarding
          </button>
        </span>
      </Accordion>

      <Accordion title="Acesso ao Perfil Google"
        hint="Somente convite de gerenciador. Senha do cliente nunca é pedida nem guardada">
        <div className="form-grid">
          <label className="field">Perfil verificado?
            <select value={access.profileVerified}
              onChange={(e) => setAccess({ ...access, profileVerified: e.target.value })}>
              <option value="">Não registrado</option>
              <option value="sim">Sim</option>
              <option value="nao">Não</option>
              <option value="nao_sei">Não sei</option>
            </select>
          </label>
          <label className="field">Proprietário atual conhecido?
            <select value={access.ownerKnown}
              onChange={(e) => setAccess({ ...access, ownerKnown: e.target.value })}>
              <option value="">Não registrado</option>
              <option value="sim">Sim</option>
              <option value="nao">Não</option>
              <option value="nao_sei">Não sei</option>
            </select>
          </label>
        </div>
        <div className="check-grid">
          {([
            ["inviteSent", "Convite de gerenciador enviado"],
            ["inviteAccepted", "Convite aceito"],
            ["managerConfirmed", "Conta operacional confirmada como gerenciador"],
            ["duplicated", "Perfil duplicado identificado"],
            ["suspended", "Perfil suspenso"],
          ] as const).map(([key, label]) => (
            <label key={key} className="check-card">
              <input type="checkbox" checked={access[key]}
                onChange={(e) => setAccess({ ...access, [key]: e.target.checked })} />
              <span>{label}</span>
            </label>
          ))}
        </div>
        <label className="field">Pendência atual / observações de propriedade
          <textarea value={access.pendingNote}
            onChange={(e) => setAccess({ ...access, pendingNote: e.target.value })} />
        </label>
        <span className="actions">
          <button type="button" className="btn btn-primary" disabled={busy}
            onClick={() => void run(() => db.saveAccess(project, {
              profile_verified: access.profileVerified || null,
              owner_known: access.ownerKnown || null,
              invite_sent: access.inviteSent,
              invite_accepted: access.inviteAccepted,
              manager_confirmed: access.managerConfirmed,
              duplicated: access.duplicated,
              suspended: access.suspended,
              pending_note: access.pendingNote || null,
              maps_url: project.maps_url,
            }), "Acesso gravado. A planilha será atualizada em seguida.")}>
            Salvar acesso
          </button>
        </span>
      </Accordion>

      <Accordion title={`Auditoria do perfil (nota ${auditScore(criteria)}/100)`}
        hint="Critérios estruturados, prioridades e métricas iniciais">
        <div className="form-grid">
          {AUDIT_CRITERIA.map((criterion) => (
            <label key={criterion.key} className="field">{criterion.label}
              <select value={criteria[criterion.key] ?? ""}
                onChange={(e) => setCriteria({ ...criteria, [criterion.key]: e.target.value })}>
                {Object.entries(AUDIT_ANSWER_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
        {(() => {
          const priorities = auditPriorities(criteria);
          return (
            <p>
              {priorities.critica.length > 0 && <>Críticas: {priorities.critica.join("; ")}. </>}
              {priorities.alta.length > 0 && <>Altas: {priorities.alta.join("; ")}. </>}
              {priorities.media.length > 0 && <>Médias: {priorities.media.join("; ")}.</>}
            </p>
          );
        })()}
        <div className="form-grid">
          <label className="field">Quantidade de fotos
            <input value={auditExtra.fotos} inputMode="numeric"
              onChange={(e) => setAuditExtra({ ...auditExtra, fotos: e.target.value })} />
          </label>
          <label className="field">Nota média
            <input value={auditExtra.nota} inputMode="decimal"
              onChange={(e) => setAuditExtra({ ...auditExtra, nota: e.target.value })} />
          </label>
          <label className="field">Quantidade de avaliações
            <input value={auditExtra.avaliacoes} inputMode="numeric"
              onChange={(e) => setAuditExtra({ ...auditExtra, avaliacoes: e.target.value })} />
          </label>
        </div>
        <label className="field">Prioridades encontradas
          <textarea value={auditExtra.priorities}
            onChange={(e) => setAuditExtra({ ...auditExtra, priorities: e.target.value })} />
        </label>
        <label className="field">Concorrentes analisados
          <textarea value={auditExtra.competitors}
            onChange={(e) => setAuditExtra({ ...auditExtra, competitors: e.target.value })} />
        </label>
        <label className="field">Observações da auditoria
          <textarea value={auditExtra.notes}
            onChange={(e) => setAuditExtra({ ...auditExtra, notes: e.target.value })} />
        </label>
        <span className="actions">
          <button type="button" className="btn btn-primary" disabled={busy}
            onClick={() => void run(async () => {
              if (invalidMoney(auditExtra.fotos, auditExtra.nota, auditExtra.avaliacoes)) {
                return { error: "Confira fotos, nota e avaliações: use só números." };
              }
              return db.saveAudit(project, {
                criteria,
                priorities: auditExtra.priorities,
                competitors: auditExtra.competitors,
                notes: auditExtra.notes,
                metrics: {
                  fotos: moneyInput(auditExtra.fotos),
                  nota: moneyInput(auditExtra.nota),
                  avaliacoes: moneyInput(auditExtra.avaliacoes),
                },
              });
            }, `Auditoria gravada (nota ${auditScore(criteria)}/100). A planilha será atualizada em seguida.`)}>
            Salvar auditoria
          </button>
        </span>
      </Accordion>

      <Accordion title={`Checklist de otimização (${progress.done}/${progress.total})`}
        hint="6 etapas reais; concluir pede evidência ou anotação">
        {OTIMIZACAO_CHECKLIST.map((stage) => (
          <div key={stage.key}>
            <h3>{stage.title}</h3>
            <ul className="rows">
              {stage.tasks.map((task) => {
                const item = checklist.find((i) => i.item_key === task.key);
                if (!item) return null;
                return (
                  <li key={task.key} className="row">
                    <span>{task.label}</span>
                    <span className="actions">
                      <select aria-label={`Status: ${task.label}`} value={item.status}
                        disabled={busy}
                        onChange={(e) => void run(
                          () => db.setChecklistItem(project, item, { status: e.target.value }),
                          "Checklist atualizada. A planilha será atualizada em seguida.")}>
                        {OTIMIZACAO_TASK_STATUSES.map((status) => (
                          <option key={status} value={status}>{OTIMIZACAO_TASK_LABELS[status]}</option>
                        ))}
                      </select>
                      <input aria-label={`Evidência: ${task.label}`} type="url"
                        placeholder="Link de evidência" defaultValue={item.evidence_url ?? ""}
                        onBlur={(e) => {
                          if (e.target.value !== (item.evidence_url ?? "")) {
                            void run(
                              () => db.setChecklistItem(project, item, { evidence_url: e.target.value || null }),
                              "Evidência gravada.");
                          }
                        }} />
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </Accordion>

      <Accordion title="Fotos, vídeos e arquivos do cliente"
        hint="Links do Drive: fotos reais enviadas no WhatsApp entram aqui e na pasta do cliente">
        {files.length === 0 ? <p>Nenhum arquivo registrado ainda.</p> : (
          <ul className="rows">
            {files.map((file) => (
              <li key={file.id} className="row">
                <span><strong>{file.title}</strong> · {displayLabel(file.kind)}
                  {file.note ? ` · ${file.note}` : ""} · {dateBR(file.created_at)}</span>
                <a className="btn btn-ghost btn-sm" href={file.url}
                  target="_blank" rel="noreferrer">Abrir</a>
              </li>
            ))}
          </ul>
        )}
        <div className="form-grid">
          <label className="field">Tipo
            <select value={newFile.kind}
              onChange={(e) => setNewFile({ ...newFile, kind: e.target.value })}>
              <option value="foto">Foto</option>
              <option value="video">Vídeo</option>
              <option value="logo">Logo</option>
              <option value="documento">Documento</option>
              <option value="print_antes">Print antes</option>
              <option value="print_depois">Print depois</option>
              <option value="outro">Outro</option>
            </select>
          </label>
          <label className="field">Subpasta do Drive
            <select value={newFile.folderKey}
              onChange={(e) => setNewFile({ ...newFile, folderKey: e.target.value })}>
              {DRIVE_SUBFOLDERS.map((folder) => (
                <option key={folder.key} value={folder.key}>{folder.label}</option>
              ))}
            </select>
          </label>
          <label className="field">Título
            <input value={newFile.title} placeholder="Ex.: fachada, equipe, produto X"
              onChange={(e) => setNewFile({ ...newFile, title: e.target.value })} />
          </label>
          <label className="field">Link do arquivo no Drive
            <input value={newFile.url} type="url"
              onChange={(e) => setNewFile({ ...newFile, url: e.target.value })} />
          </label>
        </div>
        <span className="actions">
          <button type="button" className="btn btn-primary" disabled={busy}
            onClick={() => {
              if (!newFile.title.trim() || !newFile.url.trim()) {
                onFeedback({ kind: "error", text: "Informe título e link do arquivo." });
                return;
              }
              void run(() => db.addFile(project, newFile), "Arquivo registrado na ficha.");
            }}>
            Registrar arquivo
          </button>
        </span>
      </Accordion>

      <Accordion title="Textos-base e relatório final"
        hint="Montados com os dados da ficha, para você revisar antes de enviar">
        <span className="actions">
          <button type="button" className="btn btn-secondary" disabled={busy}
            onClick={() => {
              const content = buildBaseTexts(clientInfo, answers);
              void run(
                () => db.saveReport(project, "textos_base",
                  `Textos-base — ${project.company_name}`, content),
                "Textos-base gerados e gravados (revisar antes de publicar).");
            }}>
            Gerar textos-base
          </button>
          <button type="button" className="btn btn-secondary" disabled={busy}
            onClick={() => {
              const content = buildFinalReport({
                client: clientInfo, answers, snapshot,
                audit: auditRow ? {
                  score: auditRow.score, criteria: auditRow.criteria,
                  priorities: auditRow.priorities,
                } : null,
                checklist,
                responsibleName: senderName,
                dateLabel: new Date().toLocaleDateString("pt-BR"),
              });
              void run(async () => {
                const saved = await db.saveReport(project, "relatorio_final",
                  `Relatório final — ${project.company_name}`, content);
                if (saved.error) return saved;
                return db.updateProject(project, { status: "entregue" }, "relatorio_entregue");
              }, "Relatório final gerado e projeto marcado como entregue.");
            }}>
            Gerar relatório final e entregar
          </button>
        </span>
        {reports.length === 0 ? <p>Nenhum documento gerado ainda.</p> :
          reports.map((report) => (
            <div key={report.id}>
              <p><strong>{report.title}</strong> · versão {report.version} · {dateBR(report.created_at)}</p>
              <pre className="markdown-preview">{report.content}</pre>
              <span className="actions">
                <CopyButton text={report.content} label="Copiar Markdown" />
                <button type="button" className="btn btn-ghost btn-sm"
                  onClick={() => downloadText(
                    `${project.code}-${report.kind}-v${report.version}.md`, report.content)}>
                  Baixar .md
                </button>
              </span>
            </div>
          ))}
      </Accordion>

      <Accordion title="Pendências e atualizações do cliente"
        hint="O que o cliente pedir fora do onboarding, sem se perder no WhatsApp">
        {pendencias.length === 0 ? <p>Nenhuma pendência registrada.</p> : (
          <ul className="rows">
            {pendencias.map((pendencia) => (
              <li key={pendencia.id} className="row">
                <span>
                  <span className={pendencia.status === "aberta" ? "badge badge-warn" : "badge badge-ok"}>
                    {displayLabel(pendencia.status)}
                  </span>{" "}
                  {pendencia.description} · {displayLabel(pendencia.kind)} · urgência {displayLabel(pendencia.urgency).toLowerCase()}
                </span>
                {pendencia.status === "aberta" && (
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
                    onClick={() => void run(
                      () => db.resolvePendencia(pendencia), "Pendência resolvida.")}>
                    Resolver
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="form-grid">
          <label className="field">Tipo
            <select value={newPendencia.kind}
              onChange={(e) => setNewPendencia({ ...newPendencia, kind: e.target.value })}>
              <option value="dados">Dados</option>
              <option value="horario">Horário</option>
              <option value="servico">Serviço</option>
              <option value="foto">Foto</option>
              <option value="acesso">Acesso</option>
              <option value="duvida">Dúvida</option>
              <option value="outro">Outro</option>
            </select>
          </label>
          <label className="field">Urgência
            <select value={newPendencia.urgency}
              onChange={(e) => setNewPendencia({ ...newPendencia, urgency: e.target.value })}>
              <option value="baixa">Baixa</option>
              <option value="normal">Normal</option>
              <option value="alta">Alta</option>
            </select>
          </label>
          <label className="field">Link de arquivo (se houver)
            <input value={newPendencia.fileUrl} type="url"
              onChange={(e) => setNewPendencia({ ...newPendencia, fileUrl: e.target.value })} />
          </label>
        </div>
        <label className="field">Descrição da solicitação
          <textarea value={newPendencia.description}
            onChange={(e) => setNewPendencia({ ...newPendencia, description: e.target.value })} />
        </label>
        <span className="actions">
          <button type="button" className="btn btn-primary" disabled={busy}
            onClick={() => {
              if (!newPendencia.description.trim()) {
                onFeedback({ kind: "error", text: "Descreva a pendência." });
                return;
              }
              void run(() => db.addPendencia(project, newPendencia), "Pendência registrada.");
            }}>
            Registrar pendência
          </button>
        </span>
      </Accordion>

      <Accordion title={`Otimização mensal recorrente (${MONTHLY_PLAN_LABELS[project.monthly_plan_status] ?? project.monthly_plan_status})`}
        hint="Plano mensal por cliente: tarefas do mês, cobrança e histórico">
        <div className="form-grid">
          <label className="field">Plano mensal
            <select value={monthly.status}
              onChange={(e) => setMonthly({ ...monthly, status: e.target.value })}>
              {MONTHLY_PLAN_STATUSES.map((status) => (
                <option key={status} value={status}>{MONTHLY_PLAN_LABELS[status]}</option>
              ))}
            </select>
          </label>
          <label className="field">Valor mensal (R$)
            <input value={monthly.amount} inputMode="decimal"
              onChange={(e) => setMonthly({ ...monthly, amount: e.target.value })} />
          </label>
          <label className="field">Dia da cobrança (1–28)
            <input value={monthly.day} inputMode="numeric"
              onChange={(e) => setMonthly({ ...monthly, day: e.target.value })} />
          </label>
        </div>
        <label className="field">Observações do plano mensal
          <textarea value={monthly.notes}
            onChange={(e) => setMonthly({ ...monthly, notes: e.target.value })} />
        </label>
        <span className="actions">
          <button type="button" className="btn btn-primary" disabled={busy}
            onClick={() => void run(async () => {
              const invalid = invalidMoney(monthly.amount) ?? validateOtimizacaoProject({
                companyName: project.company_name,
                monthlyAmount: moneyInput(monthly.amount),
                monthlyDay: monthly.day ? Number(monthly.day) : null,
              });
              if (invalid) return { error: invalid };
              const saved = await db.updateProject(project, {
                monthly_plan_status: monthly.status,
                monthly_amount: moneyInput(monthly.amount),
                monthly_day: monthly.day ? Number(monthly.day) : null,
                monthly_started_at: monthly.status === "ativo"
                  ? project.monthly_started_at ?? new Date().toISOString().slice(0, 10)
                  : project.monthly_started_at,
                monthly_notes: monthly.notes || null,
              }, "plano_mensal_atualizado");
              if (saved.error || monthly.status !== "ativo") return saved;
              return db.ensureMonthlyTasks(
                { ...project, monthly_day: monthly.day ? Number(monthly.day) : null }, period);
            }, "Plano mensal gravado e tarefas do mês geradas.")}>
            Salvar plano mensal
          </button>
          <button type="button" className="btn btn-ghost" disabled={busy}
            onClick={() => void run(
              () => db.ensureMonthlyTasks(project, period),
              `Tarefas de ${periodLabel(period)} geradas.`)}>
            Gerar tarefas de {periodLabel(period)}
          </button>
        </span>

        <h3>Tarefas de {periodLabel(period)}</h3>
        {periodTasks.length === 0 ? <p>Nenhuma tarefa deste mês ainda.</p> : (
          <ul className="rows">
            {periodTasks.map((task) => (
              <li key={task.id} className="row">
                <span>{task.label}{task.due_date ? ` · até ${dateBR(task.due_date)}` : ""}</span>
                <select aria-label={`Status mensal: ${task.label}`} value={task.status}
                  disabled={busy}
                  onChange={(e) => void run(
                    () => db.setMonthlyTask(project, task, { status: e.target.value }),
                    "Tarefa mensal atualizada.")}>
                  {OTIMIZACAO_TASK_STATUSES.map((status) => (
                    <option key={status} value={status}>{OTIMIZACAO_TASK_LABELS[status]}</option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
        )}

        <h3>Cobrança mensal</h3>
        <div className="form-grid">
          <label className="field">Período (AAAA-MM)
            <input value={charge.period}
              onChange={(e) => setCharge({ ...charge, period: e.target.value })} />
          </label>
          <label className="field">Valor (R$)
            <input value={charge.amount} inputMode="decimal"
              onChange={(e) => setCharge({ ...charge, amount: e.target.value })} />
          </label>
          <label className="field">Forma de pagamento
            <input value={charge.method} placeholder="Pix, link Cakto, Infinity Pay…"
              onChange={(e) => setCharge({ ...charge, method: e.target.value })} />
          </label>
          <label className="field">Link de pagamento
            <input value={charge.paymentLink} type="url"
              onChange={(e) => setCharge({ ...charge, paymentLink: e.target.value })} />
          </label>
          <label className="field">Status
            <select value={charge.status}
              onChange={(e) => setCharge({ ...charge, status: e.target.value })}>
              <option value="pendente">Pendente</option>
              <option value="pago">Pago</option>
              <option value="vencido">Vencido</option>
              <option value="cancelado">Cancelado</option>
            </select>
          </label>
        </div>
        <span className="actions">
          <button type="button" className="btn btn-secondary" disabled={busy}
            onClick={() => {
              const amount = moneyInput(charge.amount);
              if (amount == null) {
                onFeedback({ kind: "error", text: "Informe o valor da cobrança mensal." });
                return;
              }
              void run(() => db.upsertMonthlyCharge(project, {
                period: charge.period, amount, method: charge.method,
                paymentLink: charge.paymentLink, status: charge.status,
                dueDate: `${charge.period}-${String(Math.min(project.monthly_day ?? 10, 28)).padStart(2, "0")}`,
              }), "Cobrança mensal registrada. A planilha será atualizada em seguida.");
            }}>
            Registrar cobrança do mês
          </button>
        </span>
        {monthlyCharges.length > 0 && (
          <ul className="rows">
            {monthlyCharges.map((item) => (
              <li key={item.id} className="row">
                <span>{periodLabel(item.period)} · {brl(item.amount)}
                  {item.method ? ` · ${item.method}` : ""}
                  {item.paid_at ? ` · pago em ${dateBR(item.paid_at)}` : ""}</span>
                <span className={item.status === "pago" ? "badge badge-ok"
                  : item.status === "vencido" ? "badge badge-danger" : "badge badge-warn"}>
                  {displayLabel(item.status)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {monthlyTasks.length > periodTasks.length && (
          <p>Histórico: {monthlyTasks.filter((t) => t.status === "concluida").length} tarefa(s)
            mensal(is) concluída(s) no total, em {new Set(monthlyTasks.map((t) => t.period)).size} mês(es).</p>
        )}
      </Accordion>

      <Accordion title="Histórico da ficha" hint="Tudo que aconteceu, com data — rastreabilidade">
        {events.length === 0 ? <p>Nenhum evento registrado ainda.</p> : (
          <ul className="rows">
            {events.map((event) => (
              <li key={event.id} className="row">
                <span>{event.event_type.replaceAll("_", " ")}</span>
                <span className="badge badge-neutral">{dateBR(event.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Accordion>
    </section>
  );
}
