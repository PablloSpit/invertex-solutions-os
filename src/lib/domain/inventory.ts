import { err, ok, type Result } from "./types.ts";

export type MovementKind = "entrada" | "reserva" | "venda" | "instalacao" | "devolucao" | "perda" | "ajuste";
export type UnitStatus = "em_estoque" | "reservada" | "vendida" | "instalada" | "perdida" | "devolvida";

export interface InventoryUnit {
  id: string;
  productSku: string;
  serial?: string;
  status: UnitStatus;
  linkedContractId?: string;
  linkedProjectId?: string;
}

export interface Movement {
  id: string;
  productSku: string;
  unitId?: string;
  kind: MovementKind;
  quantity: number; // ajuste pode ser negativo; demais, positivo
  unitCost?: number;
  createdAt: string;
  note?: string;
}

const SIGN: Record<MovementKind, number> = {
  entrada: 1, devolucao: 1, reserva: 0, venda: -1, instalacao: -1, perda: -1, ajuste: 1,
};

/** Saldo físico disponível a partir dos movimentos (reserva não baixa saldo, só compromete). */
export function stockBalance(movements: Movement[], sku: string): number {
  return movements
    .filter((m) => m.productSku === sku)
    .reduce((sum, m) => sum + SIGN[m.kind] * m.quantity, 0);
}

export function reservedQuantity(movements: Movement[], sku: string): number {
  // Reserva soma; venda/instalação de unidade reservada consome a reserva via baixa de saldo.
  return Math.max(0, movements.filter((m) => m.productSku === sku && m.kind === "reserva")
    .reduce((sum, m) => sum + m.quantity, 0)
    - movements.filter((m) => m.productSku === sku && (m.kind === "venda" || m.kind === "instalacao"))
      .reduce((sum, m) => sum + m.quantity, 0));
}

export function availableStock(movements: Movement[], sku: string): number {
  return stockBalance(movements, sku) - reservedQuantity(movements, sku);
}

export interface ContractStockSale {
  quantity: number;
  balanceAfter: number;
  reservedAfter: number;
  availableAfter: number;
  /** Quantas unidades faltam fisicamente (saldo negativo a repor). */
  shortfall: number;
}

/**
 * Venda via contrato: pode passar do saldo e deixar o estoque negativo,
 * mostrando o faltante — fechar o cliente não trava por falta de placa.
 * A reserva é consumida pela venda (mesma regra do saldo), sem baixa dupla.
 */
export function contractStockSale(
  stock: { balance: number; reserved: number },
  quantity: number,
): ContractStockSale {
  const balanceAfter = stock.balance - quantity;
  const reservedAfter = Math.max(0, stock.reserved - quantity);
  return {
    quantity,
    balanceAfter,
    reservedAfter,
    availableAfter: balanceAfter - reservedAfter,
    shortfall: Math.max(0, -balanceAfter),
  };
}

export function validateMovement(
  movements: Movement[],
  movement: Movement,
  options?: { allowNegativeBalance?: boolean },
): Result<Movement> {
  if (movement.kind !== "ajuste" && !(movement.quantity > 0)) {
    return err("Quantidade do movimento deve ser positiva.");
  }
  // Só a venda via contrato pode negativar; os demais movimentos mantêm a trava.
  if (options?.allowNegativeBalance && movement.kind === "venda") return ok(movement);
  if ((movement.kind === "venda" || movement.kind === "instalacao" || movement.kind === "reserva")
      && availableStock(movements, movement.productSku) < movement.quantity
      && !(movement.kind !== "reserva" && stockBalance(movements, movement.productSku) >= movement.quantity)) {
    return err("Estoque disponível insuficiente para este movimento.");
  }
  if (movement.kind === "perda" && stockBalance(movements, movement.productSku) < movement.quantity) {
    return err("Perda maior que o saldo em estoque.");
  }
  return ok(movement);
}

/** Placa vinculada a contrato/projeto não baixa duas vezes. */
export function transitionUnit(unit: InventoryUnit, to: UnitStatus): Result<InventoryUnit> {
  const allowed: Record<UnitStatus, UnitStatus[]> = {
    em_estoque: ["reservada", "vendida", "instalada", "perdida"],
    reservada: ["em_estoque", "vendida", "instalada", "perdida"],
    vendida: ["instalada", "devolvida"],
    instalada: ["devolvida"],
    perdida: [],
    devolvida: ["em_estoque"],
  };
  if (!allowed[unit.status].includes(to)) {
    return err(`Unidade "${unit.status}" não pode ir para "${to}" (sem baixa dupla).`);
  }
  return ok({ ...unit, status: to });
}

export function isLowStock(movements: Movement[], sku: string, minStock: number): boolean {
  return availableStock(movements, sku) <= minStock;
}
