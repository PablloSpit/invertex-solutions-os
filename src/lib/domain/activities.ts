/**
 * Registro de atividades unificado (Especificação Mestra §6.24).
 *
 * Consolida os logs que já existem — audit_log, loyalty_audit_logs,
 * lead_events, auth_attempts e push_notification_log — numa visão única,
 * sem apagar nem duplicar nenhum deles. A leitura é da rota
 * /api/activities com a sessão do usuário (RLS de cada tabela continua
 * valendo) e permissão auditoria.view; aqui fica a lógica pura de
 * normalização, filtro e saneamento de metadados.
 */

export type ActivitySource =
  | "audit_log" | "loyalty_audit_logs" | "lead_events"
  | "auth_attempts" | "push_notification_log";

export interface ActivityItem {
  id: string;
  source: ActivitySource;
  /** Módulo derivado da entidade/origem, para filtro e exibição. */
  module: string;
  action: string;
  entity: string | null;
  entityId: string | null;
  actorId: string | null;
  actorLabel: string | null;
  result: "ok" | "erro" | "info";
  detail: Record<string, unknown>;
  createdAt: string;
}

export interface ActivityFilters {
  module?: string;
  action?: string;
  actorId?: string;
  from?: string;
  to?: string;
}

const SENSITIVE_KEY = /(secret|token|password|senha|key|chave|authorization|cookie|credential)/i;

/** Metadados sem segredo: chave sensível nunca aparece na tela. */
export function sanitizeActivityDetail(
  detail: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  if (!detail || typeof detail !== "object") return {};
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(detail)) {
    if (SENSITIVE_KEY.test(key)) continue;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      clean[key] = sanitizeActivityDetail(value as Record<string, unknown>);
    } else if (typeof value === "string" && value.length > 300) {
      clean[key] = `${value.slice(0, 300)}…`;
    } else {
      clean[key] = value;
    }
  }
  return clean;
}

const ENTITY_MODULE: Record<string, string> = {
  lead: "leads", leads: "leads", search_batch: "buscar", search_task: "buscar",
  client: "clientes", clients: "clientes", contract: "contratos",
  contracts: "contratos", project: "projetos", projects: "projetos",
  merchant: "fideliza", loyalty_program: "fideliza", loyalty_member: "fideliza",
  agent_key: "usuarios", user_invite: "usuarios", profile: "usuarios",
  payment: "financeiro", cost: "financeiro", commission: "financeiro",
  inventory: "estoque", otimizacao: "otimizacao_google",
};

export function moduleForEntity(entity: string | null | undefined): string {
  if (!entity) return "sistema";
  return ENTITY_MODULE[entity] ?? entity;
}

interface AuditRow {
  id: string; actor_profile?: string | null; action: string;
  entity?: string | null; entity_id?: string | null; origin?: string | null;
  detail?: Record<string, unknown> | null; created_at: string;
}

export function fromAuditLog(row: AuditRow): ActivityItem {
  return {
    id: `audit:${row.id}`, source: "audit_log",
    module: moduleForEntity(row.entity), action: row.action,
    entity: row.entity ?? null, entityId: row.entity_id ?? null,
    actorId: row.actor_profile ?? null, actorLabel: null,
    result: /erro|falha|negad|revog/i.test(row.action) ? "erro" : "ok",
    detail: sanitizeActivityDetail(row.detail), createdAt: row.created_at,
  };
}

interface LoyaltyAuditRow {
  id: string; merchant_id?: string | null; actor_user_id?: string | null;
  action: string; entity?: string | null; entity_id?: string | null;
  detail?: Record<string, unknown> | null; created_at: string;
}

export function fromLoyaltyAudit(row: LoyaltyAuditRow): ActivityItem {
  return {
    id: `loyalty:${row.id}`, source: "loyalty_audit_logs", module: "fideliza",
    action: row.action, entity: row.entity ?? "merchant",
    entityId: row.entity_id ?? row.merchant_id ?? null,
    actorId: row.actor_user_id ?? null, actorLabel: null, result: "ok",
    detail: sanitizeActivityDetail(row.detail), createdAt: row.created_at,
  };
}

interface LeadEventRow {
  id: string; lead_id: string; event_type: string; channel?: string | null;
  actor_profile?: string | null; detail?: Record<string, unknown> | null;
  created_at: string;
}

export function fromLeadEvent(row: LeadEventRow): ActivityItem {
  return {
    id: `lead-event:${row.id}`, source: "lead_events", module: "leads",
    action: row.event_type, entity: "lead", entityId: row.lead_id,
    actorId: row.actor_profile ?? null, actorLabel: null, result: "info",
    detail: sanitizeActivityDetail({
      ...(row.detail ?? {}),
      ...(row.channel ? { canal: row.channel } : {}),
    }),
    createdAt: row.created_at,
  };
}

interface AuthAttemptRow {
  id: string; email?: string | null; method?: string | null;
  reason?: string | null; created_at: string;
}

export function fromAuthAttempt(row: AuthAttemptRow): ActivityItem {
  return {
    id: `auth:${row.id}`, source: "auth_attempts", module: "usuarios",
    action: "acesso_recusado", entity: "profile", entityId: null,
    actorId: null, actorLabel: row.email ?? null, result: "erro",
    // IP e user-agent ficam fora da visão unificada (dado pessoal sem
    // necessidade aqui); a tela Usuários continua mostrando para gestão.
    detail: sanitizeActivityDetail({ metodo: row.method, motivo: row.reason }),
    createdAt: row.created_at,
  };
}

interface PushLogRow {
  id: string; event_type: string; title: string; sent_count?: number | null;
  created_at: string;
}

export function fromPushLog(row: PushLogRow): ActivityItem {
  return {
    id: `push:${row.id}`, source: "push_notification_log",
    module: "notificacoes", action: row.event_type, entity: null,
    entityId: null, actorId: null, actorLabel: "Sistema",
    result: (row.sent_count ?? 0) > 0 ? "ok" : "info",
    detail: sanitizeActivityDetail({ titulo: row.title, enviados: row.sent_count ?? 0 }),
    createdAt: row.created_at,
  };
}

/** Une as fontes, ordena do mais novo e aplica os filtros da tela. */
export function mergeActivities(
  items: ActivityItem[],
  filters: ActivityFilters = {},
  limit = 100,
): ActivityItem[] {
  const from = filters.from ? Date.parse(filters.from) : null;
  const to = filters.to ? Date.parse(filters.to) : null;
  return items
    .filter((item) => {
      if (filters.module && item.module !== filters.module) return false;
      if (filters.action
        && !item.action.toLowerCase().includes(filters.action.toLowerCase())) {
        return false;
      }
      if (filters.actorId && item.actorId !== filters.actorId) return false;
      const at = Date.parse(item.createdAt);
      if (from !== null && at < from) return false;
      if (to !== null && at > to) return false;
      return true;
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, Math.max(1, Math.min(limit, 200)));
}
