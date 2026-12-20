"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  buildApproachScript, formatKm, googleMapsRouteUrl, idealProduct,
  IDEAL_PRODUCT_LABELS, planRoute, profileSnapshot, wazeUrl,
  PROXIMO_RADIUS_MAX_KM, PROXIMO_RADIUS_MIN_KM, type GeoPoint,
} from "@/lib/domain/proximo-lead";
import {
  approveSearchBatch, batchHasRunningTask, cancelSearchTask,
  createProximoLeadSearch, discardSearchBatch, fetchSearchState,
  groupPendingByBatch, RUNNING_TASK_STATUSES, type SearchState,
} from "@/lib/data/search";
import { createClient } from "@/lib/supabase/client";
import { STATUS_LABELS } from "./shared";

function formatDateTime(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
}

/**
 * Próximo Lead — prospecção presencial a partir da localização atual.
 * Nicho + raio de 1 a 14 km no Google Maps; a Muse devolve os
 * estabelecimentos aguardando aprovação e a tela monta a rota estratégica
 * (parada mais perto primeiro) com script de abordagem por Perfil Google.
 * Foco: plaquinha NFC de avaliação; perfil precário, NFC + Otimização.
 */
export function ProximoLeadModule() {
  const [origin, setOrigin] = useState<GeoPoint | null>(null);
  const [locating, setLocating] = useState(false);
  const [niche, setNiche] = useState("");
  const [radiusKm, setRadiusKm] = useState(5);
  const [quantity, setQuantity] = useState(30);
  const [sender, setSender] = useState("Pablo");
  const [scriptOpen, setScriptOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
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
    () => data.tasks.filter((t) => t.filters?.proximo_lead === true),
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
    () => data.batches.filter((b) => b.origin === "proximo_lead"),
    [data.batches],
  );

  function locate() {
    setError(null);
    if (!("geolocation" in navigator)) {
      setError("Este aparelho/navegador não oferece localização. Abra pelo celular com GPS.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        setOrigin({ lat: position.coords.latitude, lng: position.coords.longitude });
        setMessage("Localização atual ativada. Agora escolha o nicho e o raio e busque.");
      },
      () => {
        setLocating(false);
        setError("Localização não liberada. Toque em permitir quando o aparelho perguntar e tente de novo.");
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  }

  async function queueSearch() {
    setBusy("create");
    setError(null);
    setMessage(null);
    const result = await createProximoLeadSearch(client, { niche, radiusKm, quantity, origin });
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setMessage(
      `Busca criada: ${niche.trim()} num raio de ${radiusKm} km da sua localização. ` +
      "Quando voltar, a rota aparece aqui ordenada com o script de cada parada — nada é enviado automaticamente.",
    );
    await reload(true);
  }

  async function cancel(taskId: string) {
    setBusy(taskId);
    setError(null);
    const result = await cancelSearchTask(client, taskId);
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setMessage("Busca cancelada.");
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
      `Rota aprovada: ${result.approved ?? 0} lead(s) entraram no CRM; ` +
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
    setMessage(`Rota descartada: ${result.discarded ?? 0} lead(s) arquivado(s).`);
    await reload(true);
  }

  async function copyScript(leadId: string, script: string) {
    try {
      await navigator.clipboard.writeText(script);
      setCopied(leadId);
    } catch {
      setError("Não consegui copiar neste aparelho. Abra o script e leia na tela.");
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Prospecção presencial · só Google Maps</p>
        <h1>Próximo Lead</h1>
        <p className="lead">
          Ative sua localização, escolha o nicho e o raio: o sistema acha os
          estabelecimentos perto de você, monta a rota parada a parada e o
          script de abordagem de cada um. Foco: plaquinha NFC de avaliação.
        </p>
      </header>
      {!data.configured && (
        <p className="alert alert-warn" role="status">
          <strong>Sistema não conectado neste ambiente.</strong>
          <span>Nenhuma busca é criada nem lida aqui.</span>
        </p>
      )}
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      <section className="card" aria-labelledby="proximo-nova">
        <h2 id="proximo-nova">Buscar perto de mim</h2>
        <div className="actions">
          <button type="button" className="btn btn-secondary" disabled={locating} onClick={locate}>
            {locating ? "Localizando…" : origin ? "Atualizar minha localização" : "Ativar localização atual"}
          </button>
          {origin && <span className="badge">Localização ativa</span>}
        </div>
        <div className="form-grid">
          <label className="field">Nicho
            <input value={niche} onChange={(e) => setNiche(e.target.value)} placeholder="Ex.: barbearia" />
          </label>
          <label className="field">Raio: {radiusKm} km
            <input
              type="range" min={PROXIMO_RADIUS_MIN_KM} max={PROXIMO_RADIUS_MAX_KM} step={1}
              value={radiusKm} onChange={(e) => setRadiusKm(Number(e.target.value))}
            />
          </label>
          <label className="field">Quantidade (1–30)
            <input
              type="number" min={1} max={30} value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
            />
          </label>
          <label className="field">Quem visita (assinatura do script)
            <select value={sender} onChange={(e) => setSender(e.target.value)}>
              <option value="Pablo">Pablo</option>
              <option value="Matheus">Matheus</option>
            </select>
          </label>
        </div>
        <p className="note">
          Raio de 1 a 14 km da sua posição. Perfil precário ou desatualizado
          recebe oferta de plaquinha NFC + Otimização Google; os demais, foco
          na plaquinha de avaliação.
        </p>
        <div className="search-actions">
          <button
            type="button" className="btn btn-primary search-submit"
            disabled={busy !== null || !data.configured}
            onClick={() => void queueSearch()}
          >
            {busy === "create" ? "Criando busca…" : "Buscar próximo lead no Maps"}
          </button>
        </div>
      </section>

      <section className="card" aria-labelledby="proximo-fila">
        <h2 id="proximo-fila">Buscas</h2>
        <div className="actions">
          <button type="button" className="btn btn-ghost" disabled={loading} onClick={() => void reload()}>
            Atualizar
          </button>
          {hasRunning && <span className="badge">Atualiza sozinha a cada 10s</span>}
        </div>
        {loading ? <p>Carregando…</p> : tasks.length === 0 ? (
          <p>Nenhuma busca ainda. Ative a localização e crie a primeira acima.</p>
        ) : (
          <ul className="rows">
            {tasks.map((task) => (
              <li key={task.id} className="row">
                <span>
                  <strong>{task.niche ?? "sem nicho"}</strong>
                  <small>
                    {" "}· raio {String(task.filters.raio_km ?? "—")} km
                    {" "}· até {task.quantity ?? "—"}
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

      <section className="card" aria-labelledby="proximo-rota">
        <h2 id="proximo-rota">Rota estratégica</h2>
        {loading ? <p>Carregando rotas…</p> : batches.length === 0 ? (
          <p>Nenhuma rota aguardando. Quando a busca terminar, as paradas aparecem aqui na ordem de visita, com distância e script.</p>
        ) : batches.map((batch) => {
          const leads = pendingByBatch.get(batch.id) ?? [];
          const running = batchHasRunningTask(data.tasks, batch.id);
          const task = data.tasks.find((t) => t.batchId === batch.id);
          const batchOrigin: GeoPoint | null =
            typeof task?.filters.latitude === "number" && typeof task?.filters.longitude === "number"
              ? { lat: task.filters.latitude, lng: task.filters.longitude }
              : origin;
          const stops = batchOrigin ? planRoute(batchOrigin, leads) : [];
          const routePoints = stops.flatMap((stop) => (stop.coords ? [stop.coords] : []));
          const totalKm = stops.reduce<number | null>(
            (acc, stop) => (stop.totalKm != null ? stop.totalKm : acc), null,
          );
          return (
            <div key={batch.id} style={{ marginBottom: 24 }}>
              <h3>
                Rota de {formatDateTime(batch.createdAt)} — {task?.niche ?? "nicho"} · raio {String(task?.filters.raio_km ?? "—")} km{" "}
                <span className="badge">{running ? "Busca em execução" : STATUS_LABELS[batch.status]}</span>
              </h3>
              {leads.length === 0 ? (
                <p className="note">{running ? "Busca ainda rodando; as paradas aparecem aqui ao terminar." : "Nenhum estabelecimento aguardando nesta rota."}</p>
              ) : !batchOrigin ? (
                <p className="note">Ative a localização para ordenar a rota desta busca.</p>
              ) : (
                <>
                  <p className="note">
                    {stops.length} parada(s){totalKm != null ? ` · rota de ${formatKm(totalKm)}` : ""},
                    da mais perto para a mais longe, sem voltar caminho.
                  </p>
                  <div className="actions">
                    {routePoints.length > 0 && (
                      <a
                        className="btn btn-secondary"
                        href={googleMapsRouteUrl(batchOrigin, routePoints)}
                        target="_blank" rel="noreferrer"
                      >
                        Abrir rota no Google Maps
                      </a>
                    )}
                  </div>
                  <ol className="rows">
                    {stops.map((stop, index) => {
                      const lead = stop.lead;
                      const snapshot = profileSnapshot(lead);
                      const product = idealProduct(snapshot);
                      const script = buildApproachScript({
                        companyName: lead.companyName, niche: lead.niche, snapshot, senderName: sender,
                      });
                      const address = lead.address ??
                        (typeof lead.otherLinks?.endereco === "string" ? lead.otherLinks.endereco : null);
                      return (
                        <li key={lead.id} className="row">
                          <span>
                            <strong>{index + 1}. {lead.companyName}</strong>{" "}
                            <span className="badge">{IDEAL_PRODUCT_LABELS[product]}</span>
                            <small>
                              {stop.legKm != null ? ` · ${formatKm(stop.legKm)} da parada anterior` : " · sem coordenadas"}
                              {snapshot.reviews != null ? ` · ${snapshot.reviews} avaliações` : ""}
                              {snapshot.rating != null ? ` · nota ${snapshot.rating.toLocaleString("pt-BR")}` : ""}
                              {snapshot.photos != null ? ` · ${snapshot.photos} fotos` : ""}
                              {address ? ` · ${address}` : lead.city ? ` · ${lead.city}` : ""}
                              {lead.phone ? ` · ${lead.phone}` : ""}
                            </small>
                          </span>
                          <span className="actions">
                            {stop.coords && (
                              <a className="btn btn-ghost" href={wazeUrl(stop.coords)} target="_blank" rel="noreferrer">
                                Ir no Waze
                              </a>
                            )}
                            <button
                              type="button" className="btn btn-ghost"
                              onClick={() => setScriptOpen(scriptOpen === lead.id ? null : lead.id)}
                            >
                              {scriptOpen === lead.id ? "Fechar script" : "Script de abordagem"}
                            </button>
                            <button
                              type="button" className="btn btn-ghost"
                              onClick={() => void copyScript(lead.id, script)}
                            >
                              {copied === lead.id ? "Copiado" : "Copiar script"}
                            </button>
                          </span>
                          {scriptOpen === lead.id && (
                            <div className="note" style={{ whiteSpace: "pre-line" }}>{script}</div>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </>
              )}
              <div className="actions">
                <button
                  type="button" className="btn btn-secondary"
                  disabled={running || leads.length === 0 || busy !== null}
                  onClick={() => void approve(batch.id)}
                >
                  {busy === `approve-${batch.id}` ? "Aprovando…" : `Aprovar rota (${leads.length})`}
                </button>
                <button
                  type="button" className="btn btn-ghost"
                  disabled={running || busy !== null}
                  onClick={() => void discard(batch.id)}
                >
                  {busy === `discard-${batch.id}` ? "Descartando…" : "Descartar rota"}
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
