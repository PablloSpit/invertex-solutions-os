"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  bellSignature, buildBellNotifications, type BellNotification,
} from "@/lib/domain/notification-bell";
import { createClient } from "@/lib/supabase/client";

const SEEN_KEY = "invertex-bell-seen";

/**
 * Sino no topo: lote pronto, lead respondeu, follow-up vencido.
 * Lê fato real do Supabase (RLS do usuário ativo) a cada 60s e ao voltar
 * para a aba. Badge some ao abrir e só volta com aviso novo. Sem créditos.
 */
export function NotificationBell() {
  const [items, setItems] = useState<BellNotification[]>([]);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(
    () => typeof window === "undefined" ? ""
      : window.localStorage.getItem(SEEN_KEY) ?? "");
  const rootRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const client = createClient();
    if (!client) return;
    const nowIso = new Date().toISOString();
    const [pending, replied, followUps] = await Promise.all([
      client.from("leads").select("search_batch_id")
        .eq("status", "aguardando_aprovacao").limit(500),
      client.from("leads").select("id,company_name,status")
        .in("status", ["respondeu", "interessado"])
        .order("last_contact_at", { ascending: false }).limit(10),
      client.from("leads").select("id,company_name")
        .eq("status", "enviado").lte("next_contact_at", nowIso)
        .order("next_contact_at", { ascending: true }).limit(10),
    ]);
    if (pending.error || replied.error || followUps.error) return;
    const byBatch = new Map<string, number>();
    for (const row of (pending.data ?? []) as { search_batch_id: string | null }[]) {
      const key = row.search_batch_id ?? "sem-lote";
      byBatch.set(key, (byBatch.get(key) ?? 0) + 1);
    }
    setItems(buildBellNotifications({
      pendingByBatch: [...byBatch.entries()]
        .map(([batchId, count]) => ({ batchId, count })),
      repliedLeads: ((replied.data ?? []) as {
        id: string; company_name: string; status: string;
      }[]).map((row) => ({
        id: row.id, companyName: row.company_name, status: row.status,
      })),
      overdueFollowUps: ((followUps.data ?? []) as {
        id: string; company_name: string;
      }[]).map((row) => ({ id: row.id, companyName: row.company_name })),
    }));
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

  const signature = bellSignature(items);
  const unseen = items.length > 0 && signature !== seen;

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      void load();
      setSeen(signature);
      window.localStorage.setItem(SEEN_KEY, signature);
    }
  }

  return (
    <div className="bell" ref={rootRef}>
      <button type="button" className="bell-button" onClick={toggle}
        aria-expanded={open} aria-haspopup="true"
        aria-label={unseen
          ? `Notificações: ${items.length} aviso(s) novo(s)`
          : "Notificações"}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          <path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9" />
          <path d="M10 20a2.2 2.2 0 0 0 4 0" />
        </svg>
        {unseen && <span className="bell-badge">{items.length}</span>}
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
              {items.map((item) => (
                <li key={item.id}>
                  <Link href={item.href} onClick={() => setOpen(false)}>
                    <span className={`bell-dot bell-dot-${item.kind}`} aria-hidden="true" />
                    <span>
                      <strong>{item.title}</strong>
                      <small>{item.detail}</small>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
