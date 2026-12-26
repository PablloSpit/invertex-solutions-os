/**
 * Lembrete de cobrança de mensalidade (pedido de Pabllo, 26/12/2026).
 *
 * A Cakto ainda não confirmou cobrança da mensalidade só após 30 dias
 * (entrada cobrada na hora + assinatura). Enquanto isso não existe, o
 * sistema cria o lembrete: venda de entrada/assinatura (webhook Cakto)
 * ou cadastro manual gera cobrança para 30 dias depois, recorrente a
 * cada 30 dias, com o contato do cliente e botão que abre o WhatsApp
 * com a mensagem pronta já com o link da mensalidade do dono da venda
 * (aba Links por pessoa). Se a Cakto liberar a cobrança automática
 * após 30 dias (settings.billing_reminders.cakto_charges_after_30_days),
 * o mesmo lembrete vira só conferência — nada é cobrado duas vezes.
 */
import { whatsappMessageLink } from "./messages.ts";
import { formatPriceCents, type PricingSettings } from "./pricing.ts";

export type BillingService = "otimizacao_google" | "fideliza";
export type BillingReminderStatus =
  | "pendente" | "cobrado" | "pago" | "cancelado";
export type BillingReminderKind = "cobranca" | "conferencia";

export const BILLING_SERVICES: {
  id: BillingService; label: string; paymentLinkKey: string;
}[] = [
  {
    id: "otimizacao_google", label: "Otimização Google",
    paymentLinkKey: "otimizacao-assinatura",
  },
  {
    id: "fideliza", label: "Fideliza",
    paymentLinkKey: "fideliza-assinatura",
  },
];

export const billingServiceLabel = (service: BillingService): string =>
  BILLING_SERVICES.find((s) => s.id === service)?.label ?? service;

export const paymentLinkKeyForService = (service: BillingService): string =>
  BILLING_SERVICES.find((s) => s.id === service)!.paymentLinkKey;

/** Mensalidade oficial vigente do serviço (Configurações > padrão). */
export function monthlyCentsForService(
  service: BillingService, pricing: PricingSettings,
): number {
  return service === "otimizacao_google"
    ? pricing.otimizacaoMonthlyCents : pricing.fidelizaMonthlyCents;
}

/** Data (yyyy-mm-dd, America/Sao_Paulo) de um instante ISO. */
export function dateInSaoPaulo(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(iso));
}

/** Soma dias a uma data yyyy-mm-dd sem depender de fuso do aparelho. */
export function addDays(yyyyMmDd: string, days: number): string {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

/** Primeira mensalidade: 30 dias depois da venda/entrada. */
export const firstDueOn = (soldOn: string): string => addDays(soldOn, 30);
/** Recorrência: próximo ciclo 30 dias depois do vencimento atual. */
export const nextDueOn = (dueOn: string): string => addDays(dueOn, 30);

export type BillingUrgency = "vencido" | "hoje" | "proximo" | "futuro" | "fechado";

export function billingUrgency(
  reminder: { dueOn: string; status: BillingReminderStatus },
  today: string,
): BillingUrgency {
  if (reminder.status === "pago" || reminder.status === "cancelado") {
    return "fechado";
  }
  if (reminder.dueOn < today) return "vencido";
  if (reminder.dueOn === today) return "hoje";
  if (reminder.dueOn <= addDays(today, 7)) return "proximo";
  return "futuro";
}

/**
 * Chave de identidade do cliente para não duplicar lembrete da mesma
 * venda (entrada + assinatura no mesmo dia = um lembrete só).
 */
export function billingIdentityKey(input: {
  clientId?: string | null; leadId?: string | null;
  document?: string | null; email?: string | null; phone?: string | null;
  name?: string | null;
}): string {
  if (input.clientId) return `cliente:${input.clientId}`;
  if (input.leadId) return `lead:${input.leadId}`;
  const digits = (input.document ?? "").replace(/\D/g, "");
  if (digits) return `doc:${digits}`;
  const email = (input.email ?? "").trim().toLowerCase();
  if (email) return `email:${email}`;
  const phone = (input.phone ?? "").replace(/\D/g, "");
  if (phone) return `fone:${phone}`;
  return `nome:${(input.name ?? "").trim().toLowerCase()}`;
}

/** Chave única do ciclo: mesmo cliente+serviço+vencimento não duplica. */
export function billingSourceKey(input: {
  seller?: string | null; service: BillingService;
  identityKey: string; dueOn: string;
}): string {
  return `cobranca:${input.seller ?? "manual"}:${input.service}:`
    + `${input.identityKey}:${input.dueOn}`;
}

/**
 * Mensagem pronta de cobrança (ou de conferência, se a Cakto cobrar
 * sozinha). Sem link cadastrado, a mensagem sai sem link e a tela
 * avisa para colar em Configurações — URL nunca é inventada.
 */
export function billingReminderMessage(input: {
  customerName: string | null;
  service: BillingService;
  monthlyCents: number;
  paymentLink: string | null;
  senderName: string | null;
  kind: BillingReminderKind;
}): string {
  const firstName = (input.customerName ?? "").trim().split(/\s+/)[0];
  const greeting = firstName ? `Olá, ${firstName}!` : "Olá!";
  const service = billingServiceLabel(input.service);
  const value = formatPriceCents(input.monthlyCents);
  const signature = input.senderName?.trim()
    ? `\n\n${input.senderName.trim()}` : "";
  if (input.kind === "conferencia") {
    return `${greeting} Passando para confirmar a mensalidade do `
      + `${service} (${value}/mês): ela é cobrada automaticamente no `
      + `cartão cadastrado. Caiu tudo certo por aí? Qualquer dúvida, `
      + `me chama aqui.${signature}`;
  }
  const linkPart = input.paymentLink
    ? `\n\nÉ só pagar por este link: ${input.paymentLink}`
    : "";
  return `${greeting} Chegou o dia da mensalidade do ${service} `
    + `(${value}/mês) para manter tudo funcionando sem interrupção.`
    + `${linkPart}\n\nPagando, me manda o comprovante aqui que já deixo `
    + `registrado. Obrigado pela confiança!${signature}`;
}

/** WhatsApp do cliente já aberto com a mensagem pronta (envio manual). */
export function billingWhatsappLink(
  phone: string | null | undefined, message: string,
): string | null {
  return whatsappMessageLink(phone, message);
}

/** Lê settings.billing_reminders; ausente = Cakto ainda não cobra sozinha. */
export function parseBillingReminderSettings(value: unknown): {
  caktoChargesAfter30Days: boolean;
} {
  const raw = (value && typeof value === "object"
    ? value : {}) as Record<string, unknown>;
  return {
    caktoChargesAfter30Days: raw.cakto_charges_after_30_days === true,
  };
}

export const billingKindFor = (
  caktoChargesAfter30Days: boolean,
): BillingReminderKind =>
  caktoChargesAfter30Days ? "conferencia" : "cobranca";
