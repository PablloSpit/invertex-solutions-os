"use client";
import { plural } from "@/lib/domain/plural";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CenterNotification } from "@/lib/domain/notification-center";

/**
 * Sino da central de notificações: avisos de fatos reais (lote pronto,
 * lead respondeu, follow-up vencido, venda) com lida/não lida persistida
 * por usuário via /api/notifications. Badge = não lidas de verdade.
 */
export function NotificationBell() {
  const [items, setItems] = useState<CenterNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/notifications");
      const payload = await response.json() as {
        ok?: boolean; items?: CenterNotification[]; unread?: number;
      };
      if (!payload.ok) return;
      setItems(payload.items ?? []);
      setUnread(payload.unread ?? 0);
    } catch {
      // Sem conexão: mantém o último estado conhecido, sem inventar aviso.
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const timer = setInterval(() => void load(), 60000);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function markRead(ids: string[] | "all") {
    setItems((current) => current.map((item) =>
      ids === "all" || ids.includes(item.id)
        ? { ...item, readAt: item.readAt ?? new Date().toISOString() }
        : item));
    setUnread((current) => ids === "all" ? 0 : Math.max(0, current - ids.length));
    try {
      await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ids === "all" ? { all: true } : { ids }),
      });
    } catch {
      void load();
    }
  }

  async function clearAll() {
    setConfirmClear(false);
    setItems([]); setUnread(0);
    try {
      const response = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clear: true }),
      });
      if (!response.ok) void load();
    } catch { void load(); }
  }

  return (
    <div className="bell" ref={rootRef}>
      <button type="button" className="bell-button"
        onClick={() => { setOpen(!open); if (!open) void load(); }}
        aria-expanded={open} aria-haspopup="true"
        aria-label={unread > 0
          ? `Notificações: ${plural(unread, "não lida", "não lidas")}`
          : "Notificações"}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          <path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9" />
          <path d="M10 20a2.2 2.2 0 0 0 4 0" />
        </svg>
        {unread > 0 && <span className="bell-badge">{unread}</span>}
      </button>
      {open && (
        <div className="bell-panel" role="menu" aria-label="Notificações">
          <p className="bell-panel-title">Notificações</p>
          {items.length === 0 ? (
            <p className="bell-empty">
              Nada novo: sem lote aguardando, resposta ou follow-up vencido.
            </p>
          ) : (
            <ul className="bell-list">
              {items.slice(0, 10).map((item) => (
                <li key={item.id}>
                  <Link href={item.href}
                    onClick={() => { setOpen(false); void markRead([item.id]); }}>
                    <span className={`bell-dot bell-dot-${item.kind}`} aria-hidden="true" />
                    <span>
                      <strong>{item.title}{item.readAt ? "" : " · nova"}</strong>
                      <small>{item.detail}</small>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="actions">
            {unread > 0 && (
              <button type="button" className="btn btn-ghost btn-sm"
                onClick={() => void markRead("all")}>
                Marcar todas como lidas
              </button>
            )}
            {items.length > 0 && !confirmClear && (
              <button type="button" className="btn btn-ghost btn-sm"
                onClick={() => setConfirmClear(true)}>
                Limpar notificações
              </button>
            )}
            {confirmClear && (
              <>
                <span>Limpar todas as suas notificações?</span>
                <button type="button" className="btn btn-primary btn-sm"
                  onClick={() => void clearAll()}>Limpar</button>
                <button type="button" className="btn btn-ghost btn-sm"
                  onClick={() => setConfirmClear(false)}>Cancelar</button>
              </>
            )}
            <Link href="/notificacoes" className="btn btn-ghost btn-sm"
              onClick={() => setOpen(false)}>
              Ver todas
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
