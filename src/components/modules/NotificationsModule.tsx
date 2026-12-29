"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { CenterNotification } from "@/lib/domain/notification-center";
import {
  Button, EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge,
} from "@/components/ui";

/**
 * Central de notificações: avisos de fatos reais com lida/não lida
 * persistida por usuário. Abrir o aviso marca como lido.
 */
export function NotificationsModule() {
  const [items, setItems] = useState<CenterNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/notifications");
      const payload = await response.json() as {
        ok?: boolean; items?: CenterNotification[]; unread?: number; error?: string;
      };
      if (!payload.ok) throw new Error(payload.error ?? "Falha ao carregar.");
      setItems(payload.items ?? []);
      setUnread(payload.unread ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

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
    <div className="page" style={{ maxWidth: 860 }}>
      <PageHeader title="Notificações"
        actions={items.length > 0 ? (
          <>
            {unread > 0 && (
              <Button variant="ghost" size="sm" onClick={() => void markRead("all")}>
                Marcar todas como lidas ({unread})
              </Button>
            )}
            {!confirmClear ? (
              <Button variant="ghost" size="sm" onClick={() => setConfirmClear(true)}>
                Limpar notificações
              </Button>
            ) : (
              <>
                <span>Limpar todas as suas notificações?</span>
                <Button size="sm" onClick={() => void clearAll()}>Limpar</Button>
                <Button variant="ghost" size="sm"
                  onClick={() => setConfirmClear(false)}>Cancelar</Button>
              </>
            )}
          </>
        ) : undefined} />

      {loading && <LoadingState text="Carregando notificações…" />}
      {!loading && error && <ErrorState text={error} onRetry={() => void load()} />}
      {!loading && !error && items.length > 0 && (
        <div className="actions" role="group" aria-label="Filtrar notificações">
          <Button size="sm" variant={onlyUnread ? "secondary" : "primary"}
            aria-pressed={!onlyUnread} onClick={() => setOnlyUnread(false)}>
            Todas ({items.length})
          </Button>
          <Button size="sm" variant={onlyUnread ? "primary" : "secondary"}
            aria-pressed={onlyUnread} onClick={() => setOnlyUnread(true)}>
            Não lidas ({unread})
          </Button>
        </div>
      )}
      {!loading && !error && items.length === 0 && (
        <EmptyState title="Nenhuma notificação"
          text="Sem lote aguardando, resposta ou follow-up vencido agora." />
      )}
      {!loading && !error && onlyUnread && unread === 0 && items.length > 0 && (
        <EmptyState title="Nada não lido"
          text="Todas as notificações já foram abertas." />
      )}
      {!loading && !error && items.length > 0 && (
        <section className="card compact-card">
          <ul className="rows">
            {items.filter((item) => !onlyUnread || !item.readAt).map((item) => (
              <li key={item.id}
                className={item.readAt ? "notif-row" : "notif-row unread"}>
                <div className="notif-main">
                  <strong>{item.title}</strong>
                  <small>{item.detail}</small>
                  <small>
                    {new Date(item.createdAt).toLocaleString("pt-BR", {
                      timeZone: "America/Sao_Paulo",
                    })}
                  </small>
                </div>
                <span className="actions">
                  {!item.readAt && <StatusBadge tone="info">Nova</StatusBadge>}
                  <Link href={item.href} className="btn btn-ghost btn-sm"
                    onClick={() => void markRead([item.id])}>
                    Abrir
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
