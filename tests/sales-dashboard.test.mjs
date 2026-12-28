import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  availableSalesMonths, availableSalesYears, resolveSalesPeriod, summarizeSales,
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

test("por ano: corrente vai de janeiro a hoje; fechado, janeiro a dezembro", () => {
  // Dezembro de 2026: ano corrente de 01/01 até hoje, janeiro a dezembro.
  const anoAtual = resolveSalesPeriod("ano", NOW, null, 2026);
  assert.deepEqual([anoAtual.startDay, anoAtual.endDay, anoAtual.year],
    ["2026-01-01", "2026-12-21", 2026]);
  assert.deepEqual(
    [anoAtual.previousStartDay, anoAtual.previousEndDay],
    ["2025-01-01", "2025-12-21"]);
  assert.match(anoAtual.label, /Ano de 2026 · janeiro a dezembro/);

  // Virando janeiro de 2027: 2026 fechado mostra o ano todo e
  // 2027 mostra só janeiro, porque só chegou a janeiro.
  const jan2027 = "2027-01-15T18:00:00.000Z";
  const fechado = resolveSalesPeriod("ano", jan2027, null, 2026);
  assert.deepEqual([fechado.startDay, fechado.endDay],
    ["2026-01-01", "2026-12-31"]);
  const soJaneiro = resolveSalesPeriod("ano", jan2027, null, 2027);
  assert.deepEqual([soJaneiro.startDay, soJaneiro.endDay],
    ["2027-01-01", "2027-01-15"]);
  assert.match(soJaneiro.label, /Ano de 2027 · janeiro ·/);

  // Fevereiro: janeiro e fevereiro. Março: janeiro a março.
  const fev = resolveSalesPeriod("ano", "2027-02-10T18:00:00.000Z", null, 2027);
  assert.equal(fev.endDay, "2027-02-10");
  assert.match(fev.label, /janeiro a fevereiro/);
  const mar = resolveSalesPeriod("ano", "2027-03-10T18:00:00.000Z", null, 2027);
  assert.match(mar.label, /janeiro a março/);

  // Sem ano escolhido ou ano fora da faixa: cai no ano corrente.
  assert.equal(resolveSalesPeriod("ano", NOW).year, 2026);
  assert.equal(resolveSalesPeriod("ano", NOW, null, 2030).year, 2026);
  assert.equal(resolveSalesPeriod("ano", NOW, null, 2020).year, 2026);

  // Anos oferecidos: de 2026 até o corrente, recentes primeiro,
  // mesmo sem venda nenhuma ainda.
  assert.deepEqual(availableSalesYears(NOW), [2026]);
  assert.deepEqual(availableSalesYears(jan2027), [2027, 2026]);
  assert.deepEqual(
    availableSalesYears("2029-06-01T18:00:00.000Z"), [2029, 2028, 2027, 2026]);
});

test("por ano: série mensal de janeiro ao mês atual, mesmo sem venda", () => {
  const summary = summarizeSales({
    contracts: [
      contract({ id: "jan", total_amount: 100, created_at: "2026-01-10T15:00:00.000Z" }),
      contract({ id: "dez", total_amount: 1000 }),
      contract({ id: "ano-passado", total_amount: 999,
        created_at: "2025-06-10T15:00:00.000Z" }),
    ],
    payments: [payment({ paid_at: "2026-03-05T16:00:00.000Z" })],
    costs: [], people,
    range: resolveSalesPeriod("ano", NOW, null, 2026), nowIso: NOW,
  });
  assert.equal(summary.salesCount, 2);
  assert.equal(summary.salesAmount, 1100);
  // 12 baldes mensais em dezembro, com os meses vazios presentes.
  assert.deepEqual(summary.series.map((b) => b.label),
    ["jan", "fev", "mar", "abr", "mai", "jun",
     "jul", "ago", "set", "out", "nov", "dez"]);
  assert.equal(summary.series[0].salesAmount, 100);
  assert.equal(summary.series[2].received, 1000);
  assert.equal(summary.series[11].salesAmount, 1000);

  // Em janeiro do ano seguinte, o ano novo tem só o balde de janeiro
  // e o ano fechado continua com os 12 meses.
  const jan2027 = "2027-01-15T18:00:00.000Z";
  const novo = summarizeSales({
    contracts: [], payments: [], costs: [], people,
    range: resolveSalesPeriod("ano", jan2027, null, 2027), nowIso: jan2027,
  });
  assert.deepEqual(novo.series.map((b) => b.label), ["jan"]);
  const fechado = summarizeSales({
    contracts: [], payments: [], costs: [], people,
    range: resolveSalesPeriod("ano", jan2027, null, 2026), nowIso: jan2027,
  });
  assert.equal(fechado.series.length, 12);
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
  }
  // Resumo (KPIs/rankings) só no Dashboard; Financeiro é a tela
  // financeira completa, sem repetir o Dashboard (26/12/2026).
  assert.match(dashboard, /SalesKpis/);
  assert.match(dashboard, /SalesRankings/);
  assert.doesNotMatch(finance, /SalesKpis|SalesRankings|SalesChartCard/);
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
    "Por ano", "Ano das vendas",
    "Valor de vendas", "Quantidade de vendas", "Ticket médio",
    "O que mais vendeu", "Quem vendeu", "Métodos de pagamento",
    "Recebido no período", "A receber (em aberto)",
  ]) {
    assert.ok(overview.includes(label), `SalesOverview sem "${label}"`);
  }
});

test("contrato com services/items em texto puro não derruba o dashboard", () => {
  // Regressão 28/12: dado de demonstração gravou services como
  // ["Site profissional (demonstração)"]; summarizeSales lia service.name
  // (undefined) e addProduct quebrava em label.trim(), caindo a tela
  // inteira em "A página não carregou" logo após "Carregando vendas…".
  const summary = summarize("30d", {
    contracts: [contract({
      services: ["Site profissional (demonstração)"],
      items: ["Placa NFC (demonstração)"],
    })],
    payments: [payment()],
  });
  assert.equal(summary.salesCount, 1);
  assert.ok(summary.byProduct.some(
    (p) => p.label === "Site profissional (demonstração)"));
});
