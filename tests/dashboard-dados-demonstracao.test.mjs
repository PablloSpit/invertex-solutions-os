import assert from "node:assert/strict";
import test from "node:test";
import {
  resolveSalesPeriod, summarizeSales,
} from "../src/lib/domain/sales-dashboard.ts";
import { buildSaleEntries, summarizeWorldMap } from "../src/lib/domain/world-map.ts";
import { summarizeOtimizacao } from "../src/lib/domain/otimizacao-google.ts";

// Regressão 28/12/2026: dashboard caía em "A página não carregou" com os
// dados fictícios de apresentação. Formato exato do seed compacto:
// services como texto, sold_by nulo, cliente sem cidade/UF/país,
// pagamento pago sem paid_at, custo sem incurred_at.
const NOW = "2026-12-29T00:00:00.000Z";
const cyc = (arr, i) => arr[(i - 1) % arr.length];
const contracts = Array.from({ length: 14 }, (_, k) => {
  const i = k + 1;
  return {
    id: `de-${2500 + i}`, lead_id: `de-${1000 + 1 + (i - 1) * 2}`,
    client_id: `de-${2000 + i}`,
    services: ["Site profissional (demonstração)"], items: null,
    total_amount: Number(cyc(["997", "597", "497", "397"], i)),
    payment_method: cyc(["pix", "cartao", "infinity"], i),
    city: cyc(["São José dos Campos", "Jacareí", "Taubaté", "Caçapava",
      "Pindamonhangaba"], i),
    status: cyc(["fechado", "fechado", "fechado", "cancelado"], i),
    sold_by: null, created_at: "2026-12-28T22:00:00.000Z",
  };
});
const payments = Array.from({ length: 42 }, (_, k) => {
  const i = k + 1;
  return {
    amount: 332.33, fee_amount: 0, net_amount: 332.33,
    method: cyc(["pix", "cartao", "infinity"], i),
    status: cyc(["pago", "pago", "previsto", "atrasado"], i),
    due_date: "2026-12-13", paid_at: null,
    created_at: "2026-12-28T22:00:00.000Z",
  };
});

test("dashboard calcula vendas com o formato exato da demonstração", () => {
  const summary = summarizeSales({
    contracts, payments,
    costs: Array.from({ length: 14 }, () => ({
      amount: 49.9, incurred_at: null, created_at: "2026-12-28T22:00:00.000Z",
    })),
    people: [{ id: "p1", fullName: "Pablo" }],
    range: resolveSalesPeriod("30d", NOW), nowIso: NOW,
  });
  assert.equal(summary.salesCount, 11);
  assert.equal(summary.byProduct[0].label, "Site profissional (demonstração)");
  assert.equal(summary.bySeller[0].name, null);
});

test("dado malformado nunca derruba o resumo de vendas", () => {
  const summary = summarizeSales({
    contracts: [
      { id: "x1", status: "fechado", total_amount: "997",
        created_at: "2026-12-28T22:00:00.000Z", sold_by: null,
        payment_method: null, services: "Site profissional", items: "Placa" },
      { id: "x2", status: "fechado", total_amount: null,
        created_at: null, services: [null, 42, { name: null }],
        items: [null, { name: null, quantity: "2", unitAmount: "85" }] },
    ],
    payments: [{ amount: "100", status: "pago", paid_at: "lixo",
      created_at: null }],
    costs: [{ amount: "10", incurred_at: 42, created_at: null }],
    people: [{ id: "p1", fullName: null }],
    range: resolveSalesPeriod("30d", NOW), nowIso: NOW,
  });
  assert.equal(summary.salesCount, 1);
});

test("mapa de vendas tolera cliente sem cidade e cidade não-texto", () => {
  const entries = buildSaleEntries([],
    contracts.map((c) => ({
      id: c.id, leadId: c.lead_id, clientId: c.client_id,
      city: c.city, status: c.status,
    })),
    [{ id: "de-2001", companyName: "Padaria (Demonstração)",
      city: null, state: null, country: null }]);
  const map = summarizeWorldMap([
    ...entries,
    { id: "z", name: "Sem cidade", city: 42, state: null, country: null },
  ]);
  assert.equal(map.total, entries.length + 1);
  assert.ok(map.points.length > 0);
});

test("resumo de otimização tolera data ausente e valor em texto", () => {
  const op = summarizeOtimizacao([
    { status: "otimizacao_em_andamento", paymentStatus: "pago",
      contractedAmount: "297", deadline: null, deliveredAt: null,
      createdAt: "2026-12-28T22:00:00.000Z",
      monthlyPlanStatus: "ativo", monthlyAmount: "117" },
    { status: "entregue", paymentStatus: "pago", contractedAmount: null,
      deadline: 42, deliveredAt: undefined, createdAt: undefined,
      monthlyPlanStatus: "ativo", monthlyAmount: null },
  ], NOW);
  assert.equal(op.vendidoNoMes, 297);
  assert.equal(op.mensalRecorrente, 117);
});
