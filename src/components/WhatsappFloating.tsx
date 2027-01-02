"use client";

import {
  useCallback, useEffect, useMemo, useRef, useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  createWhatsappAutoData, EMPTY_WHATSAPP_AUTO, whatsappHasTag,
  whatsappOwnLabels,
  type WhatsappAutoData, type WhatsappConversationRow,
} from "@/lib/data/whatsappAuto";
import {
  WHATSAPP_LABEL_SYNC_LABELS, WHATSAPP_SCHEDULE_LABELS,
  WHATSAPP_STAGE_LABELS, WHATSAPP_SYNC_REQUEST_LABELS,
  WHATSAPP_TAG_LABELS, whatsappQrValido, whatsappServiceStopped,
  type WhatsappTag,
} from "@/lib/domain/whatsapp-auto";
import { WhatsappMessageContent } from "@/components/WhatsappMessageContent";
import { WhatsappComposer } from "@/components/WhatsappComposer";
import { WhatsappSlotStrip } from "@/components/WhatsappSlotStrip";
import { WhatsappImagePicker } from "@/components/WhatsappImageBank";
import { WhatsappVideoPicker } from "@/components/WhatsappVideoBank";
import { qrSvg } from "@/lib/domain/qr-code";
import {
  maskWhatsappPhone, maskWhatsappPreview, whatsappHubMatchIds,
} from "@/lib/domain/whatsapp-hub";

/**
 * Botão flutuante do WhatsApp, presente em todo o sistema (inclusive
 * na aba WhatsApp Auto). Arrastável com mouse e toque (posição salva
 * no aparelho); clique sem arrastar abre/fecha o painel lateral
 * estilo WhatsApp Web, que também expande para tela cheia e minimiza
 * de volta ao botão. Grupos nunca aparecem (filtro na leitura).
 */

type Mode = "closed" | "panel" | "full";
type TagFilter = string; // "todas" | etiqueta oficial | "label:<id>"

const FAB_SIZE = 58;
/** Até esta largura o painel abre direto em tela cheia. */
const MOBILE_MAX = 860;
const HOLD_MS = 500;
const POS_KEY = "invertex-wa-fab-pos";
const TZ = "America/Sao_Paulo";

const clamp = (v: number, min: number, max: number) =>
  Math.min(Math.max(v, min), Math.max(min, max));

function clampPos(x: number, y: number) {
  return {
    x: clamp(x, 8, window.innerWidth - FAB_SIZE - 8),
    y: clamp(y, 8, window.innerHeight - FAB_SIZE - 8),
  };
}

/** Telefone legível: +55 (DD) 9XXXX-XXXX; outro país mantém o +. */
function formatPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return raw;
  const br = digits.startsWith("55") && digits.length >= 12
    ? digits.slice(2) : digits;
  if (br.length === 11) {
    return `+55 (${br.slice(0, 2)}) ${br.slice(2, 7)}-${br.slice(7)}`;
  }
  if (br.length === 10) {
    return `+55 (${br.slice(0, 2)}) ${br.slice(2, 6)}-${br.slice(6)}`;
  }
  return digits.startsWith("55") ? `+${digits}` : raw;
}

const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });

/** Hoje: hora; ontem: "Ontem"; semana: dia da semana; senão data. */
function listWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const today = dayKey(new Date());
  const key = dayKey(d);
  if (key === today) {
    return d.toLocaleTimeString("pt-BR", {
      hour: "2-digit", minute: "2-digit", timeZone: TZ,
    });
  }
  const yesterday = dayKey(new Date(Date.now() - 86_400_000));
  if (key === yesterday) return "Ontem";
  if (Date.now() - d.getTime() < 7 * 86_400_000) {
    return d.toLocaleDateString("pt-BR", { weekday: "short", timeZone: TZ })
      .replace(".", "");
  }
  return d.toLocaleDateString("pt-BR", { timeZone: TZ });
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  if (dayKey(d) === dayKey(new Date())) return "Hoje";
  if (dayKey(d) === dayKey(new Date(Date.now() - 86_400_000))) return "Ontem";
  return d.toLocaleDateString("pt-BR", { timeZone: TZ });
}

function AiWorking() {
  return (
    <span className="wa-float-ai" role="status">
      IA trabalhando
      <span className="wa-float-dots" aria-hidden="true">
        <i /><i /><i />
      </span>
    </span>
  );
}

export function WhatsappFloating({ standalone = false }: { standalone?: boolean } = {}) {
  const db = useMemo(() => createWhatsappAutoData(), []);
  const [mode, setMode] = useState<Mode>(standalone ? "full" : "closed");
  const [data, setData] = useState<WhatsappAutoData>(EMPTY_WHATSAPP_AUTO);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileChat, setMobileChat] = useState(false);
  const [search, setSearch] = useState("");
  const [hideNumbers, setHideNumbers] = useState<boolean>(() => {
    try { return localStorage.getItem("wa-hide-numbers") === "1"; }
    catch { return false; }
  });
  const [tagFilter, setTagFilter] = useState<TagFilter>("todas");
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const [dragging, setDragging] = useState(false);
  const [qrRequested, setQrRequested] = useState(false);
  const [pairingPhone, setPairingPhone] = useState("");
  const [pairingRequested, setPairingRequested] = useState(false);
  const [slot, setSlot] = useState(1);
  const [imagePickerOpen, setImagePickerOpen] = useState(false);
  const [videoPickerOpen, setVideoPickerOpen] = useState(false);
  // Dentro do APK a bolinha é a nativa (interruptor na aba WhatsApp
  // Auto): o ícone flutuante da web não aparece, ligado ou desligado,
  // para não duplicar. O painel standalone (/whatsapp-ia, aberto ao
  // tocar na bolinha) continua funcionando.
  const [insideApp, setInsideApp] = useState(false);
  useEffect(() => {
    const w = window as unknown as { InVertexNative?: unknown };
    const timer = setTimeout(() => setInsideApp(Boolean(w.InVertexNative)
      || /InVertexApp\//.test(window.navigator.userAgent)), 0);
    return () => clearTimeout(timer);
  }, []);

  const dragRef = useRef<{
    pointerId: number; startX: number; startY: number;
    origX: number; origY: number; moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const [optionsId, setOptionsId] = useState<string | null>(null);
  const optionsRef = useRef<HTMLDialogElement | null>(null);
  const holdRef = useRef<{
    timer: ReturnType<typeof setTimeout>; x: number; y: number;
  } | null>(null);
  const heldRef = useRef(false);
  const bubblesRef = useRef<HTMLDivElement | null>(null);
  const nearBottomRef = useRef(true);
  const lastSelectedRef = useRef<string | null>(null);

  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("c");
    if (!c) return;
    const timer = setTimeout(() => {
      setSelectedId(c); setMobileChat(true); if (!standalone) setMode("full");
    }, 0);
    return () => clearTimeout(timer);
  }, [standalone]);

  const load = useCallback(() => {
    void db.load(slot, selectedId).then((r) => {
      if (!r.error) {
        let local: number[] | null = null;
        try { local = JSON.parse(localStorage.getItem("wa-slot-order") ?? "null"); } catch {}
        const isDefault = r.data.slotOrder.every((n, i) => n === i + 1);
        setData(isDefault && Array.isArray(local)
          ? { ...r.data, slotOrder: local } : r.data);
      }
    }).catch(() => undefined);
  }, [db, slot, selectedId]);

  // Atualização automática: 4s aberto, 20s fechado; recarrega ao abrir
  // (o efeito roda de novo a cada troca de modo e chama load()).
  // Na aba WhatsApp Auto a própria aba já recarrega: bolinha pausa para
  // não buscar tudo duas vezes a cada 4s (auditoria 02/01/2027).
  useEffect(() => {
    if (!standalone && window.location.pathname === "/whatsapp-auto") return;
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, mode === "closed" ? 20000 : 4000);
    return () => clearInterval(timer);
  }, [load, mode, standalone]);

  // Posição salva no aparelho; sem ela, canto inferior direito.
  useEffect(() => {
    const init = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      let saved: { x: number; y: number } | null = null;
      try {
        const raw = window.localStorage.getItem(POS_KEY);
        const parsed = raw ? JSON.parse(raw) as { x?: unknown; y?: unknown }
          : null;
        if (parsed && typeof parsed.x === "number"
          && typeof parsed.y === "number") {
          saved = { x: parsed.x, y: parsed.y };
        }
      } catch { saved = null; }
      setPos(saved
        ? clampPos(saved.x, saved.y)
        : clampPos(window.innerWidth - FAB_SIZE - 14,
          window.innerHeight - FAB_SIZE - 84));
    };
    init();
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      setPos((p) => (p ? clampPos(p.x, p.y) : p));
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
    };
  }, []);

  useEffect(() => {
    if (standalone || mode === "closed") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMode(mode === "full" ? "panel" : "closed");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, standalone]);

  const conversations = data.conversations.filter((c) => !c.is_group);
  // Mesma sessão/QR da aba WhatsApp Auto, sem estado duplicado:
  // desconectado mostra conectar + QR aqui; conectado mostra conversas.
  const connected = data.session?.status === "conectado";
  const stopped = connected && whatsappServiceStopped(
    data.session?.last_seen_at, new Date().getTime());
  const qrCode = !connected && whatsappQrValido(
    data.session?.qr_code ?? null, data.session?.qr_expires_at ?? null,
    new Date().toISOString()) ? data.session?.qr_code ?? null : null;
  const pairingCode = !connected && data.session?.pairing_code
    && data.session?.pairing_code_expires_at
    && new Date(data.session.pairing_code_expires_at).getTime() > new Date().getTime()
    ? data.session.pairing_code : null;
  const qrMarkup = useMemo(() => {
    if (!qrCode) return "";
    try { return qrSvg(qrCode, "QR Code para conectar o WhatsApp"); }
    catch { return ""; }
  }, [qrCode]);
  const unread = conversations.reduce(
    (sum, c) => sum + (c.unread_count || 0), 0);
  // Conversa com resposta sugerida pendente = IA trabalhando nela.
  const aiWorkingIds = useMemo(() => new Set(
    data.messages.filter((m) => m.status === "sugerida")
      .map((m) => m.conversation_id)), [data.messages]);

  const name = (c: WhatsappConversationRow) =>
    c.company_name || c.contact_name || formatPhone(c.contact_phone);
  const isLeadOrClient = (c: WhatsappConversationRow) =>
    Boolean(c.lead_id || c.client_id);

  // Mesmo mapeamento da aba (etiquetas), ampliado para etapa e
  // temperatura; conversa pessoal sem lead/cliente só em "Todas".
  const labelById = new Map(data.labels.map((l) => [l.id, l]));
  const labelsOf = (conversationId: string) =>
    data.conversationLabels
      .filter((cl) => cl.conversation_id === conversationId
        && cl.sync_state !== "pendente_remocao")
      .map((cl) => ({ link: cl, label: labelById.get(cl.label_id) }))
      .filter((x) => x.label);
  const schedulesOf = (conversationId: string) =>
    data.schedules.filter((sc) => sc.conversation_id === conversationId
      && ["agendado", "aguardando_aprovacao", "aprovado",
        "notificado"].includes(sc.status));
  const matchesFilter = (c: WhatsappConversationRow) => {
    if (tagFilter === "todas") return true;
    if (tagFilter.startsWith("label:")) {
      const labelId = tagFilter.slice(6);
      return data.conversationLabels.some((cl) =>
        cl.conversation_id === c.id && cl.label_id === labelId
        && cl.sync_state !== "pendente_remocao");
    }
    if (!isLeadOrClient(c)) return false;
    if (c.tags.includes(tagFilter as WhatsappTag)) return true;
    if (tagFilter === "quente") return c.temperature >= 8;
    if (tagFilter === "fechado") return c.stage === "fechado" || c.resolved;
    return c.stage === tagFilter;
  };

  const visible = conversations.filter((c) => {
    if (!matchesFilter(c)) return false;
    // Busca por pessoa ou palavra em tudo que chegou (mensagens
    // incluídas), nunca grupo.
    const ids = whatsappHubMatchIds(conversations, data.messages, search);
    if (ids) return ids.has(c.id);
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const qDigits = q.replace(/\D/g, "");
    return Boolean(qDigits
      && c.contact_phone.replace(/\D/g, "").includes(qDigits));
  });

  const selected = conversations.find((c) => c.id === selectedId) ?? null;
  const messages = selected
    ? data.messages.filter((m) => m.conversation_id === selected.id)
    : [];

  // Rola para o fim ao abrir a conversa ou chegar mensagem nova,
  // sem arrancar quem está lendo o histórico mais acima.
  useEffect(() => {
    const el = bubblesRef.current;
    if (!el || mode === "closed") return;
    const changed = lastSelectedRef.current !== selectedId;
    lastSelectedRef.current = selectedId;
    if (changed || nearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
      nearBottomRef.current = true;
    }
  }, [selectedId, messages.length, mode, mobileChat]);

  async function act(action: () => Promise<{ error?: string }>) {
    setBusy(true); setError(null);
    const result = await action();
    setBusy(false);
    if (result.error) { setError(result.error); return false; }
    const fresh = await db.load(slot, selectedId);
    if (!fresh.error) setData(fresh.data);
    return true;
  }

  function toggleFromFab() {
    const open: Mode = window.innerWidth <= MOBILE_MAX ? "full" : "panel";
    setMode((m) => (m === "closed" ? open : "closed"));
  }

  // Segurar a conversa (ou clicar com o botão direito) abre as opções.
  function openOptions(id: string) {
    setOptionsId(id);
    optionsRef.current?.showModal();
  }
  function cancelHold() {
    if (holdRef.current) clearTimeout(holdRef.current.timer);
    holdRef.current = null;
  }
  function startHold(e: ReactPointerEvent<HTMLButtonElement>, id: string) {
    cancelHold();
    heldRef.current = false;
    if (e.button !== 0) return;
    holdRef.current = {
      x: e.clientX, y: e.clientY,
      timer: setTimeout(() => {
        holdRef.current = null;
        heldRef.current = true;
        openOptions(id);
      }, HOLD_MS),
    };
  }
  function moveHold(e: ReactPointerEvent<HTMLButtonElement>) {
    const hold = holdRef.current;
    if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) {
      cancelHold();
    }
  }

  function closeAll() {
    setMode("closed");
    setSelectedId(null);
    setMobileChat(false);
    setSearch("");
    setTagFilter("todas");
    setError(null);
  }

  // Arrastar (mouse e toque) com Pointer Events; movimento menor que
  // 6px é clique e abre/fecha, maior é arrasto e só move o botão.
  function onPointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    if (dragRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    dragRef.current = {
      pointerId: e.pointerId, startX: e.clientX, startY: e.clientY,
      origX: rect.left, origY: rect.top, moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    setDragging(true);
    setPos(clampPos(drag.origX + dx, drag.origY + dy));
  }
  function endPointer(e: ReactPointerEvent<HTMLButtonElement>,
    cancelled: boolean) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    // O clique que o navegador dispara depois do pointerup é ignorado:
    // quem decide abrir/fechar é este fim de gesto (ou o teclado).
    suppressClickRef.current = true;
    if (drag.moved) {
      setPos((p) => {
        if (p) {
          try {
            window.localStorage.setItem(POS_KEY, JSON.stringify(p));
          } catch { /* sem armazenamento: posição vale só na sessão */ }
        }
        return p;
      });
    } else if (!cancelled) {
      toggleFromFab();
    }
  }

  // Painel ancorado perto do botão, sempre dentro da tela.
  const panelStyle = (() => {
    if (mode !== "panel" || !pos || viewport.w === 0) return undefined;
    const w = Math.min(420, viewport.w - 16);
    const h = Math.min(640, viewport.h - 16);
    const left = clamp(pos.x + FAB_SIZE - w, 8, viewport.w - w - 8);
    const above = pos.y - h - 10;
    const below = pos.y + FAB_SIZE + 10;
    const top = above >= 8 ? above
      : below + h <= viewport.h - 8 ? below
        : clamp(above, 8, viewport.h - h - 8);
    return { left, top, width: w, height: h };
  })();

  const optionsFor = conversations.find((c) => c.id === optionsId) ?? null;

  const avatar = (c: WhatsappConversationRow) => (
    <span className="wa-avatar" aria-hidden="true">
      {c.avatar_url
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={c.avatar_url} alt="" />
        : name(c).trim().charAt(0).toUpperCase() || "?"}
    </span>
  );

  return (
    <>
      {!standalone && !insideApp && mode !== "full" && (
        <button type="button"
          className={`wa-fab${dragging ? " wa-fab-dragging" : ""}`}
          style={pos ? {
            left: pos.x, top: pos.y, right: "auto", bottom: "auto",
          } : undefined}
          aria-label={mode === "closed"
            ? "Abrir conversas do WhatsApp"
            : "Minimizar conversas do WhatsApp"}
          aria-expanded={mode !== "closed"}
          aria-haspopup="dialog"
          title="WhatsApp — clique para abrir, arraste para mover"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(e) => endPointer(e, false)}
          onPointerCancel={(e) => endPointer(e, true)}
          onClick={() => {
            if (suppressClickRef.current) {
              suppressClickRef.current = false;
              return;
            }
            toggleFromFab();
          }}>
          {/* Ícone real da marca, PNG sem fundo em public/brand. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/whatsapp-icon.png?v=4" alt="" width={46} height={46}
            draggable={false} />
          {unread > 0 && (
            <span className="wa-fab-badge" aria-label={`${unread} não lidas`}>
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </button>
      )}

      {mode !== "closed" && (standalone || !insideApp) && (
        <section
          className={`wa-float${mode === "full" ? " wa-float-full" : ""}${
            mobileChat && selected ? " wa-float-show-chat" : ""}`}
          style={panelStyle}
          role="dialog" aria-label="Conversas do WhatsApp">
          <header className="wa-float-head">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/whatsapp-icon.png?v=4" alt="" width={26} height={26} />
            <strong>WhatsApp IA</strong>
            <span>{connected
              ? `${stopped ? "sem atualizar" : "conectado"}${data.session?.phone
                ? ` · ${formatPhone(data.session.phone)}` : ""}`
              : "desconectado"}</span>
            {standalone && (<>
              <button type="button" className="wa-float-icon-btn"
                aria-label="Expandir painel" title="Expandir"
                onClick={() => {
                  const w = window as unknown as { InVertexNative?: {
                    expandPanel?: () => void } };
                  if (w.InVertexNative?.expandPanel) {
                    w.InVertexNative.expandPanel();
                  } else {
                    window.resizeTo(screen.availWidth, screen.availHeight);
                    window.moveTo(0, 0);
                  }
                }}>⛶</button>
              <button type="button" className="wa-float-icon-btn"
                aria-label="Minimizar painel" title="Minimizar"
                onClick={() => {
                  const w = window as unknown as { InVertexNative?: {
                    minimizePanel?: () => void } };
                  if (w.InVertexNative?.minimizePanel) {
                    w.InVertexNative.minimizePanel();
                  } else window.close();
                }}>–</button>
              <button type="button" className="wa-float-icon-btn"
                aria-label="Fechar painel" title="Fechar"
                onClick={() => {
                  const w = window as unknown as { InVertexNative?: {
                    closePanel?: () => void } };
                  if (w.InVertexNative?.closePanel) {
                    w.InVertexNative.closePanel();
                  } else window.close();
                }}>✕</button>
            </>)}
            {!standalone && (<button type="button"
              className="wa-float-icon-btn wa-float-expand"
              aria-label={mode === "full"
                ? "Sair da tela cheia" : "Expandir para tela cheia"}
              title={mode === "full" ? "Sair da tela cheia" : "Tela cheia"}
              onClick={() => setMode(mode === "full" ? "panel" : "full")}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"
                fill="none" stroke="currentColor" strokeWidth="2.2"
                strokeLinecap="round" strokeLinejoin="round">
                {mode === "full" ? (
                  <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
                ) : (
                  <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
                )}
              </svg>
            </button>)}
            {!standalone && (<button type="button" className="wa-float-icon-btn"
              aria-label="Minimizar conversas" title="Minimizar"
              onClick={() => setMode("closed")}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"
                fill="none" stroke="currentColor" strokeWidth="2.2"
                strokeLinecap="round">
                <path d="M5 12h14" />
              </svg>
            </button>)}
            {!standalone && (<button type="button" className="wa-float-icon-btn"
              aria-label="Fechar conversas" title="Fechar"
              onClick={closeAll}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"
                fill="none" stroke="currentColor" strokeWidth="2.2"
                strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>)}
          </header>
          <WhatsappSlotStrip order={data.slotOrder} slot={slot}
            sessions={data.slotSessions}
            onSelect={(n) => { setSlot(n); setSelectedId(null);
              setMobileChat(false); setQrRequested(false);
              setPairingRequested(false); }}
            onOrder={(order) => {
              setData((d) => ({ ...d, slotOrder: order }));
              try { localStorage.setItem("wa-slot-order", JSON.stringify(order)); } catch {}
              void db.saveSlotOrder(order);
            }} />

          {error && <p className="wa-float-error" role="alert">{error}</p>}
          {stopped && (
            <p className="wa-float-stopped" role="status">
              O WhatsApp parou de atualizar. Conversas e envios voltam
              quando o serviço do WhatsApp for ligado de novo.
            </p>
          )}

          {!connected ? (
            <div className="wa-float-connect">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/whatsapp-icon.png?v=4" alt="" width={72} height={72} />
              <strong>WhatsApp IA</strong>
              {qrMarkup ? (
                <>
                  <p>Escaneie com o celular: WhatsApp, Configurações,
                    Aparelhos conectados, Conectar aparelho.</p>
                  <div className="wa-float-qr" role="img"
                    aria-label="QR Code para conectar o WhatsApp"
                    dangerouslySetInnerHTML={{ __html: qrMarkup }} />
                  <p className="wa-float-connect-note">
                    O QR Code atualiza sozinho. Ao conectar, suas
                    conversas aparecem aqui.</p>
                </>
              ) : qrRequested ? (
                <p role="status">Gerando QR Code… ele aparece aqui
                  sozinho em segundos.</p>
              ) : (
                <p>Conecte seu número para ver e responder suas
                  conversas por aqui.</p>
              )}
              <button type="button" className="wa-float-connect-btn"
                disabled={busy}
                onClick={() => { setQrRequested(true);
                  void act(() => db.requestConnection(slot)); }}>
                Conectar WhatsApp via QR Code
              </button>
              <div className="wa-float-pairing">
                <p>Ou conecte por código, sem escanear: preencha o número, clique em Conectar por código e digite o código no WhatsApp desse número, em Aparelhos conectados. SMS só existe na ativação do chip, se o WhatsApp oferecer; o sistema não envia SMS.</p>
                {pairingCode ? (
                  <>
                    <strong className="wa-float-pairing-code">
                      {pairingCode.slice(0, 4)}-{pairingCode.slice(4)}
                    </strong>
                    <p className="wa-float-connect-note">No celular:
                      WhatsApp, Aparelhos conectados, Conectar aparelho,
                      Conectar com número de telefone. Digite o código.
                      Ele expira em minutos.</p>
                  </>
                ) : pairingRequested ? (
                  <p role="status">Gerando código… ele aparece aqui
                    sozinho em segundos.</p>
                ) : null}
                <input type="tel" inputMode="tel" value={pairingPhone}
                  placeholder="Seu número com DDD"
                  aria-label="Número do WhatsApp com DDD"
                  onChange={(e) => setPairingPhone(e.target.value)} />
                <button type="button" className="wa-float-connect-btn"
                  disabled={busy || pairingPhone.replace(/\D/g, "").length < 10}
                  onClick={() => { setPairingRequested(true);
                    void act(() => db.requestPairingCode(pairingPhone, slot)); }}>
                  Conectar por código
                </button>
              </div>
            </div>
          ) : (
          <div className="wa-float-body">
            <div className="wa-float-pane-list">
              <div className="wa-float-tools">
                <input type="search" className="wa-float-search"
                  value={search} placeholder="Buscar por pessoa ou palavra em tudo que chegou"
                  aria-label="Buscar conversa"
                  onChange={(e) => setSearch(e.target.value)} />
                <div className="wa-float-chips">
                  <button type="button" className="wa-float-chip"
                    aria-pressed={hideNumbers}
                    onClick={() => setHideNumbers((v) => {
                      try {
                        localStorage.setItem(
                          "wa-hide-numbers", v ? "0" : "1");
                      } catch {}
                      return !v;
                    })}>
                    {hideNumbers ? "Mostrar números" : "Esconder números"}
                  </button>
                  <button type="button" className="wa-float-chip"
                    disabled={busy || !data.labelsReady
                      || data.syncRequest?.status === "pendente"
                      || data.syncRequest?.status === "em_execucao"}
                    onClick={() => void act(() => db.requestSync())}>
                    Sincronizar
                  </button>
                  {data.labelsReady && data.syncRequest && (
                    <span role="status">
                      {WHATSAPP_SYNC_REQUEST_LABELS[
                        data.syncRequest.status]}
                    </span>
                  )}
                </div>
                <div className="wa-float-chips" role="group"
                  aria-label="Filtrar conversas">
                  <button type="button"
                    className={`wa-float-chip${
                      tagFilter === "todas" ? " wa-float-chip-active" : ""}`}
                    aria-pressed={tagFilter === "todas"}
                    onClick={() => setTagFilter("todas")}>Todas</button>
                  {(Object.keys(WHATSAPP_TAG_LABELS) as WhatsappTag[])
                    .map((tag) => (
                      <button key={tag} type="button"
                        className={`wa-float-chip${
                          tagFilter === tag ? " wa-float-chip-active" : ""}`}
                        aria-pressed={tagFilter === tag}
                        onClick={() => setTagFilter(tag)}>
                        {WHATSAPP_TAG_LABELS[tag]}
                      </button>
                    ))}
                  {data.labels.filter((l) => !l.system_tag)
                    .map((label) => (
                      <button key={label.id} type="button"
                        className={`wa-float-chip${
                          tagFilter === `label:${label.id}`
                            ? " wa-float-chip-active" : ""}`}
                        aria-pressed={tagFilter === `label:${label.id}`}
                        onClick={() => setTagFilter(`label:${label.id}`)}>
                        {label.name}
                      </button>
                    ))}
                </div>
              </div>

              <div className="wa-float-list">
                {visible.length === 0 && (
                  <p className="wa-float-empty">
                    {conversations.length === 0
                      ? "Nenhuma conversa individual ainda."
                      : "Nenhuma conversa neste filtro ou busca."}
                  </p>
                )}
                {visible.map((c) => {
                  const when = c.last_message_at ?? c.created_at;
                  const ai = aiWorkingIds.has(c.id);
                  return (
                    <button key={c.id} type="button"
                      className={`wa-item${
                        selected?.id === c.id ? " wa-item-active" : ""}`}
                      aria-haspopup="dialog"
                      onPointerDown={(e) => startHold(e, c.id)}
                      onPointerMove={moveHold}
                      onPointerUp={cancelHold}
                      onPointerCancel={cancelHold}
                      onPointerLeave={cancelHold}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        cancelHold();
                        if (!optionsRef.current?.open) openOptions(c.id);
                      }}
                      onClick={() => {
                        if (heldRef.current) {
                          heldRef.current = false;
                          return;
                        }
                        setSelectedId(c.id);
                        setMobileChat(true);
                        nearBottomRef.current = true;
                      }}>
                      {avatar(c)}
                      <span className="wa-item-main">
                        <span className="wa-item-top">
                          <strong>{name(c)}</strong>
                          <small className={c.unread_count > 0
                            ? "wa-float-when-unread" : undefined}>
                            {when ? listWhen(when) : ""}
                          </small>
                        </span>
                        <span className="wa-float-preview-row">
                          {ai ? <AiWorking /> : (
                            <span className="wa-item-last">
                              {hideNumbers
                                ? maskWhatsappPreview(
                                  c.last_message_preview)
                                : c.last_message_preview ?? ""}
                            </span>
                          )}
                          {c.unread_count > 0 && (
                            <span className="wa-unread">
                              {c.unread_count > 99 ? "99+" : c.unread_count}
                            </span>
                          )}
                        </span>
                        {isLeadOrClient(c) && (
                          <span className="wa-item-meta">
                            {WHATSAPP_STAGE_LABELS[c.stage]}
                            {c.tags.map((t) =>
                              ` · ${WHATSAPP_TAG_LABELS[t]}`).join("")}
                            {c.human_takeover ? " · você assumiu" : ""}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="wa-float-pane-chat">
              {!selected ? (
                <div className="wa-float-placeholder">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/brand/whatsapp-icon.png?v=4" alt="" width={72} height={72} />
                  <p>Selecione uma conversa para responder por aqui.</p>
                </div>
              ) : (
                <div className="wa-float-chat">
                  <div className="wa-chat-head">
                    <button type="button"
                      className="btn btn-ghost btn-sm wa-float-back"
                      onClick={() => setMobileChat(false)}>Voltar</button>
                    {avatar(selected)}
                    <span className="wa-float-chat-title">
                      <strong>{name(selected)}</strong>
                      <small>
                        {aiWorkingIds.has(selected.id)
                          ? <AiWorking />
                          : hideNumbers
                            ? maskWhatsappPhone(selected.contact_phone)
                            : formatPhone(selected.contact_phone)}
                        {isLeadOrClient(selected)
                          ? ` · ${WHATSAPP_STAGE_LABELS[selected.stage]}`
                          : ""}
                        {selected.human_takeover ? " · você assumiu" : ""}
                      </small>
                    </span>
                    <button type="button" className="btn btn-secondary btn-sm"
                      disabled={busy}
                      aria-label={selected.human_takeover
                        ? "Devolver conversa ao automático"
                        : "Assumir conversa"}
                      onClick={() => void act(() => db.updateConversation(
                        selected.id,
                        { human_takeover: !selected.human_takeover }))}>
                      {selected.human_takeover ? "Devolver" : "Assumir"}
                    </button>
                  </div>

                  {data.labelsReady
                    && labelsOf(selected.id).length > 0 && (
                    <p className="wa-float-empty">
                      {labelsOf(selected.id).map(({ link, label }) =>
                        `${label!.name} (${WHATSAPP_LABEL_SYNC_LABELS[
                          link.sync_state]})`).join(" · ")}
                    </p>
                  )}
                  {data.labelsReady
                    && schedulesOf(selected.id).map((sc) => (
                    <p key={sc.id} className="wa-float-empty">
                      Agendamento: {new Date(sc.scheduled_for)
                        .toLocaleString("pt-BR", { timeZone: TZ })}
                      {" · "}{WHATSAPP_SCHEDULE_LABELS[sc.status]}
                      {sc.client_authorized
                        ? " · cliente autorizou na conversa"
                        : " · sem autorização do cliente"}
                      {(sc.status === "agendado"
                        || sc.status === "aguardando_aprovacao") && (
                        <button type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={busy}
                          onClick={() => void act(
                            () => db.cancelSchedule(sc.id))}>
                          Cancelar
                        </button>
                      )}
                    </p>
                  ))}
                  <div className="wa-bubbles wa-float-bubbles"
                    ref={bubblesRef}
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      nearBottomRef.current =
                        el.scrollHeight - el.scrollTop - el.clientHeight < 80;
                    }}>
                    {messages.length === 0 && (
                      <p className="wa-float-empty">
                        Sem mensagens registradas.
                      </p>
                    )}
                    {messages.map((m, i) => {
                      const when = m.sent_at ?? m.created_at;
                      const prev = messages[i - 1];
                      const separator = !prev
                        || dayKey(new Date(prev.sent_at ?? prev.created_at))
                          !== dayKey(new Date(when))
                        ? dayLabel(when) : null;
                      return (
                        <div key={m.id} className="wa-float-msg">
                          {separator && (
                            <span className="wa-float-day">{separator}</span>
                          )}
                          <div className={`wa-bubble ${
                            m.direction === "recebida" ? "wa-in" : "wa-out"}${
                            m.status === "sugerida" ? " wa-suggested" : ""}`}>
<WhatsappMessageContent m={m} onRetryMedia={(id) => void act(() => db.requestMediaRetry(id))} />
                            <small>
                              {new Date(when).toLocaleTimeString("pt-BR", {
                                hour: "2-digit", minute: "2-digit",
                                timeZone: TZ,
                              })}
                              {m.direction === "enviada"
                                && m.status !== "sugerida" && (
                                <span className={m.read_at
                                  ? "wa-ticks wa-ticks-read" : "wa-ticks"}>
                                  {m.read_at || m.delivered_at
                                    ? " ✓✓" : " ✓"}
                                </span>
                              )}
                              {m.status === "sugerida"
                                ? " · sugerida pela IA, aguardando aprovação"
                                : ""}
                            </small>
                            {m.status === "sugerida" && (
                              <div className="wa-suggest-actions">
                                <textarea rows={2}
                                  className="wa-float-edit"
                                  aria-label="Editar resposta sugerida"
                                  value={edits[m.id] ?? m.body ?? ""}
                                  onChange={(e) => setEdits(
                                    { ...edits, [m.id]: e.target.value })} />
                                <button type="button" className="btn btn-sm"
                                  disabled={busy
                                    || !(edits[m.id] ?? m.body ?? "").trim()}
                                  onClick={() => void act(() =>
                                    db.decideSuggestion(m.id,
                                      m.conversation_id, "aprovada",
                                      edits[m.id] ?? m.body ?? ""))}>
                                  Aprovar e enviar
                                </button>
                                <button type="button"
                                  className="btn btn-sm btn-danger"
                                  disabled={busy}
                                  onClick={() => void act(() =>
                                    db.decideSuggestion(m.id,
                                      m.conversation_id, "recusada"))}>
                                  Recusar
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <WhatsappComposer key={selected.id} busy={busy}
                    onText={(text) => act(
                      () => db.sendManual(selected.id, text))}
                    onFile={(file, caption) => act(
                      () => db.sendFile(selected.id, file, caption))}>
                    <button type="button" className="wa-composer-text"
                      disabled={busy}
                      title="Enviar imagem do banco"
                      onClick={() => setImagePickerOpen(true)}>
                      Imagens
                    </button>
                    <button type="button" className="wa-composer-text"
                      disabled={busy}
                      title="Enviar vídeo do banco"
                      onClick={() => setVideoPickerOpen(true)}>
                      Vídeos
                    </button>
                  </WhatsappComposer>
                  <WhatsappImagePicker open={imagePickerOpen}
                    onClose={() => setImagePickerOpen(false)}
                    images={data.images} ready={data.imagesReady}
                    conversationLabel={name(selected)}
                    captionValues={{
                      nome: selected.contact_name
                        ?? selected.company_name,
                      comercio: selected.company_name,
                      cidade: selected.city,
                      telefone: selected.contact_phone,
                    }}
                    onSend={async (image, caption) => {
                      let result: { error?: string; note?: string } = {};
                      await act(async () => {
                        result = await db.sendBankImage(
                          selected.id, image, caption);
                        return result;
                      });
                      return result;
                    }} />
                  <WhatsappVideoPicker open={videoPickerOpen}
                    onClose={() => setVideoPickerOpen(false)}
                    videos={data.videos} ready={data.videosReady}
                    conversationLabel={name(selected)}
                    captionValues={{
                      nome: selected.contact_name
                        ?? selected.company_name,
                      comercio: selected.company_name,
                      cidade: selected.city,
                      telefone: selected.contact_phone,
                    }}
                    onSend={async (video, caption) => {
                      let result: { error?: string; note?: string } = {};
                      await act(async () => {
                        result = await db.sendBankVideo(
                          selected.id, video, caption);
                        return result;
                      });
                      return result;
                    }} />
                </div>
              )}
            </div>
          </div>
          )}

          <dialog ref={optionsRef} className="wa-options"
            aria-label="Opções da conversa"
            onClose={() => setOptionsId(null)}
            onClick={(e) => {
              if (e.target === e.currentTarget) e.currentTarget.close();
            }}>
            {optionsFor && (
              <div className="wa-options-body">
                <strong>{name(optionsFor)}</strong>
                {error && (
                  <p className="wa-float-error" role="alert">{error}</p>
                )}
                {data.labelsReady && (
                  <div className="wa-options-tags" role="group"
                    aria-label="Etiquetas">
                    {(Object.keys(WHATSAPP_TAG_LABELS) as WhatsappTag[])
                      .map((tag) => {
                        const active = whatsappHasTag(data, optionsFor, tag);
                        return (
                          <button key={tag} type="button" disabled={busy}
                            className={`wa-float-chip${
                              active ? " wa-float-chip-active" : ""}`}
                            aria-pressed={active}
                            onClick={() => void act(() => db.toggleSystemTag(
                              optionsFor.id, tag, !active))}>
                            {WHATSAPP_TAG_LABELS[tag]}
                          </button>
                        );
                      })}
                    {whatsappOwnLabels(data, optionsFor.id)
                      .map(({ label, active }) => (
                        <button key={label.id} type="button" disabled={busy}
                          className={`wa-float-chip${
                            active ? " wa-float-chip-active" : ""}`}
                          aria-pressed={active}
                          onClick={() => void act(() => db.toggleSystemTag(
                            optionsFor.id, { labelId: label.id }, !active))}>
                          {label.name}
                        </button>
                      ))}
                  </div>
                )}
                <button type="button" className="wa-options-row"
                  onClick={() => {
                    setSelectedId(optionsFor.id);
                    setMobileChat(true);
                    nearBottomRef.current = true;
                    optionsRef.current?.close();
                  }}>Abrir conversa</button>
                <button type="button" className="wa-options-row"
                  disabled={busy}
                  onClick={() => void act(() => db.updateConversation(
                    optionsFor.id,
                    { human_takeover: !optionsFor.human_takeover }))
                    .then((ok) => { if (ok) optionsRef.current?.close(); })}>
                  {optionsFor.human_takeover
                    ? "Devolver à IA" : "Assumir conversa"}
                </button>
                <button type="button" className="wa-options-row"
                  onClick={() => optionsRef.current?.close()}>Fechar</button>
              </div>
            )}
          </dialog>
        </section>
      )}
    </>
  );
}
