"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import {
  createWhatsappAutoData, type WhatsappAutoData,
  type WhatsappConversationRow,
} from "@/lib/data/whatsappAuto";
import { EMPTY_WHATSAPP_AUTO } from "@/lib/data/whatsappAuto";

/**
 * Botão flutuante lateral do WhatsApp Auto: bolinha com o ícone
 * real do WhatsApp; clicar abre as conversas individuais em tempo
 * real por cima da tela atual, com assumir e responder ali.
 * Grupos nunca aparecem (filtro na leitura dos dados).
 */
export function WhatsappFloating() {
  const pathname = usePathname();
  const db = useMemo(() => createWhatsappAutoData(), []);
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<WhatsappAutoData>(EMPTY_WHATSAPP_AUTO);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => {
      void db.load().then((r) => {
        if (alive && !r.error) setData(r.data);
      }).catch(() => undefined);
    };
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, open ? 4000 : 20000);
    return () => { alive = false; clearInterval(timer); };
  }, [db, open]);

  if (pathname === "/whatsapp-auto") return null;
  const conversations = data.conversations.filter((c) => !c.is_group);
  const unread = conversations.reduce(
    (sum, c) => sum + (c.unread_count || 0), 0);
  const selected = conversations.find((c) => c.id === selectedId) ?? null;
  const messages = selected
    ? data.messages.filter((m) => m.conversation_id === selected.id)
    : [];
  const name = (c: WhatsappConversationRow) =>
    c.company_name || c.contact_name || c.contact_phone;

  async function act(action: () => Promise<{ error?: string }>) {
    setBusy(true); setError(null);
    const result = await action();
    setBusy(false);
    if (result.error) { setError(result.error); return false; }
    const fresh = await db.load();
    if (!fresh.error) setData(fresh.data);
    return true;
  }

  return (
    <>
      <button type="button" className="wa-fab"
        aria-label="Abrir conversas do WhatsApp"
        onClick={() => setOpen(!open)}>
        {/* Ícone real da marca, PNG sem fundo em public/brand. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/whatsapp.png" alt="" width={34} height={34} />
        {unread > 0 && <span className="wa-fab-badge">{unread}</span>}
      </button>
      {open && (
        <section className="wa-float" aria-label="Conversas do WhatsApp">
          <header className="wa-float-head">
            <strong>WhatsApp</strong>
            <span>{data.session?.status === "conectado"
              ? "conectado" : "aguardando conexão"}</span>
            <button type="button" aria-label="Fechar conversas"
              onClick={() => setOpen(false)}>×</button>
          </header>
          {error && <p className="wa-float-error" role="alert">{error}</p>}
          {!selected ? (
            <div className="wa-float-list">
              {conversations.length === 0 && (
                <p className="note">Nenhuma conversa individual ainda.</p>
              )}
              {conversations.map((c) => (
                <button key={c.id} type="button" className="wa-item"
                  onClick={() => setSelectedId(c.id)}>
                  <span className="wa-avatar" aria-hidden="true">
                    {c.avatar_url
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={c.avatar_url} alt="" />
                      : name(c).trim().charAt(0).toUpperCase() || "?"}
                  </span>
                  <span className="wa-item-main">
                    <span className="wa-item-top">
                      <strong>{name(c)}</strong>
                      <small>{c.last_message_at
                        ? new Date(c.last_message_at).toLocaleTimeString(
                          "pt-BR", { hour: "2-digit", minute: "2-digit",
                            timeZone: "America/Sao_Paulo" }) : ""}</small>
                    </span>
                    <span className="wa-item-last">
                      {c.last_message_preview ?? ""}
                    </span>
                    {c.unread_count > 0 && (
                      <span className="wa-unread">{c.unread_count}</span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="wa-float-chat">
              <div className="wa-chat-head">
                <button type="button" className="btn btn-ghost btn-sm"
                  onClick={() => setSelectedId(null)}>Voltar</button>
                <span className="wa-avatar" aria-hidden="true">
                  {selected.avatar_url
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={selected.avatar_url} alt="" />
                    : name(selected).trim().charAt(0).toUpperCase() || "?"}
                </span>
                <strong>{name(selected)}</strong>
                <button type="button" className="btn btn-secondary btn-sm"
                  disabled={busy}
                  onClick={() => void act(() => db.updateConversation(
                    selected.id,
                    { human_takeover: !selected.human_takeover }))}>
                  {selected.human_takeover
                    ? "Devolver ao automático" : "Assumir conversa"}
                </button>
              </div>
              <div className="wa-bubbles wa-float-bubbles">
                {messages.map((m) => (
                  <div key={m.id} className={`wa-bubble ${
                    m.direction === "recebida" ? "wa-in" : "wa-out"}${
                    m.status === "sugerida" ? " wa-suggested" : ""}`}>
                    <p>{m.body ?? m.transcription ?? `[${m.kind}]`}</p>
                    <small>
                      {new Date(m.sent_at ?? m.created_at)
                        .toLocaleTimeString("pt-BR", {
                          hour: "2-digit", minute: "2-digit",
                          timeZone: "America/Sao_Paulo" })}
                      {m.direction === "enviada" && (
                        <span className={m.read_at
                          ? "wa-ticks wa-ticks-read" : "wa-ticks"}>
                          {m.read_at || m.delivered_at ? " ✓✓" : " ✓"}
                        </span>
                      )}
                      {m.status === "sugerida"
                        ? " · aguardando aprovação" : ""}
                    </small>
                    {m.status === "sugerida" && (
                      <div className="wa-suggest-actions">
                        <button type="button" className="btn btn-sm"
                          disabled={busy}
                          onClick={() => void act(() =>
                            db.decideSuggestion(m.id, m.conversation_id,
                              "aprovada", m.body ?? ""))}>
                          Aprovar e enviar
                        </button>
                        <button type="button"
                          className="btn btn-sm btn-danger" disabled={busy}
                          onClick={() => void act(() =>
                            db.decideSuggestion(m.id, m.conversation_id,
                              "recusada"))}>
                          Recusar
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div className="wa-reply">
                <input value={reply} placeholder="Responder como você…"
                  aria-label="Responder conversa"
                  onChange={(e) => setReply(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && reply.trim() && !busy) {
                      void act(() => db.sendManual(selected.id, reply))
                        .then((ok) => { if (ok) setReply(""); });
                    }
                  }} />
                <button type="button" className="btn" disabled={busy}
                  onClick={() => void act(
                    () => db.sendManual(selected.id, reply))
                    .then((ok) => { if (ok) setReply(""); })}>
                  Enviar
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}
