"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  NFC_REVIEW_PRESETS, isNfcLead, nfcReviewInfo, whatsappLink,
  type NfcSearchInput, type NfcWebsiteFilter,
} from "@/lib/domain/nfc-search";
import {
  approveSearchBatch, batchHasRunningTask, cancelSearchTask, createNfcSearch,
  discardSearchBatch, fetchSearchState, groupPendingByBatch, RUNNING_TASK_STATUSES,
  type SearchState,
} from "@/lib/data/search";
import { createClient } from "@/lib/supabase/client";
import { LeadMessagePreview, STATUS_LABELS } from "./shared";

const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];

function formatDateTime(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
}

/**
 * NFC Buscar — plaquinha NFC de avaliação do Google.
 * Somente Google Maps, Brasil inteiro, comércio com poucas avaliações.
 * Fila da Muse + lote aguardando aprovação manual; envio sempre manual
 * pelo WhatsApp/telefone visível do lead.
 */
export function NfcSearchModule() {
  const [form, setForm] = useState<NfcSearchInput>({
    niche: "", country: "Brasil", state: "", city: "", neighborhood: "",
    quantity: 30, maxReviews: 20, minRating: null, maxRating: null,
    website: "qualquer", onlyWhatsapp: true,
  });
  const [customReviews, setCustomReviews] = useState(false);
  const [sender, setSender] = useState("Pablo");
  const [preview, setPreview] = useState<string | null>(null);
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

  useEffect(() => {
    let cancelled = false;
    fetchSearchState(client).then((result) => {
      if (cancelled) return;
      setData(result);
      if (result.error) setError(result.error);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [client]);

  const nfcTasks = useMemo(
    () => data.tasks.filter((t) => t.filters?.nfc_placa === true),
    [data.tasks],
  );
  const hasRunning = nfcTasks.some((t) => RUNNING_TASK_STATUSES.includes(t.status));
  useEffect(() => {
    if (!hasRunning) return;
    const timer = setInterval(() => { void reload(true); }, 10000);
    return () => clearInterval(timer);
  }, [hasRunning, reload]);

  const pendingByBatch = useMemo(() => groupPendingByBatch(data.pendingLeads), [data.pendingLeads]);
  const nfcBatches = useMemo(
    () => data.batches.filter((b) => b.origin === "nfc_buscar"),
    [data.batches],
  );

  const patch = (partial: Partial<NfcSearchInput>) =>
    setForm((current) => ({ ...current, ...partial }));

  async function queueSearch() {
    setBusy("create");
    setError(null);
    setMessage(null);
    const result = await createNfcSearch(client, form);
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setMessage(
      "Busca NFC criada na fila (só Google Maps, até 30 leads). A Muse procura comércio com " +
      `até ${form.maxReviews} avaliações e os leads voltam aguardando sua aprovação — nada é enviado automaticamente.`,
    );
    await reload(true);
  }

  async function cancel(taskId: string) {
    setBusy(taskId);
    setError(null);
    const result = await cancelSearchTask(client, taskId);
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setMessage("Tarefa NFC cancelada.");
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
      `Lote NFC aprovado: ${result.approved ?? 0} lead(s) entraram no CRM marcados como NFC; ` +
      `${result.discarded ?? 0} inelegível(is) e ${result.duplicates ?? 0} repetido(s) descartado(s).${result.warning ? ` ${result.warning}` : ""}`,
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
    setMessage(`Lote NFC descartado: ${result.discarded ?? 0} lead(s) arquivado(s).`);
    await reload(true);
  }

  const leadRow = (lead: (typeof data.pendingLeads)[number]) => {
    const { reviews, rating } = nfcReviewInfo(lead);
    const wa = whatsappLink(lead.phone);
    return (
      <li key={lead.id} className="row">
        <span>
          <strong>{lead.companyName}</strong>{" "}
          {isNfcLead(lead) && <span className="badge">NFC</span>}
          <small>
            {reviews != null ? ` · ${reviews} ${reviews === 1 ? "avaliação" : "avaliações"}` : ""}
            {rating != null ? ` · nota ${rating.toLocaleString("pt-BR")}` : ""}
            {lead.city ? ` · ${lead.city}${lead.state ? `/${lead.state}` : ""}` : ""}
            {lead.niche ? ` · ${lead.niche}` : ""}
            {lead.website ? " · com site" : " · sem site"}
            {lead.phone ? ` · ${lead.phone}` : " · sem telefone"}
          </small>
        </span>
        <span className="actions">
          {wa && (
            <a className="btn btn-ghost" href={wa} target="_blank" rel="noreferrer">
              WhatsApp
            </a>
          )}
          <button
            type="button" className="btn btn-ghost"
            onClick={() => setPreview(preview === lead.id ? null : lead.id)}
          >
            {preview === lead.id ? "Fechar mensagem" : "Ver mensagem NFC"}
          </button>
        </span>
        {preview === lead.id && <LeadMessagePreview lead={lead} senderName={sender} />}
      </li>
    );
  };

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Plaquinha NFC de avaliação · só Google Maps</p>
        <h1>NFC Buscar</h1>
        <p className="lead">
          Comércio com poucas avaliações no Google, em qualquer cidade do Brasil:
          fecha pelo WhatsApp e só entrega a plaquinha.
        </p>
      </header>
      {!data.configured && (
        <p className="alert alert-warn" role="status">
          <strong>Sistema não conectado neste ambiente.</strong>
          <span>Nenhuma busca NFC é criada nem lida aqui.</span>
        </p>
      )}
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      <section className="card" aria-labelledby="nfc-nova">
        <h2 id="nfc-nova">Buscar no Google Maps</h2>
        <p className="note">
          Máximo 30 leads por busca. Poucas avaliações = mais fácil converter na plaquinha:
          o cliente encosta o celular e avalia na hora. Anti-repetição total e aprovação
          manual do lote, igual ao Buscar.
        </p>
        <div className="form-grid">
          <label className="field">Nicho
            <input value={form.niche} onChange={(e) => patch({ niche: e.target.value })} placeholder="Ex.: barbearia" />
          </label>
          <label className="field">País
            <input value={form.country} onChange={(e) => patch({ country: e.target.value })} placeholder="Ex.: Brasil" />
          </label>
          <label className="field">Estado (UF)
            <input
              value={form.state ?? ""} onChange={(e) => patch({ state: e.target.value.toUpperCase() })}
              placeholder="Ex.: SP" list="nfc-ufs" maxLength={2}
            />
            <datalist id="nfc-ufs">{UFS.map((uf) => <option key={uf} value={uf} />)}</datalist>
          </label>
          <label className="field">Cidade
            <input value={form.city} onChange={(e) => patch({ city: e.target.value })} placeholder="Qualquer cidade do Brasil" />
          </label>
          <label className="field">Bairro (opcional)
            <input value={form.neighborhood ?? ""} onChange={(e) => patch({ neighborhood: e.target.value })} placeholder="Ex.: Centro" />
          </label>
          <label className="field">Quantidade (1–30)
            <input
              type="number" min={1} max={30} value={form.quantity}
              onChange={(e) => patch({ quantity: Number(e.target.value) })}
            />
          </label>
          <label className="field">Avaliações no Google
            <select
              value={customReviews ? "personalizado" : String(form.maxReviews)}
              onChange={(e) => {
                if (e.target.value === "personalizado") setCustomReviews(true);
                else { setCustomReviews(false); patch({ maxReviews: Number(e.target.value) }); }
              }}
            >
              {NFC_REVIEW_PRESETS.map((preset) => (
                <option key={preset} value={preset}>Até {preset} avaliações</option>
              ))}
              <option value="personalizado">Personalizado…</option>
            </select>
          </label>
          {customReviews && (
            <label className="field">Máximo de avaliações
              <input
                type="number" min={0} value={form.maxReviews}
                onChange={(e) => patch({ maxReviews: Number(e.target.value) })}
              />
            </label>
          )}
          <label className="field">Nota mínima (opcional)
            <input
              type="number" min={0} max={5} step={0.1} value={form.minRating ?? ""}
              onChange={(e) => patch({ minRating: e.target.value === "" ? null : Number(e.target.value) })}
              placeholder="Ex.: 4,0"
            />
          </label>
          <label className="field">Nota máxima (opcional)
            <input
              type="number" min={0} max={5} step={0.1} value={form.maxRating ?? ""}
              onChange={(e) => patch({ maxRating: e.target.value === "" ? null : Number(e.target.value) })}
              placeholder="Ex.: 5,0"
            />
          </label>
          <label className="field">Site
            <select
              value={form.website}
              onChange={(e) => patch({ website: e.target.value as NfcWebsiteFilter })}
            >
              <option value="qualquer">Com ou sem site</option>
              <option value="sem_site">Sem site</option>
              <option value="com_site">Com site</option>
            </select>
          </label>
          <label className="field">Quem chama (assinatura)
            <select value={sender} onChange={(e) => setSender(e.target.value)}>
              <option value="Pablo">Pablo</option>
              <option value="Matheus">Matheus</option>
            </select>
          </label>
        </div>
        <label className="check-row">
          <input
            type="checkbox" checked={form.onlyWhatsapp}
            onChange={(e) => patch({ onlyWhatsapp: e.target.checked })}
          />
          <span>Somente com WhatsApp/telefone visível (para fechar pelo WhatsApp)</span>
        </label>
        <div className="search-actions">
          <button
            type="button" className="btn btn-primary search-submit"
            disabled={busy !== null || !data.configured}
            onClick={() => void queueSearch()}
          >
            {busy === "create" ? "Criando tarefa…" : "Buscar plaquinha NFC no Maps"}
          </button>
        </div>
      </section>

      <section className="card" aria-labelledby="nfc-fila">
        <h2 id="nfc-fila">Fila NFC</h2>
        <div className="actions">
          <button type="button" className="btn btn-ghost" disabled={loading} onClick={() => void reload()}>
            Atualizar fila
          </button>
          {hasRunning && <span className="badge">Atualiza sozinha a cada 10s</span>}
        </div>
        {loading ? <p>Carregando fila…</p> : nfcTasks.length === 0 ? (
          <p>Nenhuma busca NFC ainda. Crie a primeira acima.</p>
        ) : (
          <ul className="rows">
            {nfcTasks.map((task) => (
              <li key={task.id} className="row">
                <span>
                  <strong>{task.niche ?? "sem nicho"}</strong>
                  <small>
                    {" "}· {[typeof task.filters.bairro === "string" ? task.filters.bairro : null, task.city, task.state, task.country].filter(Boolean).join(", ") || "sem região"}
                    {" "}· até {task.quantity ?? "—"} · máx. {String(task.filters.max_avaliacoes ?? "—")} avaliações
                    {task.filters.somente_com_whatsapp === true ? " · só WhatsApp" : ""}
                    {" "}· {STATUS_LABELS[task.status] ?? task.status}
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

      <section className="card" aria-labelledby="nfc-lote">
        <h2 id="nfc-lote">Lote NFC aguardando aprovação</h2>
        {loading ? <p>Carregando lotes…</p> : nfcBatches.length === 0 ? (
          <p>Nenhum lote NFC aguardando aprovação. Quando a busca terminar, os leads aparecem aqui com avaliações, nota e WhatsApp.</p>
        ) : nfcBatches.map((batch) => {
          const leads = pendingByBatch.get(batch.id) ?? [];
          const running = batchHasRunningTask(data.tasks, batch.id);
          return (
            <div key={batch.id} style={{ marginBottom: 24 }}>
              <h3>
                Lote NFC de {formatDateTime(batch.createdAt)}{" "}
                <span className="badge">{running ? "Busca em execução" : STATUS_LABELS[batch.status]}</span>
              </h3>
              {leads.length === 0 ? (
                <p className="note">{running ? "Busca ainda rodando; os leads aparecem aqui ao terminar." : "Nenhum lead aguardando neste lote."}</p>
              ) : (
                <ul className="rows">{leads.map(leadRow)}</ul>
              )}
              <div className="actions">
                <button
                  type="button" className="btn btn-secondary"
                  disabled={running || leads.length === 0 || busy !== null}
                  onClick={() => void approve(batch.id)}
                >
                  {busy === `approve-${batch.id}` ? "Aprovando…" : `Aprovar lote NFC (${leads.length})`}
                </button>
                <button
                  type="button" className="btn btn-ghost"
                  disabled={running || busy !== null}
                  onClick={() => void discard(batch.id)}
                >
                  {busy === `discard-${batch.id}` ? "Descartando…" : "Descartar lote"}
                </button>
              </div>
              {running && <p className="note">Aprovação bloqueada enquanto a busca estiver na fila ou em execução.</p>}
            </div>
          );
        })}
      </section>
    </div>
  );
}
