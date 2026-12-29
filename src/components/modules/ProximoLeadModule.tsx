"use client";
import { useAccount } from "@/lib/client/account";
import { confirmar } from "@/components/ui/confirm";
import { plural } from "@/lib/domain/plural";
import { displayLabel, friendlyError } from "@/lib/domain/display-text";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildApproachScript, destinationFromFilters, formatKm, googleMapsRouteUrl,
  idealProduct, IDEAL_PRODUCT_LABELS, parseGeocodeResult, planRoute,
  profileSnapshot, suggestDestinationIcon, validateSavedDestination, wazeUrl,
  distanceKm, nextStopIndex, projectRoutePoints, routeProgress,
  DESTINATION_ICONS, DESTINATION_ICON_LABELS,
  PROXIMO_RADIUS_MAX_KM, PROXIMO_RADIUS_MIN_KM,
  type DestinationIcon, type FinalDestination, type GeoPoint, type SavedDestination,
} from "@/lib/domain/proximo-lead";
import {
  deleteSavedDestination, fetchSavedDestinations, saveDestination,
} from "@/lib/data/savedDestinations";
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

/** Ícone do destaque de destino, desenhado em SVG próprio. */
function DestinationIconGlyph({ icon, size = 26 }: { icon: DestinationIcon; size?: number }) {
  const paths: Record<DestinationIcon, string> = {
    casa: "M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
    trabalho: "M4 8h16v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zm5 0V6a3 3 0 0 1 3-3h0a3 3 0 0 1 3 3v2m-11 5h16",
    familia: "M12 20s-7-4.3-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.7-9 9-9 9z",
    academia: "M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10",
    mercado: "M4 5h2l2.4 11h9.8L20 8H7m2 12a1.6 1.6 0 1 0 0 .01M17 20a1.6 1.6 0 1 0 0 .01",
    escola: "M12 5 2 10l10 5 10-5zm-6 3v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5M22 10v6",
    igreja: "M12 3v4M10 5h4M6 21v-8l6-4 6 4v8m-9 0v-4a3 3 0 0 1 6 0v4M4 21h16",
    outro: "M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10zm0-8a2.2 2.2 0 1 0 0-4.4A2.2 2.2 0 0 0 12 13z",
  };
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[icon]} />
    </svg>
  );
}

/** Mapa esquemático da rota: pinos numerados, linha do trajeto e GPS ao vivo. */
function RouteMap({ origin, live, stops, currentIndex, visited, destination }: {
  origin: GeoPoint; live: GeoPoint | null;
  stops: { coords: GeoPoint | null; lead: { companyName: string } }[];
  currentIndex: number; visited: Set<number>; destination: FinalDestination | null;
}) {
  const stopPoints = stops.flatMap((stop) => (stop.coords ? [stop.coords] : []));
  const all = [origin, ...(live ? [live] : []), ...stopPoints,
    ...(destination?.coords ? [destination.coords] : [])];
  const projected = projectRoutePoints(all);
  const originPt = projected[0];
  const livePt = live ? projected[1] : null;
  const stopPts = projected.slice(live ? 2 : 1, (live ? 2 : 1) + stopPoints.length);
  const destPt = destination?.coords ? projected[projected.length - 1] : null;
  const line = [originPt, ...stopPts, ...(destPt ? [destPt] : [])]
    .map((pt) => `${pt.x},${pt.y}`).join(" ");
  const pinByStop = new Map<number, number>();
  stops.forEach((stop, index) => { if (stop.coords) pinByStop.set(index, pinByStop.size); });
  return (
    <svg viewBox="0 0 640 420" role="img" aria-label="Mapa da rota com paradas numeradas"
      style={{ width: "100%", height: "auto", borderRadius: 16, background: "#eef3ea", border: "1px solid var(--border-strong)" }}>
      {Array.from({ length: 9 }, (_, i) => (
        <line key={`v${i}`} x1={i * 80} y1="0" x2={i * 80} y2="420" stroke="#ffffff" strokeWidth="10" />
      ))}
      {Array.from({ length: 6 }, (_, i) => (
        <line key={`h${i}`} x1="0" y1={i * 84} x2="640" y2={i * 84} stroke="#ffffff" strokeWidth="10" />
      ))}
      <polyline points={line} fill="none" stroke="#0057FF" strokeWidth="5"
        strokeLinejoin="round" strokeLinecap="round" strokeDasharray="1 0" opacity="0.9" />
      <circle cx={originPt.x} cy={originPt.y} r="11" fill="#0A1628" stroke="#fff" strokeWidth="3" />
      <text x={originPt.x} y={originPt.y + 4} textAnchor="middle" fontSize="11" fill="#fff" fontWeight="800">Eu</text>
      {stops.map((stop, index) => {
        if (!stop.coords) return null;
        const pt = stopPts[pinByStop.get(index) ?? 0];
        const isCurrent = index === currentIndex;
        const done = visited.has(index);
        return (
          <g key={index}>
            <circle cx={pt.x} cy={pt.y} r={isCurrent ? 19 : 15}
              fill={done ? "#5B6B82" : isCurrent ? "#D92D20" : "#0057FF"} stroke="#fff" strokeWidth="3" />
            <text x={pt.x} y={pt.y + 5} textAnchor="middle" fontSize="13" fill="#fff" fontWeight="800">
              {done ? "✓" : index + 1}
            </text>
          </g>
        );
      })}
      {destPt && destination && (
        <g>
          <circle cx={destPt.x} cy={destPt.y} r="16" fill="#12805c" stroke="#fff" strokeWidth="3" />
          <text x={destPt.x} y={destPt.y + 5} textAnchor="middle" fontSize="12" fill="#fff" fontWeight="800">⌂</text>
        </g>
      )}
      {livePt && (
        <g>
          <circle cx={livePt.x} cy={livePt.y} r="16" fill="#0057FF" opacity="0.25" />
          <circle cx={livePt.x} cy={livePt.y} r="8" fill="#0057FF" stroke="#fff" strokeWidth="3" />
        </g>
      )}
    </svg>
  );
}

/**
 * Próximo Lead — prospecção presencial a partir da localização atual.
 * Nicho + raio de 1 a 14 km no Google Maps; a Muse devolve os
 * estabelecimentos aguardando aprovação e a tela monta a rota estratégica
 * (parada mais perto primeiro) com script de abordagem por Perfil Google.
 * Foco: plaquinha NFC de avaliação; perfil precário, NFC + Otimização.
 */
/** 1: sem permissão; 2: aparelho sem posição; 3: demorou demais. */
function locationErrorText(code: number): string {
  if (code === 1) {
    return navigator.userAgent.includes("InVertexApp")
      ? "Esta versão do aplicativo não libera a localização. Abra o Próximo Lead pelo Chrome do celular."
      : "Localização não liberada. Permita a localização para este site e tente de novo.";
  }
  return "O aparelho não encontrou a sua posição. Ligue a localização do celular e tente de novo.";
}

export function ProximoLeadModule() {
  const [origin, setOrigin] = useState<GeoPoint | null>(null);
  const [locating, setLocating] = useState(false);
  const [niche, setNiche] = useState("");
  const [radiusKm, setRadiusKm] = useState(5);
  const [quantity, setQuantity] = useState(30);
  const account = useAccount();
  const [senderChoice, setSender] = useState<string | null>(null);
  const sender = senderChoice ?? account.partner ?? "Pablo";
  const [savedDestinations, setSavedDestinations] = useState<SavedDestination[]>([]);
  const [destination, setDestination] = useState<FinalDestination | null>(null);
  const [destLabel, setDestLabel] = useState("");
  const [destIcon, setDestIcon] = useState<DestinationIcon>("casa");
  const [iconTouched, setIconTouched] = useState(false);
  const [destAddress, setDestAddress] = useState("");
  const [editingDestId, setEditingDestId] = useState<string | null>(null);
  const [confirmDeleteDestId, setConfirmDeleteDestId] = useState<string | null>(null);
  const [geocoding, setGeocoding] = useState(false);
  const [scriptOpen, setScriptOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [data, setData] = useState<SearchState>({ tasks: [], batches: [], pendingLeads: [], configured: true });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [client] = useState(() => createClient());
  const [live, setLive] = useState<GeoPoint | null>(null);
  const [gpsOn, setGpsOn] = useState(false);
  const [routeNotice, setRouteNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const routeRef = useRef<HTMLElement>(null);
  const [visitedByBatch, setVisitedByBatch] = useState<Record<string, number[]>>(() => {
    try { return JSON.parse(localStorage.getItem("proximo-lead-visitadas") ?? "{}"); }
    catch { return {}; }
  });

  useEffect(() => {
    if (!gpsOn || !("geolocation" in navigator)) return;
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const point = { lat: position.coords.latitude, lng: position.coords.longitude };
        setLive(point); setOrigin(point);
      },
      (failure) => {
        setError(locationErrorText(failure.code));
        if (failure.code === 1) setGpsOn(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [gpsOn]);

  function markVisited(batchId: string, index: number) {
    setVisitedByBatch((prev) => {
      const next = { ...prev, [batchId]: [...new Set([...(prev[batchId] ?? []), index])] };
      try { localStorage.setItem("proximo-lead-visitadas", JSON.stringify(next)); } catch { /* segue sem salvar */ }
      return next;
    });
  }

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
    fetchSavedDestinations(client).then((result) => {
      if (!cancelled && !result.error) setSavedDestinations(result.destinations);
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
    const timer = setInterval(() => { void reload(true); }, 3000);
    return () => clearInterval(timer);
  }, [hasRunning, reload]);

  const pendingByBatch = useMemo(() => groupPendingByBatch(data.pendingLeads), [data.pendingLeads]);
  const batches = useMemo(
    // Rota aprovada ou descartada sai da lista: só fica o que espera decisão.
    () => data.batches.filter((b) => b.origin === "proximo_lead"
      && ["em_execucao", "aguardando_aprovacao"].includes(b.status)),
    [data.batches],
  );

  function locate() {
    setError(null);
    if (!("geolocation" in navigator)) {
      setError("Este aparelho/navegador não oferece localização. Abra pelo celular com GPS.");
      return;
    }
    setLocating(true);
    // Dentro de casa o GPS preciso pode não responder: tenta de novo pela rede.
    const ask = (precise: boolean) => navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        setOrigin({ lat: position.coords.latitude, lng: position.coords.longitude });
        setMessage("Localização atual ativada. Agora escolha o nicho e o raio e busque.");
      },
      (failure) => {
        if (precise && failure.code !== 1) { ask(false); return; }
        setLocating(false);
        setError(locationErrorText(failure.code));
      },
      { enableHighAccuracy: precise, timeout: 15000, maximumAge: 60000 },
    );
    ask(true);
  }

  function applyDestination(saved: SavedDestination) {
    setDestination({ label: saved.label, icon: saved.icon, address: saved.address, coords: saved.coords });
    setDestLabel(saved.label);
    setDestIcon(saved.icon ?? "outro");
    setIconTouched(true);
    setDestAddress(saved.address);
    setEditingDestId(null);
    setConfirmDeleteDestId(null);
    setMessage(`Destino final: ${saved.label}. A rota termina na parada mais perto dele.`);
  }

  function clearDestination() {
    setDestination(null);
    setDestLabel("");
    setDestIcon("casa");
    setIconTouched(false);
    setDestAddress("");
    setEditingDestId(null);
    setConfirmDeleteDestId(null);
  }

  /** Localiza o endereço escrito (geocodificador aberto, sem chave). */
  async function geocodeAddress(address: string): Promise<GeoPoint | null> {
    const query = address.trim();
    if (!query) return null;
    setGeocoding(true);
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(query)}`,
        { headers: { Accept: "application/json" } },
      );
      if (!response.ok) return null;
      return parseGeocodeResult(await response.json());
    } catch {
      return null;
    } finally {
      setGeocoding(false);
    }
  }

  /** Destino atual dos campos, localizando o endereço se faltar coordenada. */
  async function currentDestination(): Promise<FinalDestination | null> {
    if (!destAddress.trim() && !destination?.coords) return null;
    const coords = destination?.coords && destination.address === destAddress.trim()
      ? destination.coords
      : await geocodeAddress(destAddress);
    const current: FinalDestination = {
      label: destLabel.trim() || "Destino final",
      icon: destIcon,
      address: destAddress.trim(),
      coords,
    };
    setDestination(current);
    return current;
  }

  async function saveCurrentDestination() {
    setError(null);
    const current = await currentDestination();
    if (!current) {
      setError("Informe o endereço do destino final ou use sua localização atual como destino.");
      return;
    }
    const invalid = validateSavedDestination(current);
    if (invalid) { setError(invalid); return; }
    setBusy("save-destination");
    const result = await saveDestination(client, { ...current, id: editingDestId ?? undefined });
    setBusy(null);
    if (result.error || !result.destination) {
      setError(result.error ?? "Não consegui salvar o destino.");
      return;
    }
    const saved = result.destination;
    setSavedDestinations((list) => {
      const rest = list.filter((item) => item.id !== saved.id && item.label !== saved.label);
      return [...rest, saved];
    });
    setEditingDestId(null);
    setMessage(
      `Destino "${saved.label}" salvo como destaque.` +
      (saved.coords ? "" : " Não localizei o endereço no mapa: a rota usa o endereço escrito no Google Maps."),
    );
  }

  function editDestination(saved: SavedDestination) {
    applyDestination(saved);
    setEditingDestId(saved.id);
    setMessage(`Editando "${saved.label}": ajuste nome/endereço e toque em Salvar destino.`);
  }

  async function removeDestination(saved: SavedDestination) {
    setBusy(`delete-destination-${saved.id}`);
    const result = await deleteSavedDestination(client, saved.id);
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setSavedDestinations((list) => list.filter((item) => item.id !== saved.id));
    if (destination?.label === saved.label) clearDestination();
    setConfirmDeleteDestId(null);
    setMessage(`Destino "${saved.label}" apagado.`);
  }

  function useOriginAsDestination() {
    if (!origin) {
      setError("Ative a localização atual primeiro para usar este ponto como destino final.");
      return;
    }
    const current: FinalDestination = {
      label: destLabel.trim() || "Destino final",
      icon: destIcon,
      address: destAddress.trim(),
      coords: origin,
    };
    setDestination(current);
    setMessage("Destino final marcado na sua localização atual. Salve como destaque se quiser reutilizar.");
  }

  async function queueSearch() {
    setBusy("create");
    setError(null);
    setMessage(null);
    const finalDestination = await currentDestination();
    const result = await createProximoLeadSearch(client, {
      niche, radiusKm, quantity, origin, destination: finalDestination,
    });
    setBusy(null);
    if (result.error) { setError(result.error); return; }
    setMessage(
      `Busca criada: ${niche.trim()} num raio de ${radiusKm} km da sua localização` +
      (finalDestination ? `, terminando perto de ${finalDestination.label}` : "") +
      ". Quando voltar, a rota aparece aqui ordenada com o script de cada parada — nada é enviado automaticamente.",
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
      `Rota aprovada: ${plural(result.approved ?? 0, "lead", "leads")} entraram no CRM; ` +
      `${plural(result.discarded ?? 0, "inelegível", "inelegíveis")} e ${plural(result.duplicates ?? 0, "repetido descartado", "repetidos descartados")}.${result.warning ? ` ${result.warning}` : ""}`,
    );
    await reload(true);
  }

  async function discard(batchId: string) {
    if (!await confirmar("Descartar esta rota? Os leads dela são arquivados e não entram em Leads.")) return;
    setBusy(`discard-${batchId}`);
    setError(null);
    setMessage(null);
    setRouteNotice(null);
    const result = await discardSearchBatch(client, batchId, data.tasks);
    setBusy(null);
    // O aviso aparece junto da rota: no topo da página ele ficava fora da tela.
    if (result.error) { setRouteNotice({ ok: false, text: result.error }); return; }
    setRouteNotice({
      ok: true,
      text: `Rota descartada: ${plural(result.discarded ?? 0, "lead arquivado", "leads arquivados")}.`,
    });
    await reload(true);
    routeRef.current?.scrollIntoView({ block: "start" });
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
        <h1>Próximo Lead</h1>
      </header>
      {!data.configured && (
        <p className="alert alert-warn" role="status">
          <strong>Sistema não conectado neste ambiente.</strong>
          <span>Nenhuma busca é criada nem lida aqui.</span>
        </p>
      )}
      {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      <section className="card" aria-labelledby="proximo-nova">
        <h2 id="proximo-nova">Buscar perto de mim</h2>
        <div className="actions">
          <button type="button" className="btn btn-secondary" disabled={locating} onClick={locate}>
            {locating ? "Localizando…" : origin ? "Atualizar minha localização" : "Ativar localização atual"}
          </button>
          {origin && <span className="badge">Localização ativa</span>}
          <button type="button" className="btn btn-ghost" aria-pressed={gpsOn}
            onClick={() => setGpsOn((on) => !on)}>
            {gpsOn ? "Parar GPS ao vivo" : "Acompanhar no GPS ao vivo"}
          </button>
          {gpsOn && live && <span className="badge badge-ok">GPS ao vivo ligado</span>}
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
        <h3>Destino final da rota</h3>
        {savedDestinations.length > 0 && (
          <div
            className="actions" role="list" aria-label="Destinos salvos"
            style={{ alignItems: "flex-start", overflowX: "auto", flexWrap: "nowrap", paddingBottom: 4 }}
          >
            {savedDestinations.map((saved) => {
              const selected = destination?.label === saved.label && !editingDestId;
              return (
                <span key={saved.id} role="listitem" style={{ textAlign: "center", flex: "0 0 auto", width: 118 }}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    aria-label={`Usar destino ${saved.label}`}
                    onClick={() => applyDestination(saved)}
                    style={{
                      width: 60, height: 60, borderRadius: "50%", cursor: "pointer",
                      border: selected ? "3px solid var(--blue)" : "2px solid var(--border-strong)",
                      background: selected ? "var(--blue-soft)" : "var(--surface)",
                      color: "var(--navy)", display: "inline-flex",
                      alignItems: "center", justifyContent: "center",
                    }}
                  >
                    <DestinationIconGlyph icon={saved.icon ?? "outro"} />
                  </button>
                  <small style={{ display: "block", marginTop: 4, fontWeight: selected ? 800 : 600 }}>
                    {saved.label}
                  </small>
                  <span className="actions" style={{ justifyContent: "center", margin: "2px 0 0" }}>
                    <button type="button" className="btn btn-ghost" onClick={() => editDestination(saved)}>
                      Editar
                    </button>
                    {confirmDeleteDestId === saved.id ? (
                      <button
                        type="button" className="btn btn-ghost"
                        disabled={busy !== null}
                        onClick={() => void removeDestination(saved)}
                      >
                        {busy === `delete-destination-${saved.id}` ? "Apagando…" : "Confirmar apagar"}
                      </button>
                    ) : (
                      <button
                        type="button" className="btn btn-ghost"
                        onClick={() => setConfirmDeleteDestId(saved.id)}
                      >
                        Apagar
                      </button>
                    )}
                  </span>
                </span>
              );
            })}
          </div>
        )}
        <div className="form-grid">
          <label className="field">Nome do destino
            <input
              value={destLabel}
              onChange={(e) => {
                setDestLabel(e.target.value);
                if (!iconTouched) setDestIcon(suggestDestinationIcon(e.target.value));
              }}
              placeholder="Ex.: Casa, Trabalho, Casa da avó"
            />
          </label>
          <label className="field">Endereço final
            <input
              value={destAddress}
              onChange={(e) => {
                setDestAddress(e.target.value);
                if (destination && destination.address !== e.target.value.trim()) {
                  setDestination({ ...destination, coords: null });
                }
              }}
              placeholder="Rua, número, bairro, cidade"
            />
          </label>
        </div>
        <div className="field">
          <span id="destino-icone">Ícone do destaque</span>
          <div className="actions" role="radiogroup" aria-labelledby="destino-icone" style={{ marginTop: 7 }}>
            {DESTINATION_ICONS.map((icon) => (
              <button
                key={icon} type="button" role="radio" aria-checked={destIcon === icon}
                aria-label={DESTINATION_ICON_LABELS[icon]}
                title={DESTINATION_ICON_LABELS[icon]}
                onClick={() => { setDestIcon(icon); setIconTouched(true); }}
                style={{
                  width: 48, height: 48, borderRadius: "50%", cursor: "pointer",
                  border: destIcon === icon ? "3px solid var(--blue)" : "2px solid var(--border-strong)",
                  background: destIcon === icon ? "var(--blue-soft)" : "var(--surface)",
                  color: "var(--navy)", display: "inline-flex",
                  alignItems: "center", justifyContent: "center",
                }}
              >
                <DestinationIconGlyph icon={icon} size={22} />
              </button>
            ))}
            <span className="badge">{DESTINATION_ICON_LABELS[destIcon]}</span>
          </div>
        </div>
        <div className="actions">
          <button
            type="button" className="btn btn-secondary"
            disabled={busy !== null || geocoding}
            onClick={() => void saveCurrentDestination()}
          >
            {geocoding ? "Localizando endereço…" : busy === "save-destination" ? "Salvando…" : editingDestId ? "Salvar alterações do destino" : "Salvar destino"}
          </button>
          <button type="button" className="btn btn-ghost" onClick={useOriginAsDestination}>
            Usar minha localização como destino
          </button>
          {(destination || destAddress || destLabel) && (
            <button type="button" className="btn btn-ghost" onClick={clearDestination}>
              Limpar destino
            </button>
          )}
          {destination && (
            <span className="badge">
              Termina perto de: {destination.label}
              {destination.coords ? "" : " (endereço escrito)"}
            </span>
          )}
        </div>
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
          {hasRunning && <span className="badge">Paradas aparecem conforme a busca acha</span>}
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
                    {" "}· {STATUS_LABELS[task.status] ?? displayLabel(task.status)}
                    {task.resultCount != null ? ` · ${plural(task.resultCount, "lead", "leads")}` : ""}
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

      <section className="card" aria-labelledby="proximo-rota" ref={routeRef}>
        <h2 id="proximo-rota">Rota estratégica</h2>
        {routeNotice?.ok && <p className="alert alert-ok" role="status">{routeNotice.text}</p>}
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
          const batchDestination = destinationFromFilters(task?.filters) ?? destination;
          const stops = batchOrigin ? planRoute(batchOrigin, leads, batchDestination) : [];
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
                <p className="note">{running ? "Busca rodando: as paradas aparecem aqui conforme forem encontradas." : "Nenhum estabelecimento aguardando nesta rota."}</p>
              ) : !batchOrigin ? (
                <p className="note">Ative a localização para ordenar a rota desta busca.</p>
              ) : (
                <>
                  <p className="note">
                    {plural(stops.length, "parada", "paradas")}{totalKm != null ? ` · rota de ${formatKm(totalKm)}` : ""}
                    {batchDestination
                      ? `, terminando na parada mais perto de ${batchDestination.label}.`
                      : ", da mais perto para a mais longe, sem voltar caminho."}
                  </p>
                  <div className="actions">
                    {routePoints.length > 0 && (
                      <a
                        className="btn btn-secondary"
                        href={googleMapsRouteUrl(batchOrigin, routePoints, batchDestination)}
                        target="_blank" rel="noreferrer"
                      >
                        Abrir rota no Google Maps
                      </a>
                    )}
                  </div>
                  {(() => {
                    const visited = new Set(visitedByBatch[batch.id] ?? []);
                    const currentIndex = nextStopIndex(stops.length, visited);
                    const progress = routeProgress(stops.length, visited.size);
                    const current = currentIndex >= 0 ? stops[currentIndex] : null;
                    const currentScript = current ? buildApproachScript({
                      companyName: current.lead.companyName, niche: current.lead.niche,
                      snapshot: profileSnapshot(current.lead), senderName: sender,
                    }) : null;
                    return (
                      <>
                        <RouteMap origin={batchOrigin} live={live} stops={stops}
                          currentIndex={currentIndex} visited={visited}
                          destination={batchDestination} />
                        <p className="note" role="status">
                          {running
                            ? `Busca rodando: ${plural(stops.length, "parada", "paradas")} no mapa até agora, novas entram sozinhas.`
                            : `${progress.done} de ${plural(stops.length, "parada visitada", "paradas visitadas")} (${progress.percent}%).`}
                        </p>
                        <div aria-hidden="true" style={{ height: 8, borderRadius: 999, background: "var(--blue-soft)", overflow: "hidden", margin: "8px 0" }}>
                          <div style={{ width: `${progress.percent}%`, height: "100%", background: "var(--blue)" }} />
                        </div>
                        {current ? (
                          <div className="card" style={{ margin: "12px 0" }}>
                            <h3>Parada {currentIndex + 1} de {stops.length}: {current.lead.companyName}</h3>
                            <p className="note">
                              <span className="badge">{IDEAL_PRODUCT_LABELS[idealProduct(profileSnapshot(current.lead))]}</span>
                              {live && current.coords
                                ? ` · ${formatKm(distanceKm(live, current.coords))} de você agora`
                                : current.legKm != null ? ` · ${formatKm(current.legKm)} do trecho` : ""}
                              {current.lead.address ? ` · ${current.lead.address}` : ""}
                            </p>
                            <div className="actions">
                              {current.coords && (
                                <a className="btn btn-secondary" href={wazeUrl(current.coords)} target="_blank" rel="noreferrer">
                                  Ir para esta parada no Waze
                                </a>
                              )}
                              <button type="button" className="btn btn-ghost"
                                onClick={() => currentScript && void copyScript(current.lead.id, currentScript)}>
                                {copied === current.lead.id ? "Script copiado" : "Copiar script desta parada"}
                              </button>
                            </div>
                            {currentScript && (
                              <div className="note" style={{ whiteSpace: "pre-line" }}>{currentScript}</div>
                            )}
                            <button type="button" className="btn btn-primary search-submit"
                              onClick={() => markVisited(batch.id, currentIndex)}>
                              {currentIndex + 1 >= stops.length ? "Finalizar rota" : "Próxima parada"}
                            </button>
                          </div>
                        ) : (
                          <p className="alert alert-ok" role="status">
                            Rota finalizada: todas as {plural(stops.length, "parada visitada", "paradas visitadas")}
                            {batchDestination ? ` — agora é voltar para ${batchDestination.label}.` : "."}
                          </p>
                        )}
                      </>
                    );
                  })()}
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
                            {stop.isLastNearDestination && batchDestination && (
                              <span className="badge badge-ok">
                                Última parada · mais perto de {batchDestination.label}
                                {stop.toDestinationKm != null ? ` (${formatKm(stop.toDestinationKm)})` : ""}
                              </span>
                            )}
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
                  disabled={busy !== null}
                  onClick={() => void discard(batch.id)}
                >
                  {busy === `discard-${batch.id}` ? "Descartando…" : "Descartar rota"}
                </button>
              </div>
              {routeNotice && !routeNotice.ok && (
                <p className="alert alert-error" role="alert">{friendlyError(routeNotice.text)}</p>
              )}
              {running && <p className="note">Dá para aprovar ou descartar quando a busca terminar.</p>}
            </div>
          );
        })}
      </section>
    </div>
  );
}
