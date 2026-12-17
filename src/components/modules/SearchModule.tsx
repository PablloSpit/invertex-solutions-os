"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  SEARCH_COMMON_RULES,
  SEARCH_SOURCES,
  SEARCH_SOURCE_DETAILS,
  batchesForSource,
  buildScheduledSearchRow,
  mapScheduledSearchRow,
  nextScheduledRun,
  validateScheduledSearch,
  type ScheduledSearch,
} from "@/lib/domain/search";
import type { SearchSource } from "@/lib/domain/types";
import {
  approveSearchBatch,
  batchHasRunningTask,
  cancelSearchTask,
  createSearch,
  discardSearchBatch,
  fetchSearchState,
  groupPendingByBatch,
  RUNNING_TASK_STATUSES,
  type SearchState,
} from "@/lib/data/search";
import { createClient } from "@/lib/supabase/client";
import { SOURCE_LABELS, STATUS_LABELS } from "./shared";

const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
const SCHEDULE_COLUMNS =
  "id,sources,niche,country,state,city,quantity_per_source,run_time,timezone,is_active,created_at";

type Tab = SearchSource | "programar";
interface SourceForm { niche: string; country: string; state: string; city: string; quantity: number }
const emptyForm = (): SourceForm => ({ niche: "", country: "Brasil", state: "", city: "", quantity: 30 });

function formatDateTime(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
}

export function SearchModule() {
  const [tab, setTab] = useState<Tab>("google_maps");
  const [forms, setForms] = useState<Record<SearchSource, SourceForm>>({
    google_maps: emptyForm(), instagram: emptyForm(), threads: emptyForm(),
    facebook: emptyForm(), google: emptyForm(),
  });
  const [scheduleForm, setScheduleForm] = useState({
    source: "google_maps" as SearchSource, ...emptyForm(), runTime: "07:00",
  });
  const [schedules, setSchedules] = useState<ScheduledSearch[]>([]);
  const [schedulesLoaded, setSchedulesLoaded] = useState(false);
  const [data, setData] = useState<SearchState>({ tasks: [], batches: [], pendingLeads: [], configured: true });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [client] = useState(() => createClient());

  const reload = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    const result = await fetchSearchState(client);
    setData(result);
    if (result.error) setError(result.error);
    setLoading(false);
  }, [client]);

  const reloadSchedules = useCallback(async () => {
    if (!client) { setSchedulesLoaded(true); return; }
    const { data: rows, error: err } = await client
      .from("scheduled_searches").select(SCHEDULE_COLUMNS)
      .order("created_at", { ascending: false }).limit(50);
    if (err) setError(err.message);
    else setSchedules(((rows ?? []) as never[]).map(mapScheduledSearchRow));
    setSchedulesLoaded(true);
  }, [client]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await fetch("/api/search/scheduled-kick", { method: "POST" }).catch(() => null);
      const [result] = await Promise.all([fetchSearchState(client), reloadSchedules()]);
      if (cancelled) return;
      setData(result);
      if (result.error) setError(result.error);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [client, reloadSchedules]);

  const hasRunning = data.tasks.some((t) => RUNNING_TASK_STATUSES.includes(t.status));
  useEffect(() => {
    if (!hasRunning) return;
    const timer = setInterval(() => { void reload(true); }, 10000);
    return () => clearInterval(timer);
  }, [hasRunning, reload]);

  const pendingByBatch = useMemo(() => groupPendingByBatch(data.pendingLeads), [data.pendingLeads]);

  const tabBadges = useMemo(() => {
    const badges = {} as Record<SearchSource, number>;
    for (const source of SEARCH_SOURCES) {
      badges[source.id] =
        data.pendingLeads.filter((l) => l.source === source.id && l.batchId).length +
        data.tasks.filter((t) => t.source === source.id && RUNNING_TASK_STATUSES.includes(t.status)).length;
    }
    return badges;
  }, [data.pendingLeads, data.tasks]);

  function patchForm(source: SearchSource, patch: Partial<SourceForm>) {
    setForms((current) => ({ ...current, [source]: { ...current[source], ...patch } }));
  }

  async function queueSearch(source: SearchSource) {
    const form = forms[source];
    setBusy(`create-${source}`);
    setError(null);
    setMessage(null);
    const result = await createSearch(client, {
      sources: [{ source, quantity: form.quantity }],
      niche: form.niche, country: form.country, state: form.state, city: form.city,
    });
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setMessage(
      `Busca de ${SOURCE_LABELS[source]} criada na fila. A Muse executa a fonte e os leads voltam ` +
      "aguardando sua aprovação — nenhum lead entra aprovado automaticamente nem é enviado.",
    );
    await reload(true);
  }

  async function cancel(taskId: string) {
    setBusy(taskId);
    setError(null);
    const result = await cancelSearchTask(client, taskId);
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setMessage("Tarefa cancelada.");
    await reload(true);
  }

  async function approve(batchId: string) {
    setBusy(`approve-${batchId}`);
    setError(null);
    setMessage(null);
    const result = await approveSearchBatch(client, batchId, data.tasks);
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setMessage(
      `Lote aprovado: ${result.approved ?? 0} lead(s) entraram no CRM como frios e foram enfileirados ` +
      `para a planilha; ${result.discarded ?? 0} inelegível(is) e ${result.duplicates ?? 0} repetido(s) (já existiam no sistema) descartado(s).${result.warning ? ` ${result.warning}` : ""}`,
    );
    await reload(true);
  }

  async function discard(batchId: string) {
    setBusy(`discard-${batchId}`);
    setError(null);
    setMessage(null);
    const result = await discardSearchBatch(client, batchId, data.tasks);
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setMessage(`Lote descartado: ${result.discarded ?? 0} lead(s) arquivado(s), nada entrou no CRM nem na planilha.`);
    await reload(true);
  }

  async function createSchedule() {
    if (!client) { setError("Sistema não conectado neste ambiente: nenhum agendamento foi gravado."); return; }
    const invalid = validateScheduledSearch(scheduleForm);
    if (invalid) { setError(invalid); return; }
    setBusy("schedule-create");
    setError(null);
    setMessage(null);
    const { data: auth } = await client.auth.getUser();
    if (!auth.user) { setBusy(null); setError("Sessão expirada. Entre de novo para programar a busca."); return; }
    const { error: err } = await client
      .from("scheduled_searches")
      .insert(buildScheduledSearchRow(scheduleForm, auth.user.id));
    setBusy(null);
    if (err) { setError(err.message); return; }
    setMessage(
      `Agendamento gravado: ${SOURCE_LABELS[scheduleForm.source]} · ${scheduleForm.niche} em ${scheduleForm.city}, ` +
      `todo dia às ${scheduleForm.runTime} (America/Sao_Paulo), até ${scheduleForm.quantity} leads.`,
    );
    await reloadSchedules();
  }

  async function toggleSchedule(schedule: ScheduledSearch) {
    if (!client) return;
    setBusy(`schedule-toggle-${schedule.id}`);
    setError(null);
    const { error: err } = await client
      .from("scheduled_searches")
      .update({ is_active: !schedule.isActive })
      .eq("id", schedule.id);
    setBusy(null);
    if (err) { setError(err.message); return; }
    await reloadSchedules();
  }

  async function deleteSchedule(schedule: ScheduledSearch) {
    if (!client) return;
    setBusy(`schedule-delete-${schedule.id}`);
    setError(null);
    const { error: err } = await client.from("scheduled_searches").delete().eq("id", schedule.id);
    setBusy(null);
    if (err) { setError(err.message); return; }
    setMessage("Agendamento excluído.");
    await reloadSchedules();
  }

  async function runScheduleNow(schedule: ScheduledSearch) {
    if (schedule.sources.length === 0) { setError("Agendamento sem fonte válida."); return; }
    setBusy(`schedule-run-${schedule.id}`);
    setError(null);
    setMessage(null);
    const result = await createSearch(client, {
      sources: schedule.sources.map((source) => ({ source, quantity: schedule.quantityPerSource })),
      niche: schedule.niche ?? "", country: schedule.country ?? "Brasil",
      state: schedule.state ?? "", city: schedule.city ?? "",
    });
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setMessage("Busca do agendamento criada agora na fila; os leads voltam aguardando aprovação na aba da fonte.");
    await reload(true);
  }

  const regionFields = (
    values: SourceForm,
    patch: (patch: Partial<SourceForm>) => void,
    idPrefix: string,
  ) => (
    <div className="form-grid">
      <label className="field">Nicho
        <input value={values.niche} onChange={(e) => patch({ niche: e.target.value })} placeholder="Ex.: barbearia" />
      </label>
      <label className="field">País
        <input value={values.country} onChange={(e) => patch({ country: e.target.value })} placeholder="Ex.: Brasil" />
      </label>
      <label className="field">Estado (UF)
        <input
          value={values.state} onChange={(e) => patch({ state: e.target.value.toUpperCase() })}
          placeholder="Ex.: SP" list={`${idPrefix}-ufs`} maxLength={2}
        />
        <datalist id={`${idPrefix}-ufs`}>{UFS.map((uf) => <option key={uf} value={uf} />)}</datalist>
      </label>
      <label className="field">Cidade
        <input value={values.city} onChange={(e) => patch({ city: e.target.value })} placeholder="Ex.: São José dos Campos" />
      </label>
      <label className="field">Quantidade (1–30)
        <input
          type="number" min={1} max={30} value={values.quantity}
          onChange={(e) => patch({ quantity: Number(e.target.value) })}
        />
      </label>
    </div>
  );

  const leadRow = (lead: (typeof data.pendingLeads)[number]) => (
    <li key={lead.id} className="row">
      <span>
        <strong>{lead.companyName}</strong>
        <small>
          {" "}· {SOURCE_LABELS[lead.source] ?? lead.source}
          {lead.city ? ` · ${lead.city}${lead.state ? `/${lead.state}` : ""}` : ""}
          {lead.niche ? ` · ${lead.niche}` : ""}
          {lead.phone ? ` · ${lead.phone}` : lead.email ? ` · ${lead.email}` : lead.instagramUrl ? " · Instagram" : " · sem contato"}
        </small>
      </span>
    </li>
  );

  function sourcePanel(source: SearchSource) {
    const meta = SEARCH_SOURCES.find((s) => s.id === source)!;
    const form = forms[source];
    const tasks = data.tasks.filter((t) => t.source === source);
    const batches = batchesForSource(data.tasks, data.batches, data.pendingLeads, source);
    const orphanCount = (pendingByBatch.get("") ?? []).filter((l) => l.source === source).length;
    return (
      <div role="tabpanel" aria-label={meta.label}>
        <section className="card" aria-labelledby={`nova-${source}`}>
          <h2 id={`nova-${source}`}>Buscar no {meta.label}</h2>
          <p className="note">{meta.rule}</p>
          <details style={{ marginBottom: 14 }}>
            <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 14 }}>
              Regras do {meta.label} e regras comuns
            </summary>
            <ul style={{ margin: "10px 0 0", paddingLeft: 18, lineHeight: 1.55, fontSize: 14 }}>
              {SEARCH_SOURCE_DETAILS[source].map((rule) => <li key={rule}>{rule}</li>)}
              {SEARCH_COMMON_RULES.map((rule) => <li key={rule}>{rule}</li>)}
            </ul>
          </details>
          {regionFields(form, (patch) => patchForm(source, patch), source)}
          <div className="search-actions">
            <button
              type="button" className="btn btn-primary search-submit"
              disabled={busy !== null || !data.configured}
              onClick={() => void queueSearch(source)}
            >
              {busy === `create-${source}` ? "Criando tarefa…" : `Buscar no ${meta.label}`}
            </button>
          </div>
        </section>

        <section className="card" aria-labelledby={`fila-${source}`}>
          <h2 id={`fila-${source}`}>Fila — {meta.label}</h2>
          <div className="actions">
            <button type="button" className="btn btn-ghost" disabled={loading} onClick={() => void reload()}>
              Atualizar fila
            </button>
            {hasRunning && <span className="badge">Atualiza sozinha a cada 10s</span>}
          </div>
          {loading ? <p>Carregando fila…</p> : tasks.length === 0 ? (
            <p>Nenhuma tarefa de {meta.label} ainda. Crie a primeira acima.</p>
          ) : (
            <ul className="rows">
              {tasks.map((task) => (
                <li key={task.id} className="row">
                  <span>
                    <strong>{task.niche ?? "sem nicho"}</strong>
                    <small>
                      {" "}· {[task.city, task.state, task.country].filter(Boolean).join(", ") || "sem região"}
                      {" "}· até {task.quantity ?? "—"} · {STATUS_LABELS[task.status] ?? task.status}
                      {task.resultCount != null ? ` · ${task.resultCount} lead(s)` : ""}
                      {" "}· {formatDateTime(task.createdAt)}
                      {task.errorMessage ? ` · ${task.errorMessage}` : ""}
                    </small>
                  </span>
                  {task.status === "queued" && (
                    <button type="button" className="btn btn-ghost" disabled={busy !== null} onClick={() => void cancel(task.id)}>
                      {busy === task.id ? "Cancelando…" : "Cancelar"}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card" aria-labelledby={`lote-${source}`}>
          <h2 id={`lote-${source}`}>Lote aguardando aprovação — {meta.label}</h2>
          {loading ? <p>Carregando lotes…</p> : batches.length === 0 ? (
            <p>Nenhum lote de {meta.label} aguardando aprovação. Quando a busca terminar, os leads aparecem aqui para você aprovar o lote inteiro.</p>
          ) : batches.map((entry) => {
            const batch = data.batches.find((b) => b.id === entry.batchId);
            const leads = pendingByBatch.get(entry.batchId) ?? [];
            const sourceLeads = leads.filter((l) => l.source === source);
            const otherLeads = leads.filter((l) => l.source !== source);
            const running = batchHasRunningTask(data.tasks, entry.batchId);
            const batchTasks = data.tasks.filter((t) => t.batchId === entry.batchId && t.source === source);
            const summary = [...new Set(batchTasks.map((t) => `${t.niche ?? ""} em ${t.city ?? ""}`.trim()))].join(" · ");
            return (
              <div key={entry.batchId} style={{ marginBottom: 24 }}>
                <h3>
                  Lote de {batch ? formatDateTime(batch.createdAt) : "busca"}
                  {summary ? ` — ${summary}` : ""}{" "}
                  <span className="badge">{running ? "Fonte em execução" : STATUS_LABELS[batch?.status ?? "aguardando_aprovacao"]}</span>
                </h3>
                {sourceLeads.length === 0 ? (
                  <p className="note">{running ? "Busca ainda rodando; os leads aparecem aqui ao terminar." : `Nenhum lead de ${meta.label} aguardando neste lote.`}</p>
                ) : (
                  <ul className="rows">{sourceLeads.map(leadRow)}</ul>
                )}
                {otherLeads.length > 0 && (
                  <>
                    <p className="note">
                      Este lote também tem {otherLeads.length} lead(s) de outras fontes
                      ({[...new Set(otherLeads.map((l) => SOURCE_LABELS[l.source] ?? l.source))].join(", ")}).
                      Aprovar ou descartar vale para o lote inteiro.
                    </p>
                    <details style={{ marginBottom: 12 }}>
                      <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 14 }}>
                        Ver leads das outras fontes ({otherLeads.length})
                      </summary>
                      <ul className="rows">{otherLeads.map(leadRow)}</ul>
                    </details>
                  </>
                )}
                <div className="actions">
                  <button
                    type="button" className="btn btn-secondary"
                    disabled={running || leads.length === 0 || busy !== null}
                    onClick={() => void approve(entry.batchId)}
                  >
                    {busy === `approve-${entry.batchId}` ? "Aprovando…" : `Aprovar lote inteiro (${leads.length})`}
                  </button>
                  <button
                    type="button" className="btn btn-ghost"
                    disabled={running || busy !== null}
                    onClick={() => void discard(entry.batchId)}
                  >
                    {busy === `discard-${entry.batchId}` ? "Descartando…" : "Descartar lote"}
                  </button>
                </div>
                {running && <p className="note">Aprovação bloqueada enquanto houver fonte na fila ou em execução.</p>}
              </div>
            );
          })}
          {orphanCount > 0 && (
            <p className="note">
              {orphanCount} lead(s) de {meta.label} aguardando aprovação sem lote vinculado — não entram
              pela aprovação de lote; trate em Leads e CRM.
            </p>
          )}
        </section>
      </div>
    );
  }

  function schedulePanel() {
    return (
      <div role="tabpanel" aria-label="Programar">
        <section className="card" aria-labelledby="programar-nova">
          <h2 id="programar-nova">Programar busca diária</h2>
          <p className="note">
            Grava o agendamento recorrente (fonte, nicho, cidade, quantidade e horário — padrão 07:00,
            America/Sao_Paulo). Os leads de cada execução voltam aguardando aprovação manual na aba da
            fonte; nada é enviado automaticamente.
          </p>
          <div className="form-grid">
            <label className="field">Fonte
              <select
                value={scheduleForm.source}
                onChange={(e) => setScheduleForm((c) => ({ ...c, source: e.target.value as SearchSource }))}
              >
                {SEARCH_SOURCES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
            <label className="field">Horário (America/Sao_Paulo)
              <input
                type="time" value={scheduleForm.runTime}
                onChange={(e) => setScheduleForm((c) => ({ ...c, runTime: e.target.value }))}
              />
            </label>
          </div>
          {regionFields(scheduleForm, (patch) => setScheduleForm((c) => ({ ...c, ...patch })), "programar")}
          <div className="search-actions">
            <button
              type="button" className="btn btn-primary search-submit"
              disabled={busy !== null || !data.configured}
              onClick={() => void createSchedule()}
            >
              {busy === "schedule-create" ? "Gravando…" : "Gravar agendamento"}
            </button>
          </div>
          <p className="note" style={{ marginTop: 12 }}>
            Todo dia às 07h (São Paulo) os agendamentos ativos viram tarefas na fila da Muse do dono;
            os leads voltam aguardando a sua aprovação — nada é enviado automaticamente.
          </p>
        </section>

        <section className="card" aria-labelledby="programar-lista">
          <h2 id="programar-lista">Agendamentos gravados</h2>
          {!schedulesLoaded ? <p>Carregando agendamentos…</p> : schedules.length === 0 ? (
            <p>Nenhum agendamento gravado ainda.</p>
          ) : (
            <ul className="rows">
              {schedules.map((schedule) => (
                <li key={schedule.id} className="row">
                  <span>
                    <strong>
                      {schedule.sources.map((s) => SOURCE_LABELS[s] ?? s).join(", ") || "Sem fonte"}
                      {" · "}{schedule.niche ?? "sem nicho"}
                    </strong>
                    <small>
                      {" "}· {[schedule.city, schedule.state, schedule.country].filter(Boolean).join(", ") || "sem região"}
                      {" "}· até {schedule.quantityPerSource}/fonte · todo dia às {schedule.runTime}
                      {schedule.isActive
                        ? ` · próxima: ${formatDateTime(nextScheduledRun(schedule.runTime, new Date()).toISOString())}`
                        : " · pausado"}
                    </small>
                  </span>
                  <span className="actions">
                    <button
                      type="button" className="btn btn-ghost" disabled={busy !== null}
                      onClick={() => void runScheduleNow(schedule)}
                    >
                      {busy === `schedule-run-${schedule.id}` ? "Criando…" : "Executar agora"}
                    </button>
                    <button
                      type="button" className="btn btn-ghost" disabled={busy !== null}
                      onClick={() => void toggleSchedule(schedule)}
                    >
                      {schedule.isActive ? "Pausar" : "Ativar"}
                    </button>
                    <button
                      type="button" className="btn btn-ghost" disabled={busy !== null}
                      onClick={() => void deleteSchedule(schedule)}
                    >
                      Excluir
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Prospecção · segunda opção do menu</p>
        <h1>Buscar</h1>
        <p className="lead">Uma aba por fonte: busca, fila da Muse e lote aguardando aprovação manual.</p>
        <span className="phase-badge">Busca programada diária às 07h (America/Sao_Paulo) na aba Programar</span>
      </header>
      {!data.configured && (
        <p className="alert alert-warn" role="status">
          <strong>Sistema não conectado neste ambiente.</strong>
          <span>Nenhuma busca é criada nem lida aqui.</span>
        </p>
      )}
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      <div
        role="tablist" aria-label="Fontes de busca"
        style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 6, WebkitOverflowScrolling: "touch" }}
      >
        {SEARCH_SOURCES.map((source) => (
          <button
            key={source.id} type="button" role="tab" aria-selected={tab === source.id}
            className={`btn ${tab === source.id ? "btn-secondary" : "btn-ghost"}`}
            style={{ flex: "none", whiteSpace: "nowrap" }}
            onClick={() => setTab(source.id)}
          >
            {source.label}
            {tabBadges[source.id] > 0 ? ` (${tabBadges[source.id]})` : ""}
          </button>
        ))}
        <button
          type="button" role="tab" aria-selected={tab === "programar"}
          className={`btn ${tab === "programar" ? "btn-secondary" : "btn-ghost"}`}
          style={{ flex: "none", whiteSpace: "nowrap" }}
          onClick={() => setTab("programar")}
        >
          Programar
        </button>
      </div>

      {tab === "programar" ? schedulePanel() : sourcePanel(tab)}
    </div>
  );
}
