import { friendlyError } from "@/lib/domain/display-text";
"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  OTIMIZACAO_REVIEW_PRESETS, isOtimizacaoLead, otimizacaoProfileInfo,
  type OtimizacaoPhotoFilter, type OtimizacaoSearchInput,
} from "@/lib/domain/otimizacao-search";
import { nfcReviewInfo, whatsappLink, type NfcWebsiteFilter } from "@/lib/domain/nfc-search";
import {
  approveSearchBatch, batchHasRunningTask, cancelSearchTask, createOtimizacaoSearch,
  discardSearchBatch, fetchSearchState, groupPendingByBatch, RUNNING_TASK_STATUSES,
  type SearchState,
} from "@/lib/data/search";
import { createClient } from "@/lib/supabase/client";
import { LeadMessagePreview, StarRatingFilter, STATUS_LABELS } from "./shared";
import { COUNTRIES, countryByCode, countryByName, regionsFor } from "@/lib/domain/countries";

const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];

function formatDateTime(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
}

/**
 * Otimização Buscar — perfil do Google mal cuidado (fotos fracas/
 * desatualizadas, informações erradas/incompletas, poucas avaliações).
 * Somente Google Maps, Brasil inteiro; fila da Muse + lote aguardando
 * aprovação manual; envio sempre manual pelo WhatsApp do lead.
 */
export function OtimizacaoSearchModule() {
  const [form, setForm] = useState<OtimizacaoSearchInput>({
    niche: "", country: "Brasil", state: "", city: "", neighborhood: "",
    quantity: 30, maxReviews: 50, minRating: null, maxRating: null,
    website: "qualquer", onlyWhatsapp: true,
    photoFilter: "poucas_fotos", maxPhotos: 5,
    onlyIncompleteProfile: false, onlyOutdatedPhotos: false,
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

  const tasks = useMemo(
    () => data.tasks.filter((t) => t.filters?.otimizacao_google === true),
    [data.tasks],
  );
  const hasRunning = tasks.some((t) => RUNNING_TASK_STATUSES.includes(t.status));
  useEffect(() => {
    if (!hasRunning) return;
    const timer = setInterval(() => { void reload(true); }, 10000);
    return () => clearInterval(timer);
  }, [hasRunning, reload]);

  const pendingByBatch = useMemo(() => groupPendingByBatch(data.pendingLeads), [data.pendingLeads]);
  const batches = useMemo(
    () => data.batches.filter((b) => b.origin === "otimizacao_buscar"),
    [data.batches],
  );

  const patch = (partial: Partial<OtimizacaoSearchInput>) =>
    setForm((current) => ({ ...current, ...partial }));

  async function queueSearch() {
    setBusy("create");
    setError(null);
    setMessage(null);
    const result = await createOtimizacaoSearch(client, form);
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setMessage(
      "Busca de otimização criada na fila (só Google Maps, até 30 leads). A Muse procura " +
      "perfil mal cuidado e os leads voltam aguardando sua aprovação — nada é enviado automaticamente.",
    );
    await reload(true);
  }

  async function cancel(taskId: string) {
    setBusy(taskId);
    setError(null);
    const result = await cancelSearchTask(client, taskId);
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setMessage("Tarefa de otimização cancelada.");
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
      `Lote aprovado: ${result.approved ?? 0} lead(s) entraram no CRM marcados como Otimização; ` +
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
    setMessage(`Lote descartado: ${result.discarded ?? 0} lead(s) arquivado(s).`);
    await reload(true);
  }

  const leadRow = (lead: (typeof data.pendingLeads)[number]) => {
    const { reviews, rating } = nfcReviewInfo(lead);
    const profile = otimizacaoProfileInfo(lead);
    const wa = whatsappLink(lead.phone);
    return (
      <li key={lead.id} className="row">
        <span>
          <strong>{lead.companyName}</strong>{" "}
          {isOtimizacaoLead(lead) && <span className="badge">Otimização</span>}
          <small>
            {reviews != null ? ` · ${reviews} ${reviews === 1 ? "avaliação" : "avaliações"}` : ""}
            {rating != null ? ` · nota ${rating.toLocaleString("pt-BR")}` : ""}
            {profile.photos != null ? ` · ${profile.photos} ${profile.photos === 1 ? "foto" : "fotos"}` : ""}
            {profile.outdatedPhotos ? " · fotos desatualizadas" : ""}
            {profile.incomplete ? " · perfil incompleto" : ""}
            {profile.problems.length > 0 ? ` · ${profile.problems.join(", ")}` : ""}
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
            {preview === lead.id ? "Fechar mensagem" : "Ver mensagem de otimização"}
          </button>
        </span>
        {preview === lead.id && <LeadMessagePreview lead={lead} senderName={sender} />}
      </li>
    );
  };

  const check = (
    label: string, checked: boolean, onChange: (value: boolean) => void,
  ) => (
    <label className="check-row">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Otimização do perfil do Google · só Google Maps</p>
        <h1>Otimização Buscar</h1>
        <p className="lead">Perfil mal cuidado no Google vira venda de otimização.</p>
      </header>
      {!data.configured && (
        <p className="alert alert-warn" role="status">
          <strong>Sistema não conectado neste ambiente.</strong>
          <span>Nenhuma busca de otimização é criada nem lida aqui.</span>
        </p>
      )}
      {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      <section className="card" aria-labelledby="otim-nova">
        <h2 id="otim-nova">Buscar no Google Maps</h2>
        <p className="note">
          Máximo 30 leads por busca. O alvo é perfil que espanta cliente: sem foto ou com
          poucas fotos, foto desatualizada, horário/categoria/descrição errados e poucas
          avaliações. Anti-repetição total e aprovação manual do lote, igual ao Buscar.
        </p>
        <div className="form-grid">
          <label className="field">Nicho
            <input value={form.niche} onChange={(e) => patch({ niche: e.target.value })} placeholder="Ex.: restaurante" />
          </label>
          <label className="field">País
            <select value={countryByName(form.country)?.code ?? "BR"}
              onChange={(e) => patch({ country: countryByCode(e.target.value).name, state: "" })}>
              {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name} ({c.code})</option>)}
            </select>
          </label>
          <label className="field">Estado/região
            <input
              value={form.state ?? ""} onChange={(e) => patch({ state: e.target.value })}
              placeholder="Ex.: SP, Texas, Andaluzia" list="otim-ufs"
            />
            <datalist id="otim-ufs">
              {(regionsFor(countryByName(form.country) ?? countryByCode("BR")).length
                ? regionsFor(countryByName(form.country) ?? countryByCode("BR")) : UFS)
                .map((uf) => <option key={uf} value={uf} />)}
            </datalist>
          </label>
          <label className="field">Cidade
            <input value={form.city} onChange={(e) => patch({ city: e.target.value })} placeholder="Cidade no país selecionado" />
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
              value={customReviews ? "personalizado" : form.maxReviews == null ? "sem_limite" : String(form.maxReviews)}
              onChange={(e) => {
                if (e.target.value === "personalizado") setCustomReviews(true);
                else if (e.target.value === "sem_limite") { setCustomReviews(false); patch({ maxReviews: null }); }
                else { setCustomReviews(false); patch({ maxReviews: Number(e.target.value) }); }
              }}
            >
              {OTIMIZACAO_REVIEW_PRESETS.map((preset) => (
                <option key={preset} value={preset}>Até {preset} avaliações</option>
              ))}
              <option value="sem_limite">Sem limite de avaliações</option>
              <option value="personalizado">Personalizado…</option>
            </select>
          </label>
          {customReviews && (
            <label className="field">Máximo de avaliações
              <input
                type="number" min={0} value={form.maxReviews ?? ""}
                onChange={(e) => patch({ maxReviews: e.target.value === "" ? null : Number(e.target.value) })}
              />
            </label>
          )}
          <label className="field">Fotos do perfil
            <select
              value={form.photoFilter}
              onChange={(e) => patch({ photoFilter: e.target.value as OtimizacaoPhotoFilter })}
            >
              <option value="poucas_fotos">Poucas fotos</option>
              <option value="sem_foto">Sem foto</option>
              <option value="qualquer">Qualquer quantidade</option>
            </select>
          </label>
          {form.photoFilter === "poucas_fotos" && (
            <label className="field">Máximo de fotos
              <input
                type="number" min={1} max={100} value={form.maxPhotos}
                onChange={(e) => patch({ maxPhotos: Number(e.target.value) })}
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
          <StarRatingFilter value={form.maxRating ?? null} onChange={(v) => patch({ maxRating: v })} />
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
        {check("Somente perfil incompleto ou com informação errada (horário, categoria, descrição)",
          form.onlyIncompleteProfile, (v) => patch({ onlyIncompleteProfile: v }))}
        {check("Somente fotos desatualizadas ou feias",
          form.onlyOutdatedPhotos, (v) => patch({ onlyOutdatedPhotos: v }))}
        {check("Somente com WhatsApp/telefone visível (para fechar pelo WhatsApp)",
          form.onlyWhatsapp, (v) => patch({ onlyWhatsapp: v }))}
        <div className="search-actions">
          <button
            type="button" className="btn btn-primary search-submit"
            disabled={busy !== null || !data.configured}
            onClick={() => void queueSearch()}
          >
            {busy === "create" ? "Criando tarefa…" : "Buscar perfil para otimizar no Maps"}
          </button>
        </div>
      </section>

      <section className="card" aria-labelledby="otim-fila">
        <h2 id="otim-fila">Fila de otimização</h2>
        <div className="actions">
          <button type="button" className="btn btn-ghost" disabled={loading} onClick={() => void reload()}>
            Atualizar fila
          </button>
          {hasRunning && <span className="badge">Atualiza sozinha a cada 10s</span>}
        </div>
        {loading ? <p>Carregando fila…</p> : tasks.length === 0 ? (
          <p>Nenhuma busca de otimização ainda. Crie a primeira acima.</p>
        ) : (
          <ul className="rows">
            {tasks.map((task) => (
              <li key={task.id} className="row">
                <span>
                  <strong>{task.niche ?? "sem nicho"}</strong>
                  <small>
                    {" "}· {[typeof task.filters.bairro === "string" ? task.filters.bairro : null, task.city, task.state, task.country].filter(Boolean).join(", ") || "sem região"}
                    {" "}· até {task.quantity ?? "—"}
                    {typeof task.filters.max_avaliacoes === "number" ? ` · máx. ${task.filters.max_avaliacoes} avaliações` : ""}
                    {task.filters.fotos === "sem_foto" ? " · sem foto" : ""}
                    {task.filters.fotos === "poucas_fotos" ? ` · máx. ${String(task.filters.max_fotos ?? "—")} fotos` : ""}
                    {task.filters.somente_perfil_incompleto === true ? " · perfil incompleto" : ""}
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

      <section className="card" aria-labelledby="otim-lote">
        <h2 id="otim-lote">Lote aguardando aprovação</h2>
        {loading ? <p>Carregando lotes…</p> : batches.length === 0 ? (
          <p>Nenhum lote de otimização aguardando aprovação. Quando a busca terminar, os leads aparecem aqui com avaliações, fotos e problemas do perfil.</p>
        ) : batches.map((batch) => {
          const leads = pendingByBatch.get(batch.id) ?? [];
          const running = batchHasRunningTask(data.tasks, batch.id);
          return (
            <div key={batch.id} style={{ marginBottom: 24 }}>
              <h3>
                Lote de {formatDateTime(batch.createdAt)}{" "}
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
                  {busy === `approve-${batch.id}` ? "Aprovando…" : `Aprovar lote (${leads.length})`}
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
