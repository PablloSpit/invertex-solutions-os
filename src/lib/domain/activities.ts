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

import { accentWords } from "./display-text.ts";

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
  lead: "leads", leads: "leads", search_batch: "buscar", search_batches: "buscar",
  search_task: "buscar", search_tasks: "buscar",
  scheduled_search: "buscar", scheduled_searches: "buscar",
  client: "clientes", clients: "clientes", contract: "contratos",
  contracts: "contratos", project: "projetos", projects: "projetos",
  proposal: "propostas", proposals: "propostas",
  task: "tarefas", tasks: "tarefas",
  support_ticket: "atendimento", support_tickets: "atendimento",
  document: "documentos", documents: "documentos",
  merchant: "fideliza", merchants: "fideliza",
  loyalty_program: "fideliza", loyalty_programs: "fideliza",
  loyalty_member: "fideliza", loyalty_members: "fideliza",
  agent_key: "usuarios", agent_keys: "usuarios",
  user_invite: "usuarios", user_invites: "usuarios",
  profile: "usuarios", profiles: "usuarios",
  payment: "financeiro", payments: "financeiro",
  cost: "financeiro", costs: "financeiro",
  commission: "financeiro", commissions: "financeiro",
  inventory: "estoque", inventory_movements: "estoque",
  otimizacao: "otimizacao_google", radar_score_rules: "radar",
  change_requests: "solicitacoes", client_approvals: "solicitacoes",
  scope_versions: "escopo", scope_decisions: "escopo",
  quotes: "orcamentos", service_prices: "orcamentos",
  price_rules: "orcamentos", charges: "financeiro",
  expansion_payments: "financeiro", infinity_manual_entries: "financeiro",
  cakto_unidentified: "financeiro", webhook_events: "financeiro",
  monitored_sites: "monitor", monitor_incidents: "monitor",
  automation_engine_rules: "automacoes", job_queue: "automacoes",
  diagnostic_settings: "diagnostico", digital_diagnostics: "diagnostico",
  settings: "configuracoes", notifications: "notificacoes",
  studio_site_generations: "studio", studio_site_versions: "studio",
};

export function moduleForEntity(entity: string | null | undefined): string {
  if (!entity) return "sistema";
  return ENTITY_MODULE[entity] ?? entity;
}

/** Rótulos pt-BR das entidades gravadas nos logs (valor interno intacto). */
export const ACTIVITY_ENTITY_LABELS: Record<string, string> = {
  lead: "Lead", leads: "Lead",
  search_batch: "Lote de busca", search_batches: "Lote de busca",
  search_task: "Tarefa de busca", search_tasks: "Tarefa de busca",
  scheduled_searches: "Busca programada",
  client: "Cliente", clients: "Cliente",
  contract: "Contrato", contracts: "Contrato",
  project: "Projeto", projects: "Projeto",
  proposal: "Proposta", proposals: "Proposta",
  task: "Tarefa", tasks: "Tarefa",
  support_ticket: "Chamado", support_tickets: "Chamado",
  document: "Documento", documents: "Documento",
  merchant: "Comércio", merchants: "Comércio",
  loyalty_program: "Programa de fidelidade",
  loyalty_programs: "Programa de fidelidade",
  loyalty_member: "Cliente do programa", loyalty_members: "Cliente do programa",
  agent_key: "Chave de agente", agent_keys: "Chave de agente",
  user_invite: "Convite de usuário", user_invites: "Convite de usuário",
  profile: "Usuário", profiles: "Usuário",
  payment: "Pagamento", payments: "Pagamento",
  cost: "Custo", costs: "Custo",
  commission: "Comissão", commissions: "Comissão",
  inventory: "Estoque", inventory_movements: "Movimentação de estoque",
  radar_score_rules: "Regras do Radar",
  settings: "Configurações", notifications: "Notificação",
  change_requests: "Solicitação", change_request_items: "Item de solicitação",
  scope_versions: "Versão de escopo", scope_decisions: "Decisão de escopo",
  service_prices: "Preço de serviço", price_rules: "Regras de preço",
  quotes: "Orçamento", client_approvals: "Aprovação formal",
  charges: "Cobrança", expansion_payments: "Pagamento",
  infinity_manual_entries: "Lançamento Infinity Pay",
  cakto_unidentified: "Pagamento não identificado",
  webhook_events: "Evento de webhook", monitored_sites: "Site monitorado",
  monitor_incidents: "Incidente", external_connections: "Conexão externa",
  automation_engine_rules: "Regra de automação", job_queue: "Fila",
  feature_flags: "Chave de funcionalidade",
  diagnostic_settings: "Configurações do diagnóstico",
  digital_diagnostics: "Diagnóstico Digital",
  studio_site_generations: "Geração de site do Studio",
  studio_site_versions: "Versão de site do Studio",
};

export function activityEntityLabel(entity: string | null | undefined): string {
  return entity ? ACTIVITY_ENTITY_LABELS[entity] ?? entity : "";
}

/** Rótulos pt-BR das ações gravadas nos logs (valor interno intacto). */
export const ACTIVITY_ACTION_LABELS: Record<string, string> = {
  insert: "Registro criado", update: "Registro atualizado",
  delete: "Registro excluído", create: "Registro criado",
  edit: "Registro editado", view: "Visualização", export: "Exportação",
  "auth.login": "Login", "auth.logout": "Logout",
  "auth.portal_login": "Login no Portal do Cliente",
  "auth.portal_logout": "Logout do Portal do Cliente",
  acesso_recusado: "Acesso recusado",
  "batch.approved": "Lote de busca aprovado",
  "batch.source_approved": "Fonte do lote aprovada",
  "batch.approve": "Lote de busca aprovado",
  batch_approved: "Lote de busca aprovado",
  search_returned: "Busca retornou leads",
  duplicate_discarded: "Lead duplicado descartado",
  "lead.approved": "Lead aprovado",
  "lead.message_sent": "Mensagem enviada ao lead",
  "lead.response": "Lead respondeu",
  "lead.status_changed": "Status do lead alterado",
  contract_created: "Contrato criado", contract_closed: "Contrato fechado",
  "contract.closed": "Contrato fechado", contract_status: "Status do contrato alterado",
  payment_status: "Status do pagamento alterado",
  "payment.recorded": "Pagamento registrado",
  "project.updated": "Projeto atualizado",
  "agent_key.created": "Chave de agente criada",
  "agent_key.revoked": "Chave de agente revogada",
  "member.enrolled": "Cliente inscrito no programa",
  "member.deleted": "Cliente do programa excluído",
  "member.qr_regenerated": "QR do cliente regenerado",
  "member.wallet_recovered": "Cartão da carteira recuperado",
  "merchant.deleted": "Comércio excluído",
  "program.deleted": "Programa de fidelidade excluído",
  "wallet.class_created": "Classe da carteira criada",
  "wallet.class_synced": "Carteira sincronizada",
  "checkup.run": "Check-up executado", "checkup.export": "Check-up exportado",
  "radar.rules_update": "Regras do Radar atualizadas",
  "reports.export": "Relatório exportado",
  "sheet.manual_edit": "Planilha editada manualmente",
  vault_reveal: "Segredo do cofre revelado",
  document_download: "Documento baixado",
  google_review_reply: "Avaliação do Google respondida",
};

export function activityActionLabel(action: string): string {
  const known = ACTIVITY_ACTION_LABELS[action];
  if (known) return known;
  // Ação nova ainda sem rótulo: mostra legível, sem inventar significado.
  const readable = accentWords(action.replace(/[._]+/g, " ").trim());
  return readable ? readable[0].toUpperCase() + readable.slice(1) : action;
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
      if (filters.action) {
        const term = filters.action.toLowerCase();
        const matches = item.action.toLowerCase().includes(term)
          || activityActionLabel(item.action).toLowerCase().includes(term);
        if (!matches) return false;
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

/** Rótulos pt-BR das chaves de detalhe (nunca nome cru de tabela/coluna). */
export const ACTIVITY_DETAIL_LABELS: Record<string, string> = {
  keys: "Campos alterados", metodo: "Método", motivo: "Motivo",
  canal: "Canal", titulo: "Título", enviados: "Enviados",
  tipo: "Tipo", de: "De", para: "Para", estado: "Estado",
  valorCentavos: "Valor (centavos)", totalCentavos: "Total (centavos)",
  descontoPercent: "Desconto (%)", classificacao: "Classificação",
  sugestao: "Sugestão do sistema", cliente: "Cliente",
  contrato: "Contrato", versao: "Versão", links: "Links",
  provedor: "Provedor", faltam: "Faltam configurar",
  modulo: "Módulo", ligada: "Ligada", parada: "Parada geral",
  gatilho: "Gatilho", evento: "Evento", aprovado: "Aprovado",
  duplicidade: "Alerta de duplicidade", origem: "Origem",
  liberaExecucao: "Libera execução", codigo: "Código",
  nome: "Nome", usado: "Usado", contratado: "Contratado",
  entity: "Registro", table: "Registro", entity_type: "Registro",
  entity_id: "Identificador", id: "Identificador",
  // Chaves gravadas em inglês por integrações/logs antigos.
  transactions: "Transações", transaction: "Transação",
  customer_name: "Nome do cliente", customer: "Cliente",
  source: "Origem", search_task_id: "Identificador da tarefa de busca",
  batch_id: "Identificador do lote", lead_id: "Identificador do lead",
  client_id: "Identificador do cliente", contract_id: "Identificador do contrato",
  project_id: "Identificador do projeto", status: "Estado",
  from_status: "Estado anterior", to_status: "Novo estado",
  attempts: "Tentativas", refusal_count: "Recusas",
  amount: "Valor", total: "Total", price: "Preço", quantity: "Quantidade",
  name: "Nome", email: "E-mail", phone: "Telefone", city: "Cidade",
  state: "Estado", country: "País", niche: "Nicho", channel: "Canal",
  reason: "Motivo", method: "Método", title: "Título", result: "Resultado",
  count: "Quantidade", created_at: "Criado em", updated_at: "Atualizado em",
  approved_by: "Aprovado por", requested_by: "Pedido por",
  claimed_by: "Assumido por", provider: "Provedor", mode: "Modo",
  slug: "Endereço do preview", version: "Versão",
  generation_id: "Identificador da geração",
  studio_site_generations: "Geração de site do Studio",
  studio_site_versions: "Versão de site do Studio",
};

/** Valores internos conhecidos exibidos em português. */
export const ACTIVITY_VALUE_LABELS: Record<string, string> = {
  threads: "Threads", instagram: "Instagram", facebook: "Facebook",
  google_maps: "Google Maps", google: "Google", manual: "Manual",
  planilha: "Planilha", queued: "Na fila", claimed: "Assumida",
  running: "Executando", done: "Concluída", partial: "Parcial",
  error: "Erro", cancelled: "Cancelada", pending: "Pendente",
  approved: "Aprovado", rejected: "Rejeitado", active: "Ativo",
  inactive: "Inativo", archived: "Arquivado", demonstrativo: "Demonstrativo",
  final: "Final", na_fila: "Na fila", gerando: "Gerando",
  aguardando_aprovacao: "Aguardando aprovação",
  aprovado_publicado: "Aprovado e publicado", rejeitado: "Rejeitado",
  bloqueado_apagado: "Bloqueado — preview apagado", falhou: "Falhou",
  cancelado: "Cancelado", frio: "Frio", morno: "Morno", quente: "Quente",
  enviado: "Mensagem enviada", respondeu: "Respondeu",
  interessado: "Interessado", em_negociacao: "Em negociação",
  fechado: "Fechado", sem_interesse: "Sem interesse",
  bloqueado: "Bloqueado", nunca_abordar: "Nunca abordar",
  arquivado: "Arquivado", nao_conectado: "Não conectado",
  conectado: "Conectado", sincronizando: "Sincronizando",
  reconexao_necessaria: "Precisa reconectar",
};

function friendlyDetailValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "sim" : "não";
  if (Array.isArray(value)) return value.map(friendlyDetailValue).join(", ");
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => `${ACTIVITY_DETAIL_LABELS[k] ?? k.replace(/_/g, " ")}: ${friendlyDetailValue(v)}`)
      .join("; ");
  }
  const text = String(value);
  // Nome cru de tabela/valor interno vira rótulo amigável quando conhecido.
  return ACTIVITY_ENTITY_LABELS[text] ?? ACTIVITY_VALUE_LABELS[text]
    ?? text.replace(/_/g, " ");
}

/** Detalhe da auditoria legível: "Motivo: x · Estado: y", sem JSON cru. */
export function formatActivityDetail(
  detail: Record<string, unknown> | null | undefined,
): string {
  const clean = sanitizeActivityDetail(detail);
  return Object.entries(clean)
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .map(([key, value]) => {
      const label = ACTIVITY_DETAIL_LABELS[key]
        ?? key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
      return `${label}: ${friendlyDetailValue(value)}`;
    })
    .join(" · ");
}
