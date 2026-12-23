"use client";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { agendaToday, awaitingReturnLeads, buildPartnerRanking, countContactsTodayBySource, DAILY_GOAL_PER_SOURCE_DEFAULT, DAILY_GOAL_SOURCES, dailyGoalProgress, followUpLeads, followUpState, isBlockedLead, isColdNotCalledLead, isReactivationEligible, leadStage, leadsByStage, LEAD_STAGES, MAX_REFUSALS, cityHeatMap, followUpCalendar, stageMoveAction, weeklyReport, type LeadStage } from "@/lib/domain/leads";
import {
  buildLeadListCsv, focusProgress, leadListCsvFilename, nextFocusIndex,
  rankLeadsByScore,
} from "@/lib/domain/lead-list";
import { downloadCsv } from "@/lib/client/downloadCsv";
import { BRAZIL_MAP_VIEWBOX, BRAZIL_OUTLINE_PATH, locateCity, projectBrazil } from "@/lib/domain/brazil-map";
import { useLeads } from "@/lib/data/useLeads";
import { createClient } from "@/lib/supabase/client";
import { createRepositories, type Person } from "@/lib/data/repositories";
import {
  currentPersonId, isPullableLead, isReservationExpired, pullNicheOptions,
  pullNotCalledLeads, reservationRemainingMs,
  PULL_ALL_NICHES, PULL_QUANTITY_MAX, PULL_QUANTITY_PRESETS,
} from "@/lib/data/pullLeads";
import type { LeadAction } from "@/lib/domain/leads";
import { isNfcLead, nfcReviewInfo, whatsappLink } from "@/lib/domain/nfc-search";
import { isOtimizacaoLead } from "@/lib/domain/otimizacao-search";
import type { Lead } from "@/lib/domain/types";
import { buildLeadProfile } from "@/lib/domain/lead-profile";
import { Accordion, Chevron, SOURCE_LABELS, STATUS_LABELS, StatusBadge } from "./shared";
import { LeadProfileCard } from "./LeadProfileCard";
import { MessageLibrary } from "./MessageLibrary";

const dateBR = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("pt-BR") : null;

/** Prazo restante da reserva (até meia-noite) para mostrar na fila/lista. */
function reservationLabel(lead: Lead): string | null {
  if (!lead.assignedTo || lead.attempts > 0 || lead.lastContactAt) return null;
  if (isReservationExpired(lead)) return "reserva vencida (virou o dia sem chamar) — voltou para não chamados";
  const remaining = reservationRemainingMs(lead);
  if (remaining === null) return null;
  const totalMinutes = Math.max(1, Math.round(remaining / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const left = hours > 0 ? `${hours}h${minutes ? ` ${minutes}min` : ""}` : `${minutes}min`;
  return `reserva até meia-noite (restam ${left})`;
}

export function LeadsModule() {
  const router = useRouter();
  const { leads, loading, configured, error, reload, applyLead } = useLeads();
  const [person, setPerson] = useState("Pablo");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("todos");
  const [source, setSource] = useState("todas");
  const [openChoice, setOpenLead] = useState<string | null | undefined>(undefined);
  const [people, setPeople] = useState<Person[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  // Puxar leads não chamados (diferente do Buscar: não cria busca nova).
  const [pullQuantity, setPullQuantity] = useState<number>(10);
  const [pullNiche, setPullNiche] = useState<string>(PULL_ALL_NICHES);
  const [pulling, setPulling] = useState(false);
  const [pulledIds, setPulledIds] = useState<string[]>([]);
  const [myPersonId, setMyPersonId] = useState<string | null>(null);
  type LeadsTab = "agenda" | "fila" | "foco" | "quadro" | "mensagens" | LeadStage | "puxar" | "todos";
  const [focusIds, setFocusIds] = useState<string[]>([]);
  const [focusIndex, setFocusIndex] = useState(0);
  const [dailyGoal, setDailyGoal] = useState(() => {
    if (typeof window === "undefined") return DAILY_GOAL_PER_SOURCE_DEFAULT;
    const saved = Number(window.localStorage.getItem("invertex-meta-diaria-por-fonte"));
    return Number.isInteger(saved) && saved > 0 ? saved : DAILY_GOAL_PER_SOURCE_DEFAULT;
  });
  const [dragLeadId, setDragLeadId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<LeadStage | null>(null);
  const [tabChoice, setTab] = useState<LeadsTab | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [deletingCold, setDeletingCold] = useState(false);
  const [confirmingDeleteCold, setConfirmingDeleteCold] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [confirmingDeleteAll, setConfirmingDeleteAll] = useState(false);
  // Link direto da notificação de follow-up: /leads?lead=<id>&acao=resposta
  // (lido da URL sem efeito; no servidor vem vazio e hidrata no cliente)
  const search = useSyncExternalStore(
    () => () => undefined,
    () => window.location.search,
    () => "",
  );
  const deepParams = new URLSearchParams(search);
  const deepAction = deepParams.get("acao");
  const deepLeadId = deepAction === "resposta" || deepAction === "ficha"
    ? deepParams.get("lead") : null;
  const tab = tabChoice ?? (deepAction === "ficha" ? "todos"
    : deepLeadId ? "followups"
    : deepParams.get("aba") === "hoje" ? "agenda" : "fila");
  const openLead = openChoice === undefined ? deepLeadId : openChoice;

  useEffect(() => {
    let cancelled = false;
    const client = createClient();
    createRepositories(client).listPeople().then((result) => {
      if (!cancelled) setPeople(result.data);
    });
    currentPersonId(client).then(({ personId }) => {
      if (!cancelled) setMyPersonId(personId);
    });
    createRepositories(client).currentRole().then((value) => {
      if (!cancelled) setRole(value);
    });
    // Rede de segurança do cron das 07h: ao abrir Leads, o servidor
    // confere follow-ups vencidos e pergunta "cliente X respondeu?"
    // (deduplicado por dia no servidor; falha não bloqueia a tela).
    void fetch("/api/notifications/event", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "followups" }), keepalive: true,
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!deepLeadId || loading) return;
    document.getElementById(`lead-${deepLeadId}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [deepLeadId, loading]);

  const personName = (id?: string | null) =>
    id ? people.find((person) => person.id === id)?.fullName ?? "outra pessoa" : null;

  async function runAction(lead: Lead, action: LeadAction | "assumir", confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(`${lead.id}:${action}`);
    setFeedback(null);
    try {
      const repos = createRepositories(createClient());
      const result = action === "assumir" ? await repos.claimLead(lead) : await repos.applyLeadAction(lead, action);
      if (result.lead) applyLead(result.lead);
      if (result.error) {
        setFeedback({ kind: "error", text: `${lead.companyName}: ${result.error}` });
      } else if (result.warning) {
        setFeedback({ kind: "error", text: `${lead.companyName}: ${result.warning}` });
      } else {
        const labels: Record<string, string> = {
          assumir: "Lead assumido por você. Ninguém mais chama sem combinar.",
          marcar_enviado: "Envio registrado: lead foi para a aba Aguardando resposta, com follow-up em 2 dias, e a planilha foi sincronizada na hora.",
          respondeu: "Resposta registrada: lead na aba Respondido e planilha sincronizada na hora.",
          interessado: "Interesse registrado: lead na aba Interessado e planilha sincronizada na hora.",
          sem_interesse: "Recusa registrada. Reativação só após 60 dias; na 3ª recusa o lead é bloqueado.",
          nao_quis: "Recusa registrada. Reativação só após 60 dias; na 3ª recusa o lead é bloqueado.",
          nao_respondeu: "Sem resposta registrado no processo de follow-up/recusas: tentativas 1ª/2ª voltam para a sua fila com novo follow-up em 2 dias; na 3ª sem resposta, reativação só após 60 dias (bloqueio na 3ª recusa).",
          reativar: "Lead reativado: voltou frio e puxável. As recusas continuam registradas.",
          nunca_abordar: "Lead em Nunca abordar. Não volta para lote nem reativação.",
        };
        setFeedback({ kind: "ok", text: `${lead.companyName}: ${labels[action]}` });
      }
    } catch (e) {
      setFeedback({ kind: "error", text: `${lead.companyName}: ${e instanceof Error ? e.message : "falha inesperada ao gravar."}` });
    } finally {
      setBusy(null);
    }
  }

  const nicheOptions = useMemo(() => pullNicheOptions(leads, myPersonId), [leads, myPersonId]);
  const pullAvailable = useMemo(
    () => leads.filter((lead) =>
      isPullableLead(lead, myPersonId) &&
      (pullNiche === PULL_ALL_NICHES || lead.niche?.trim() === pullNiche)).length,
    [leads, myPersonId, pullNiche],
  );

  async function runPull() {
    setPulling(true);
    setFeedback(null);
    try {
      const client = createClient();
      const result = await pullNotCalledLeads(client, leads, {
        quantity: pullQuantity, niche: pullNiche,
      });
      result.pulled.forEach(applyLead);
      if (result.pulled.length > 0) {
        setPulledIds(result.pulled.map((lead) => lead.id)); setTab("fila");
        // A pessoa pode ter sido criada no primeiro claim: atualiza nomes/dono.
        const [peopleResult, me] = await Promise.all([
          createRepositories(client).listPeople(), currentPersonId(client),
        ]);
        setPeople(peopleResult.data);
        setMyPersonId(me.personId);
      }
      if (result.error) {
        setFeedback({ kind: "error", text: result.error });
      } else {
        const scope = pullNiche === PULL_ALL_NICHES ? "de todos os nichos (aleatório)" : `de ${pullNiche}`;
        let text = result.pulled.length >= result.requested
          ? `${result.pulled.length} lead(s) ${scope} puxados para a sua fila de prospecção, já assumidos por você.`
          : `Você pediu ${result.requested}, mas só havia ${result.available} lead(s) não chamado(s) ${scope}: puxei ${result.pulled.length} para a sua fila.`;
        if (result.skippedConflicts > 0) {
          text += ` ${result.skippedConflicts} foram pulados porque outra pessoa assumiu no meio.`;
        }
        if (result.warning) text += ` Aviso: ${result.warning}`;
        setFeedback({ kind: result.warning ? "error" : "ok", text });
      }
    } catch (e) {
      setFeedback({ kind: "error", text: e instanceof Error ? e.message : "Falha inesperada ao puxar leads." });
    } finally {
      setPulling(false);
    }
  }

  const myQueue = useMemo(() => {
    const ids = new Set(pulledIds);
    return leads.filter((lead) =>
      (ids.has(lead.id) || (myPersonId && lead.assignedTo === myPersonId)) &&
      !isBlockedLead(lead) && lead.status !== "fechado" && lead.status !== "enviado");
  }, [leads, pulledIds, myPersonId]);

  const contactsBySource = useMemo(
    () => countContactsTodayBySource(leads), [leads]);
  const dailyGoalTotal = dailyGoal * DAILY_GOAL_SOURCES.length;
  const contactsTotalGoal = DAILY_GOAL_SOURCES.reduce(
    (sum, source) => sum + (contactsBySource[source] ?? 0), 0);
  const ranking = useMemo(
    () => buildPartnerRanking(leads, people), [leads, people]);
  const agenda = useMemo(() => agendaToday(leads), [leads]);
  const weekly = useMemo(() => weeklyReport(leads), [leads]);
  const calendar = useMemo(() => followUpCalendar(leads), [leads]);
  const heatMap = useMemo(() => cityHeatMap(leads), [leads]);
  const focusQueue = useMemo(
    () => rankLeadsByScore(myQueue).map((x) => x.lead), [myQueue]);
  const focusLead = focusIds.length > 0
    ? leads.find((lead) => lead.id === focusIds[focusIndex]) ?? null
    : null;
  const startFocus = () => {
    setFocusIds(focusQueue.map((lead) => lead.id));
    setFocusIndex(0);
    setTab("foco");
  };
  const advanceFocus = () => {
    const next = nextFocusIndex(focusIndex, focusIds.length);
    setFocusIndex(next ?? focusIds.length);
  };
  const saveDailyGoal = (value: number) => {
    const goal = Math.max(1, Math.min(200, Math.floor(value) || 1));
    setDailyGoal(goal);
    window.localStorage.setItem("invertex-meta-diaria-por-fonte", String(goal));
    // Cérebro é a planilha: meta grava em settings e entra na fila de
    // sincronização (aba Metas e Listas da CRM), sem apagar nada.
    void (async () => {
      const supabase = createClient();
      if (!supabase) return;
      await supabase.from("settings").upsert(
        { key: "daily_goal", value: { per_source: goal }, is_secret: false },
        { onConflict: "key" });
      await supabase.rpc("enqueue_sheet_sync", {
        p_entity: "settings", p_entity_id: "daily_goal",
        p_destination: "crm",
        p_payload: { per_source: goal, event_type: "daily_goal" },
        p_idempotency_key: `settings:daily_goal:${goal}:${Date.now()}`,
      });
      void fetch("/api/sync/kick", { method: "POST", keepalive: true })
        .catch(() => undefined);
    })();
  };
  const [divergence, setDivergence] = useState<{
    state: "idle" | "loading" | "ok" | "error";
    text: string;
    items: { companyName: string; detail: string }[];
  }>({ state: "idle", text: "", items: [] });
  const checkDivergence = async () => {
    setDivergence({ state: "loading", text: "Conferindo site x planilha…", items: [] });
    try {
      const response = await fetch("/api/sync/check", { method: "POST" });
      const body = await response.json() as {
        ok: boolean; checked?: number; error?: string;
        divergences?: { companyName: string; detail: string }[];
      };
      if (!body.ok) {
        setDivergence({ state: "error",
          text: body.error ?? "Conferência indisponível (ponte da planilha não configurada).",
          items: [] });
        return;
      }
      const items = body.divergences ?? [];
      setDivergence({ state: "ok", items,
        text: items.length === 0
          ? `Sem divergência: ${body.checked ?? 0} lead(s) conferidos, site e planilha batem.`
          : `${items.length} divergência(s) em ${body.checked ?? 0} lead(s) conferidos.` });
    } catch {
      setDivergence({ state: "error", text: "Falha ao conferir site x planilha.", items: [] });
    }
  };
  const moveLeadToStage = async (lead: Lead, to: LeadStage) => {
    if (to === "fechou_contrato") {
      router.push(`/contratos?lead=${lead.id}`);
      return;
    }
    const action = stageMoveAction(leadStage(lead), to);
    if (!action) {
      setFeedback({
        kind: "error",
        text: to === "followups"
          ? "Follow-ups é etapa do prazo: o lead entra sozinho após 2 dias sem retorno."
          : `${lead.companyName} já está nessa etapa ou o movimento não é válido.`,
      });
      return;
    }
    await runAction(lead, action,
      action === "marcar_enviado"
        ? `Registrar que você já chamou ${lead.companyName}? O envio é manual; aqui só registra.`
        : undefined);
  };

  const statusCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const lead of leads) counts.set(lead.status, (counts.get(lead.status) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [leads]);

  const sourceCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const lead of leads) counts.set(lead.source, (counts.get(lead.source) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [leads]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return leads.filter((lead) => {
      if (status !== "todos" && lead.status !== status) return false;
      if (source !== "todas" && lead.source !== source) return false;
      if (!q) return true;
      return [lead.companyName, lead.niche, lead.city, lead.state, lead.phone, lead.email]
        .some((value) => value?.toLowerCase().includes(q));
    });
  }, [leads, query, status, source]);

  const notCalled = leads.filter((l) => l.status === "frio" && l.attempts === 0).length;
  const sent = leads.filter((l) => l.attempts > 0 || l.status === "enviado").length;
  const awaiting = useMemo(() => awaitingReturnLeads(leads), [leads]);
  const followUps = useMemo(() => followUpLeads(leads, new Date().toISOString()), [leads]);
  const stageLeads = useMemo(() => ({
    frios: leadsByStage(leads, "frios"),
    aguardando_resposta: awaiting,
    respondido: leadsByStage(leads, "respondido"),
    interessado: leadsByStage(leads, "interessado"),
    fechou_contrato: leadsByStage(leads, "fechou_contrato"),
    followups: followUps,
  }), [leads, awaiting, followUps]);
  const coldCount = leads.filter(isColdNotCalledLead).length;

  async function runDeleteCold() {
    setDeletingCold(true); setFeedback(null);
    try {
      const result = await createRepositories(createClient()).deleteColdLeads();
      if (result.error) {
        setFeedback({ kind: "error", text: `Não apagou: ${result.error}` });
      } else {
        setConfirmingDeleteCold(false);
        setFeedback({ kind: "ok", text: `${result.deleted} lead(s) frio(s) apagado(s) do sistema; remoção da planilha enfileirada. Chamados/enviados mantidos.` });
        reload();
      }
    } finally { setDeletingCold(false); }
  }

  async function runDeleteAll() {
    setDeletingAll(true); setFeedback(null);
    try {
      const result = await createRepositories(createClient()).deleteAllLeads();
      if (result.error) setFeedback({ kind: "error", text: `Não limpou: ${result.error}` });
      else {
        setConfirmingDeleteAll(false);
        setFeedback({ kind: "ok", text: `${result.deleted} lead(s) apagado(s). Sistema e planilha zerados de leads.` });
        reload();
      }
    } finally { setDeletingAll(false); }
  }

  const filtersActive = query.trim() !== "" || status !== "todos" || source !== "todas";
  const clearFilters = () => { setQuery(""); setStatus("todos"); setSource("todas"); };

  // Lista limpa: resumo sempre visível; contato, fatos e ações só ao abrir.
  const renderLeadItem = (lead: Lead) => {
    const nfc = isNfcLead(lead);
    const otimizacao = isOtimizacaoLead(lead);
    const nfcInfo = nfcReviewInfo(lead);
    const reservation = reservationLabel(lead);
    const owner = personName(lead.assignedTo);
    const profile = buildLeadProfile(lead);
    // Fatos operacionais do pipeline; dor/presença/nota vivem na ficha.
    const facts: [string, string][] = [
      ["Tentativas", String(lead.attempts)],
      ["Recusas", `${lead.refusalCount ?? 0}/${MAX_REFUSALS}`],
      ...(dateBR(lead.nextContactAt) ? [["Próximo contato", dateBR(lead.nextContactAt)!] as [string, string]] : []),
      ...(owner ? [["Assumido por", owner] as [string, string]] : []),
      ...(reservation ? [["Reserva", reservation] as [string, string]] : []),
    ];
    return (
      <li key={lead.id} id={`lead-${lead.id}`}>
        <div className={`lead-item${openLead === lead.id ? " is-open" : ""}`}>
          <button type="button" className="lead-summary" aria-expanded={openLead === lead.id}
            onClick={() => setOpenLead(openLead === lead.id ? null : lead.id)}>
            <span className="lead-summary-main">
              <span className="lead-name">{lead.companyName}</span>
              <span className="lead-meta">
                {lead.website ? "Tem site" : "Sem site"} · {otimizacao ? "Otimização Buscar" : nfc ? "NFC Buscar" : SOURCE_LABELS[lead.source] ?? lead.source}
                {nfcInfo.reviews != null ? ` · ${nfcInfo.reviews} avaliações` : ""}
                {lead.phone ? ` · ${lead.phone}` : ""}
                {" · "}{dateBR(lead.lastActivityAt) ? `ativo em ${dateBR(lead.lastActivityAt)}` : "sem data de atividade"}
              </span>
            </span>
            <span className="lead-badges">
              <span className={`badge ${profile.blocked ? "badge-danger" : profile.score >= 70 ? "badge-ok" : profile.score >= 45 ? "" : "badge-neutral"}`}
                title={profile.scoreLabel}>Nota {profile.score}</span>
              {otimizacao && <span className="badge">Otimização</span>}
              {nfc && <span className="badge">NFC</span>}
              <StatusBadge status={lead.status} />
              {lead.status === "enviado" && (() => {
                const state = followUpState(lead, new Date().toISOString());
                const label = state === "vencido" ? `Follow-up vencido (${dateBR(lead.nextContactAt)})`
                  : state === "hoje" ? "Follow-up hoje"
                  : state === "proximo" ? `Follow-up em ${dateBR(lead.nextContactAt)}`
                  : "Follow-up em 2 dias";
                return <span className={`badge${state === "vencido" ? " badge-danger" : state === "hoje" ? " badge-warn" : ""}`}>{label}</span>;
              })()}
              {reservation && <span className="badge badge-warn">Reservado</span>}
            </span>
            <Chevron />
          </button>
          {openLead === lead.id && (
          <div className="lead-detail">
            <LeadProfileCard lead={lead} senderName={person} />
            <dl className="lead-facts lead-facts-operational">
              {facts.map(([label, value]) => (
                <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
              ))}
            </dl>

            {(lead.phone || lead.email || lead.instagramUrl || lead.website) && (
              <div className="action-group">
                <p className="action-group-label">Contato (envio manual)</p>
                <span className="actions">
                  {lead.phone && (
                    <a className="btn btn-ghost" href={whatsappLink(lead.phone) ?? `tel:${lead.phone}`}
                      target="_blank" rel="noreferrer">WhatsApp {lead.phone}</a>
                  )}
                  {lead.email && <a className="btn btn-ghost" href={`mailto:${lead.email}`}>{lead.email}</a>}
                  {lead.instagramUrl && (
                    <a className="btn btn-ghost" href={lead.instagramUrl} target="_blank" rel="noreferrer">Instagram</a>
                  )}
                  {lead.website && (
                    <a className="btn btn-ghost" href={lead.website} target="_blank" rel="noreferrer">Site</a>
                  )}
                </span>
              </div>
            )}

            <div className="action-group">
                <p className="action-group-label">Pipeline</p>
                <span className="actions">
                  {!lead.assignedTo && !isBlockedLead(lead) && (
                    <button type="button" className="btn btn-secondary" disabled={busy !== null}
                      onClick={() => runAction(lead, "assumir")}>
                      {busy === `${lead.id}:assumir` ? "Assumindo…" : "Assumir lead"}
                    </button>
                  )}
                  {!isBlockedLead(lead) && !["aguardando_aprovacao", "fechado", "sem_interesse"].includes(lead.status) && (
                    <button type="button" className="btn btn-primary" disabled={busy !== null}
                      onClick={() => runAction(lead, "marcar_enviado")}>
                      {busy === `${lead.id}:marcar_enviado` ? "Registrando…" : "Marcar enviado"}
                    </button>
                  )}
                  {!isBlockedLead(lead) && (
                    <>
                      <button type="button" className="btn btn-ghost" disabled={busy !== null}
                        onClick={() => runAction(lead, "respondeu")}>Respondeu</button>
                      {lead.status === "enviado" && (
                        <button type="button" className="btn btn-ghost" disabled={busy !== null}
                          onClick={() => runAction(lead, "nao_respondeu")}>
                          {busy === `${lead.id}:nao_respondeu` ? "Registrando…" : "Não respondeu"}
                        </button>
                      )}
                      <button type="button" className="btn btn-ghost" disabled={busy !== null}
                        onClick={() => runAction(lead, "interessado")}>Interessado</button>
                      {lead.status !== "fechado" ? (
                        <a className="btn btn-primary" href={`/contratos?lead=${lead.id}`}>
                          Fechou contrato
                        </a>
                      ) : (
                        <a className="btn btn-secondary" href={`/contratos?lead=${lead.id}`}>
                          Ver contrato
                        </a>
                      )}
                    </>
                  )}
                  {!isBlockedLead(lead) && isReactivationEligible(lead, new Date().toISOString()) && (
                    <button type="button" className="btn btn-secondary" disabled={busy !== null}
                      onClick={() => runAction(lead, "reativar")}>
                      {busy === `${lead.id}:reativar` ? "Reativando…" : "Reativar (60 dias)"}
                    </button>
                  )}
                </span>
            </div>

            {!isBlockedLead(lead) && (
              <div className="action-group">
                <p className="action-group-label">Encerrar abordagem</p>
                <span className="actions">
                  <button type="button" className="btn btn-ghost btn-danger" disabled={busy !== null}
                    onClick={() => runAction(lead, "nao_quis",
                      (lead.refusalCount ?? 0) + 1 >= MAX_REFUSALS
                        ? `É a ${MAX_REFUSALS}ª recusa de ${lead.companyName}: ele vai para bloqueados, some do Puxar leads e nunca mais aparece em busca. Confirmar?`
                        : `Registrar que ${lead.companyName} não quis? É a recusa ${(lead.refusalCount ?? 0) + 1}/${MAX_REFUSALS}: reativação só após 60 dias.`)}
                  >Não quis ({lead.refusalCount ?? 0}/{MAX_REFUSALS})</button>
                  <button type="button" className="btn btn-ghost btn-danger" disabled={busy !== null}
                    onClick={() => runAction(lead, "nunca_abordar",
                      `Colocar ${lead.companyName} em Nunca abordar? Ele nunca volta para lote nem reativação.`)}>Nunca abordar</button>
                </span>
              </div>
            )}
          </div>
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Pipeline e Controle de Envio</p>
        <h1>Leads e CRM</h1>
        <p className="lead">Trava para não chamarem o mesmo cliente, envio sempre manual e follow-up em 2 dias.</p>
      </header>

      {deepLeadId && (() => {
        const deepLead = leads.find((lead) => lead.id === deepLeadId);
        if (!deepLead || deepLead.status !== "enviado") return null;
        return (
          <section className="card" aria-label="Follow-up: o cliente respondeu?">
            <div className="card-head">
              <h2>{deepLead.companyName} respondeu?</h2>
              <span className="badge badge-warn">Follow-up vencido</span>
            </div>
            <p className="note">Marque o que aconteceu. “Não respondeu” volta o lead para a sua fila para tentar de novo; na 3ª tentativa sem resposta entra no processo de recusas.</p>
            <span className="actions">
              <button type="button" className="btn btn-primary" disabled={busy !== null}
                onClick={() => runAction(deepLead, "respondeu")}>Respondeu</button>
              <button type="button" className="btn btn-secondary" disabled={busy !== null}
                onClick={() => runAction(deepLead, "nao_respondeu")}>Não respondeu</button>
              <button type="button" className="btn btn-ghost" disabled={busy !== null}
                onClick={() => runAction(deepLead, "interessado")}>Interessado</button>
              <button type="button" className="btn btn-ghost btn-danger" disabled={busy !== null}
                onClick={() => runAction(deepLead, "nao_quis",
                  `Registrar que ${deepLead.companyName} não quis? É a recusa ${(deepLead.refusalCount ?? 0) + 1}/${MAX_REFUSALS}: reativação só após 60 dias.`)}
              >Não quis</button>
            </span>
          </section>
        );
      })()}

      {feedback && (
        <p className={feedback.kind === "ok" ? "alert alert-ok" : "alert alert-error"} role="status">{feedback.text}</p>
      )}

      {loading && <p className="loading-note" role="status">Carregando leads reais…</p>}

      {!loading && !configured && (
        <section className="empty-state">
          <div className="empty-line" aria-hidden="true" />
          <h2>Sistema não conectado neste ambiente</h2>
          <p>Nenhum lead é exibido sem a conexão real. Configure as variáveis NEXT_PUBLIC_SUPABASE_* e recarregue.</p>
        </section>
      )}

      {!loading && configured && error && (
        <section className="empty-state" role="alert">
          <div className="empty-line" aria-hidden="true" />
          <h2>Não foi possível ler os leads</h2>
          <p>{error}</p>
          <button type="button" className="btn btn-secondary" onClick={reload}>Tentar de novo</button>
        </section>
      )}

      {!loading && configured && !error && (
        <>
          {tab !== "foco" && (<section className="grid stats-grid" aria-label="Contagens de leads">
            <article className="card metric-card"><p className="metric-label">Total</p><p className="metric-value">{leads.length}</p><p className="metric-hint">leads no CRM</p></article>
            <article className="card metric-card"><p className="metric-label">Não chamados (frios)</p><p className="metric-value">{notCalled}</p><p className="metric-hint">prontos para puxar</p></article>
            <article className="card metric-card"><p className="metric-label">Enviados</p><p className="metric-value">{sent}</p><p className="metric-hint">já prospectados</p></article>
            <article className="card metric-card"><p className="metric-label">Mostrando no filtro</p><p className="metric-value">{filtered.length}</p><p className="metric-hint">na lista abaixo</p></article>
          </section>)}

          {tab !== "foco" && (
          <section className="card daily-goal" aria-label="Meta diária de contatos por fonte">
            <div className="card-head">
              <h2>Meta de hoje</h2>
              <span className="badge">
                Total {contactsTotalGoal} de {dailyGoalTotal} contatos
              </span>
            </div>
            <div className="daily-goal-bar" role="progressbar"
              aria-valuenow={dailyGoalProgress(contactsTotalGoal, dailyGoalTotal)}
              aria-valuemin={0} aria-valuemax={100}
              aria-label={`Progresso total da meta diária: ${contactsTotalGoal} de ${dailyGoalTotal}`}>
              <span style={{ width: `${dailyGoalProgress(contactsTotalGoal, dailyGoalTotal)}%` }} />
            </div>
            <ul className="daily-goal-sources">
              {DAILY_GOAL_SOURCES.map((source) => {
                const done = contactsBySource[source] ?? 0;
                return (
                  <li key={source}>
                    <span className="daily-goal-source-head">
                      <strong>{SOURCE_LABELS[source] ?? source}</strong>
                      <span>{done}/{dailyGoal}</span>
                    </span>
                    <span className="daily-goal-bar daily-goal-bar-sm" role="progressbar"
                      aria-valuenow={dailyGoalProgress(done, dailyGoal)}
                      aria-valuemin={0} aria-valuemax={100}
                      aria-label={`Meta ${SOURCE_LABELS[source] ?? source}: ${done} de ${dailyGoal}`}>
                      <span style={{ width: `${dailyGoalProgress(done, dailyGoal)}%` }} />
                    </span>
                  </li>
                );
              })}
            </ul>
            <label className="field daily-goal-field">Meta por fonte/rede social
              <input type="number" min={1} max={200} value={dailyGoal}
                onChange={(e) => saveDailyGoal(e.target.valueAsNumber)} />
            </label>
            <p className="note">
              {contactsTotalGoal >= dailyGoalTotal
                ? "Meta total batida hoje."
                : `Faltam ${dailyGoalTotal - contactsTotalGoal} contato(s) no total de hoje.`}
            </p>
          </section>)}

          {tab !== "foco" && (
          <section className="card" aria-label="Ranking Pablo x Matheus">
            <div className="card-head">
              <h2>Ranking Pablo x Matheus</h2>
              <span className="badge badge-neutral">contatos · respostas · vendas</span>
            </div>
            <ul className="rows">
              {ranking.map((entry, index) => (
                <li key={entry.name} className="row">
                  <span>
                    <strong>{index + 1}º {entry.name}</strong>
                    <small>
                      {" "}· {entry.contacts} contato(s) · {entry.replies} resposta(s)
                      {" "}· {entry.sales} venda(s)
                    </small>
                  </span>
                  <span className="badge">
                    {entry.contacts > 0
                      ? `${Math.round((entry.replies / entry.contacts) * 100)}% responde`
                      : "sem contato registrado"}
                  </span>
                </li>
              ))}
            </ul>
          </section>)}

          {tab !== "foco" && role === "admin_master" && coldCount > 0 && (
            <section className="card" aria-label="Apagar leads frios">
              <div className="card-head"><h2>Limpeza de frios</h2><span className="badge">{coldCount} não chamado(s)</span></div>
              <p className="note">Apaga em massa só os frios nunca chamados, do sistema e da planilha. Chamados/enviados ficam.</p>
              {!confirmingDeleteCold ? (
                <button type="button" className="btn btn-ghost btn-danger" disabled={deletingCold || busy !== null}
                  onClick={() => setConfirmingDeleteCold(true)}>
                  {`Apagar ${coldCount} lead(s) frio(s) não chamado(s)`}
                </button>
              ) : (
                <>
                  <p className="alert alert-warn" role="alert">
                    {`Apagar ${coldCount} lead(s) frio(s) não chamado(s) do sistema e da planilha? ` +
                      `Os ${sent} já chamado(s)/enviado(s) ficam. Essa exclusão não tem volta.`}
                  </p>
                  <span className="actions">
                    <button type="button" className="btn btn-ghost btn-danger" disabled={deletingCold || busy !== null}
                      onClick={runDeleteCold}>
                      {deletingCold ? "Apagando…" : `Confirmar exclusão de ${coldCount} lead(s)`}
                    </button>
                    <button type="button" className="btn btn-ghost" disabled={deletingCold}
                      onClick={() => setConfirmingDeleteCold(false)}>
                      Cancelar
                    </button>
                  </span>
                </>
              )}
            </section>
          )}

          {tab !== "foco" && role === "admin_master" && leads.length > 0 && (
            <section className="card" aria-label="Limpar todos os leads">
              <div className="card-head"><h2>Limpar todos os leads</h2><span className="badge">{leads.length} lead(s) no total</span></div>
              <p className="note">Apaga todos os leads do sistema e da planilha, inclusive enviados. Só ADM Master.</p>
              {!confirmingDeleteAll ? (
                <button type="button" className="btn btn-ghost btn-danger" disabled={deletingAll || busy !== null}
                  onClick={() => setConfirmingDeleteAll(true)}>
                  {`Limpar todos os ${leads.length} lead(s)`}
                </button>
              ) : (
                <>
                  <p className="alert alert-warn" role="alert">
                    {`Apagar TODOS os ${leads.length} lead(s), inclusive enviados, do sistema e da planilha? Fica 100% limpo, sem informação de nenhum cliente. Essa exclusão não tem volta.`}
                  </p>
                  <span className="actions">
                    <button type="button" className="btn btn-ghost btn-danger" disabled={deletingAll || busy !== null} onClick={runDeleteAll}>
                      {deletingAll ? "Apagando…" : `Confirmar limpeza total de ${leads.length} lead(s)`}
                    </button>
                    <button type="button" className="btn btn-ghost" disabled={deletingAll} onClick={() => setConfirmingDeleteAll(false)}>Cancelar</button>
                  </span>
                </>
              )}
            </section>
          )}

          <div className="tabs" role="tablist" aria-label="Leads">
            {([
              ["agenda", "Hoje", agenda.overdue.length + agenda.dueToday.length],
              ["fila", "Minha fila", myQueue.length],
              ["foco", "Modo foco", myQueue.length],
              ["quadro", "Quadro", leads.length],
              ["frios", "Frios", stageLeads.frios.length],
              ["aguardando_resposta", "Aguardando resposta", stageLeads.aguardando_resposta.length],
              ["respondido", "Respondido", stageLeads.respondido.length],
              ["interessado", "Interessado", stageLeads.interessado.length],
              ["fechou_contrato", "Fechou contrato", stageLeads.fechou_contrato.length],
              ["followups", "Follow-ups", stageLeads.followups.length],
              ["mensagens", "Mensagens", 0],
              ["puxar", "Puxar leads", pullAvailable],
              ["todos", "Todos", leads.length],
            ] as [LeadsTab, string, number][]).map(([id, label, count]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id}
                className={`tab${tab === id ? " active" : ""}`} onClick={() => setTab(id)}>
                {label} <span className="tab-count">{count}</span></button>
            ))}
          </div>

          {tab === "agenda" && (
            <section className="card" aria-label="Hoje">
              <div className="card-head">
                <h2>Hoje</h2>
                <span className="badge">
                  Meta {contactsTotalGoal}/{dailyGoalTotal} contatos
                </span>
              </div>
              <div className="daily-goal-bar" role="progressbar"
                aria-valuenow={dailyGoalProgress(contactsTotalGoal, dailyGoalTotal)}
                aria-valuemin={0} aria-valuemax={100}
                aria-label={`Meta do dia: ${contactsTotalGoal} de ${dailyGoalTotal}`}>
                <span style={{ width: `${dailyGoalProgress(contactsTotalGoal, dailyGoalTotal)}%` }} />
              </div>
              <ul className="daily-goal-sources">
                {DAILY_GOAL_SOURCES.map((source) => {
                  const done = contactsBySource[source] ?? 0;
                  return (
                    <li key={source}>
                      <span className="daily-goal-source-head">
                        <strong>{SOURCE_LABELS[source] ?? source}</strong>
                        <span>{done}/{dailyGoal}</span>
                      </span>
                      <span className="daily-goal-bar daily-goal-bar-sm">
                        <span style={{ width: `${dailyGoalProgress(done, dailyGoal)}%` }} />
                      </span>
                    </li>
                  );
                })}
              </ul>
              <h3>Follow-ups vencidos ({agenda.overdue.length})</h3>
              {agenda.overdue.length > 0
                ? <ul className="lead-list">{agenda.overdue.map(renderLeadItem)}</ul>
                : <p className="note">Nenhum follow-up vencido.</p>}
              <h3>Follow-ups de hoje ({agenda.dueToday.length})</h3>
              {agenda.dueToday.length > 0
                ? <ul className="lead-list">{agenda.dueToday.map(renderLeadItem)}</ul>
                : <p className="note">Nenhum follow-up vence hoje.</p>}
              <h3>Aguardando retorno ({agenda.awaiting.length})</h3>
              {agenda.awaiting.length > 0
                ? <ul className="lead-list">{agenda.awaiting.map(renderLeadItem)}</ul>
                : <p className="note">Ninguém aguardando retorno.</p>}
              <h3>Calendário de follow-ups</h3>
              {calendar.length === 0
                ? <p className="note">Nenhum follow-up agendado nos próximos 14 dias.</p>
                : calendar.map((day) => (
                  <div key={day.date}>
                    <p className="note">
                      <strong>{day.label}</strong> · {day.leads.length} follow-up(s)
                    </p>
                    <ul className="lead-list">{day.leads.map(renderLeadItem)}</ul>
                  </div>
                ))}
              <h3>Mapa de calor por cidade</h3>
              {heatMap.length === 0
                ? <p className="note">Sem cidade registrada nos leads ainda.</p>
                : (
                  <>
                  <svg className="heat-map-svg" viewBox={BRAZIL_MAP_VIEWBOX}
                    role="img" aria-label="Mapa de calor do Brasil por cidade e estado">
                    <path d={BRAZIL_OUTLINE_PATH} className="heat-map-country" />
                    {heatMap.map((entry) => {
                      const place = locateCity(entry.city, entry.state);
                      if (!place) return null;
                      const point = projectBrazil(place.lat, place.lng);
                      return (
                        <circle key={`${entry.city}/${entry.state}`}
                          cx={point.x} cy={point.y}
                          r={4 + entry.heat / 9}
                          fill={`rgba(255,${Math.max(40, 170 - entry.heat)},40,0.72)`}
                          stroke="#b91c1c" strokeWidth="1">
                          <title>
                            {entry.city}/{entry.state}: {entry.total} lead(s),{" "}
                            {entry.replies} resposta(s), {entry.sales} venda(s)
                          </title>
                        </circle>
                      );
                    })}
                  </svg>
                  <p className="note">
                    Ponto maior e mais vermelho = mais leads, respostas e vendas
                    na cidade. Cidade fora da tabela de coordenadas aparece na
                    lista abaixo, sem ponto inventado.
                  </p>
                  <ul className="heat-map">
                    {heatMap.slice(0, 24).map((entry) => (
                      <li key={`${entry.city}/${entry.state}`}
                        style={{ background: `rgba(0,87,255,${0.08 + entry.heat / 160})` }}>
                        <strong>{entry.city}{entry.state ? `/${entry.state}` : ""}</strong>
                        <small>
                          {entry.total} lead(s) · {entry.replies} resposta(s) ·{" "}
                          {entry.sales} venda(s)
                        </small>
                        <span className="badge">{entry.heat}%</span>
                      </li>
                    ))}
                  </ul>
                  </>
                )}
              <h3>Relatório da semana</h3>
              <p className="note">
                {weekly.newLeads} lead(s) novo(s) · {weekly.contacts} contato(s) ·{" "}
                {weekly.replies} resposta(s) · {weekly.interested} interessado(s) ·{" "}
                {weekly.sales} venda(s) nos últimos 7 dias.
              </p>
              <h3>Funil de conversão por fonte</h3>
              <ul className="rows">
                {weekly.funnel.map((entry) => (
                  <li key={entry.source} className="row">
                    <span>
                      <strong>{SOURCE_LABELS[entry.source] ?? entry.source}</strong>
                      <small>
                        {" "}· {entry.total} lead(s) → {entry.contacted} chamado(s) →{" "}
                        {entry.replied} respondeu → {entry.interested} interessado →{" "}
                        {entry.sales} venda(s)
                      </small>
                    </span>
                    <span className="badge">
                      {entry.replyRate}% responde · {entry.saleRate}% fecha
                    </span>
                  </li>
                ))}
              </ul>
              <h3>Conferência site x planilha</h3>
              <p className="note">
                {divergence.text ||
                  "Compara existência, aba, status, nota e decisor com a planilha CRM."}
              </p>
              {divergence.items.length > 0 && (
                <ul className="rows">
                  {divergence.items.slice(0, 30).map((item, index) => (
                    <li key={index} className="row">
                      <span><strong>{item.companyName}</strong>
                        <small> · {item.detail}</small></span>
                    </li>
                  ))}
                </ul>
              )}
              <span className="actions">
                <button type="button" className="btn btn-secondary"
                  disabled={divergence.state === "loading"}
                  onClick={() => void checkDivergence()}>
                  {divergence.state === "loading" ? "Conferindo…" : "Conferir agora"}
                </button>
                <button type="button" className="btn btn-primary"
                  disabled={myQueue.length === 0} onClick={startFocus}>
                  Começar modo foco ({myQueue.length} na fila)
                </button>
              </span>
            </section>
          )}

          {tab === "mensagens" && (
            <MessageLibrary leads={leads} senderName={person} />
          )}

          {tab === "foco" && (
            focusIds.length === 0 || focusIndex >= focusIds.length ? (
              <section className="empty-state focus-empty">
                <div className="empty-line" aria-hidden="true" />
                <h2>{focusIds.length > 0 ? "Fila do foco concluída" : "Modo foco"}</h2>
                <p>
                  {focusIds.length > 0
                    ? `Você passou pelos ${focusIds.length} lead(s) da fila. Meta de hoje: ${contactsTotalGoal} de ${dailyGoalTotal} contatos.`
                    : myQueue.length > 0
                      ? "Um lead por vez, ficha e mensagem pronta, sem distração."
                      : "Sua fila está vazia. Puxe leads para começar o foco."}
                </p>
                <span className="actions">
                  {myQueue.length > 0 && (
                    <button type="button" className="btn btn-primary" onClick={startFocus}>
                      {focusIds.length > 0 ? "Recomeçar foco" : "Começar foco"}
                    </button>
                  )}
                  <button type="button" className="btn btn-ghost"
                    onClick={() => setTab(myQueue.length > 0 ? "fila" : "puxar")}>
                    {myQueue.length > 0 ? "Voltar para a fila" : "Puxar leads"}
                  </button>
                </span>
              </section>
            ) : focusLead ? (
              <section className="card focus-card" aria-label="Modo foco">
                <div className="focus-head">
                  <span className="badge">
                    Lead {focusIndex + 1} de {focusIds.length}
                  </span>
                  <span className="badge badge-neutral">
                    Meta hoje: {contactsTotalGoal}/{dailyGoalTotal}
                  </span>
                  <label className="field focus-person">Quem está chamando
                    <select value={person} onChange={(e) => setPerson(e.target.value)}>
                      <option>Pablo</option><option>Matheus</option>
                    </select>
                  </label>
                </div>
                <div className="daily-goal-bar" role="progressbar"
                  aria-valuenow={focusProgress(focusIndex, focusIds.length)}
                  aria-valuemin={0} aria-valuemax={100}
                  aria-label={`Progresso do foco: lead ${focusIndex + 1} de ${focusIds.length}`}>
                  <span style={{ width: `${focusProgress(focusIndex, focusIds.length)}%` }} />
                </div>
                <LeadProfileCard lead={focusLead} senderName={person} />
                <div className="focus-actions">
                  <span className="actions">
                    <button type="button" className="btn btn-primary" disabled={busy !== null}
                      onClick={async () => {
                        await runAction(focusLead, "marcar_enviado");
                        advanceFocus();
                      }}>
                      Marcar enviado e próximo
                    </button>
                    <button type="button" className="btn btn-ghost" disabled={busy !== null}
                      onClick={async () => {
                        await runAction(focusLead, "respondeu");
                        advanceFocus();
                      }}>Respondeu</button>
                    <button type="button" className="btn btn-ghost" disabled={busy !== null}
                      onClick={async () => {
                        await runAction(focusLead, "interessado");
                        advanceFocus();
                      }}>Interessado</button>
                    <button type="button" className="btn btn-ghost btn-danger" disabled={busy !== null}
                      onClick={async () => {
                        await runAction(focusLead, "nao_quis",
                          `Registrar que ${focusLead.companyName} não quis?`);
                        advanceFocus();
                      }}>Não quis</button>
                  </span>
                  <button type="button" className="btn btn-secondary focus-next"
                    disabled={busy !== null} onClick={advanceFocus}>
                    {focusIndex + 1 >= focusIds.length ? "Finalizar foco" : "Próximo lead"}
                  </button>
                  <button type="button" className="btn btn-ghost"
                    onClick={() => setTab("fila")}>Sair do foco</button>
                </div>
              </section>
            ) : null
          )}

          {tab === "quadro" && (
            <section className="kanban" aria-label="Quadro por etapa">
              <p className="note">
                Arraste o card para outra coluna ou use “Mover para”.
                Fechou contrato abre a geração do contrato.
              </p>
              <div className="kanban-board">
                {LEAD_STAGES.map((stage) => (
                  <div key={stage.id}
                    className={`kanban-column${dragOverStage === stage.id ? " is-over" : ""}`}
                    onDragOver={(e) => { e.preventDefault(); setDragOverStage(stage.id); }}
                    onDragLeave={() => setDragOverStage(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverStage(null);
                      const lead = leads.find((l) => l.id === dragLeadId);
                      setDragLeadId(null);
                      if (lead) void moveLeadToStage(lead, stage.id);
                    }}>
                    <h3>{stage.label}
                      <span className="tab-count">{stageLeads[stage.id].length}</span>
                    </h3>
                    <ul className="kanban-cards">
                      {rankLeadsByScore(stageLeads[stage.id]).map(({ lead, score }) => (
                        <li key={lead.id} className="kanban-card" draggable
                          onDragStart={() => setDragLeadId(lead.id)}
                          onDragEnd={() => { setDragLeadId(null); setDragOverStage(null); }}>
                          <button type="button" className="kanban-card-main"
                            onClick={() => { setOpenLead(lead.id); setTab("todos"); }}>
                            <strong>{lead.companyName}</strong>
                            <small>
                              {lead.city ? `${lead.city}${lead.state ? `/${lead.state}` : ""} · ` : ""}
                              {lead.niche ?? SOURCE_LABELS[lead.source] ?? lead.source}
                            </small>
                          </button>
                          <span className="badge">Nota {score}</span>
                          <label className="kanban-move">Mover para
                            <select value="" aria-label={`Mover ${lead.companyName} para outra etapa`}
                              disabled={busy !== null}
                              onChange={(e) => {
                                if (e.target.value) {
                                  void moveLeadToStage(lead, e.target.value as LeadStage);
                                }
                              }}>
                              <option value="">Escolher etapa…</option>
                              {LEAD_STAGES.filter((s) => s.id !== stage.id).map((s) => (
                                <option key={s.id} value={s.id}>{s.label}</option>
                              ))}
                            </select>
                          </label>
                        </li>
                      ))}
                      {stageLeads[stage.id].length === 0 && (
                        <li className="kanban-empty">Nenhum lead aqui.</li>
                      )}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          )}

          {tab === "fila" && (
            myQueue.length > 0 ? (
              <section className="card" aria-label="Minha fila de prospecção">
                <div className="card-head">
                  <h2>Minha fila de prospecção</h2>
                  <span className="badge">{myQueue.length} lead(s) · reserva até meia-noite</span>
                </div>
                <span className="actions">
                  <button type="button" className="btn btn-primary" onClick={startFocus}>
                    Modo foco: um lead por vez
                  </button>
                  <button type="button" className="btn btn-ghost"
                    onClick={() => downloadCsv(
                      leadListCsvFilename("minha-fila"),
                      buildLeadListCsv(myQueue))}>
                    Exportar CSV
                  </button>
                </span>
                <p className="note">Ordenada pela nota no modo foco. Toque em um lead para abrir contato e ações.</p>
                <ul className="lead-list">{myQueue.map(renderLeadItem)}</ul>
              </section>
            ) : (
              <section className="empty-state">
                <div className="empty-line" aria-hidden="true" />
                <h2>Sua fila está vazia</h2>
                <p>Puxe leads não chamados na aba Puxar leads e eles entram aqui, já assumidos por você.</p>
                <button type="button" className="btn btn-primary" onClick={() => setTab("puxar")}>Puxar leads</button>
              </section>
            )
          )}

          {(["frios", "aguardando_resposta", "respondido", "interessado", "fechou_contrato", "followups"] as LeadStage[])
            .filter((stage) => tab === stage)
            .map((stage) => {
              const list = stageLeads[stage];
              const meta: Record<LeadStage, { title: string; note: string; empty: string }> = {
                frios: { title: "Frios", note: "Aprovados no Buscar e ainda não chamados. Puxe na aba Puxar leads para a sua fila.", empty: "Nenhum lead frio. Aprove um lote no Buscar e ele entra aqui." },
                aguardando_resposta: { title: "Aguardando resposta", note: "Mensagem já enviada, esperando resposta. Depois de 2 dias sem retorno, sai daqui e entra em Follow-ups.", empty: "Ninguém aguardando resposta. Ao marcar enviado, o lead aparece aqui." },
                respondido: { title: "Respondido", note: "Responderam e estão em conversa. Marque Interessado ou Fechou contrato ao avançar.", empty: "Ninguém respondeu ainda." },
                interessado: { title: "Interessado", note: "Interesse confirmado. Toque em Fechou contrato para gerar o contrato com as informações do lead.", empty: "Nenhum interessado ainda." },
                fechou_contrato: { title: "Fechou contrato", note: "Contrato gerado em Contratos, com cliente, projeto e financeiro interligados.", empty: "Nenhum contrato fechado ainda." },
                followups: { title: "Follow-ups", note: "Passaram 2 dias do envio sem retorno. Marque respondeu, não respondeu, interessado ou não quis.", empty: "Nenhum follow-up agora. Quando um enviado completar 2 dias, ele aparece só aqui." },
              };
              const m = meta[stage];
              return list.length > 0 ? (
                <section key={stage} className="card" aria-label={m.title}>
                  <div className="card-head"><h2>{m.title}</h2><span className="badge">{list.length} lead(s)</span></div>
                  <p className="note">{m.note}</p>
                  <ul className="lead-list">{list.map(renderLeadItem)}</ul>
                </section>
              ) : (
                <section key={stage} className="empty-state">
                  <div className="empty-line" aria-hidden="true" />
                  <h2>{m.title}: nenhum lead</h2>
                  <p>{m.empty}</p>
                </section>
              );
            })}

          {tab === "puxar" && (
          <section className="card" aria-label="Puxar leads">
            <div className="card-head"><h2>Puxar leads</h2><span className="badge">{pullAvailable} disponíveis</span></div>
            <p className="note">Puxa do CRM para a sua fila, já assumidos por você: frios não chamados e follow-ups vencidos há mais de 24h sem novo contato (esses vêm primeiro). Não cria busca nova nem interfere no Buscar.</p>
            <div className="form-grid">
              <fieldset className="field">
                <legend>Quantos leads puxar</legend>
                <span className="qty-row">
                  {PULL_QUANTITY_PRESETS.map((preset) => (
                    <button key={preset} type="button"
                      className="btn btn-ghost"
                      aria-pressed={pullQuantity === preset}
                      onClick={() => setPullQuantity(preset)}>{preset}</button>
                  ))}
                  <span className="qty-custom">
                    <input type="number" min={1} max={PULL_QUANTITY_MAX} step={1}
                      aria-label={`Outra quantidade, até ${PULL_QUANTITY_MAX}`}
                      value={Number.isNaN(pullQuantity) ? "" : pullQuantity}
                      onChange={(e) => setPullQuantity(e.target.valueAsNumber)} />
                  </span>
                </span>
              </fieldset>
              <label className="field">Nicho
                <select value={pullNiche} onChange={(e) => setPullNiche(e.target.value)}>
                  <option value={PULL_ALL_NICHES}>Todos (aleatório)</option>
                  {nicheOptions.map(({ niche, available }) => (
                    <option key={niche} value={niche}>{niche} ({available} disponíveis)</option>
                  ))}
                </select>
              </label>
            </div>
            <p className="note">
              {pullAvailable} lead(s) disponível(is) para puxar
              {pullNiche === PULL_ALL_NICHES ? " em todos os nichos" : ` em ${pullNiche}`}.
              Se pedir mais do que houver, puxo o que houver e aviso quantos vieram.
            </p>
            <button type="button" className="btn btn-primary"
              disabled={pulling || busy !== null || pullAvailable === 0}
              onClick={runPull}>
              {pulling ? "Puxando…" : "Puxar leads"}
            </button>
            <Accordion inline title="Como funciona a reserva">
              <p className="note">
                Diferente do Buscar: aqui você puxa leads que já estão no CRM — frios ainda não
                chamados e follow-ups vencidos há mais de 24h sem novo contato — direto para a
                sua fila de prospecção. Não cria busca nova e não interfere
                no Buscar (até 30 por fonte). Cada um puxa para si, com a própria conta.
                Lead assumido por outra pessoa só é puxado se a reserva vencer: ela dura
                até a meia-noite do dia em que puxou; virou o dia e não chamou, volta
                para a piscina de não chamados. Quem prospectou continua registrado —
                só expira a reserva de quem vai chamar.
              </p>
            </Accordion>
          </section>
          )}


          {tab === "todos" && (<>
          <section className="card filter-bar" aria-label="Filtros da lista">
            <div className="filters">
              <label className="field">Buscar
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
                  placeholder="Empresa, nicho, cidade, telefone ou e-mail" />
              </label>
              <label className="field">Status
                <select value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="todos">Todos ({leads.length})</option>
                  {statusCounts.map(([value, total]) => (
                    <option key={value} value={value}>{STATUS_LABELS[value] ?? value} ({total})</option>
                  ))}
                </select>
              </label>
              <label className="field">Origem
                <select value={source} onChange={(e) => setSource(e.target.value)}>
                  <option value="todas">Todas ({leads.length})</option>
                  {sourceCounts.map(([value, total]) => (
                    <option key={value} value={value}>{SOURCE_LABELS[value] ?? value} ({total})</option>
                  ))}
                </select>
              </label>
              <label className="field">Quem está chamando
                <select value={person} onChange={(e) => setPerson(e.target.value)}>
                  <option>Pablo</option><option>Matheus</option>
                </select>
              </label>
            </div>
          </section>

          <div className="list-toolbar">
            <h2>Leads</h2>
            <span className="list-count">
              {filtered.length} de {leads.length} · toque em um lead para abrir detalhes e ações
            </span>
            {filtersActive && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
                Limpar filtros
              </button>
            )}
          </div>

          {leads.length === 0 ? (
            <section className="empty-state">
              <div className="empty-line" aria-hidden="true" />
              <h2>Nenhum lead no banco ainda</h2>
              <p>Importe ou aprove um lote para a lista aparecer aqui.</p>
            </section>
          ) : filtered.length === 0 ? (
            <section className="empty-state">
              <div className="empty-line" aria-hidden="true" />
              <h2>Nenhum lead bate com os filtros</h2>
              <p>Ajuste a busca, o status ou a origem — ou limpe os filtros para ver todos.</p>
              <button type="button" className="btn btn-secondary" onClick={clearFilters}>Limpar filtros</button>
            </section>
          ) : (
            <ul className="lead-list">{filtered.map(renderLeadItem)}</ul>
          )}

          </>)}
          <Accordion inline title="Como a lista e o envio funcionam">
            <p className="note">
              Lista e ações gravadas no sistema. Envio continua manual pelo canal de origem:
              “Marcar enviado” só registra que você chamou, agenda follow-up em 2 dias e enfileira a
              sincronização para a planilha CRM. Assumir registra o usuário logado, para ninguém
              chamar o mesmo cliente sem combinar.
            </p>
          </Accordion>
        </>
      )}
    </div>
  );
}
