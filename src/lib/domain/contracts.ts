import { err, ok, roundMoney, type Result } from "./types.ts";
import type { PaymentMethodId } from "./finance.ts";

export interface ContractService { name: string; amount: number }

/** Produto físico adicional vendido no contrato (ex.: placa NFC do estoque). */
export interface ContractItem {
  productId?: string | null;
  sku?: string | null;
  name: string;
  quantity: number;
  unitAmount: number;
}

export interface ContractInput {
  companyName: string;
  legalName?: string;
  document?: string;
  contactName?: string;
  city?: string;
  services: ContractService[];
  items?: ContractItem[];
  domainYears: number;
  /** Rótulo legível da forma de pagamento (vai no Markdown). */
  paymentMethod: string;
  paymentMethodId?: PaymentMethodId;
  paymentLink?: string;
  installments?: number;
  /** Valor cobrado do cliente já com taxa repassada, quando difere do total. */
  chargeAmount?: number;
  feeAmount?: number;
  feePercent?: number;
  installmentValue?: number | null;
  dueDate?: string;
  deadline?: string;
  sellerName: string;
}

/**
 * Domínio Registro.br: preço TOTAL por período. O 1º ano (R$ 40) é incluso
 * no contrato; o cliente paga só a diferença além do 1º ano
 * (adicional = total do período − 40). Sem opção fora da tabela: nada de
 * extrapolar preço por ano.
 */
export const DOMAIN_INCLUDED_AMOUNT = 40;
export const DOMAIN_OPTIONS: { years: number; totalAmount: number }[] = [
  { years: 1, totalAmount: 40 },
  { years: 2, totalAmount: 76 },
  { years: 3, totalAmount: 112 },
  { years: 4, totalAmount: 148 },
  { years: 5, totalAmount: 184 },
  { years: 10, totalAmount: 364 },
];

export interface DomainPricing {
  years: number;
  /** Preço total do período no Registro.br. */
  totalAmount: number;
  /** Parte inclusa no contrato (1º ano). */
  includedAmount: number;
  /** Diferença que o cliente paga além do 1º ano. */
  clientAdditionalAmount: number;
}

export function domainPricing(years: number): DomainPricing | null {
  const option = DOMAIN_OPTIONS.find((o) => o.years === years);
  if (!option) return null;
  return {
    years,
    totalAmount: option.totalAmount,
    includedAmount: DOMAIN_INCLUDED_AMOUNT,
    clientAdditionalAmount: roundMoney(option.totalAmount - DOMAIN_INCLUDED_AMOUNT),
  };
}

export interface ContractBreakdown {
  servicesTotal: number;
  itemsTotal: number;
  domain: DomainPricing;
  total: number;
}

/** Composição do total: serviços + produtos adicionais + adicional do domínio. */
export function contractBreakdown(input: ContractInput): ContractBreakdown {
  const servicesTotal = roundMoney(input.services.reduce((sum, s) => sum + (Number(s.amount) || 0), 0));
  const itemsTotal = roundMoney((input.items ?? []).reduce(
    (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitAmount) || 0), 0));
  const domain = domainPricing(input.domainYears) ?? {
    years: input.domainYears, totalAmount: 0,
    includedAmount: DOMAIN_INCLUDED_AMOUNT, clientAdditionalAmount: 0,
  };
  return {
    servicesTotal, itemsTotal, domain,
    total: roundMoney(servicesTotal + itemsTotal + domain.clientAdditionalAmount),
  };
}

export function contractTotal(input: ContractInput): number {
  return contractBreakdown(input).total;
}

export function validateContract(input: ContractInput): Result<ContractInput> {
  if (!input.companyName.trim()) return err("Selecione a empresa fechada antes de gerar o contrato.");
  const items = input.items ?? [];
  if (input.services.length === 0 && items.length === 0) {
    return err("Selecione pelo menos um serviço ou produto adicional.");
  }
  if (input.services.some((s) => !s.name.trim() || !(s.amount >= 0))) {
    return err("Serviço sem nome ou com valor inválido.");
  }
  if (items.some((item) => !item.name.trim()
      || !Number.isInteger(item.quantity) || item.quantity < 1
      || !(item.unitAmount >= 0))) {
    return err("Produto adicional: quantidade inteira maior que zero e valor unitário válido.");
  }
  if (!domainPricing(input.domainYears)) {
    return err(`Domínio: escolha ${DOMAIN_OPTIONS.map((o) => o.years).join(", ")} ano(s) (tabela Registro.br).`);
  }
  if (input.installments !== undefined
      && (!Number.isInteger(input.installments) || input.installments < 1 || input.installments > 12)) {
    return err("Parcelas devem ser de 1 a 12.");
  }
  if (input.paymentLink && !/^https?:\/\//.test(input.paymentLink.trim())) {
    return err("Link de pagamento inválido: cole o link completo começando com https://");
  }
  if (input.paymentMethodId === "cakto" && !input.paymentLink?.trim()) {
    return err("Informe o link Cakto da cobrança para fechar o contrato.");
  }
  if (!(contractTotal(input) > 0)) return err("Informe o valor do serviço ou do produto adicional.");
  return ok(input);
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dateBr = (iso?: string) => {
  if (!iso) return null;
  const [y, m, d] = iso.slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
};

/** Markdown do contrato para revisão/PDF externo. Não inventa dado ausente: marca [preencher]. */
export function generateContractMarkdown(input: ContractInput): Result<string> {
  const valid = validateContract(input);
  if (!valid.ok) return valid;
  const breakdown = contractBreakdown(input);
  const { domain } = breakdown;
  const items = input.items ?? [];
  const installments = input.installments ?? 1;
  const lines = [
    `# Contrato de prestação de serviços — ${input.companyName}`,
    "",
    "## Contratante",
    `- Empresa: ${input.companyName}`,
    `- Razão social: ${input.legalName || "[preencher]"}`,
    `- CNPJ/CPF: ${input.document || "[preencher]"}`,
    `- Responsável: ${input.contactName || "[preencher]"}`,
    `- Cidade: ${input.city || "[preencher]"}`,
    "",
    "## Serviços",
    ...input.services.map((s) => `- ${s.name}: ${brl(s.amount)}`),
    ...(items.length > 0 ? [
      "",
      "## Produtos adicionais",
      ...items.map((item) =>
        `- ${item.quantity}x ${item.name}${item.sku ? ` (${item.sku})` : ""}: ` +
        `${brl(item.unitAmount)} cada = ${brl(roundMoney(item.quantity * item.unitAmount))}`),
    ] : []),
    "",
    "## Domínio",
    `- Período: ${domain.years} ano(s) — Registro.br ${brl(domain.totalAmount)} no total`,
    `- 1º ano incluso no contrato: ${brl(domain.includedAmount)}`,
    domain.clientAdditionalAmount > 0
      ? `- Adicional pago pelo cliente (além do 1º ano): ${brl(domain.clientAdditionalAmount)}`
      : "- Sem adicional de domínio para o cliente",
    "",
    "## Valores e pagamento",
    `- Serviços: ${brl(breakdown.servicesTotal)}`,
    ...(items.length > 0 ? [`- Produtos adicionais: ${brl(breakdown.itemsTotal)}`] : []),
    ...(domain.clientAdditionalAmount > 0
      ? [`- Adicional de domínio: ${brl(domain.clientAdditionalAmount)}`] : []),
    `- Total: **${brl(breakdown.total)}**`,
    `- Forma de pagamento: ${input.paymentMethod}`,
    ...(input.chargeAmount != null && Math.abs(input.chargeAmount - breakdown.total) > 0.005 ? [
      `- Valor cobrado com taxa da operadora repassada ao cliente: ${brl(input.chargeAmount)}` +
      (input.feePercent ? ` (taxa de ${input.feePercent}% = ${brl(input.feeAmount ?? 0)})` : ""),
    ] : []),
    ...(installments > 1 ? [
      `- Parcelas: ${installments}x` +
      (input.installmentValue ? ` de ${brl(input.installmentValue)}` : "") +
      " (juros da operadora repassados ao cliente, quando aplicável)",
    ] : []),
    ...(input.paymentLink ? [`- Link de pagamento: ${input.paymentLink}`] : []),
    ...(input.dueDate ? [`- Vencimento${installments > 1 ? " da 1ª parcela" : ""}: ${dateBr(input.dueDate)}`] : []),
    `- Prazo de entrega: ${input.deadline || "[preencher]"}`,
    "",
    "## Termos",
    "- Garantia de 15 dias após a entrega.",
    "- 2 alterações gratuitas em até 1 semana após a entrega.",
    "- Alterações fora do escopo são orçadas à parte, com aprovação prévia.",
    "",
    `Responsável comercial: ${input.sellerName}`,
    "",
    "> Documento gerado para revisão. Conferir dados jurídicos antes de assinar.",
  ];
  return ok(lines.join("\n"));
}

/**
 * Payload do job sheet_sync_queue (entidade contract): valores, parcelas,
 * forma, domínio e produtos — a planilha recebe o contrato inteiro, sem
 * precisar reler o sistema.
 */
export function buildContractSyncPayload(input: {
  contractId: string;
  leadId: string;
  externalLeadId?: string | null;
  companyName: string;
  city?: string | null;
  services: ContractService[];
  items: ContractItem[];
  breakdown: ContractBreakdown;
  paymentMethod: string;
  gateway?: string | null;
  paymentLink?: string | null;
  installments: number;
  chargeAmount?: number | null;
  feeAmount?: number | null;
  dueDate?: string | null;
  status: string;
  soldBy?: string | null;
  createdBy?: string | null;
}): Record<string, unknown> {
  const { breakdown } = input;
  return {
    contract_id: input.contractId,
    lead_id: input.leadId,
    external_lead_id: input.externalLeadId ?? null,
    company_name: input.companyName,
    city: input.city ?? null,
    services: input.services,
    services_total: breakdown.servicesTotal,
    items: input.items.map((item) => ({
      product_id: item.productId ?? null, sku: item.sku ?? null, name: item.name,
      quantity: item.quantity, unit_amount: item.unitAmount,
      amount: roundMoney(item.quantity * item.unitAmount),
    })),
    items_total: breakdown.itemsTotal,
    domain_years: breakdown.domain.years,
    domain_amount: breakdown.domain.totalAmount,
    domain_included_amount: breakdown.domain.includedAmount,
    domain_additional_amount: breakdown.domain.clientAdditionalAmount,
    total_amount: breakdown.total,
    charge_amount: input.chargeAmount ?? breakdown.total,
    fee_amount: input.feeAmount ?? 0,
    payment_method: input.paymentMethod,
    gateway: input.gateway ?? null,
    payment_link: input.paymentLink ?? null,
    installments: input.installments,
    due_date: input.dueDate ?? null,
    status: input.status,
    sold_by: input.soldBy ?? null,
    created_by: input.createdBy ?? null,
    event_type: "contract_created",
  };
}
