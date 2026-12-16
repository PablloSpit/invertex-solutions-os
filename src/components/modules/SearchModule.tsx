"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SEARCH_SOURCES } from "@/lib/domain/search";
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

function formatDateTime(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export function SearchModule() {
  const [selected, setSelected] = useState<Record<SearchSource, boolean>>({
    google_maps: true, instagram: true, threads: false, facebook: false, google: false,
  });
  const [quantities, setQuantities] = useState<Record<SearchSource, number>>({
    google_maps: 30, instagram: 30, threads: 30, facebook: 30, google: 30,
  });
  const [niche, setNiche] = useState("");
  const [country, setCountry] = useState("Brasil");
  const [state, setState] = useState("");
  const [city, setCity] = useState("");
  const [data, setData] = useState<SearchState>({ tasks: [], batches: [], pendingLeads: [], configured: true });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const clientRef = useRef(createClient());

  const reload = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    const result = await fetchSearchState(clientRef.current);
    setData(result);
    if (result.error) setError(result.error);
    setLoading(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const result = await fetchSearchState(clientRef.current);
      if (cancelled) return;
      setData(result);
      if (result.error) setError(result.error);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  const hasRunning = data.tasks.some((t) => RUNNING_TASK_STATUSES.includes(t.status));
  useEffect(() => {
    if (!hasRunning) return;
    const timer = setInterval(() => { void reload(true); }, 10000);
    return () => clearInterval(timer);
  }, [hasRunning, reload]);

  const pendingByBatch = useMemo(() => groupPendingByBatch(data.pendingLeads), [data.pendingLeads]);
  const batchIds = useMemo(() => {
    const ids = new Set<string>();
    for (const batch of data.batches) ids.add(batch.id);
    for (const key of pendingByBatch.keys()) if (key) ids.add(key);
    return [...ids];
  }, [data.batches, pendingByBatch]);

  async function queueSearch() {
    setBusy("create");
    setError(null);
    setMessage(null);
    const result = await createSearch(clientRef.current, {
      sources: SEARCH_SOURCES
        .filter((s) => selected[s.id])
        .map((s) => ({ source: s.id, quantity: quantities[s.id] })),
      niche, country, state, city,
    });
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setMessage(
      `Busca criada: ${result.taskCount} tarefa(s) na fila. A Muse executa as fontes e os leads voltam ` +
      "aguardando sua aprovação — nenhum lead entra aprovado automaticamente nem é enviado.",
    );
    await reload(true);
  }

  async function cancel(taskId: string) {
    setBusy(taskId);
    setError(null);
    const result = await cancelSearchTask(clientRef.current, taskId);
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setMessage("Tarefa cancelada.");
    await reload(true);
  }

  async function approve(batchId: string) {
    setBusy(`approve-${batchId}`);
    setError(null);
    setMessage(null);
    const result = await approveSearchBatch(clientRef.current, batchId, data.tasks);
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
    const result = await discardSearchBatch(clientRef.current, batchId, data.tasks);
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setMessage(`Lote descartado: ${result.discarded ?? 0} lead(s) arquivado(s), nada entrou no CRM nem na planilha.`);
    await reload(true);
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Prospecção · segunda opção do menu</p>
        <h1>Buscar</h1>
        <p className="lead">Fontes, fila da Muse e lote aguardando aprovação manual.</p>
        <span className="phase-badge">Busca automática diária às 07h (America/Sao_Paulo)</span>
      </header>
      {!data.configured && (
        <p className="alert alert-warn" role="status">
          <strong>Supabase não conectado neste ambiente.</strong>
          <span>Nenhuma busca é criada nem lida aqui.</span>
        </p>
      )}
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      <section className="card" aria-labelledby="nova-busca">
        <h2 id="nova-busca">Nova busca</h2>
        <fieldset className="field">
          <legend>Fontes e quantidade por fonte (1–30 cada, sem somar)</legend>
          <div className="check-grid">
            {SEARCH_SOURCES.map((source) => (
              <div key={source.id} className="check-card">
                <input
                  type="checkbox"
                  id={`fonte-${source.id}`}
                  checked={selected[source.id]}
                  onChange={(e) => setSelected((c) => ({ ...c, [source.id]: e.target.checked }))}
                />
                <span>
                  <label htmlFor={`fonte-${source.id}`}><strong>{source.label}</strong></label>
                  <small>{source.rule}</small>
                  <label className="field" style={{ marginTop: 8 }}>
                    Quantidade
                    <input
                      type="number" min={1} max={30} disabled={!selected[source.id]}
                      value={quantities[source.id]}
                      onChange={(e) => setQuantities((c) => ({ ...c, [source.id]: Number(e.target.value) }))}
                      aria-label={`Quantidade em ${source.label}`}
                    />
                  </label>
                </span>
              </div>
            ))}
          </div>
        </fieldset>
        <div className="form-grid">
          <label className="field">Nicho
            <input value={niche} onChange={(e) => setNiche(e.target.value)} placeholder="Ex.: barbearia" />
          </label>
          <label className="field">País
            <input value={country} onChange={(e) => setCountry(e.target.value)} placeholder="Ex.: Brasil" />
          </label>
          <label className="field">Estado (UF)
            <input value={state} onChange={(e) => setState(e.target.value.toUpperCase())} placeholder="Ex.: SP" list="ufs" maxLength={2} />
            <datalist id="ufs">{UFS.map((uf) => <option key={uf} value={uf} />)}</datalist>
          </label>
          <label className="field">Cidade
            <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Ex.: São José dos Campos" />
          </label>
        </div>
        <button type="button" className="btn btn-secondary" disabled={busy !== null || !data.configured} onClick={() => void queueSearch()}>
          {busy === "create" ? "Criando tarefas…" : "Criar tarefas na fila"}
        </button>
        <p className="note">
          Filtros obrigatórios: última atividade ≤7 dias (Facebook: post do dono ≤48h), contato confirmado,
          origem marcada e deduplicação. Google Maps/NFC só em São José dos Campos e Jacareí; demais cidades, foco em sites.
        </p>
      </section>

      <section className="card" aria-labelledby="fila">
        <h2 id="fila">Fila da Muse</h2>
        <div className="actions">
          <button type="button" className="btn btn-ghost" disabled={loading} onClick={() => void reload()}>
            Atualizar fila
          </button>
          {hasRunning && <span className="badge">Atualiza sozinha a cada 10s</span>}
        </div>
        {loading ? <p>Carregando fila…</p> : data.tasks.length === 0 ? (
          <p>Nenhuma tarefa de busca ainda. Crie a primeira acima.</p>
        ) : (
          <ul className="rows">
            {data.tasks.map((task) => (
              <li key={task.id} className="row">
                <span>
                  <strong>{task.source ? SOURCE_LABELS[task.source] : "Busca"}</strong>
                  <small>
                    {" "}· {task.niche ?? "sem nicho"} · {[task.city, task.state, task.country].filter(Boolean).join(", ") || "sem região"}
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

      <section className="card" aria-labelledby="lote">
        <h2 id="lote">Lotes aguardando aprovação</h2>
        {loading ? <p>Carregando lotes…</p> : batchIds.length === 0 && data.pendingLeads.length === 0 ? (
          <p>Nenhum lote aguardando aprovação. Quando uma busca terminar, os leads aparecem aqui para você aprovar o lote inteiro.</p>
        ) : (
          <>
            {batchIds.map((batchId) => {
              const batch = data.batches.find((b) => b.id === batchId);
              const leads = pendingByBatch.get(batchId) ?? [];
              const running = batchHasRunningTask(data.tasks, batchId);
              const batchTasks = data.tasks.filter((t) => t.batchId === batchId);
              const summary = batchTasks.length > 0
                ? [...new Set(batchTasks.map((t) => `${t.niche ?? ""} em ${t.city ?? ""}`.trim()))].join(" · ")
                : "";
              return (
                <div key={batchId} style={{ marginBottom: 24 }}>
                  <h3>
                    Lote de {batch ? formatDateTime(batch.createdAt) : "busca"}
                    {summary ? ` — ${summary}` : ""}{" "}
                    <span className="badge">{running ? "Fonte em execução" : STATUS_LABELS[batch?.status ?? "aguardando_aprovacao"]}</span>
                  </h3>
                  {leads.length === 0 ? (
                    <p className="note">{running ? "Busca ainda rodando; os leads aparecem aqui ao terminar." : "Nenhum lead aguardando neste lote."}</p>
                  ) : (
                    <ul className="rows">
                      {leads.map((lead) => (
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
                      ))}
                    </ul>
                  )}
                  <div className="actions">
                    <button
                      type="button" className="btn btn-secondary"
                      disabled={running || leads.length === 0 || busy !== null}
                      onClick={() => void approve(batchId)}
                    >
                      {busy === `approve-${batchId}` ? "Aprovando…" : `Aprovar lote inteiro (${leads.length})`}
                    </button>
                    <button
                      type="button" className="btn btn-ghost"
                      disabled={running || busy !== null}
                      onClick={() => void discard(batchId)}
                    >
                      {busy === `discard-${batchId}` ? "Descartando…" : "Descartar lote"}
                    </button>
                  </div>
                  {running && <p className="note">Aprovação bloqueada enquanto houver fonte na fila ou em execução.</p>}
                </div>
              );
            })}
            {(pendingByBatch.get("")?.length ?? 0) > 0 && (
              <p className="note">
                {pendingByBatch.get("")!.length} lead(s) aguardando aprovação sem lote vinculado — não entram
                pela aprovação de lote; trate em Leads e CRM.
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
