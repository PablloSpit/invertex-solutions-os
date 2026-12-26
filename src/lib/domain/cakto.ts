/**
 * Cakto como comunicador de pagamentos (decisão de Pabllo, 26/12/2026).
 *
 * Parser tolerante do webhook: o formato oficial conhecido (docs
 * 24/12/2026) é POST { secret, event, data } com data.id, data.amount,
 * data.fees, data.status, data.customer{docNumber,name,email,phone},
 * data.product.id, data.offer.id, data.paymentMethod, data.installments,
 * data.paidAt. O produto internacional em USD pode trazer a moeda em
 * campos ainda não confirmados no payload real (currency/currencyCode no
 * pedido, na oferta ou no produto) — por isso a leitura aceita todas as
 * posições conhecidas e, sem moeda no payload, assume BRL (produto
 * brasileiro atual). NENHUM campo é inventado: o que não vier fica null
 * e o payload sanitizado fica gravado em webhook_events para conferência
 * do primeiro evento real.
 */

export interface CaktoOrder {
  externalId: string;
  status: string | null;
  /** Centavos na moeda original (amount). */
  grossCents: number;
  feeCents: number | null;
  /** ISO 4217 da moeda original; BRL quando o payload não informa. */
  currency: string;
  currencyFromPayload: boolean;
  paymentMethod: string | null;
  installments: number | null;
  paidAt: string | null;
  productExternalId: string | null;
  productName: string | null;
  offerExternalId: string | null;
  subscriptionExternalId: string | null;
  customer: {
    document: string | null;
    name: string | null;
    email: string | null;
    phone: string | null;
  };
}

type Rec = Record<string, unknown>;

const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v)
  ? v as Rec : {});
const str = (v: unknown): string | null => (typeof v === "string" && v.trim()
  ? v.trim() : typeof v === "number" && Number.isFinite(v) ? String(v) : null);

/** Centavos a partir de número/string decimal, sem float no banco. */
export function decimalToCentsSafe(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = typeof value === "string"
    ? Number(value.replace(",", ".")) : value;
  if (typeof num !== "number" || !Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100);
}

/** Moeda ISO válida ou null (nunca chuta código inválido). */
export function normalizeCurrencyCode(value: unknown): string | null {
  const code = str(value)?.toUpperCase() ?? "";
  return /^[A-Z]{3}$/.test(code) ? code : null;
}

export function parseCaktoOrder(event: string, raw: unknown): CaktoOrder {
  const data = rec(raw);
  const customer = rec(data.customer);
  const product = rec(data.product);
  const offer = rec(data.offer);
  const currency = normalizeCurrencyCode(data.currency)
    ?? normalizeCurrencyCode(data.currencyCode)
    ?? normalizeCurrencyCode(offer.currency)
    ?? normalizeCurrencyCode(product.currency)
    ?? normalizeCurrencyCode(rec(data.checkout).currency);
  const externalId = str(data.id)
    ?? (event === "checkout_abandonment"
      ? `${str(data.customerEmail) ?? ""}:${str(offer.id) ?? ""}:${str(data.createdAt) ?? ""}`
      : "");
  const installments = typeof data.installments === "number"
    && Number.isInteger(data.installments)
    && data.installments >= 1 && data.installments <= 12
    ? data.installments : null;
  return {
    externalId,
    status: str(data.status),
    grossCents: decimalToCentsSafe(data.amount ?? data.value ?? data.total) ?? 0,
    feeCents: decimalToCentsSafe(data.fees ?? data.fee),
    currency: currency ?? "BRL",
    currencyFromPayload: currency !== null,
    paymentMethod: str(data.paymentMethod ?? data.payment_method),
    installments,
    paidAt: str(data.paidAt ?? data.paid_at),
    productExternalId: str(product.id),
    productName: str(product.name),
    offerExternalId: str(offer.id),
    subscriptionExternalId: str(rec(data.subscription).id
      ?? data.subscriptionId ?? data.subscription_id),
    customer: {
      document: str(customer.docNumber ?? customer.document),
      name: str(customer.name),
      email: str(customer.email ?? data.customerEmail),
      phone: str(customer.phone),
    },
  };
}

/** Converte centavos da moeda original para centavos de BRL pela cotação real. */
export function convertCentsToBrl(
  cents: number | null, rateBrl: number | null,
): number | null {
  if (cents === null || rateBrl === null || !Number.isFinite(rateBrl)
    || rateBrl <= 0) return null;
  return Math.round(cents * rateBrl);
}

export type CaktoAlertKind = "pagamento_recusado" | "chargeback"
  | "reembolso" | "reembolso_solicitado";

/** Alerta interno (notificação aos sócios) por estado; null = sem alerta. */
export function caktoAlertForState(
  state: string | null, category?: string | null,
): {
  kind: CaktoAlertKind; title: string;
} | null {
  if (category === "disputa") {
    return { kind: "chargeback", title: "Disputa aberta na Cakto" };
  }
  if (category === "assinatura_atrasada") {
    return { kind: "pagamento_recusado", title: "Assinatura atrasada na Cakto" };
  }
  if (category === "assinatura_cancelada") {
    return { kind: "reembolso_solicitado", title: "Assinatura cancelada na Cakto" };
  }
  switch (state) {
    case "recusado":
      return { kind: "pagamento_recusado", title: "Cartão recusado na Cakto" };
    case "chargeback":
      return { kind: "chargeback", title: "Chargeback na Cakto" };
    case "reembolsado":
      return { kind: "reembolso", title: "Reembolso na Cakto" };
    case "em_revisao":
      return { kind: "reembolso_solicitado", title: "Reembolso solicitado na Cakto" };
    default:
      return null;
  }
}

/** Valor formatado na moeda original para alerta/tela (sem dado sensível). */
export function formatCaktoAmount(cents: number, currency: string): string {
  try {
    return (cents / 100).toLocaleString("pt-BR", {
      style: "currency", currency,
    });
  } catch {
    return `${currency} ${(cents / 100).toFixed(2)}`;
  }
}

/* ------------------------------------ 32 eventos: classificação tolerante */

export type CaktoCategory =
  | "aprovado" | "recusado" | "pendente" | "expirado" | "cancelado"
  | "chargeback" | "disputa" | "reembolso" | "reembolso_solicitado"
  | "abandono" | "assinatura_ativa" | "assinatura_atrasada"
  | "assinatura_pausada" | "assinatura_cancelada" | "outro";

export interface CaktoClassification {
  category: CaktoCategory;
  /** Estado do pagamento no sistema (null = só registro do evento). */
  state: "pendente" | "confirmado" | "recusado" | "cancelado"
    | "reembolsado" | "chargeback" | "em_revisao" | null;
  subscription: "ativar" | "atrasar" | "pausar" | "cancelar" | null;
}

/**
 * Classifica qualquer um dos eventos da Cakto (aprovado, recusado, Pix
 * gerado/expirado, boleto gerado/vencido, chargeback, reembolso,
 * disputa, abandono de checkout, assinatura criada/renovada/atrasada/
 * pausada/cancelada, parcelado, métodos LatAm) por padrão no nome do
 * evento/status, em inglês ou português. Evento fora do padrão vira
 * "outro": fica gravado em webhook_events, sem efeito inventado.
 */
export function classifyCaktoEvent(
  event: string, status?: string | null,
): CaktoClassification {
  const e = `${event} ${status ?? ""}`.toLowerCase();
  const has = (...parts: string[]) => parts.some((p) => e.includes(p));
  if (has("chargeback", "chargedback", "estorno_cartao")) {
    return { category: "chargeback", state: "chargeback", subscription: "pausar" };
  }
  if (has("disput", "mediation", "contestacao")) {
    return { category: "disputa", state: "em_revisao", subscription: null };
  }
  if (has("refund_request", "reembolso_solicitado", "refund_pending")) {
    return { category: "reembolso_solicitado", state: "em_revisao", subscription: null };
  }
  if (has("refund", "reembols", "reversed", "estornado")) {
    return { category: "reembolso", state: "reembolsado", subscription: "pausar" };
  }
  if (has("abandon", "checkout_abandonment")) {
    return { category: "abandono", state: null, subscription: null };
  }
  const isSubscription = has("subscription", "assinatura", "recurren", "renova");
  if (isSubscription && has("cancel", "encerrad", "terminat")) {
    return { category: "assinatura_cancelada", state: "cancelado", subscription: "cancelar" };
  }
  if (isSubscription && has("paus", "suspend", "hold")) {
    return { category: "assinatura_pausada", state: "em_revisao", subscription: "pausar" };
  }
  if (isSubscription && has("overdue", "atras", "past_due", "failed", "inadimpl", "retry")) {
    return { category: "assinatura_atrasada", state: "recusado", subscription: "atrasar" };
  }
  if (has("refused", "recusad", "declined", "denied", "failed", "failure", "erro_pagamento")) {
    return { category: "recusado", state: "recusado", subscription: isSubscription ? "atrasar" : null };
  }
  if (has("expir", "vencid", "expired", "timeout")) {
    return { category: "expirado", state: "cancelado", subscription: null };
  }
  if (has("cancel")) {
    return { category: "cancelado", state: "cancelado", subscription: isSubscription ? "cancelar" : null };
  }
  if (has("approved", "aprovad", "paid", "pago", "confirmed", "confirmad",
    "renewed", "renovad", "activated", "ativad", "created_subscription",
    "subscription_created", "assinatura_criada")) {
    return isSubscription
      ? { category: "assinatura_ativa", state: "confirmado", subscription: "ativar" }
      : { category: "aprovado", state: "confirmado", subscription: null };
  }
  if (has("pix", "boleto", "ticket", "waiting", "aguardando", "pending",
    "pendente", "generated", "gerado", "created", "criado", "latam",
    "oxxo", "spei", "pse", "installment", "parcelad")) {
    return { category: "pendente", state: "pendente", subscription: null };
  }
  return { category: "outro", state: null, subscription: null };
}

/* ------------------------------------ vínculo com cliente/lead existente */

export const normalizeEmail = (v: string | null | undefined): string =>
  (v ?? "").trim().toLowerCase();

/** Nome comparável: sem acento/caixa/espaço duplo. Só igualdade exata vincula. */
export const normalizeFullName = (v: string | null | undefined): string =>
  (v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/\s+/g, " ").trim();

export interface CaktoMatchCandidate {
  id: string;
  document?: string | null;
  email?: string | null;
  names?: (string | null | undefined)[];
}

export interface CaktoMatch {
  id: string | null;
  by: "documento" | "email" | "nome" | null;
  reason: string;
}

/**
 * Interliga a venda ao cadastro existente, sem duplicar: CPF/CNPJ exato
 * primeiro, depois e-mail exato, depois nome completo exato — sempre só
 * quando houver UM candidato. Ambíguo ou sem match: fila manual.
 */
export function matchCaktoCandidate(
  buyer: { document: string | null; email: string | null; name: string | null },
  candidates: CaktoMatchCandidate[],
  normalizeDocumentFn: (v: string | null | undefined) => string,
): CaktoMatch {
  const doc = normalizeDocumentFn(buyer.document);
  if (doc) {
    const hits = candidates.filter(
      (c) => normalizeDocumentFn(c.document) === doc);
    if (hits.length === 1) return { id: hits[0].id, by: "documento", reason: "CPF/CNPJ exato e único." };
    if (hits.length > 1) return { id: null, by: null, reason: "Mais de um cadastro com o documento: revisão manual." };
  }
  const email = normalizeEmail(buyer.email);
  if (email) {
    const hits = candidates.filter((c) => normalizeEmail(c.email) === email);
    if (hits.length === 1) return { id: hits[0].id, by: "email", reason: "E-mail exato e único." };
    if (hits.length > 1) return { id: null, by: null, reason: "Mais de um cadastro com o e-mail: revisão manual." };
  }
  const name = normalizeFullName(buyer.name);
  if (name && name.includes(" ")) {
    const hits = candidates.filter((c) => (c.names ?? [])
      .some((n) => normalizeFullName(n) === name));
    if (hits.length === 1) return { id: hits[0].id, by: "nome", reason: "Nome completo exato e único." };
    if (hits.length > 1) return { id: null, by: null, reason: "Mais de um cadastro com o nome: revisão manual." };
  }
  return { id: null, by: null, reason: "Sem cadastro correspondente: fila não identificado." };
}

/* ------------------------------------ assinaturas (serviços mensais) */

export type CaktoService = "otimizacao_google" | "fideliza";

/**
 * Qual serviço a assinatura liga/desliga: ID de produto configurado
 * (variável de ambiente) ou nome do produto no payload. Sem nenhum dos
 * dois, null — nenhum serviço é mexido no chute.
 */
export function caktoServiceForProduct(input: {
  productExternalId: string | null;
  productName: string | null;
  configured: Partial<Record<CaktoService, string | null | undefined>>;
}): CaktoService | null {
  if (input.productExternalId) {
    if (input.configured.otimizacao_google === input.productExternalId) {
      return "otimizacao_google";
    }
    if (input.configured.fideliza === input.productExternalId) return "fideliza";
  }
  const name = normalizeFullName(input.productName);
  if (/otimiza/.test(name)) return "otimizacao_google";
  if (/fideliza|wallet/.test(name)) return "fideliza";
  return null;
}
