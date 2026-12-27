"use client";
import { friendlyError } from "@/lib/domain/display-text";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DEFAULT_NICHE_ROTATION,
  SEARCH_COMMON_RULES,
  SEARCH_SOURCES,
  SEARCH_SOURCE_DETAILS,
  batchesForSource,
  buildScheduledSearchRow,
  mapScheduledSearchRow,
  nextScheduledRun,
  nicheForDate,
  pendingBatchCards,
  parseNicheRotation,
  todayInSaoPaulo,
  valeCityForDate,
  validateScheduledSearch,
  type ScheduledSearch,
} from "@/lib/domain/search";
import type { SearchSource } from "@/lib/domain/types";
import {
  approveSearchBatch,
  approveSearchBatchSource,
  batchSourceRunning,
  cancelSearchTask,
  createSearch,
  discardSearchBatch,
  discardSearchBatchSource,
  fetchSearchState,
  groupPendingByBatch,
  RUNNING_TASK_STATUSES,
  type SearchState,
} from "@/lib/data/search";
import { createClient } from "@/lib/supabase/client";
import {
  LEAD_LIST_MIN_SCORE, buildLeadListFilters, buildLeadListHistory,
  filterRankedByMinScore,
  leadListName, rankLeadsByScore, validateLeadList, type LeadListInput,
} from "@/lib/domain/lead-list";
import { buildLeadProfile } from "@/lib/domain/lead-profile";
import { CreateLeadList } from "./CreateLeadList";
import { COUNTRIES, countryByCode, countryByName, internationalFilters, regionsFor } from "@/lib/domain/countries";
import { ScrollableTabRow } from "@/components/ui";
import { Accordion, SOURCE_LABELS, STATUS_LABELS } from "./shared";

const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
const SCHEDULE_COLUMNS =
  "id,sources,niche,niche_rotation,region,region_cities,rotation_start_date,country,state,city,quantity_per_source,run_time,timezone,is_active,created_at";

type Tab = SearchSource | "programar" | "criar_lista";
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
  const [tab, setTab] = useState<Tab>("criar_lista");
  const [forms, setForms] = useState<Record<SearchSource, SourceForm>>({
    google_maps: emptyForm(), instagram: emptyForm(), threads: emptyForm(),
    facebook: emptyForm(), google: emptyForm(),
  });
  const [scheduleForm, setScheduleForm] = useState({
    source: "google_maps" as SearchSource,
    sources: SEARCH_SOURCES.map((x) => x.id) as SearchSource[],
    nicheRotationText: "",
    region: "vale_do_paraiba" as "cidade" | "vale_do_paraiba",
    ...emptyForm(), state: "SP", city: "São José dos Campos", runTime: "07:00",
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
    const country = countryByName(form.country) ?? countryByCode("BR");
    const result = await createSearch(client, {
      sources: [{ source, quantity: form.quantity }],
      niche: form.niche, country: country.name, state: form.state, city: form.city,
      extraFilters: internationalFilters(country, form.state),
    });
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setMessage(
      `Busca de ${SOURCE_LABELS[source]} criada na fila. A Muse executa a fonte e os leads voltam ` +
      "aguardando sua aprovação — nenhum lead entra aprovado automaticamente nem é enviado.",
    );
    await reload(true);
  }

  async function createList(input: LeadListInput) {
    const invalid = validateLeadList(input);
    if (invalid) { setError(invalid); return; }
    setBusy("create-list");
    setError(null);
    setMessage(null);
    const result = await createSearch(client, {
      sources: input.sources.map((source) => ({
        source, quantity: input.quantityPerSource,
      })),
      niche: input.niche, country: countryByCode(input.countryCode).name,
      state: input.countryCode && input.countryCode !== "BR" ? (input.region ?? "") : input.state,
      city: input.city,
      extraFilters: buildLeadListFilters(input),
    });
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    // Lista também vai para a planilha cérebro (aba Metas e Listas).
    if (client) {
      void client.rpc("enqueue_sheet_sync", {
        p_entity: "lead_list",
        p_entity_id: `${leadListName(input)}-${Date.now()}`,
        p_destination: "crm",
        p_payload: {
          lista_nome: leadListName(input), niche: input.niche,
          city: input.city, state: input.state, event_type: "lead_list_created",
        },
        p_idempotency_key: `lead_list:${leadListName(input)}:${Date.now()}`,
      }).then(() => fetch("/api/sync/kick", { method: "POST", keepalive: true })
        .catch(() => undefined));
    }
    setMessage(
      `Lista "${leadListName(input)}" criada: busca em ${input.sources.length} fonte(s), ` +
      `só lead com nota ${LEAD_LIST_MIN_SCORE}+, ordenado pela nota, aguardando sua aprovação. ` +
      "Nada entra aprovado nem é enviado automaticamente.",
    );
    await reload(true);
  }

  /** Lista: lead abaixo da nota mínima nunca aprova, mesmo se voltar na busca. */
  async function archiveBelowMinScore(batchId: string, source?: SearchSource) {
    const isList = data.tasks.some(
      (t) => t.batchId === batchId && t.filters?.criar_lista === true);
    if (!isList || !client) return 0;
    const pending = data.pendingLeads.filter((lead) =>
      lead.batchId === batchId && (!source || lead.source === source));
    const { belowMin } = filterRankedByMinScore(pending);
    if (belowMin.length === 0) return 0;
    const { data: rows } = await client.from("leads")
      .update({ status: "arquivado" })
      .in("id", belowMin.map((x) => x.lead.id))
      .eq("status", "aguardando_aprovacao")
      .select("id");
    return rows?.length ?? 0;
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
    const belowMin = await archiveBelowMinScore(batchId);
    const result = await approveSearchBatch(client, batchId, data.tasks);
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setMessage(
      `Lote aprovado: ${result.approved ?? 0} lead(s) entraram como frios em Leads, aba Puxar leads, e na fila ` +
      `da planilha; ${result.discarded ?? 0} inelegível(is), ${result.duplicates ?? 0} repetido(s) (já existiam no sistema)` +
      `${belowMin > 0 ? ` e ${belowMin} abaixo da nota ${LEAD_LIST_MIN_SCORE}` : ""} descartado(s).${result.warning ? ` ${result.warning}` : ""}`,
    );
    await reload(true);
  }

  async function approveSource(batchId: string, source: SearchSource) {
    setBusy(`approve-${batchId}-${source}`);
    setError(null);
    setMessage(null);
    const belowMin = await archiveBelowMinScore(batchId, source);
    const result = await approveSearchBatchSource(client, batchId, source, data.tasks);
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setMessage(
      `${SOURCE_LABELS[source]} aprovado: ${result.approved ?? 0} lead(s) entraram como frios em Leads/Puxar leads; ` +
      `${result.discarded ?? 0} inelegível(is), ${result.duplicates ?? 0} repetido(s)` +
      `${belowMin > 0 ? ` e ${belowMin} abaixo da nota ${LEAD_LIST_MIN_SCORE}` : ""} descartado(s). ` +
      `As outras fontes seguem aguardando no card do topo.${result.warning ? ` ${result.warning}` : ""}`,
    );
    await reload(true);
  }

  async function discardSource(batchId: string, source: SearchSource) {
    setBusy(`discard-${batchId}-${source}`);
    setError(null);
    setMessage(null);
    const result = await discardSearchBatchSource(client, batchId, source, data.tasks);
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setMessage(`${SOURCE_LABELS[source]} descartado: ${result.discarded ?? 0} lead(s) arquivado(s). As outras fontes seguem aguardando.`);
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
    const scheduleInput = {
      ...scheduleForm,
      nicheRotation: parseNicheRotation(scheduleForm.nicheRotationText),
    };
    const invalid = validateScheduledSearch(scheduleInput);
    if (invalid) { setError(invalid); return; }
    setBusy("schedule-create");
    setError(null);
    setMessage(null);
    const { data: auth } = await client.auth.getUser();
    if (!auth.user) { setBusy(null); setError("Sessão expirada. Entre de novo para programar a busca."); return; }
    const { error: err } = await client
      .from("scheduled_searches")
      .insert(buildScheduledSearchRow(scheduleInput, auth.user.id));
    setBusy(null);
    if (err) { setError(err.message); return; }
    const rotation = parseNicheRotation(scheduleForm.nicheRotationText);
    setMessage(
      `Agendamento gravado: ${scheduleForm.sources.map((x) => SOURCE_LABELS[x]).join(", ")} · ` +
      `${rotation.length > 1 ? `rodízio de ${rotation.length} nichos (um por dia)` : scheduleForm.niche} · ` +
      `${scheduleForm.region === "vale_do_paraiba" ? "São José dos Campos e Vale do Paraíba inteiro" : scheduleForm.city}, ` +
      `todo dia às ${scheduleForm.runTime} (America/Sao_Paulo), até ${scheduleForm.quantity} leads por fonte.`,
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
    const today = todayInSaoPaulo();
    const result = await createSearch(client, {
      sources: schedule.sources.map((source) => ({ source, quantity: schedule.quantityPerSource })),
      niche: nicheForDate(schedule.nicheRotation, schedule.niche, today, schedule.rotationStartDate),
      country: schedule.country ?? "Brasil",
      state: schedule.state ?? "", city: schedule.city ?? "",
      // Vale inteiro também ao rodar agora: fontes sociais varrem todas as
      // cidades da região, começando pela prioritária do dia.
      ...(schedule.region === "vale_do_paraiba" ? {
        regionCities: schedule.regionCities,
        priorityCity: valeCityForDate(
          schedule.regionCities, today, schedule.rotationStartDate),
      } : {}),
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
        <select value={countryByName(values.country)?.code ?? "BR"}
          onChange={(e) => patch({ country: countryByCode(e.target.value).name, state: "" })}>
          {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name} ({c.code})</option>)}
        </select>
      </label>
      <label className="field">Estado/região
        <input
          value={values.state} onChange={(e) => patch({ state: e.target.value })}
          placeholder="Ex.: SP, Texas, Andaluzia" list={`${idPrefix}-ufs`}
        />
        <datalist id={`${idPrefix}-ufs`}>
          {(regionsFor(countryByName(values.country) ?? countryByCode("BR")).length
            ? regionsFor(countryByName(values.country) ?? countryByCode("BR")) : UFS)
            .map((uf) => <option key={uf} value={uf} />)}
        </datalist>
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
      <span className="badge">Nota {buildLeadProfile(lead).score}</span>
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
          <Accordion inline title={`Regras do ${meta.label} e regras comuns`}>
            <ul style={{ margin: "10px 0 0", paddingLeft: 18, lineHeight: 1.55, fontSize: 14 }}>
              {SEARCH_SOURCE_DETAILS[source].map((rule) => <li key={rule}>{rule}</li>)}
              {SEARCH_COMMON_RULES.map((rule) => <li key={rule}>{rule}</li>)}
            </ul>
          </Accordion>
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

        {tasks.some((t) => RUNNING_TASK_STATUSES.includes(t.status)) && (
        <section className="card" aria-labelledby={`fila-${source}`}>
          <h2 id={`fila-${source}`}>Buscando no {meta.label}…</h2>
          <div className="actions">
            <button type="button" className="btn btn-ghost" disabled={loading} onClick={() => void reload()}>
              Atualizar fila
            </button>
            {hasRunning && <span className="badge">Atualiza sozinha a cada 10s</span>}
          </div>
          {(
            <ul className="rows">
              {tasks.filter((t) => RUNNING_TASK_STATUSES.includes(t.status)).map((task) => (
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
        )}

        {batches.length > 0 && (
        <section className="card" aria-labelledby={`lote-${source}`}>
          <h2 id={`lote-${source}`}>Aprovar só {meta.label}</h2>
          <p className="note">Ou aprove todas as fontes de uma vez no card do topo da tela.</p>
          {batches.map((entry) => {
            const leads = pendingByBatch.get(entry.batchId) ?? [];
            const sourceLeads = leads.filter((l) => l.source === source);
            const otherCount = leads.length - sourceLeads.length;
            const running = batchSourceRunning(data.tasks, entry.batchId, source);
            return (
              <div key={entry.batchId} style={{ marginBottom: 24 }}>
                <ul className="rows">{rankLeadsByScore(sourceLeads).map(({ lead }) => leadRow(lead))}</ul>
                {otherCount > 0 && (
                  <p className="note">Este lote tem mais {otherCount} lead(s) de outras fontes, que seguem aguardando.</p>
                )}
                <div className="actions">
                  <button
                    type="button" className="btn btn-secondary"
                    disabled={running || sourceLeads.length === 0 || busy !== null}
                    onClick={() => void approveSource(entry.batchId, source)}
                  >
                    {busy === `approve-${entry.batchId}-${source}` ? "Aprovando…" : `Aprovar só ${meta.label} (${sourceLeads.length})`}
                  </button>
                  <button
                    type="button" className="btn btn-ghost"
                    disabled={running || busy !== null}
                    onClick={() => void discardSource(entry.batchId, source)}
                  >
                    {busy === `discard-${entry.batchId}-${source}` ? "Descartando…" : `Descartar só ${meta.label}`}
                  </button>
                </div>
                {running && <p className="note">{meta.label} ainda está rodando; aprove quando terminar.</p>}
              </div>
            );
          })}
          {orphanCount > 0 && (
            <p className="note">
              {orphanCount} lead(s) de {meta.label} aguardando aprovação sem lote vinculado — trate em Leads e CRM.
            </p>
          )}
        </section>
        )}
      </div>
    );
  }

  function schedulePanel() {
    return (
      <div role="tabpanel" aria-label="Programar">
        <section className="card" aria-labelledby="programar-nova">
          <h2 id="programar-nova">Programar busca diária</h2>
          <p className="note">
            Grava o agendamento recorrente (fontes, nichos em rodízio — um por dia —, região,
            quantidade por fonte e horário — padrão 07:00, America/Sao_Paulo). Os leads de cada
            execução voltam aguardando aprovação manual na aba da fonte; nada é enviado
            automaticamente.
          </p>
          <div className="form-grid">
            <fieldset className="field">
              <legend>Fontes (30 de cada, sem somar)</legend>
              {SEARCH_SOURCES.map((s) => (
                <label key={s.id} className="check-inline">
                  <input
                    type="checkbox"
                    checked={scheduleForm.sources.includes(s.id)}
                    onChange={(e) => setScheduleForm((c) => ({
                      ...c,
                      sources: e.target.checked
                        ? [...c.sources, s.id]
                        : c.sources.filter((x) => x !== s.id),
                    }))}
                  />
                  {s.label}
                </label>
              ))}
            </fieldset>
            <label className="field">Horário (America/Sao_Paulo)
              <input
                type="time" value={scheduleForm.runTime}
                onChange={(e) => setScheduleForm((c) => ({ ...c, runTime: e.target.value }))}
              />
            </label>
            <label className="field">Região
              <select
                value={scheduleForm.region}
                onChange={(e) => setScheduleForm((c) => ({
                  ...c, region: e.target.value as "cidade" | "vale_do_paraiba",
                }))}
              >
                <option value="vale_do_paraiba">São José dos Campos e Vale do Paraíba inteiro</option>
                <option value="cidade">Uma cidade só</option>
              </select>
            </label>
          </div>
          <label className="field">Nichos em rodízio (um por dia, um por linha)
            <textarea
              rows={5} value={scheduleForm.nicheRotationText}
              onChange={(e) => setScheduleForm((c) => ({ ...c, nicheRotationText: e.target.value }))}
              placeholder={"barbearia\nsalão de beleza\nrestaurante"}
            />
          </label>
          <div className="actions">
            <button
              type="button" className="btn btn-ghost"
              onClick={() => setScheduleForm((c) => ({
                ...c,
                sources: SEARCH_SOURCES.map((x) => x.id),
                nicheRotationText: DEFAULT_NICHE_ROTATION.join("\n"),
                region: "vale_do_paraiba", country: "Brasil", state: "SP",
                city: "São José dos Campos", quantity: 30, runTime: "07:00",
              }))}
            >
              Preencher padrão: todas as fontes, 30 de cada, Vale inteiro, 07h
            </button>
          </div>
          {scheduleForm.region === "vale_do_paraiba" ? (
            <div className="form-grid">
              <label className="field">Quantidade por fonte (1–30)
                <input
                  type="number" min={1} max={30} value={scheduleForm.quantity}
                  onChange={(e) => setScheduleForm((c) => ({ ...c, quantity: Number(e.target.value) }))}
                />
              </label>
              <p className="note">
                Cobertura das 39 cidades do Vale, com uma cidade prioritária por dia em rodízio
                (começando por São José dos Campos).
              </p>
            </div>
          ) : regionFields(scheduleForm, (patch) => setScheduleForm((c) => ({ ...c, ...patch })), "programar")}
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
                      {" · "}{schedule.nicheRotation.length > 1
                        ? `rodízio de ${schedule.nicheRotation.length} nichos (hoje: ${nicheForDate(schedule.nicheRotation, schedule.niche, todayInSaoPaulo(), schedule.rotationStartDate)})`
                        : schedule.niche ?? "sem nicho"}
                    </strong>
                    <small>
                      {" "}· {schedule.region === "vale_do_paraiba"
                        ? "São José dos Campos e Vale do Paraíba inteiro"
                        : [schedule.city, schedule.state, schedule.country].filter(Boolean).join(", ") || "sem região"}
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
        <p className="lead">Busque por nicho, cidade ou fonte.</p>
        <span className="phase-badge">Busca programada diária às 07h (America/Sao_Paulo) na aba Programar</span>
      </header>
      {!data.configured && (
        <p className="alert alert-warn" role="status">
          <strong>Sistema não conectado neste ambiente.</strong>
          <span>Nenhuma busca é criada nem lida aqui.</span>
        </p>
      )}
      {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      {pendingBatchCards(data.tasks, data.batches, data.pendingLeads).map((card) => {
        const today = todayInSaoPaulo();
        const cardDay = card.createdAt
          ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(card.createdAt))
          : null;
        return (
          <section key={card.batchId} className="card" aria-label="Lote aguardando aprovação">
            <h2>
              {cardDay === today ? "Busca de hoje" : `Busca de ${card.createdAt ? formatDateTime(card.createdAt) : ""}`}
              {card.niches.length ? ` — ${card.niches.join(", ")}` : ""}
              {card.region ? ` · ${card.region}` : ""}
            </h2>
            <p className="note">
              {card.total} lead(s) aguardando aprovação:{" "}
              {card.countsBySource.map((c) => `${SOURCE_LABELS[c.source]} ${c.count}${c.running ? " (rodando)" : ""}`).join(" · ")}.
              Aprovado entra como frio em Leads/Puxar leads.
            </p>
            <div className="actions">
              <button
                type="button" className="btn btn-primary"
                disabled={!card.canApproveAll || busy !== null}
                onClick={() => void approve(card.batchId)}
              >
                {busy === `approve-${card.batchId}` ? "Aprovando…" : `Aprovar lote (${card.total})`}
              </button>
              <button
                type="button" className="btn btn-ghost"
                disabled={!card.canApproveAll || busy !== null}
                onClick={() => void discard(card.batchId)}
              >
                {busy === `discard-${card.batchId}` ? "Descartando…" : "Descartar"}
              </button>
            </div>
            {!card.canApproveAll && (
              <p className="note">
                Ainda buscando em {card.runningSources.map((x) => SOURCE_LABELS[x]).join(", ")}.
                Para aprovar tudo de uma vez, espere terminar — ou aprove a fonte pronta na aba dela.
              </p>
            )}
          </section>
        );
      })}

      <ScrollableTabRow label="Fontes de busca" activeKey={tab}
        className="tabs-scroll-plain" rowClassName="tab-row-plain">
        <button
          type="button" role="tab" aria-selected={tab === "criar_lista"}
          className={`btn ${tab === "criar_lista" ? "btn-secondary" : "btn-ghost"}`}
          style={{ flex: "none", whiteSpace: "nowrap" }}
          onClick={() => setTab("criar_lista")}
        >
          Criar lista
        </button>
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
      </ScrollableTabRow>

      {tab === "criar_lista" ? (
        <CreateLeadList
          pendingLeads={data.pendingLeads}
          history={buildLeadListHistory(
            data.tasks, data.batches, data.batchLeads ?? data.pendingLeads)}
          configured={data.configured}
          busy={busy === "create-list"}
          onCreate={(input) => void createList(input)}
        />
      ) : tab === "programar" ? schedulePanel() : sourcePanel(tab)}
    </div>
  );
}
