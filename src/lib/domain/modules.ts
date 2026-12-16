import { roundMoney } from "./types.ts";
import type { FinanceSettings } from "./finance.ts";

/**
 * Regras puras dos módulos Contratos/Studio/Projetos/Financeiro/Estoque/
 * Usuários ligados ao Supabase. Sem dado fictício: vazio é vazio, [DEFINIR]
 * é null até os sócios definirem em Configurações.
 */

// ---------------------------------------------------------------- financeiro
export interface PaymentLike {
  amount: number;
  fee_amount?: number | null;
  net_amount?: number | null;
  status: string;
  paid_at?: string | null;
  due_date?: string | null;
}
export interface CostLike {
  amount: number;
  incurred_at?: string | null;
}

export interface FinanceSummary {
  receivedGross: number;
  receivedNet: number;
  fees: number;
  pending: number;
  overdue: number;
  costs: number;
  balance: number;
  paidCount: number;
}

export function summarizeFinance(
  payments: PaymentLike[],
  costs: CostLike[],
  todayIso: string,
): FinanceSummary {
  const today = todayIso.slice(0, 10);
  let receivedGross = 0, receivedNet = 0, fees = 0, pending = 0, overdue = 0, paidCount = 0;
  for (const p of payments) {
    const amount = Number(p.amount) || 0;
    const fee = Number(p.fee_amount ?? 0) || 0;
    if (p.status === "pago") {
      receivedGross += amount;
      fees += fee;
      receivedNet += p.net_amount != null ? Number(p.net_amount) : amount - fee;
      paidCount += 1;
    } else if (p.status === "previsto" || p.status === "atrasado") {
      pending += amount;
      if (p.status === "atrasado" || (p.due_date && p.due_date < today)) overdue += amount;
    }
  }
  const totalCosts = costs.reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
  return {
    receivedGross: roundMoney(receivedGross),
    receivedNet: roundMoney(receivedNet),
    fees: roundMoney(fees),
    pending: roundMoney(pending),
    overdue: roundMoney(overdue),
    costs: roundMoney(totalCosts),
    balance: roundMoney(receivedNet - totalCosts),
    paidCount,
  };
}

export interface FinanceSettingsValue extends FinanceSettings {
  monthlyGoal: number | null;
}

const percentOrNull = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100 ? v : null;

/** Valor em R$ (reserva/meta): sem teto de 100 — 500 e 1000 são válidos. */
const amountOrNull = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;

/**
 * Lê o JSON de settings.finance sem inventar valor: ausente = [DEFINIR].
 * Reserva atual é cashReserveAmount (R$); cashReservePercent é o formato
 * antigo, lido só para a divisão tratar como % até regravar em R$.
 */
export function parseFinanceSettings(value: unknown): FinanceSettingsValue {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const sharesRaw = (raw.profitSharePercent && typeof raw.profitSharePercent === "object"
    ? raw.profitSharePercent : {}) as Record<string, unknown>;
  const profitSharePercent: Record<string, number | null> = {};
  for (const [person, percent] of Object.entries(sharesRaw)) {
    profitSharePercent[person] = percentOrNull(percent);
  }
  return {
    profitSharePercent,
    commissionPercent: percentOrNull(raw.commissionPercent),
    cashReserveAmount: amountOrNull(raw.cashReserveAmount),
    cashReservePercent: percentOrNull(raw.cashReservePercent),
    monthlyGoal: typeof raw.monthlyGoal === "number" && Number.isFinite(raw.monthlyGoal) && raw.monthlyGoal > 0 ? raw.monthlyGoal : null,
  };
}

// ------------------------------------------------------------------- estoque
export interface StockProductLike { id: string; name: string; sku: string | null; min_stock: number }
export interface StockMovementLike { product_id: string; movement_type: string; quantity: number }
export interface StockUnitLike { product_id: string; status: string }

const MOVEMENT_SIGN: Record<string, number> = {
  entrada: 1, devolucao: 1, reserva: 0, venda: -1, instalacao: -1, perda: -1, ajuste: 1,
};

export interface StockSummary {
  productId: string;
  balance: number;
  reserved: number;
  available: number;
  unitsInStock: number;
  lowStock: boolean;
  /** Unidades faltantes quando o saldo está negativo (venda via contrato). */
  shortfall: number;
}

/**
 * Saldo a partir dos movimentos reais. Reserva compromete sem baixar;
 * venda/instalação consome a reserva — a mesma placa nunca baixa duas vezes
 * porque o saldo só cai no movimento de saída.
 */
export function summarizeStock(
  product: StockProductLike,
  movements: StockMovementLike[],
  units: StockUnitLike[],
): StockSummary {
  const mine = movements.filter((m) => m.product_id === product.id);
  const balance = mine.reduce(
    (sum, m) => sum + (MOVEMENT_SIGN[m.movement_type] ?? 0) * m.quantity, 0);
  const reservedRaw = mine.filter((m) => m.movement_type === "reserva")
    .reduce((sum, m) => sum + m.quantity, 0);
  const consumed = mine
    .filter((m) => m.movement_type === "venda" || m.movement_type === "instalacao")
    .reduce((sum, m) => sum + m.quantity, 0);
  const reserved = Math.max(0, reservedRaw - consumed);
  const available = balance - reserved;
  return {
    productId: product.id,
    balance,
    reserved,
    available,
    unitsInStock: units.filter((u) => u.product_id === product.id && u.status === "em_estoque").length,
    lowStock: available <= product.min_stock,
    shortfall: Math.max(0, -balance),
  };
}

/**
 * Movimento de saída/reserva não pode passar do disponível (sem baixa
 * dupla) — com uma única exceção: venda via contrato
 * (`contractSale: true`) pode deixar o saldo negativo e mostrar o
 * faltante, para não travar o fechamento do cliente. Reserva, perda,
 * instalação, ajuste e venda manual mantêm a trava.
 */
export function validateStockMovement(
  summary: StockSummary,
  movementType: string,
  quantity: number,
  options?: { contractSale?: boolean },
): { ok: true } | { ok: false; error: string } {
  if (!Number.isInteger(quantity) || quantity === 0) {
    return { ok: false, error: "Quantidade deve ser um número inteiro diferente de zero." };
  }
  if (movementType !== "ajuste" && quantity < 0) {
    return { ok: false, error: "Quantidade negativa só em ajuste." };
  }
  if (options?.contractSale && movementType === "venda") return { ok: true };
  if (movementType === "reserva" && quantity > summary.available) {
    return { ok: false, error: `Disponível insuficiente para reservar: ${summary.available}.` };
  }
  if ((movementType === "venda" || movementType === "instalacao")
      && quantity > summary.balance) {
    return { ok: false, error: `Saldo insuficiente: ${summary.balance} em estoque.` };
  }
  if (movementType === "perda" && quantity > summary.balance) {
    return { ok: false, error: `Perda maior que o saldo: ${summary.balance}.` };
  }
  if (movementType === "ajuste" && summary.balance + quantity < 0) {
    return { ok: false, error: "Ajuste deixaria o saldo negativo." };
  }
  return { ok: true };
}

// ------------------------------------------------------------------ projetos
export const PROJECT_STATUSES = [
  "aguardando_criacao", "em_producao", "em_revisao", "entregue", "pausado", "arquivado",
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_STATUS_LABELS: Record<string, string> = {
  aguardando_criacao: "Aguardando criação",
  em_producao: "Em produção",
  em_revisao: "Em revisão",
  entregue: "Entregue",
  pausado: "Pausado",
  arquivado: "Arquivado",
};

export const CONTRACT_STATUS_LABELS: Record<string, string> = {
  rascunho: "Rascunho", gerado: "Gerado", fechado: "Fechado", cancelado: "Cancelado",
};

/** Próxima versão do Markdown do projeto (versionado em project_markdowns). */
export function nextProjectMarkdownVersion(existingVersions: number[]): number {
  return existingVersions.reduce((max, v) => Math.max(max, v), 0) + 1;
}
