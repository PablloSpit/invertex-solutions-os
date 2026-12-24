import assert from "node:assert/strict";
import test from "node:test";
import {
  REPORT_SECTIONS, buildConsolidatedCsv, buildCsv, buildFinanceSection,
  buildFunnelSection, buildInventorySection, buildSalesSection,
  buildSimplePdf, countBy, csvEscape, formatBRL, formatBRLCents,
  formatDateBR, moneyToCents, parseReportFilters, paymentNetCents,
  sumBy, sumCents,
} from "../src/lib/domain/reports.ts";
import {
  AI_PROVIDER_STATUS, INTELLIGENCE_QUESTIONS, canAskQuestion,
  countAnswer, detectActionRequest, moneyAnswer, profitabilityAnswer,
  questionByKey, sanitizeIntelligenceFilters,
} from "../src/lib/domain/intelligence.ts";
import { canModule } from "../src/lib/domain/permissions.ts";

const NOW = "2026-12-24T12:00:00-03:00";

test("centavos sem float: 0,10 + 0,20 = 30 centavos exatos", () => {
  assert.equal(moneyToCents("0.10") + moneyToCents("0.20"), 30);
  assert.equal(sumCents(["10.10", "20.20", "0.30"]), 3060);
  assert.equal(moneyToCents(0.1 + 0.2), 30);
  assert.equal(moneyToCents("1234.565"), 123457);
  assert.equal(moneyToCents(null), 0);
  assert.equal(moneyToCents("-5.00"), -500);
  // Líquido: net_amount vence; sem ele, amount − taxa em centavos.
  assert.equal(paymentNetCents({ amount: "100.00", fee_amount: "3.50", net_amount: "96.50" }), 9650);
  assert.equal(paymentNetCents({ amount: "100.00", fee_amount: "3.50" }), 9650);
});

test("formatação BRL e data pt-BR / America_Sao_Paulo", () => {
  assert.equal(formatBRLCents(123456).replace(/\u00a0/g, " "), "R$ 1.234,56");
  assert.equal(formatBRL("0.30").replace(/\u00a0/g, " "), "R$ 0,30");
  assert.equal(formatDateBR("2026-12-24"), "24/12/2026");
  // 01h UTC ainda é dia anterior em São Paulo.
  assert.equal(formatDateBR("2026-12-24T01:00:00Z"), "23/12/2026");
});

test("agregação bate com a origem: soma e status conferem linha a linha", () => {
  const contracts = [
    { status: "gerado", total_amount: "1000.00", created_at: NOW },
    { status: "fechado", total_amount: "500.50", created_at: NOW },
    { status: "rascunho", total_amount: "9999.00", created_at: NOW },
    { status: "cancelado", total_amount: "8888.00", created_at: NOW },
  ];
  const sales = buildSalesSection(contracts, NOW);
  assert.equal(sales.kpis[0].value, "2");
  assert.equal(sales.kpis[1].value, formatBRLCents(150050));
  assert.equal(
    sales.chart.reduce((total, point) => total + point.value, 0), 1500.5);

  const leads = [
    { status: "fechado", source: "google_maps" },
    { status: "frio", source: "google_maps" },
    { status: "frio", source: "instagram" },
    { status: "quente", source: "instagram" },
  ];
  const funnel = buildFunnelSection(leads, NOW);
  assert.equal(funnel.kpis[0].value, "4");
  assert.equal(funnel.kpis[2].value, "25,0%");
  assert.match(funnel.kpis[2].hint, /denominador/);
  assert.equal(
    funnel.chart.reduce((total, point) => total + point.value, 0), leads.length);

  const groups = sumBy(leads, (lead) => lead.source);
  assert.equal(groups.reduce((total, group) => total + group.count, 0), 4);
  assert.equal(countBy(leads, (lead) => lead.status)
    .find((group) => group.label === "frio").count, 2);
});

test("financeiro: recebido − despesas, sem inventar lucro/percentual", () => {
  const section = buildFinanceSection({
    received: [
      { status: "pago", amount: "1000.00", fee_amount: "10.00", paid_at: NOW, method: "pix" },
      { status: "pago", amount: "500.00", net_amount: "490.00", paid_at: NOW, method: "cartao" },
    ],
    due: [
      { status: "previsto", amount: "300.00", due_date: "2026-12-30" },
      { status: "previsto", amount: "200.00", due_date: "2026-12-01" },
    ],
    costs: [
      { category: "ferramentas", amount: "100.00" },
      { category: "ferramentas", amount: "50.25" },
    ],
    today: "2026-12-24",
  }, NOW);
  const kpi = Object.fromEntries(section.kpis.map((item) => [item.label, item.value]));
  assert.equal(kpi["Recebido líquido"], formatBRLCents(99000 + 49000));
  assert.equal(kpi["Despesas"], formatBRLCents(15025));
  assert.equal(kpi["Saldo do período"], formatBRLCents(148000 - 15025));
  assert.match(section.note, /não é lucro/);
  const overdueRow = section.rows.find((row) => row.label === "Vencido em aberto");
  assert.equal(overdueRow.value, formatBRLCents(20000));
});

test("sem dado: seção mostra zero real com nota, nunca inventa", () => {
  const sales = buildSalesSection([], NOW);
  assert.equal(sales.kpis[0].value, "0");
  assert.match(sales.note, /zero real/);
  const inventory = buildInventorySection(
    [{ id: "p1", name: "Placa NFC", min_stock: 5 }],
    [{ product_id: "p1", status: "em_estoque" },
     { product_id: "p1", status: "vendido" }],
    NOW,
  );
  assert.equal(inventory.kpis[1].value, "1");
  assert.equal(inventory.kpis[2].value, "1");
  assert.match(inventory.kpis[2].hint, /Placa NFC/);
});

test("CSV com BOM, escape de separador/aspas/quebra e anti-fórmula", () => {
  const csv = buildCsv([
    ["secao", "indicador", "valor"],
    ["Vendas; teste", 'diz "oi"', "linha1\nlinha2"],
    ["=SOMA(A1:A2)", "normal", 42],
  ]);
  assert.ok(csv.startsWith("\uFEFFsecao;indicador;valor\r\n"));
  assert.ok(csv.includes('"Vendas; teste";"diz ""oi""";"linha1\nlinha2"'));
  assert.ok(csv.includes("'=SOMA(A1:A2);normal;42"));
  assert.equal(csvEscape(null), "");
  assert.equal(csvEscape("simples"), "simples");

  const consolidated = buildConsolidatedCsv({
    generatedAt: NOW,
    period: { from: "2026-12-01", to: "2026-12-24" },
    filters: { from: "2026-12-01", to: "2026-12-24", clientId: null, responsibleId: null, status: null },
    sections: [buildSalesSection([], NOW)],
    options: { clients: [], people: [] },
  });
  assert.ok(consolidated.includes("secao;indicador;valor;fonte"));
  assert.ok(consolidated.includes("Vendas;Vendas no período;0;contracts"));
});

test("PDF simples válido: cabeçalho, xref e várias páginas", () => {
  const lines = Array.from({ length: 120 }, (_, i) => `Linha ${i} (teste) \\ fim`);
  const pdf = buildSimplePdf("Relatório (teste)", lines);
  const text = Buffer.from(pdf).toString("latin1");
  assert.ok(text.startsWith("%PDF-1.4"));
  assert.ok(text.trimEnd().endsWith("%%EOF"));
  assert.equal((text.match(/\/Type \/Page[^s]/g) ?? []).length, 3);
  assert.ok(text.includes("\\(teste\\)"));
  const xrefAt = Number(/startxref\n(\d+)/.exec(text)[1]);
  assert.equal(text.slice(xrefAt, xrefAt + 4), "xref");
});

test("filtros de relatório: padrão 30 dias e erro honesto", () => {
  const ok = parseReportFilters(new URLSearchParams(), new Date(NOW));
  assert.equal(ok.error, undefined);
  assert.equal(ok.filters.to, "2026-12-24");
  assert.equal(ok.filters.from, "2026-11-25");
  const bad = parseReportFilters(
    new URLSearchParams("from=2026-13-40"), new Date(NOW));
  assert.match(bad.error, /inválido/);
  const inverted = parseReportFilters(
    new URLSearchParams("from=2026-12-24&to=2026-12-01"), new Date(NOW));
  assert.match(inverted.error, /maior/);
});

test("seções declaram módulo fonte; financeiro/marketing têm trava própria", () => {
  assert.equal(REPORT_SECTIONS.length, 10);
  const byKey = Object.fromEntries(REPORT_SECTIONS.map((def) => [def.key, def]));
  assert.equal(byKey.financeiro.module, "financeiro");
  assert.equal(byKey.marketing.module, "marketing");
  // Comercial vê relatório, mas não a fonte financeira.
  assert.equal(canModule("comercial", "relatorios", "view"), true);
  assert.equal(canModule("comercial", byKey.financeiro.module, "view"), false);
  assert.equal(canModule("financeiro", byKey.marketing.module, "view"), false);
});

test("catálogo Intelligence exige permissão da fonte", () => {
  assert.equal(INTELLIGENCE_QUESTIONS.length, 10);
  for (const question of INTELLIGENCE_QUESTIONS) {
    assert.ok(question.source && question.limitations, question.key);
  }
  const receita = questionByKey("receita_recebida");
  assert.equal(receita.module, "financeiro");
  assert.equal(canAskQuestion("comercial", receita), false);
  assert.equal(canAskQuestion("financeiro", receita), true);
  assert.equal(canAskQuestion("admin_master", receita), true);
  // Estoque não tem intelligence.view: nem pergunta da própria área.
  assert.equal(
    canAskQuestion("estoque", questionByKey("tarefas_atrasadas")), false);
  // Override do banco libera a fonte sem mudar o padrão.
  assert.equal(canAskQuestion("comercial", receita, [
    { role: "comercial", module: "financeiro", action: "view", allowed: true },
  ]), true);
  assert.equal(questionByKey("pergunta_livre"), undefined);
});

test("filtros Intelligence sanitizados: só dias/período conhecidos", () => {
  const leads = questionByKey("leads_sem_contato");
  const { filters } = sanitizeIntelligenceFilters(leads, {
    days: 14, email: "alguem@exemplo.com", action: "enviar",
  }, new Date(NOW));
  assert.deepEqual(filters, { days: 14, from: null, to: null });
  assert.match(
    sanitizeIntelligenceFilters(leads, { days: 0 }).error, /entre 1 e 365/);
  const receita = questionByKey("receita_recebida");
  const period = sanitizeIntelligenceFilters(receita, {}, new Date(NOW));
  assert.equal(period.filters.to, "2026-12-24");
  assert.equal(period.filters.from, "2026-11-25");
});

test("resposta sem inventar: vazio é zero real ou dado insuficiente", () => {
  assert.match(countAnswer(0, "lead", "leads", "sem contato"), /0 leads/);
  const emptyMoney = moneyAnswer({ label: "despesas", cents: 0, count: 0 });
  assert.equal(emptyMoney.insufficientData, true);
  assert.match(emptyMoney.answer, /insuficientes/);

  const noCosts = profitabilityAnswer({
    receivedCents: 100000, receivedCount: 2, costsCents: 0, costsCount: 0,
  });
  assert.equal(noCosts.insufficientData, true);
  assert.match(noCosts.answer, /nenhuma despesa registrada/);

  const complete = profitabilityAnswer({
    receivedCents: 100000, receivedCount: 2, costsCents: 25000, costsCount: 3,
  });
  assert.equal(complete.insufficientData, false);
  assert.match(complete.answer, /saldo de R\$\u00a0750,00|saldo de R\$ 750,00/);
  assert.match(complete.answer, /não é lucro/);
  assert.match(complete.answer, /\[DEFINIR\]/);
});

test("ação não executa e IA generativa fica pendente de configuração", () => {
  assert.equal(detectActionRequest({ action: "enviar_mensagem" }), true);
  assert.equal(detectActionRequest({ question: "Envie um e-mail ao cliente" }), true);
  assert.equal(detectActionRequest({ questionKey: "leads_sem_contato" }), false);
  assert.equal(AI_PROVIDER_STATUS, "pendente de configuração");
});
