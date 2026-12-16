import { err, ok, roundMoney, type Result } from "./types.ts";

/** Percentuais ainda não definidos pelos sócios: null = [DEFINIR], nunca inventado. */
export interface FinanceSettings {
  profitSharePercent: Record<string, number | null>;
  commissionPercent: number | null;
  cashReservePercent: number | null;
}

export const UNDEFINED_FINANCE_SETTINGS: FinanceSettings = {
  profitSharePercent: {},
  commissionPercent: null,
  cashReservePercent: null,
};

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

/**
 * Divisão de lucro do mês: receita líquida − custos − comissões − reserva,
 * dividida pelos percentuais definidos. Sem percentuais definidos, não calcula.
 */
export function profitSplit(input: {
  netRevenue: number;
  costs: number;
  commissions: number;
  settings: FinanceSettings;
}): Result<{ distributable: number; reserve: number; shares: Record<string, number> }> {
  const { settings } = input;
  if (settings.cashReservePercent === null) return err("Reserva de caixa ainda [DEFINIR].");
  const entries = Object.entries(settings.profitSharePercent);
  if (entries.length === 0 || entries.some(([, v]) => v === null)) {
    return err("Percentuais de lucro dos sócios ainda [DEFINIR].");
  }
  const totalPercent = entries.reduce((sum, [, v]) => sum + (v as number), 0);
  if (Math.abs(totalPercent - 100) > 0.01) {
    return err(`Percentuais de lucro somam ${totalPercent}%, precisam somar 100%.`);
  }
  const base = roundMoney(input.netRevenue - input.costs - input.commissions);
  const reserve = roundMoney(Math.max(0, base) * (settings.cashReservePercent / 100));
  const distributable = roundMoney(base - reserve);
  const shares: Record<string, number> = {};
  for (const [person, percent] of entries) {
    shares[person] = roundMoney(distributable * ((percent as number) / 100));
  }
  return ok({ distributable, reserve, shares });
}

export function goalProgress(current: number, target: number | null): number | null {
  if (target === null || !(target > 0)) return null; // meta [DEFINIR]
  return Math.min(100, roundMoney((current / target) * 100));
}
