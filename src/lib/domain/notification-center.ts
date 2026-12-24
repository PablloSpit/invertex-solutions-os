import type { BellNotification } from "./notification-bell.ts";

/**
 * Central de notificações interna (Especificação Mestra §3).
 *
 * Os avisos nascem de fatos reais já existentes (lote pronto, lead
 * respondeu/interessado, follow-up vencido, venda/push) e são
 * materializados na tabela `notifications` com `event_key` único por
 * usuário — a mesma chave do sino — para lida/não lida persistir por
 * usuário entre aparelhos. Nenhum evento é simulado: sem fato no banco,
 * nenhum aviso.
 */

export interface CenterNotification {
  id: string;
  eventKey: string;
  kind: string;
  title: string;
  detail: string;
  href: string;
  readAt: string | null;
  createdAt: string;
}

/** Linha a gravar em notifications a partir do aviso derivado do sino. */
export function bellToNotificationRow(
  item: BellNotification,
  profileId: string,
): {
  profile_id: string; kind: string; title: string; body: string;
  link: string; event_key: string;
} {
  return {
    profile_id: profileId,
    kind: item.kind,
    title: item.title,
    body: item.detail,
    link: item.href,
    event_key: item.id,
  };
}

interface NotificationRow {
  id: string; kind: string; title: string; body?: string | null;
  link?: string | null; event_key?: string | null;
  read_at?: string | null; created_at: string;
}

export function rowToCenterNotification(row: NotificationRow): CenterNotification {
  return {
    id: row.id,
    eventKey: row.event_key ?? row.id,
    kind: row.kind,
    title: row.title,
    detail: row.body ?? "",
    href: row.link ?? "/notificacoes",
    readAt: row.read_at ?? null,
    createdAt: row.created_at,
  };
}

export function unreadCount(items: CenterNotification[]): number {
  return items.filter((item) => !item.readAt).length;
}

/** Não lidas primeiro, depois as mais novas. */
export function sortCenterNotifications(
  items: CenterNotification[],
): CenterNotification[] {
  return [...items].sort((a, b) => {
    const unread = Number(Boolean(a.readAt)) - Number(Boolean(b.readAt));
    if (unread !== 0) return unread;
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });
}

/**
 * Avisos derivados que ainda não foram materializados para o usuário.
 * A rota grava só estes (insert com event_key único); os já gravados
 * mantêm o read_at original.
 */
export function missingNotificationRows(
  derived: BellNotification[],
  existingEventKeys: Set<string>,
  profileId: string,
) {
  return derived
    .filter((item) => !existingEventKeys.has(item.id))
    .map((item) => bellToNotificationRow(item, profileId));
}
