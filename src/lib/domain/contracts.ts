import { err, ok, roundMoney, type Result } from "./types.ts";
import type { PaymentMethodId } from "./finance.ts";
import { buildContractMarkdown, type ContractFacts } from "./contract-document.ts";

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
  address?: string;
  email?: string;
  phone?: string;
  contractNumber?: string; issuedAt?: string; fictional?: boolean;
  domainMode?: "included" | "client_owned" | "none"; domainName?: string;
  serviceRules?: string[];
  discountPercent?: number; discountAmount?: number;
  increasePercent?: number; increaseAmount?: number;
  city?: string;
  state?: string;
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
  /** Parte do total paga na assinatura. */
  entryAmount?: number | null;
  /** null = não informado; 0 = sem mensalidade. */
  monthlyAmount?: number | null;
  monthlyStartsOn?: string;
  scopeIncluded?: string;
  scopeExcluded?: string;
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
  subtotal: number;
  discountPercent: number; discountAmount: number;
  increasePercent: number; increaseAmount: number;
  domain: DomainPricing;
  total: number;
}

/** Composição do total: serviços + produtos adicionais + adicional do domínio. */
export function contractBreakdown(input: ContractInput): ContractBreakdown {
  const servicesTotal = roundMoney(input.services.reduce((sum, s) => sum + (Number(s.amount) || 0), 0));
  const itemsTotal = roundMoney((input.items ?? []).reduce(
    (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitAmount) || 0), 0));
  const priced = domainPricing(input.domainYears) ?? {
    years: input.domainYears, totalAmount: 0,
    includedAmount: DOMAIN_INCLUDED_AMOUNT, clientAdditionalAmount: 0,
  };
  // Domínio do cliente ou nenhum: nada de adicional do Registro.br.
  const domain = input.domainMode && input.domainMode !== "included"
    ? { ...priced, clientAdditionalAmount: 0 } : priced;
  const subtotal=roundMoney(servicesTotal+itemsTotal);
  const increasePercent=Math.max(0,Number(input.increasePercent)||0);
  const discountPercent=Math.min(100,Math.max(0,Number(input.discountPercent)||0));
  const increaseAmount=roundMoney(subtotal*increasePercent/100+Math.max(0,Number(input.increaseAmount)||0));
  const discountBase=roundMoney(subtotal+increaseAmount);
  const discountAmount=Math.min(discountBase,roundMoney(discountBase*discountPercent/100+Math.max(0,Number(input.discountAmount)||0)));
  return {servicesTotal,itemsTotal,subtotal,discountPercent,discountAmount,increasePercent,increaseAmount,domain,
    total:roundMoney(Math.max(0,discountBase-discountAmount)+domain.clientAdditionalAmount)};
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
  if (!domainPricing(input.domainYears)
      && !(input.domainMode && input.domainMode !== "included"
        && input.domainYears === 0)) {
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
  if ([input.discountPercent,input.discountAmount,input.increasePercent,input.increaseAmount].some(v=>v!==undefined&&(!Number.isFinite(v)||v<0))) return err("Desconto e aumento devem ser valores válidos, sem negativos.");
  if ((input.discountPercent??0)>100) return err("Desconto percentual não pode passar de 100%.");
  if (!(contractTotal(input) > 0)) return err("Informe o valor do serviço ou do produto adicional.");
  if (input.entryAmount != null
      && !(input.entryAmount >= 0 && input.entryAmount < contractTotal(input))) {
    return err("A entrada precisa ser menor que o total do contrato.");
  }
  if (input.monthlyAmount != null && !(input.monthlyAmount >= 0)) {
    return err("Informe a mensalidade ou zero, se não houver.");
  }
  return ok(input);
}

/** Dados do fechamento no formato do contrato completo. */
export function contractFactsFromInput(input: ContractInput): ContractFacts {
  const breakdown = contractBreakdown(input);
  return {
    issuedOn: input.issuedAt ?? new Date().toISOString(),
    numberLabel: input.contractNumber,
    fictional: input.fictional,
    domainMode: input.domainMode, domainName: input.domainName,
    serviceRules: input.serviceRules,
    subtotal: breakdown.subtotal,
    discountPercent: breakdown.discountPercent,
    discountAmount: breakdown.discountAmount,
    increasePercent: breakdown.increasePercent,
    increaseAmount: breakdown.increaseAmount,
    city: null,
    sellerName: input.sellerName,
    client: {
      name: input.companyName, legalName: input.legalName,
      document: input.document, contactName: input.contactName,
      address: input.address, email: input.email, phone: input.phone,
      city: input.city, state: input.state,
    },
    services: input.services,
    items: input.items ?? [],
    scopeIncluded: input.scopeIncluded, scopeExcluded: input.scopeExcluded,
    domain: input.domainMode && input.domainMode !== "included"
      ? null : breakdown.domain,
    servicesTotal: breakdown.servicesTotal, itemsTotal: breakdown.itemsTotal,
    total: breakdown.total, entryAmount: input.entryAmount,
    paymentMethodId: input.paymentMethodId, paymentMethod: input.paymentMethod,
    paymentLink: input.paymentLink, installments: input.installments,
    installmentValue: input.installmentValue, chargeAmount: input.chargeAmount,
    feeAmount: input.feeAmount, feePercent: input.feePercent,
    dueDate: input.dueDate, monthlyAmount: input.monthlyAmount,
    monthlyStartsOn: input.monthlyStartsOn, deadline: input.deadline,
  };
}

/** Texto completo do contrato. Não inventa dado ausente: marca [preencher]. */
export function generateContractMarkdown(input: ContractInput): Result<string> {
  const valid = validateContract(input);
  if (!valid.ok) return valid;
  return ok(buildContractMarkdown(contractFactsFromInput(input)));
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
