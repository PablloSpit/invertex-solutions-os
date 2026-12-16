import { err, ok, roundMoney, type Result } from "./types.ts";

/**
 * Configuração financeira dos sócios: null = [DEFINIR], nunca inventado.
 * A reserva de caixa é um VALOR FIXO em R$ (cashReserveAmount) — ex.: 500.
 * cashReservePercent é só o formato antigo gravado: se só houver %, a
 * divisão trata como percentual até as Configurações regravarem em R$.
 */
export interface FinanceSettings {
  profitSharePercent: Record<string, number | null>;
  commissionPercent: number | null;
  /** Reserva de caixa em R$ (valor fixo, sem teto de 100). */
  cashReserveAmount: number | null;
  /** Legado: reserva antiga em %. Ignorado quando cashReserveAmount existe. */
  cashReservePercent?: number | null;
}

export const UNDEFINED_FINANCE_SETTINGS: FinanceSettings = {
  profitSharePercent: {},
  commissionPercent: null,
  cashReserveAmount: null,
  cashReservePercent: null,
};

export type FinanceSettingsField =
  | "pablo" | "matheus" | "commission" | "reserve" | "goal" | "profitTotal";

/**
 * Validação por campo das Configurações financeiras (erro aparece no campo,
 * não um erro genérico). Vazio (null) é [DEFINIR] e não é erro. Reserva e
 * meta são valores em R$: 500 e 1000 são válidos, sem teto percentual.
 */
export function validateFinanceSettings(input: {
  profitSharePercent: Record<string, number | null>;
  commissionPercent: number | null;
  cashReserveAmount: number | null;
  monthlyGoal?: number | null;
}): Partial<Record<FinanceSettingsField, string>> {
  const errors: Partial<Record<FinanceSettingsField, string>> = {};
  const percent = (field: FinanceSettingsField, label: string, value: number | null | undefined) => {
    if (value == null) return;
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      errors[field] = `${label} deve ser um percentual entre 0 e 100, ou vazio ([DEFINIR]).`;
    }
  };
  percent("pablo", "Lucro — Pablo", input.profitSharePercent.Pablo);
  percent("matheus", "Lucro — Matheus", input.profitSharePercent.Matheus);
  percent("commission", "Comissão", input.commissionPercent);
  if (input.cashReserveAmount != null
      && (!Number.isFinite(input.cashReserveAmount) || input.cashReserveAmount < 0)) {
    errors.reserve = "Reserva de caixa é um valor em R$ (ex.: 500), zero ou maior, ou vazio ([DEFINIR]).";
  }
  if (input.monthlyGoal != null
      && (!Number.isFinite(input.monthlyGoal) || input.monthlyGoal <= 0)) {
    errors.goal = "Meta mensal é um valor em R$ maior que zero (ex.: 1000), ou vazio ([DEFINIR]).";
  }
  const pablo = input.profitSharePercent.Pablo;
  const matheus = input.profitSharePercent.Matheus;
  if (pablo != null && matheus != null && Number.isFinite(pablo) && Number.isFinite(matheus)
      && !errors.pablo && !errors.matheus && Math.abs(pablo + matheus - 100) > 0.01) {
    errors.profitTotal = `Percentuais de lucro somam ${pablo + matheus}%, precisam somar 100%.`;
  }
  return errors;
}

/** Gross-up: preço cobrado para receber `netAmount` após taxa percentual da operadora. */
export function grossUp(netAmount: number, feePercent: number): Result<number> {
  if (!(netAmount >= 0)) return err("Valor líquido inválido.");
  if (!(feePercent >= 0 && feePercent < 100)) return err("Taxa deve ser de 0% a menos de 100%.");
  return ok(roundMoney(netAmount / (1 - feePercent / 100)));
}

export function feeAmount(grossAmount: number, feePercent: number): number {
  return roundMoney(grossAmount * (feePercent / 100));
}

export function netAfterFee(grossAmount: number, feePercent: number): number {
  return roundMoney(grossAmount - feeAmount(grossAmount, feePercent));
}

/** Comissão só calcula com percentual definido; [DEFINIR] retorna erro honesto. */
export function commission(amount: number, percent: number | null): Result<number> {
  if (percent === null) return err("Percentual de comissão ainda [DEFINIR] nas Configurações.");
  if (!(percent >= 0 && percent <= 100)) return err("Percentual de comissão inválido.");
  return ok(roundMoney(amount * (percent / 100)));
}

export function projectMargin(revenue: number, costs: number): { margin: number; marginPercent: number | null } {
  const margin = roundMoney(revenue - costs);
  return { margin, marginPercent: revenue > 0 ? roundMoney((margin / revenue) * 100) : null };
}

export function roi(gain: number, investment: number): number | null {
  if (!(investment > 0)) return null;
  return roundMoney(((gain - investment) / investment) * 100);
}
export function cac(acquisitionCost: number, newClients: number): number | null {
  if (!(newClients > 0)) return null;
  return roundMoney(acquisitionCost / newClients);
}
export function roas(revenue: number, adSpend: number): number | null {
  if (!(adSpend > 0)) return null;
  return roundMoney(revenue / adSpend);
}

export interface ProfitSplit {
  distributable: number;
  /** Valor efetivamente separado para a reserva nesta divisão. */
  reserve: number;
  /** "amount" = valor fixo em R$; "percent-legacy" = % antigo ainda não regravado. */
  reserveMode: "amount" | "percent-legacy";
  /** Valor configurado: R$ no modo amount, % no modo percent-legacy. */
  reserveConfigured: number;
  shares: Record<string, number>;
}

/**
 * Divisão de lucro do mês: receita líquida − custos − comissões − reserva,
 * dividida pelos percentuais definidos. Sem percentuais definidos, não calcula.
 * Reserva em R$ é separada até o limite da base (não deixa distribuível
 * negativo só por causa da reserva); % antigo só vale se não houver valor.
 */
export function profitSplit(input: {
  netRevenue: number;
  costs: number;
  commissions: number;
  settings: FinanceSettings;
}): Result<ProfitSplit> {
  const { settings } = input;
  const amount = settings.cashReserveAmount ?? null;
  const legacyPercent = settings.cashReservePercent ?? null;
  if (amount === null && legacyPercent === null) {
    return err("Reserva de caixa (R$) ainda [DEFINIR].");
  }
  if (amount !== null && (!Number.isFinite(amount) || amount < 0)) {
    return err("Reserva de caixa (R$) inválida: informe um valor zero ou maior.");
  }
  if (amount === null && legacyPercent !== null
      && (!Number.isFinite(legacyPercent) || legacyPercent < 0 || legacyPercent > 100)) {
    return err("Reserva de caixa antiga (%) inválida: regrave em R$ nas Configurações.");
  }
  const entries = Object.entries(settings.profitSharePercent);
  if (entries.length === 0 || entries.some(([, v]) => v === null)) {
    return err("Percentuais de lucro dos sócios ainda [DEFINIR].");
  }
  const totalPercent = entries.reduce((sum, [, v]) => sum + (v as number), 0);
  if (Math.abs(totalPercent - 100) > 0.01) {
    return err(`Percentuais de lucro somam ${totalPercent}%, precisam somar 100%.`);
  }
  const base = roundMoney(input.netRevenue - input.costs - input.commissions);
  const reserveMode = amount !== null ? "amount" as const : "percent-legacy" as const;
  const reserveConfigured = amount !== null ? amount : (legacyPercent as number);
  const reserve = amount !== null
    ? roundMoney(Math.min(amount, Math.max(0, base)))
    : roundMoney(Math.max(0, base) * ((legacyPercent as number) / 100));
  const distributable = roundMoney(base - reserve);
  const shares: Record<string, number> = {};
  for (const [person, percent] of entries) {
    shares[person] = roundMoney(distributable * ((percent as number) / 100));
  }
  return ok({ distributable, reserve, reserveMode, reserveConfigured, shares });
}

export function goalProgress(current: number, target: number | null): number | null {
  if (target === null || !(target > 0)) return null; // meta [DEFINIR]
  return Math.min(100, roundMoney((current / target) * 100));
}

/** Métodos de cobrança reais de Pabllo — nada de cobrança genérica. */
export type PaymentMethodId = "pix" | "cakto" | "infinity";
export const PAYMENT_METHODS: { id: PaymentMethodId; label: string; description: string }[] = [
  { id: "pix", label: "Pix direto no banco", description: "Sem taxa de operadora; valor cheio na conta." },
  { id: "cakto", label: "Cartão via link Cakto", description: "Link de pagamento Cakto; taxas repassadas ao cliente (0% à vista a 35,94% em 12x)." },
  { id: "infinity", label: "Cartão presencial Infinity Pay", description: "Maquininha presencial; gross-up com a taxa da operação repassada ao cliente." },
];
export const paymentMethodLabel = (id: string | null | undefined) =>
  PAYMENT_METHODS.find((m) => m.id === id)?.label ?? id ?? "Método não informado";
/** Taxas Cakto confirmadas: só à vista (0%) e 12x (35,94%). Intermediárias: informar a taxa real. */
export function caktoFeePercent(installments: number): number | null {
  if (installments <= 1) return 0;
  if (installments >= 12) return 35.94;
  return null;
}
export interface ChargeCalculation {
  method: PaymentMethodId; feePercent: number; chargeAmount: number;
  feeAmount: number; netAmount: number; installmentValue: number | null;
}
/** Quanto cobrar para receber `netAmount`, por método. Taxa manual quando não confirmada. */
export function chargeForMethod(input: {
  netAmount: number; method: PaymentMethodId; installments?: number; manualFeePercent?: number | null;
}): Result<ChargeCalculation> {
  const installments = Math.min(12, Math.max(1, Math.round(input.installments ?? 1)));
  let feePercent: number | null;
  if (input.method === "pix") feePercent = 0;
  else if (input.method === "cakto") feePercent = caktoFeePercent(installments) ?? input.manualFeePercent ?? null;
  else feePercent = input.manualFeePercent ?? null;
  if (feePercent === null) {
    return err(input.method === "cakto"
      ? `Taxa Cakto de ${installments}x não confirmada (só 0% à vista e 35,94% em 12x): informe a taxa real da Cakto para calcular sem inventar.`
      : "Informe a taxa da Infinity Pay nesta operação para calcular o gross-up.");
  }
  const gross = grossUp(input.netAmount, feePercent);
  if (!gross.ok) return gross;
  return ok({
    method: input.method, feePercent, chargeAmount: gross.value,
    feeAmount: roundMoney(gross.value - input.netAmount), netAmount: input.netAmount,
    installmentValue: installments > 1 ? roundMoney(gross.value / installments) : null,
  });
}
