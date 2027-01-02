/**
 * Expansão — Especificação Mestra 24/12/2026 (módulos 4.1–4.11).
 * Lógica pura e testável: estados, classificação de escopo, calculadora
 * com sigilo, aprovação por link, Cakto, Infinity Pay manual, monitor,
 * Google Connect, Automation Engine, eventos/fila e CPF/CNPJ.
 * Regras de negócio valem no servidor; a tela só reflete.
 * Dinheiro sempre em centavos inteiros (BRL). Nada de preço inventado:
 * catálogo nasce vazio e serviço sem preço = "Preço não configurado".
 */

/* ------------------------------------------------------------- CPF/CNPJ */

/** Normaliza documento: CPF só dígitos; CNPJ alfanumérico em maiúsculas. */
export function normalizeDocument(raw: string | null | undefined): string {
  return (raw ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
}

function cpfValid(doc: string): boolean {
  if (!/^\d{11}$/.test(doc) || /^(\d)\1{10}$/.test(doc)) return false;
  const digit = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i += 1) sum += Number(doc[i]) * (len + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return digit(9) === Number(doc[9]) && digit(10) === Number(doc[10]);
}

/**
 * CNPJ vigente, incluindo o alfanumérico (Receita Federal): 12 primeiras
 * posições alfanuméricas, valor = código ASCII - 48; DV numérico mod 11.
 */
function cnpjValid(doc: string): boolean {
  if (!/^[0-9A-Z]{12}\d{2}$/.test(doc) || /^([0-9A-Z])\1{13}$/.test(doc)) {
    return false;
  }
  const value = (ch: string) => ch.charCodeAt(0) - 48;
  const digit = (len: number) => {
    let sum = 0;
    let weight = len - 7;
    for (let i = 0; i < len; i += 1) {
      sum += value(doc[i]) * weight;
      weight = weight === 2 ? 9 : weight - 1;
    }
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  return digit(12) === Number(doc[12]) && digit(13) === Number(doc[13]);
}

/** Orçamento: quando ainda dá para emitir e quando o cliente responde. */
export const QUOTE_ISSUABLE = ["rascunho", "aguardando_revisao_interna"];
export const QUOTE_DECIDABLE = ["emitido", "enviado"];

export type DocumentKind = "cpf" | "cnpj" | null;

export function validateDocument(
  raw: string | null | undefined,
): { ok: boolean; kind: DocumentKind; normalized: string } {
  const normalized = normalizeDocument(raw);
  if (normalized.length === 11) {
    return { ok: cpfValid(normalized), kind: "cpf", normalized };
  }
  if (normalized.length === 14) {
    return { ok: cnpjValid(normalized), kind: "cnpj", normalized };
  }
  return { ok: false, kind: null, normalized };
}

/** Mascara para exibição (LGPD): mantém só os 2 últimos dígitos visíveis. */
export function maskDocument(raw: string | null | undefined): string {
  const doc = normalizeDocument(raw);
  if (doc.length < 4) return doc ? "***" : "";
  return `${"*".repeat(doc.length - 2)}${doc.slice(-2)}`;
}

/** Duplicados por documento normalizado, para revisão manual (sem mesclar). */
export function findDocumentDuplicates(
  clients: { id: string; document: string | null }[],
): { document: string; clientIds: string[] }[] {
  const byDoc = new Map<string, string[]>();
  for (const client of clients) {
    const doc = normalizeDocument(client.document);
    if (!doc) continue;
    byDoc.set(doc, [...(byDoc.get(doc) ?? []), client.id]);
  }
  return [...byDoc.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([document, clientIds]) => ({ document, clientIds }));
}

/* ------------------------------------------------- eventos internos (§3.3) */

export const INTERNAL_EVENTS = [
  "solicitacao.criada", "solicitacao.estado", "escopo.classificado",
  "orcamento.gerado", "orcamento.aprovado", "aprovacao.respondida",
  "pagamento.confirmado", "pagamento.estornado", "contrato.assinado",
  "execucao.liberada", "tarefa.criada", "incidente.aberto",
  "incidente.resolvido", "escopo.limite_proximo",
] as const;
export type InternalEventType = (typeof INTERNAL_EVENTS)[number];

export interface InternalEvent {
  id: string;
  type: string;
  origin: string;
  entityType: string;
  entityId: string | null;
  clientId: string | null;
  correlationId: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

/** Espera progressiva da fila: 30s, 2min, 10min, 30min, 2h (teto). */
export function jobBackoffSeconds(attempt: number): number {
  const table = [30, 120, 600, 1800, 7200];
  return table[Math.min(Math.max(attempt, 1), table.length) - 1];
}

export const JOB_MAX_ATTEMPTS = 5;

export function jobNextState(
  attempts: number, maxAttempts = JOB_MAX_ATTEMPTS,
): "falhou" | "aguardando_retry" {
  return attempts >= maxAttempts ? "falhou" : "aguardando_retry";
}

/* ---------------------------------------------------- feature flags (§3.4) */

export const EXPANSION_MODULES = [
  "change_request", "scope_guard", "client_approval", "scope_calculator",
  "google_calendar", "assinatura_eletronica", "cakto", "infinity_manual",
  "monitor", "google_connect", "automation_engine",
] as const;
export type ExpansionModule = (typeof EXPANSION_MODULES)[number];

export const EXPANSION_MODULE_LABELS: Record<ExpansionModule, string> = {
  change_request: "Solicitações (Change Request)",
  scope_guard: "Escopo contratado (Scope Guard)",
  client_approval: "Aprovações formais",
  scope_calculator: "Orçamentos (Scope Calculator)",
  google_calendar: "Google Calendar",
  assinatura_eletronica: "Assinatura eletrônica",
  cakto: "Cakto automática",
  infinity_manual: "Infinity Pay manual",
  monitor: "InVertex Monitor",
  google_connect: "Google Connect",
  automation_engine: "Regras de automação",
};

/* ------------------------------------------- 4.1 Change Request */

export const REQUEST_TYPES = [
  "correcao_entrega", "alteracao", "novo_servico", "conteudo", "suporte",
  "manutencao", "urgencia", "duvida",
] as const;

export const REQUEST_STATES = [
  "rascunho", "aberta", "em_analise", "aguardando_informacoes",
  "classificada", "aguardando_orcamento", "aguardando_aprovacao",
  "aguardando_pagamento", "liberada", "em_execucao", "em_revisao",
  "concluida", "recusada", "cancelada", "expirada",
] as const;
export type RequestState = (typeof REQUEST_STATES)[number];

const REQUEST_FLOW: Record<RequestState, RequestState[]> = {
  rascunho: ["aberta", "cancelada"],
  aberta: ["em_analise", "recusada", "cancelada", "expirada"],
  em_analise: ["aguardando_informacoes", "classificada", "recusada", "cancelada"],
  aguardando_informacoes: ["em_analise", "cancelada", "expirada"],
  classificada: ["aguardando_orcamento", "liberada", "recusada", "cancelada"],
  aguardando_orcamento: ["aguardando_aprovacao", "cancelada", "expirada"],
  aguardando_aprovacao: ["aguardando_pagamento", "liberada", "recusada", "cancelada", "expirada"],
  aguardando_pagamento: ["liberada", "cancelada", "expirada"],
  liberada: ["em_execucao", "cancelada"],
  em_execucao: ["em_revisao", "cancelada"],
  em_revisao: ["concluida", "em_execucao"],
  concluida: [], recusada: [], cancelada: [], expirada: [],
};

export function canTransitionRequest(
  from: RequestState, to: RequestState,
): boolean {
  return REQUEST_FLOW[from]?.includes(to) ?? false;
}

/** Próximos estados possíveis: a tela só oferece o que o servidor aceita. */
export function nextRequestStates(from: unknown): RequestState[] {
  return REQUEST_FLOW[String(from) as RequestState] ?? [];
}

/**
 * Liberação de execução: incluído/correção/cortesia liberam sem cobrança;
 * cobrável exige aprovação + pagamento (ou liberação manual de sócio com
 * motivo, DP-20); indefinido bloqueia; emergência não permitida (DP-02).
 */
export function releaseDecision(input: {
  classification: ScopeClassification | null;
  approved: boolean;
  paid: boolean;
  manualReleaseByPartner?: boolean;
  manualReason?: string | null;
  emergency?: boolean;
}): { allowed: boolean; reason: string } {
  if (input.emergency) {
    return { allowed: false, reason: "Execução emergencial não permitida até decisão dos sócios (DP-02)." };
  }
  if (!input.classification || input.classification === "indefinido") {
    return { allowed: false, reason: "Classificação indefinida bloqueia cobrança e execução até decisão." };
  }
  if (["correcao_entrega", "incluido", "cortesia"].includes(input.classification)) {
    return { allowed: true, reason: "Item coberto pelo contrato/correção: libera sem cobrança, com justificativa registrada." };
  }
  if (input.manualReleaseByPartner && input.manualReason?.trim()) {
    return { allowed: true, reason: "Liberação manual por sócio com motivo registrado (DP-20)." };
  }
  if (!input.approved) return { allowed: false, reason: "Aguardando aprovação formal do cliente." };
  if (!input.paid) return { allowed: false, reason: "Aguardando pagamento confirmado ou liberação manual de sócio (DP-20)." };
  return { allowed: true, reason: "Aprovado e pago: execução liberada." };
}

/* ------------------------------------------- 4.2 Scope Guard */

export const SCOPE_CLASSIFICATIONS = [
  "correcao_entrega", "incluido", "excedente", "adicional", "indefinido",
  "cortesia",
] as const;
export type ScopeClassification = (typeof SCOPE_CLASSIFICATIONS)[number];

export interface ScopeBalance {
  contracted: number;
  used: number;
  balance: number;
  excess: number;
}

export function scopeBalance(contracted: number, used: number): ScopeBalance {
  const balance = Math.max(0, contracted - used);
  return { contracted, used, balance, excess: Math.max(0, used - contracted) };
}

/**
 * Sugestão de classificação (humano confirma). Falha da entrega nunca vira
 * cobrança automática; sem item de escopo ou sem saldo conhecido, sugere
 * indefinido/adicional conforme o dado real — nunca presume garantia.
 */
export function suggestClassification(input: {
  requestType: string;
  scopeItemFound: boolean;
  balance: number | null;
  quantity: number;
}): { suggestion: ScopeClassification; reason: string } {
  if (input.requestType === "correcao_entrega") {
    return {
      suggestion: "correcao_entrega",
      reason: "Pedido marcado como falha da entrega: análise humana obrigatória, sem cobrança automática.",
    };
  }
  if (!input.scopeItemFound) {
    return { suggestion: "adicional", reason: "Item não encontrado na versão de escopo vigente." };
  }
  if (input.balance === null) {
    return { suggestion: "indefinido", reason: "Saldo do item não conhecido: decisão humana necessária." };
  }
  if (input.quantity <= input.balance) {
    return { suggestion: "incluido", reason: `Dentro do limite: saldo ${input.balance}, pedido ${input.quantity}.` };
  }
  return {
    suggestion: "excedente",
    reason: `Acima do limite: saldo ${input.balance}, pedido ${input.quantity} (excedente ${input.quantity - input.balance}).`,
  };
}

/** Percentual consumido; alerta só com percentual configurado (DP-03). */
export function scopeAlert(
  contracted: number, used: number, alertPercent: number | null,
): boolean {
  if (!alertPercent || contracted <= 0) return false;
  return (used / contracted) * 100 >= alertPercent;
}

/* ------------------------------------------- 4.3 Client Approval */

export const APPROVAL_STATES = [
  "rascunho", "enviada", "visualizada", "aprovada", "ajustes_solicitados",
  "recusada", "expirada", "revogada", "substituida",
] as const;
export type ApprovalState = (typeof APPROVAL_STATES)[number];

export const APPROVAL_FINAL_STATES: ApprovalState[] = [
  "aprovada", "ajustes_solicitados", "recusada", "expirada", "revogada",
  "substituida",
];

/**
 * Estado efetivo do link: expirado/revogado/substituído/final não aceita
 * resposta. Abrir o link não aprova: só visualiza.
 */
export function approvalLinkUsable(input: {
  state: ApprovalState;
  expiresAt: string | null;
  now: Date;
}): { usable: boolean; reason: string } {
  if (APPROVAL_FINAL_STATES.includes(input.state)) {
    return { usable: false, reason: `Link ${input.state}: não aceita nova resposta.` };
  }
  if (input.expiresAt && new Date(input.expiresAt).getTime() <= input.now.getTime()) {
    return { usable: false, reason: "Link expirado: não aceita resposta." };
  }
  return { usable: true, reason: "Link válido; resposta exige confirmação explícita." };
}

/**
 * Padrão seguro aprovado pelo Pabllo em 26/12/2026 (DP-05/DP-06):
 * link válido por 7 dias (máx. 30) e textos padrão de aceite e
 * privacidade. Sócio pode trocar o texto na criação; sem texto,
 * vale o padrão — envio não fica mais bloqueado.
 */
export const APPROVAL_DEFAULT_VALIDITY_DAYS = 7;
export const APPROVAL_MAX_VALIDITY_DAYS = 30;
export const APPROVAL_DEFAULT_ACCEPTANCE_TEXT =
  "Ao aprovar, confirmo que li o conteúdo apresentado (escopo, valores e prazos) e autorizo a InVertex Solutions a seguir com o que foi aprovado. Pedidos fora do aprovado serão tratados como nova solicitação.";
export const APPROVAL_DEFAULT_PRIVACY_TEXT =
  "Seus dados (nome, e-mail, resposta, data/hora e IP) são registrados apenas como evidência desta aprovação, conforme a LGPD, e não são compartilhados com terceiros para outro fim.";

export function approvalValidityDays(requested: number | null | undefined): number {
  if (!requested || !Number.isFinite(requested) || requested < 1) {
    return APPROVAL_DEFAULT_VALIDITY_DAYS;
  }
  return Math.min(Math.floor(requested), APPROVAL_MAX_VALIDITY_DAYS);
}

/** Regra de vários aprovadores definida no envio: um ou todos. */
export function approvalOutcome(
  rule: "um" | "todos", responses: ApprovalState[], totalApprovers: number,
): "aprovada" | "recusada" | "ajustes_solicitados" | "pendente" {
  if (responses.includes("recusada")) return "recusada";
  if (responses.includes("ajustes_solicitados")) return "ajustes_solicitados";
  const approved = responses.filter((r) => r === "aprovada").length;
  if (rule === "um" && approved >= 1) return "aprovada";
  if (rule === "todos" && totalApprovers > 0 && approved >= totalApprovers) {
    return "aprovada";
  }
  return "pendente";
}

/* ------------------------------------------- 4.4 Scope Calculator */

export const SERVICE_CATEGORIES = [
  "projetos_completos", "servicos_avulsos", "adicionais", "pacotes",
  "mensalidades", "manutencao", "urgencias", "renovacoes",
] as const;

export const BILLING_MODELS = [
  "fixo", "por_unidade", "por_hora", "faixa_progressiva", "recorrente",
  "renovacao",
] as const;

export const QUOTE_STATES = [
  "rascunho", "aguardando_revisao_interna", "emitido", "enviado",
  "aprovado", "recusado", "expirado", "substituido", "cancelado",
] as const;

/** Ordem de cálculo versionada, aprovada pelos sócios em 26/12/2026 (DP-09). */
export const CALC_ORDER_VERSION = "calc-v1";
export const CALC_ORDER = [
  "preco_itens_x_quantidade", "multiplicadores_complexidade", "adicionais",
  "urgencia", "descontos", "impostos_taxas_repassaveis",
  "arredondamento_valor_minimo",
] as const;

export interface QuoteItemInput {
  serviceId: string;
  name: string;
  clientDescription?: string | null;
  unit?: string | null;
  quantity: number;
  /** Preço unitário em centavos; null = não configurado pelos sócios. */
  unitPriceCents: number | null;
  internalCostCents?: number | null;
  recurring?: boolean;
  complexityMultiplier?: number | null;
  scopeLimits?: string | null;
  exclusions?: string | null;
}

export interface QuoteRules {
  urgencyPercent?: number | null;
  additionalCents?: number | null;
  discountPercent?: number | null;
  discountCents?: number | null;
  taxPercent?: number | null;
  minValueCents?: number | null;
  roundToCents?: number | null;
  maxDiscountPercent?: number | null;
  minMarginPercent?: number | null;
}

export interface QuoteResult {
  ok: boolean;
  errors: string[];
  oneTimeCents: number;
  recurringCents: number;
  totalCents: number;
  internalCostCents: number;
  marginCents: number;
  marginPercent: number | null;
  needsPartnerApproval: boolean;
  approvalReasons: string[];
  memory: { step: string; detail: string; valueCents: number }[];
  calcVersion: string;
}

const roundCents = (value: number) => Math.round(value);

/**
 * Calcula na ordem versionada. Serviço sem preço bloqueia (DP-07); regra
 * não configurada não é aplicada (DP-08). Memória interna guarda cada
 * passo; custo/margem nunca vão para a visão do cliente.
 */
export function calculateQuote(
  items: QuoteItemInput[], rules: QuoteRules = {},
): QuoteResult {
  const errors: string[] = [];
  const memory: QuoteResult["memory"] = [];
  for (const item of items) {
    if (item.unitPriceCents === null || item.unitPriceCents === undefined) {
      errors.push(`Preço não configurado: ${item.name}.`);
    }
    if (!(item.quantity > 0)) errors.push(`Quantidade inválida: ${item.name}.`);
  }
  if (!items.length) errors.push("Orçamento sem itens.");
  const base = (recurring: boolean) => items
    .filter((i) => Boolean(i.recurring) === recurring)
    .reduce((sum, i) => sum + roundCents(
      (i.unitPriceCents ?? 0) * i.quantity
      * (i.complexityMultiplier ?? 1)), 0);
  let oneTime = base(false);
  let recurring = base(true);
  memory.push({
    step: "preco_itens_x_quantidade",
    detail: "Itens × quantidade (multiplicador de complexidade aplicado por item quando configurado).",
    valueCents: oneTime + recurring,
  });
  const applyPercent = (
    step: string, percent: number | null | undefined, sign: 1 | -1,
  ) => {
    if (!percent) return;
    oneTime += sign * roundCents(oneTime * percent / 100);
    recurring += sign * roundCents(recurring * percent / 100);
    memory.push({ step, detail: `${percent}% aplicado.`, valueCents: oneTime + recurring });
  };
  if (rules.additionalCents) {
    oneTime += rules.additionalCents;
    memory.push({ step: "adicionais", detail: "Adicionais configurados.", valueCents: oneTime + recurring });
  }
  applyPercent("urgencia", rules.urgencyPercent, 1);
  applyPercent("descontos", rules.discountPercent, -1);
  if (rules.discountCents) {
    oneTime = Math.max(0, oneTime - rules.discountCents);
    memory.push({ step: "descontos", detail: "Desconto em valor.", valueCents: oneTime + recurring });
  }
  applyPercent("impostos_taxas_repassaveis", rules.taxPercent, 1);
  if (rules.roundToCents && rules.roundToCents > 1) {
    const round = (v: number) => Math.round(v / rules.roundToCents!) * rules.roundToCents!;
    oneTime = round(oneTime); recurring = round(recurring);
    memory.push({ step: "arredondamento_valor_minimo", detail: `Arredondado para múltiplo de ${rules.roundToCents} centavos.`, valueCents: oneTime + recurring });
  }
  if (rules.minValueCents && oneTime > 0 && oneTime < rules.minValueCents) {
    oneTime = rules.minValueCents;
    memory.push({ step: "arredondamento_valor_minimo", detail: "Valor mínimo aplicado.", valueCents: oneTime + recurring });
  }
  const internalCost = items.reduce((sum, i) => sum
    + roundCents((i.internalCostCents ?? 0) * i.quantity), 0);
  const total = oneTime + recurring;
  const margin = total - internalCost;
  const marginPercent = total > 0 ? (margin / total) * 100 : null;
  const approvalReasons: string[] = [];
  if (rules.maxDiscountPercent !== null && rules.maxDiscountPercent !== undefined
    && (rules.discountPercent ?? 0) > rules.maxDiscountPercent) {
    approvalReasons.push("Desconto acima do limite do perfil: aprovação de sócio.");
  }
  if (rules.minMarginPercent !== null && rules.minMarginPercent !== undefined
    && marginPercent !== null && marginPercent < rules.minMarginPercent) {
    approvalReasons.push("Margem abaixo da mínima: aprovação de sócio.");
  }
  return {
    ok: errors.length === 0, errors,
    oneTimeCents: oneTime, recurringCents: recurring, totalCents: total,
    internalCostCents: internalCost, marginCents: margin, marginPercent,
    needsPartnerApproval: approvalReasons.length > 0, approvalReasons,
    memory, calcVersion: CALC_ORDER_VERSION,
  };
}

/**
 * Visão do cliente por allowlist no servidor: NUNCA custo, margem,
 * multiplicador interno ou observação interna (sigilo §4.4 / T12).
 */
export function clientQuoteView(input: {
  number: string;
  version: number;
  items: QuoteItemInput[];
  result: QuoteResult;
  validUntil: string | null;
  deadline: string | null;
  conditions: string | null;
}): Record<string, unknown> {
  return {
    numero: input.number,
    versao: input.version,
    itens: input.items.map((item) => ({
      nome: item.name,
      descricao: item.clientDescription ?? null,
      unidade: item.unit ?? null,
      quantidade: item.quantity,
      precoUnitarioCentavos: item.unitPriceCents,
      recorrente: Boolean(item.recurring),
      limites: item.scopeLimits ?? null,
      exclusoes: item.exclusions ?? null,
    })),
    valorUnicoCentavos: input.result.oneTimeCents,
    valorRecorrenteCentavos: input.result.recurringCents,
    totalCentavos: input.result.totalCents,
    validade: input.validUntil,
    prazo: input.deadline,
    condicoes: input.conditions,
  };
}

const SECRET_QUOTE_KEYS = [
  "internalCostCents", "marginCents", "marginPercent", "complexityMultiplier",
  "custo", "margem", "multiplicador",
];

/** Varredura de sigilo: true se a saída contém campo interno proibido. */
export function quoteViewLeaksSecret(view: unknown): boolean {
  const text = JSON.stringify(view ?? {});
  return SECRET_QUOTE_KEYS.some((key) => text.includes(`"${key}"`));
}

/* ------------------------------------------- 4.5/4.6/4.10 estados */

export const CALENDAR_STATES = [
  "nao_conectado", "conectado", "sincronizando", "erro",
  "reconexao_necessaria",
] as const;
export const CALENDAR_EVENT_STATES = [
  "pendente", "sincronizado", "conflito", "falhou", "cancelado",
] as const;
export const SIGNATURE_STATES = [
  "rascunho", "enviado", "visualizado", "parcialmente_assinado", "assinado",
  "recusado", "expirado", "cancelado", "erro",
] as const;
export const GOOGLE_CONNECT_STATES = [
  "nao_conectado", "conectado", "sincronizando", "parcial", "erro",
  "reconexao_necessaria",
] as const;
export const GOOGLE_PRODUCTS = [
  "ga4", "search_console", "business_profile", "google_ads",
] as const;

/** "Sem dado" ≠ "zero" ≠ "sem permissão" (§4.10). */
export type MetricPresence = "valor" | "zero" | "sem_dado" | "sem_permissao";
export function metricPresence(
  value: number | null, permission: boolean,
): MetricPresence {
  if (!permission) return "sem_permissao";
  if (value === null || value === undefined) return "sem_dado";
  return value === 0 ? "zero" : "valor";
}

/** Contrato só ativa com TODOS assinados (§4.6). */
export function signatureActivatesContract(
  signerStates: string[],
): boolean {
  return signerStates.length > 0
    && signerStates.every((s) => s === "assinado");
}

/* ------------------------------------------- 4.7 Cakto */

export const CAKTO_PAYMENT_STATES = [
  "pendente", "confirmado", "recusado", "cancelado", "reembolsado",
  "chargeback", "em_revisao",
] as const;
export type CaktoPaymentState = (typeof CAKTO_PAYMENT_STATES)[number];

/** Mapeamento evento/status da Cakto (docs oficiais, 24/12/2026). */
export function mapCaktoState(
  event: string, status: string | null | undefined,
): CaktoPaymentState | null {
  if (event === "purchase_approved" || status === "paid") return "confirmado";
  if (event === "refund" || status === "refunded") return "reembolsado";
  if (event === "chargeback" || status === "chargedback") return "chargeback";
  if (event === "purchase_refused" || status === "refused") return "recusado";
  if (event === "refund_requested" || status === "refund_requested") {
    return "em_revisao";
  }
  if (status === "canceled" || event.endsWith("_expirado")) return "cancelado";
  if (status === "waiting_payment" || event.endsWith("_gerado")) return "pendente";
  return null;
}

const CAKTO_RANK: Record<CaktoPaymentState, number> = {
  pendente: 1, recusado: 2, cancelado: 2, confirmado: 3, em_revisao: 4,
  reembolsado: 5, chargeback: 5,
};

/** Anti-regressão: evento antigo não desfaz estado mais recente (T21). */
export function caktoStateTransition(
  current: CaktoPaymentState | null, next: CaktoPaymentState,
): { apply: boolean; reason: string } {
  if (!current) return { apply: true, reason: "Primeiro estado registrado." };
  if (current === next) return { apply: false, reason: "Mesmo estado: duplicado ignorado." };
  if (CAKTO_RANK[next] < CAKTO_RANK[current]) {
    return { apply: false, reason: `Evento antigo (${next}) não regride estado ${current}.` };
  }
  return { apply: true, reason: "Transição válida." };
}

/** Evento gravado que parou antes do fim e pode ser retomado. */
export const caktoEventResumable = (state: string): boolean =>
  ["recebido", "processando", "falhou"].includes(state);

/** Valor de filtro entre aspas: pontuação não muda a consulta. */
export const postgrestQuoted = (value: string): string =>
  `"${value.replace(/[\\"]/g, "\\$&")}"`;

/** Chave de idempotência: tipo de evento + id oficial da transação. */
export function caktoIdempotencyKey(event: string, externalId: string): string {
  return `cakto:${event}:${externalId}`;
}

/**
 * Identificação do cliente: só CPF/CNPJ exato e único vincula. Nome
 * parecido nunca vincula; e-mail/telefone são só sugestão (T20).
 */
export function identifyCaktoClient(input: {
  document: string | null;
  matches: { id: string; document: string | null }[];
  autoCreateAuthorized?: boolean;
}): {
  action: "vincular" | "fila_nao_identificado" | "conciliacao_manual" | "criar_autorizado";
  clientId: string | null;
  reason: string;
} {
  const doc = validateDocument(input.document);
  if (!doc.ok) {
    return { action: "conciliacao_manual", clientId: null, reason: "Sem CPF/CNPJ válido: conciliação manual." };
  }
  const exact = input.matches.filter(
    (m) => normalizeDocument(m.document) === doc.normalized);
  if (exact.length === 1) {
    return { action: "vincular", clientId: exact[0].id, reason: "CPF/CNPJ exato e único." };
  }
  if (exact.length > 1) {
    return { action: "conciliacao_manual", clientId: null, reason: "Mais de um cliente com o documento: revisão manual, sem mesclar." };
  }
  if (input.autoCreateAuthorized) {
    return { action: "criar_autorizado", clientId: null, reason: "Criação automática autorizada pelos sócios (DP-13)." };
  }
  return { action: "fila_nao_identificado", clientId: null, reason: "Nenhum cliente com o documento: fila não identificado (criação automática desativada, DP-13)." };
}

/** Centavos a partir de número/string decimal da Cakto, sem float no banco. */
export function decimalToCents(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = typeof value === "string" ? Number(value) : value;
  if (typeof num !== "number" || !Number.isFinite(num)) return null;
  return Math.round(num * 100);
}

/* ------------------------------------------- 4.8 Infinity Pay manual */

export const INFINITY_ORIGIN = "Manual — Infinity Pay";
export const INFINITY_STATES = [
  "registrado", "aguardando_conferencia", "confirmado", "rejeitado",
  "estornado",
] as const;

/** Possível duplicidade: mesmo cliente/valor/data ou mesma transação. */
export function infinityDuplicateWarning(
  candidate: {
    clientId: string; grossCents: number; receivedOn: string;
    transactionId?: string | null;
  },
  existing: {
    clientId: string; grossCents: number; receivedOn: string;
    transactionId?: string | null; state: string;
  }[],
): string | null {
  const active = existing.filter((e) => e.state !== "estornado" && e.state !== "rejeitado");
  if (candidate.transactionId && active.some(
    (e) => e.transactionId && e.transactionId === candidate.transactionId)) {
    return "Mesmo identificador de transação já lançado: possível duplicidade.";
  }
  if (active.some((e) => e.clientId === candidate.clientId
    && e.grossCents === candidate.grossCents
    && e.receivedOn === candidate.receivedOn)) {
    return "Mesmo cliente, valor e data já lançados: confira antes de confirmar.";
  }
  return null;
}

/**
 * Liberação pela Infinity (DP-15 padrão): comprovante + conferência por
 * segunda pessoa obrigatórios para liberar execução.
 */
export function infinityCanRelease(input: {
  state: string;
  hasReceipt: boolean;
  registeredBy: string;
  checkedBy: string | null;
}): { allowed: boolean; reason: string } {
  if (input.state !== "confirmado") {
    return { allowed: false, reason: "Lançamento ainda não confirmado." };
  }
  if (!input.hasReceipt) {
    return { allowed: false, reason: "Comprovante obrigatório para liberar (DP-15)." };
  }
  if (!input.checkedBy || input.checkedBy === input.registeredBy) {
    return { allowed: false, reason: "Conferência por segunda pessoa obrigatória para liberar (DP-15)." };
  }
  return { allowed: true, reason: "Comprovante e conferência registrados." };
}

/* ------------------------------------------- 4.9 Monitor */

export const INCIDENT_STATES = [
  "suspeita", "aberto", "reconhecido", "em_tratamento", "recuperado",
  "encerrado", "falso_positivo",
] as const;
export const ASSET_STATES = [
  "ativo", "degradado", "indisponivel", "em_manutencao", "pausado",
  "desconhecido",
] as const;

/**
 * N falhas consecutivas abrem UM incidente; M sucessos declaram
 * recuperação. Falha isolada não abre (T25/T26/T27).
 */
export function monitorTransition(input: {
  consecutiveFailures: number;
  consecutiveSuccesses: number;
  failureThreshold: number;
  successThreshold: number;
  hasOpenIncident: boolean;
  inMaintenance: boolean;
}): {
  action: "nenhuma" | "abrir_incidente" | "recuperar_incidente";
  assetState: (typeof ASSET_STATES)[number];
  reason: string;
} {
  if (input.inMaintenance) {
    return { action: "nenhuma", assetState: "em_manutencao", reason: "Janela de manutenção: sem incidente." };
  }
  if (!input.hasOpenIncident
    && input.consecutiveFailures >= Math.max(1, input.failureThreshold)) {
    return {
      action: "abrir_incidente", assetState: "indisponivel",
      reason: `${input.consecutiveFailures} falhas consecutivas (limite ${input.failureThreshold}).`,
    };
  }
  if (input.hasOpenIncident
    && input.consecutiveSuccesses >= Math.max(1, input.successThreshold)) {
    return {
      action: "recuperar_incidente", assetState: "ativo",
      reason: `${input.consecutiveSuccesses} sucessos consecutivos (limite ${input.successThreshold}).`,
    };
  }
  if (input.consecutiveFailures > 0) {
    return {
      action: "nenhuma",
      assetState: input.hasOpenIncident ? "indisponivel" : "degradado",
      reason: "Falha ainda abaixo do limite de abertura.",
    };
  }
  return { action: "nenhuma", assetState: "ativo", reason: "Sem falha registrada." };
}

/** Alerta de SSL/domínio por antecedência configurável (DP-16). */
export function expiryAlert(
  expiresAt: string | null, now: Date, alertDays: number | null,
): boolean {
  if (!expiresAt || !alertDays) return false;
  const days = (new Date(expiresAt).getTime() - now.getTime()) / 86_400_000;
  return days <= alertDays;
}

/* ------------------------------------------- 4.11 Automation Engine */

export const RULE_STATES = [
  "rascunho", "ativa", "pausada", "arquivada", "com_erro",
] as const;
export const RUN_STATES = [
  "na_fila", "executando", "concluida", "parcial", "falhou", "ignorada",
  "bloqueada",
] as const;

export interface RuleCondition {
  field: string;
  operator: "igual" | "diferente" | "maior" | "menor" | "contem" | "existe";
  value?: unknown;
}

export interface RuleConditionGroup {
  combinator: "E" | "OU";
  conditions: (RuleCondition | RuleConditionGroup)[];
}

function evalCondition(
  condition: RuleCondition, context: Record<string, unknown>,
): boolean {
  const actual = context[condition.field];
  switch (condition.operator) {
    case "existe": return actual !== undefined && actual !== null && actual !== "";
    case "igual": return actual === condition.value;
    case "diferente": return actual !== condition.value;
    case "maior": return typeof actual === "number"
      && typeof condition.value === "number" && actual > condition.value;
    case "menor": return typeof actual === "number"
      && typeof condition.value === "number" && actual < condition.value;
    case "contem": return String(actual ?? "").toLowerCase()
      .includes(String(condition.value ?? "").toLowerCase());
    default: return false;
  }
}

export function evaluateConditions(
  group: RuleConditionGroup | null | undefined,
  context: Record<string, unknown>,
): boolean {
  if (!group || !group.conditions.length) return true;
  const results = group.conditions.map((item) => (
    "combinator" in item
      ? evaluateConditions(item, context)
      : evalCondition(item, context)));
  return group.combinator === "OU"
    ? results.some(Boolean) : results.every(Boolean);
}

export const RULE_ACTIONS = [
  "criar_tarefa", "atribuir_responsavel", "mudar_estado", "notificar",
  "registrar_historico", "criar_evento_agenda", "gerar_rascunho_orcamento",
  "preparar_aprovacao", "preparar_mensagem",
] as const;
export type RuleAction = (typeof RULE_ACTIONS)[number];

/** Ações que saem do sistema exigem autorização prévia de sócio (T33). */
export const EXTERNAL_RULE_ACTIONS: RuleAction[] = [
  "preparar_aprovacao", "preparar_mensagem", "criar_evento_agenda",
];

/** A automação nunca aprova orçamento, confirma pagamento, dá desconto ou assina. */
export const FORBIDDEN_RULE_ACTIONS = [
  "aprovar_orcamento", "confirmar_pagamento", "conceder_desconto",
  "assinar_documento",
] as const;

export interface AutomationRuleDef {
  id: string;
  version: number;
  state: string;
  triggerEvent: string;
  conditions: RuleConditionGroup | null;
  actions: { type: string; config?: Record<string, unknown> }[];
  externalAuthorized: boolean;
  maxExecutionsPerPeriod?: number | null;
}

export interface RulePlan {
  ruleId: string;
  decision: "executar" | "ignorar" | "bloquear";
  reason: string;
  actions: { type: string; dedupeKey: string }[];
}

/**
 * Planeja a execução sem efeitos (simulação = mesmo plano, nada gravado).
 * Anti-duplicidade por regra+versão+evento+ação; ciclo/profundidade e
 * parada geral bloqueiam; ação externa sem autorização bloqueia (T31–T33).
 */
export function planRuleExecution(input: {
  rule: AutomationRuleDef;
  event: InternalEvent;
  context: Record<string, unknown>;
  depth: number;
  maxDepth?: number;
  globalStop: boolean;
  executionsInPeriod?: number;
  seenRuleIds?: string[];
}): RulePlan {
  const { rule, event } = input;
  const ignore = (reason: string): RulePlan => ({
    ruleId: rule.id, decision: "ignorar", reason, actions: [],
  });
  const block = (reason: string): RulePlan => ({
    ruleId: rule.id, decision: "bloquear", reason, actions: [],
  });
  if (input.globalStop) return block("Parada geral de automações ativa.");
  if (rule.state !== "ativa") return ignore(`Regra ${rule.state}: não executa.`);
  if (rule.triggerEvent !== event.type) return ignore("Gatilho não corresponde ao evento.");
  if (input.depth > (input.maxDepth ?? 3)) {
    return block("Limite de profundidade da cadeia atingido (ciclo interrompido).");
  }
  if ((input.seenRuleIds ?? []).includes(rule.id)) {
    return block("Ciclo detectado: regra já executou nesta correlação.");
  }
  if (rule.maxExecutionsPerPeriod
    && (input.executionsInPeriod ?? 0) >= rule.maxExecutionsPerPeriod) {
    return block("Limite de execuções no período atingido.");
  }
  if (!evaluateConditions(rule.conditions, input.context)) {
    return ignore("Condições não atendidas.");
  }
  for (const action of rule.actions) {
    if ((FORBIDDEN_RULE_ACTIONS as readonly string[]).includes(action.type)) {
      return block(`Ação proibida para automação: ${action.type}.`);
    }
    if (!(RULE_ACTIONS as readonly string[]).includes(action.type)) {
      return block(`Ação desconhecida: ${action.type}.`);
    }
    if (EXTERNAL_RULE_ACTIONS.includes(action.type as RuleAction)
      && !rule.externalAuthorized) {
      return block("Ação externa sem autorização prévia de sócio.");
    }
  }
  return {
    ruleId: rule.id, decision: "executar", reason: "Gatilho e condições atendidos.",
    actions: rule.actions.map((action, index) => ({
      type: action.type,
      dedupeKey: `regra:${rule.id}:v${rule.version}:evento:${event.id}:acao:${index}`,
    })),
  };
}

/** Regras iniciais sugeridas (§4.11), criadas DESATIVADAS. */
export const SUGGESTED_RULES = [
  { key: "solicitacao_avisar", name: "Nova solicitação → avisar responsável", triggerEvent: "solicitacao.criada", actions: ["notificar"] },
  { key: "orcamento_cobranca", name: "Orçamento aprovado → gerar cobrança interna pendente", triggerEvent: "orcamento.aprovado", actions: ["registrar_historico"] },
  { key: "liberada_tarefa", name: "Execução liberada → criar tarefa e evento", triggerEvent: "execucao.liberada", actions: ["criar_tarefa"] },
  { key: "incidente_alerta", name: "Incidente aberto → alerta e tarefa", triggerEvent: "incidente.aberto", actions: ["notificar", "criar_tarefa"] },
  { key: "escopo_limite", name: "Limite de escopo próximo → avisar responsável pelo contrato", triggerEvent: "escopo.limite_proximo", actions: ["notificar"] },
] as const;

/* ------------------------------------------------- pendências (§7.5) */

export interface PendingPanel {
  solicitacoesEmAnalise: number;
  aprovacoesVencendo: number;
  pagamentosNaoIdentificados: number;
  incidentesAbertos: number;
  falhasIntegracao: number;
  limitesEscopo: number;
}

export function pendingTotal(panel: PendingPanel): number {
  return Object.values(panel).reduce((sum, value) => sum + value, 0);
}

/** Formata centavos em BRL pt-BR. */
export function formatCentsBRL(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "—";
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency", currency: "BRL",
  });
}
