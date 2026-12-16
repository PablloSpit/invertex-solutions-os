import assert from "node:assert/strict";
import test from "node:test";
import {
  nextProjectMarkdownVersion,
  parseFinanceSettings,
  summarizeFinance,
  summarizeStock,
  validateStockMovement,
} from "../src/lib/domain/modules.ts";

test("financeiro: recebido líquido, a receber, vencido e saldo reais", () => {
  const summary = summarizeFinance(
    [
      { amount: 1000, fee_amount: 50, net_amount: 950, status: "pago" },
      { amount: 500, fee_amount: 0, net_amount: null, status: "pago" },
      { amount: 800, status: "previsto", due_date: "2026-12-20" },
      { amount: 300, status: "previsto", due_date: "2026-12-01" },
      { amount: 999, status: "cancelado" },
    ],
    [{ amount: 200 }, { amount: 50 }],
    "2026-12-16T12:00:00.000Z",
  );
  assert.equal(summary.receivedGross, 1500);
  assert.equal(summary.receivedNet, 1450);
  assert.equal(summary.fees, 50);
  assert.equal(summary.pending, 1100);
  assert.equal(summary.overdue, 300);
  assert.equal(summary.costs, 250);
  assert.equal(summary.balance, 1200);
  assert.equal(summary.paidCount, 2);
});

test("financeiro vazio é zero honesto, sem inventar", () => {
  const summary = summarizeFinance([], [], "2026-12-16T12:00:00.000Z");
  assert.equal(summary.receivedNet, 0);
  assert.equal(summary.balance, 0);
});

test("[DEFINIR]: settings ausentes viram null, valores válidos são lidos", () => {
  const empty = parseFinanceSettings(null);
  assert.equal(empty.commissionPercent, null);
  assert.equal(empty.cashReserveAmount, null);
  assert.equal(empty.cashReservePercent, null);
  assert.equal(empty.monthlyGoal, null);
  assert.deepEqual(empty.profitSharePercent, {});

  const parsed = parseFinanceSettings({
    profitSharePercent: { Pablo: 60, Matheus: null, Invalido: 150 },
    commissionPercent: 10,
    cashReserveAmount: 500,
    cashReservePercent: "20",
    monthlyGoal: 5000,
  });
  assert.equal(parsed.profitSharePercent.Pablo, 60);
  assert.equal(parsed.profitSharePercent.Matheus, null);
  assert.equal(parsed.profitSharePercent.Invalido, null);
  assert.equal(parsed.commissionPercent, 10);
  assert.equal(parsed.cashReserveAmount, 500); // R$, sem teto de 100
  assert.equal(parsed.cashReservePercent, null); // string não é % válido
  assert.equal(parsed.monthlyGoal, 5000);

  // Settings antigo só com %: lido como legado até regravar em R$.
  const legacy = parseFinanceSettings({ cashReservePercent: 10 });
  assert.equal(legacy.cashReserveAmount, null);
  assert.equal(legacy.cashReservePercent, 10);
  assert.equal(parseFinanceSettings({ cashReserveAmount: -5 }).cashReserveAmount, null);
  assert.equal(parseFinanceSettings({ cashReserveAmount: "500" }).cashReserveAmount, null);
});

const product = { id: "p1", name: "Placa NFC", sku: "NFC-1", min_stock: 2 };

test("estoque: reserva compromete, venda baixa uma vez só", () => {
  const movements = [
    { product_id: "p1", movement_type: "entrada", quantity: 10 },
    { product_id: "p1", movement_type: "reserva", quantity: 3 },
    { product_id: "p1", movement_type: "venda", quantity: 3 },
    { product_id: "outro", movement_type: "entrada", quantity: 99 },
  ];
  const summary = summarizeStock(product, movements, [
    { product_id: "p1", status: "em_estoque" },
    { product_id: "p1", status: "vendido" },
  ]);
  assert.equal(summary.balance, 7);
  assert.equal(summary.reserved, 0);
  assert.equal(summary.available, 7);
  assert.equal(summary.unitsInStock, 1);
  assert.equal(summary.lowStock, false);
});

test("estoque: movimento sem saldo é recusado (sem baixa dupla)", () => {
  const summary = summarizeStock(product, [
    { product_id: "p1", movement_type: "entrada", quantity: 2 },
    { product_id: "p1", movement_type: "reserva", quantity: 2 },
  ], []);
  assert.equal(summary.available, 0);
  assert.equal(summary.lowStock, true);
  assert.equal(validateStockMovement(summary, "reserva", 1).ok, false);
  assert.equal(validateStockMovement(summary, "venda", 3).ok, false);
  assert.equal(validateStockMovement(summary, "venda", 2).ok, true);
  assert.equal(validateStockMovement(summary, "perda", 3).ok, false);
  assert.equal(validateStockMovement(summary, "ajuste", -3).ok, false);
  assert.equal(validateStockMovement(summary, "entrada", 0).ok, false);
  assert.equal(validateStockMovement(summary, "entrada", -1).ok, false);
});

test("markdown do projeto versiona a partir do maior existente", () => {
  assert.equal(nextProjectMarkdownVersion([]), 1);
  assert.equal(nextProjectMarkdownVersion([1, 3, 2]), 4);
});
