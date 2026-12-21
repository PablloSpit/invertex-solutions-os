import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  availableSalesMonths, resolveSalesPeriod, summarizeSales,
} from "../src/lib/domain/sales-dashboard.ts";

// 21/12/2026 15h em São Paulo.
const NOW = "2026-12-21T18:00:00.000Z";

const contract = (over = {}) => ({
  id: "c1", status: "gerado", total_amount: 1000,
  created_at: "2026-12-21T15:00:00.000Z", sold_by: "p1",
  payment_method: "pix",
  services: [{ name: "Site profissional", amount: 900 }],
  items: [{ name: "Placa NFC", quantity: 2, unitAmount: 50 }],
  domain_additional_amount: 0, ...over,
});
const payment = (over = {}) => ({
  amount: 1000, fee_amount: 0, net_amount: 1000, status: "pago",
  method: "pix", due_date: "2026-12-21",
  paid_at: "2026-12-21T16:00:00.000Z",
  created_at: "2026-12-21T15:00:00.000Z", ...over,
});
const people = [
  { id: "p1", fullName: "Pablo" }, { id: "p2", fullName: "Matheus" },
];
const summarize = (key, input = {}, month = null) => summarizeSales({
  contracts: [], payments: [], costs: [], people,
  range: resolveSalesPeriod(key, NOW, month), nowIso: NOW, ...input,
});

test("períodos: hoje, ontem, 7/15/30 dias e por mês, pelo dia em SP", () => {
  const hoje = resolveSalesPeriod("hoje", NOW);
  assert.deepEqual([hoje.startDay, hoje.endDay], ["2026-12-21", "2026-12-21"]);
  assert.deepEqual(
    [hoje.previousStartDay, hoje.previousEndDay], ["2026-12-20", "2026-12-20"]);

  const ontem = resolveSalesPeriod("ontem", NOW);
  assert.deepEqual([ontem.startDay, ontem.endDay], ["2026-12-20", "2026-12-20"]);

  assert.equal(resolveSalesPeriod("7d", NOW).startDay, "2026-12-15");
  assert.equal(resolveSalesPeriod("15d", NOW).startDay, "2026-12-07");
  const trinta = resolveSalesPeriod("30d", NOW);
  assert.deepEqual([trinta.startDay, trinta.endDay], ["2026-11-22", "2026-12-21"]);
  assert.deepEqual(
    [trinta.previousStartDay, trinta.previousEndDay], ["2026-10-23", "2026-11-21"]);

  // Mês corrente vai até hoje; mês fechado vai inteiro.
  const mesAtual = resolveSalesPeriod("mes", NOW);
  assert.deepEqual([mesAtual.startDay, mesAtual.endDay, mesAtual.month],
    ["2026-12-01", "2026-12-21", "2026-12"]);
  const novembro = resolveSalesPeriod("mes", NOW, "2026-11");
  assert.deepEqual([novembro.startDay, novembro.endDay], ["2026-11-01", "2026-11-30"]);
  assert.match(novembro.label, /novembro de 2026/);

  // 22/12 01h UTC ainda é 21/12 22h em SP: hoje continua 21/12.
  assert.equal(
    resolveSalesPeriod("hoje", "2026-12-22T01:00:00.000Z").startDay, "2026-12-21");
  assert.equal(resolveSalesPeriod("hoje", "data-invalida"), null);
});

test("vendas do período: valor, quantidade, ticket e comparação", () => {
  const summary = summarize("7d", {
    contracts: [
      contract({ id: "a" }),
      contract({
        id: "b", total_amount: 500, sold_by: "p2", payment_method: "cakto",
        created_at: "2026-12-18T15:00:00.000Z",
        services: [{ name: "Otimização Google", amount: 500 }], items: [],
      }),
      // Fora do período (janela anterior), cancelado e rascunho não são venda.
      contract({ id: "anterior", total_amount: 300, created_at: "2026-12-10T15:00:00.000Z" }),
      contract({ id: "cancelado", status: "cancelado", total_amount: 9999 }),
      contract({ id: "rascunho", status: "rascunho", total_amount: 9999 }),
    ],
  });
  assert.equal(summary.salesCount, 2);
  assert.equal(summary.salesAmount, 1500);
  assert.equal(summary.ticketAverage, 750);
  assert.deepEqual(
    [summary.previous.salesCount, summary.previous.salesAmount], [1, 300]);
  assert.equal(summary.salesAmountDeltaPercent, 400);
});

test("o que mais vendeu, quem vendeu e métodos de pagamento", () => {
  const summary = summarize("30d", {
    contracts: [
      contract({ id: "a" }),
      contract({
        id: "b", total_amount: 500, sold_by: "p2", payment_method: "cakto",
        services: [{ name: "Site profissional", amount: 400 }],
        items: [{ name: "Placa NFC", quantity: 2, unitAmount: 50 }],
      }),
      contract({
        id: "c", total_amount: 200, sold_by: null, payment_method: null,
        services: [], items: [], domain_additional_amount: 200,
      }),
    ],
  });
  assert.equal(summary.byProduct[0].label, "Site profissional");
  assert.deepEqual(
    [summary.byProduct[0].quantity, summary.byProduct[0].amount], [2, 1300]);
  const placa = summary.byProduct.find((p) => p.label === "Placa NFC");
  assert.deepEqual([placa.quantity, placa.amount], [4, 200]);
  assert.ok(summary.byProduct.some((p) => p.label === "Domínio (anos adicionais)"));

  assert.deepEqual(
    summary.bySeller.map((s) => [s.name, s.sales, s.amount]),
    [["Pablo", 1, 1000], ["Matheus", 1, 500], [null, 1, 200]]);
  assert.equal(summary.bySeller[2].personId, null);

  assert.deepEqual(
    summary.byMethod.map((m) => [m.key, m.quantity, m.amount]),
    [["pix", 1, 1000], ["cakto", 1, 500], ["nao_informado", 1, 200]]);
});

test("caixa: recebido pela baixa, a receber aberto, vencido e custos", () => {
  const summary = summarize("hoje", {
    payments: [
      payment({}),
      payment({
        amount: 500, net_amount: 470, fee_amount: 30, method: "cakto",
        paid_at: "2026-12-20T16:00:00.000Z", // ontem: janela anterior
      }),
      payment({ amount: 200, net_amount: 200, paid_at: null }), // sem baixa
      payment({
        amount: 800, net_amount: null, status: "previsto",
        due_date: "2026-12-28", paid_at: null,
      }),
      payment({
        amount: 300, net_amount: null, status: "previsto",
        due_date: "2026-12-10", paid_at: null, // vencida
      }),
      payment({
        amount: 999, net_amount: null, status: "cancelado",
        due_date: "2026-12-21", paid_at: null,
      }),
    ],
    costs: [
      { amount: 40, incurred_at: "2026-12-21" },
      { amount: 999, incurred_at: "2026-11-01" },
    ],
  });
  assert.equal(summary.received, 1000);
  assert.equal(summary.receivedCount, 1);
  assert.equal(summary.previous.received, 470);
  assert.equal(summary.receivedUndated, 200);
  assert.equal(summary.receivedUndatedCount, 1);
  assert.equal(summary.receivableOpen, 1100);
  assert.equal(summary.overdueOpen, 300);
  assert.equal(summary.dueInPeriod, 0);
  assert.equal(summary.costs, 40);
  assert.equal(summary.balance, 960);
  assert.deepEqual(
    summary.receivedByMethod.map((m) => [m.key, m.amount]), [["pix", 1000]]);
});

test("série diária do gráfico e meses disponíveis", () => {
  const summary = summarize("7d", {
    contracts: [contract({}), contract({
      id: "b", total_amount: 500, created_at: "2026-12-15T15:00:00.000Z",
    })],
    payments: [payment({})],
  });
  assert.equal(summary.series.length, 7);
  assert.deepEqual(
    [summary.series.at(-1).sales, summary.series.at(-1).salesAmount,
     summary.series.at(-1).received],
    [1, 1000, 1000]);
  assert.equal(summary.series[0].day, "2026-12-15");
  assert.equal(summary.series[0].salesAmount, 500);

  const months = availableSalesMonths({
    contracts: [
      contract({ created_at: "2026-10-05T15:00:00.000Z" }),
      contract({ id: "x", status: "cancelado", created_at: "2026-08-05T15:00:00.000Z" }),
    ],
    payments: [payment({ paid_at: "2026-11-10T15:00:00.000Z" })],
    nowIso: NOW,
  });
  assert.deepEqual(months, ["2026-12", "2026-11", "2026-10"]);
});

test("sem venda: zeros honestos, ticket nulo, sem comparação inventada", () => {
  const summary = summarize("30d");
  assert.equal(summary.hasData, false);
  assert.equal(summary.salesCount, 0);
  assert.equal(summary.salesAmount, 0);
  assert.equal(summary.ticketAverage, null);
  assert.equal(summary.salesAmountDeltaPercent, null);
  assert.deepEqual(summary.byProduct, []);
  assert.deepEqual(summary.bySeller, []);
  assert.equal(summary.series.length, 30);
});

test("Dashboard e Financeiro: filtro de período, sem contagem de leads", () => {
  const dashboard = readFileSync(
    new URL("../src/components/modules/DashboardModule.tsx", import.meta.url), "utf8");
  const finance = readFileSync(
    new URL("../src/components/modules/FinanceModule.tsx", import.meta.url), "utf8");
  const overview = readFileSync(
    new URL("../src/components/modules/SalesOverview.tsx", import.meta.url), "utf8")
    + readFileSync(
      new URL("../src/lib/domain/sales-dashboard.ts", import.meta.url), "utf8");
  for (const source of [dashboard, finance]) {
    assert.match(source, /SalesPeriodFilter/);
    assert.match(source, /SalesKpis/);
    assert.match(source, /SalesRankings/);
  }
  // Lead é do Leads/CRM: Dashboard não conta lead, funil nem origem.
  for (const forbidden of [
    "Leads no total", "Não chamados", "Origens dos leads", "Funil",
    "useLeads", "summarizeFunnel", "Prospecção",
  ]) {
    assert.equal(dashboard.includes(forbidden), false,
      `DashboardModule contém "${forbidden}"`);
  }
  for (const label of [
    "Hoje", "Ontem", "7 dias", "15 dias", "Últimos 30 dias", "Por mês",
    "Valor de vendas", "Quantidade de vendas", "Ticket médio",
    "O que mais vendeu", "Quem vendeu", "Métodos de pagamento",
    "Recebido no período", "A receber (em aberto)",
  ]) {
    assert.ok(overview.includes(label), `SalesOverview sem "${label}"`);
  }
});
