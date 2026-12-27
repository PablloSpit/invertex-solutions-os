import assert from "node:assert/strict";
import test from "node:test";
import {
  summarizeAttribution, summarizeFollowUps, summarizeFunnel,
} from "../src/lib/domain/dashboard.ts";
import {
  BRAZIL_OUTLINE_PATH, locateCity, normalizeUf, projectBrazil, summarizeLeadMap,
} from "../src/lib/domain/brazil-map.ts";

const lead = (over = {}) => ({
  id: "l1", companyName: "Empresa Fictícia", source: "google_maps",
  city: "São Paulo", state: "SP", status: "frio", attempts: 0, ...over,
});

test("funil: etapas a partir de status/tentativas reais", () => {
  const funnel = summarizeFunnel([
    lead({ id: "1", status: "aguardando_aprovacao" }),
    lead({ id: "2", status: "frio" }),
    lead({ id: "3", status: "enviado", attempts: 1 }),
    lead({ id: "4", status: "interessado", attempts: 1 }),
    lead({ id: "5", status: "fechado", attempts: 2 }),
    lead({ id: "6", status: "bloqueado", attempts: 1 }),
  ]);
  const byKey = Object.fromEntries(funnel.map((s) => [s.key, s]));
  assert.equal(byKey.total.total, 6);
  assert.equal(byKey.awaiting.total, 1);
  assert.equal(byKey.notCalled.total, 1);
  assert.equal(byKey.called.total, 4);
  assert.equal(byKey.replied.total, 2);
  assert.equal(byKey.closed.total, 1);
  assert.equal(byKey.refused.total, 1);
  assert.equal(summarizeFunnel([])[0].percentOfTotal, 0);
});

test("follow-ups: vencidos e hoje pelo dia em America/Sao_Paulo", () => {
  const now = "2026-12-16T15:00:00.000Z"; // 12h em São Paulo
  const result = summarizeFollowUps([
    lead({ id: "vencido", status: "enviado", attempts: 1, nextContactAt: "2026-12-15T15:00:00.000Z" }),
    // 2026-12-16T01:00Z ainda é 15/12 22h em SP: vencido, não hoje.
    lead({ id: "ontem-sp", status: "enviado", attempts: 1, nextContactAt: "2026-12-16T01:00:00.000Z" }),
    lead({ id: "hoje", status: "enviado", attempts: 1, nextContactAt: "2026-12-16T23:00:00.000Z" }),
    lead({ id: "futuro", status: "enviado", attempts: 1, nextContactAt: "2026-12-18T15:00:00.000Z" }),
    lead({ id: "frio", status: "frio", nextContactAt: "2026-12-15T15:00:00.000Z" }),
  ], now);
  assert.deepEqual(result.overdue.map((l) => l.id), ["vencido", "ontem-sp"]);
  assert.deepEqual(result.today.map((l) => l.id), ["hoje"]);
});

test("quem prospectou/chamou/vendeu: nomes via people, sem inventar", () => {
  const summary = summarizeAttribution(
    [
      { prospectedBy: "p1", contactedBy: "p2", soldBy: "p2" },
      { prospectedBy: "p1", contactedBy: "p1", soldBy: null },
      { prospectedBy: null, contactedBy: "desconhecido", soldBy: null },
    ],
    [{ id: "p1", fullName: "Pablo" }, { id: "p2", fullName: "Matheus" }],
  );
  assert.deepEqual(summary.prospected, [{ personId: "p1", name: "Pablo", total: 2 }]);
  assert.equal(summary.contacted.find((p) => p.personId === "desconhecido").name, null);
  assert.deepEqual(summary.sold, [{ personId: "p2", name: "Matheus", total: 1 }]);
  assert.deepEqual(summary.unattributed, { prospected: 1, contacted: 0, sold: 2 });
});

test("mapa: cidade conhecida vira ponto; desconhecida vai para sem localização", () => {
  assert.equal(locateCity("São José dos Campos", "SP").uf, "SP");
  assert.equal(locateCity("Jacareí/SP", null).city, "Jacareí");
  assert.equal(locateCity("sao paulo", "São Paulo").city, "São Paulo");
  assert.equal(locateCity("São Paulo", "RJ"), null); // UF não bate: não chuta
  assert.equal(locateCity("Cidade Inventada", "SP"), null);
  assert.equal(locateCity(null, "SP"), null); // UF sozinha não vira ponto na capital
  assert.equal(normalizeUf("sp"), "SP");
  assert.equal(normalizeUf("XX"), null);

  const map = summarizeLeadMap([
    lead({ id: "1" }),
    lead({ id: "2", city: "São Paulo - SP", state: null }),
    lead({ id: "3", city: "Jacareí", state: "SP" }),
    lead({ id: "4", city: "Cidade Inventada", state: "SP" }),
    lead({ id: "5", city: undefined, state: undefined }),
  ]);
  assert.equal(map.locatedTotal, 3);
  assert.equal(map.points.find((p) => p.city === "São Paulo").total, 2);
  assert.deepEqual(
    map.unlocated.map((l) => [l.id, l.placeLabel]),
    [["4", "Cidade Inventada / SP"], ["5", "cidade não informada"]],
  );
  for (const point of map.points) {
    assert.ok(point.x >= 0 && point.x <= 400 && point.y >= 0 && point.y <= 400);
  }
  // A malha real do IBGE usa "M…L" sem espaço; o SVG aceita os dois.
  assert.match(BRAZIL_OUTLINE_PATH, /^M[\d.]+,[\d.]+ ?L/);
  assert.ok(BRAZIL_OUTLINE_PATH.endsWith("Z"));
  const sp = projectBrazil(-23.55, -46.63);
  const ma = projectBrazil(-3.12, -60.02);
  assert.ok(ma.y < sp.y && ma.x < sp.x); // Manaus acima e à esquerda de SP
});

import {
  buildDonutSegments, buildTimeSeries, goalProgress, summarizeFinanceKpis,
} from "../src/lib/domain/dashboard.ts";

test("série 14 dias: leads, contatos e vendas por dia em SP, sem inventar", () => {
  const now = "2026-12-16T15:00:00.000Z";
  const series = buildTimeSeries(
    [
      lead({ id: "a", createdAt: "2026-12-16T12:00:00.000Z", lastContactAt: "2026-12-16T13:00:00.000Z" }),
      lead({ id: "b", createdAt: "2026-12-15T12:00:00.000Z" }),
      lead({ id: "sem-data" }),
      lead({ id: "velho", createdAt: "2026-11-01T12:00:00.000Z" }),
    ],
    [
      { created_at: "2026-12-16T12:00:00.000Z", status: "fechado", total_amount: 1500 },
      { created_at: "2026-12-16T12:00:00.000Z", status: "cancelado", total_amount: 999 },
    ],
    now, 14,
  );
  assert.equal(series.length, 14);
  assert.equal(series.at(-1).day, "2026-12-16");
  assert.deepEqual(
    [series.at(-1).leads, series.at(-1).contacts, series.at(-1).sales, series.at(-1).salesAmount],
    [1, 1, 1, 1500],
  );
  assert.equal(series.at(-2).leads, 1);
  assert.equal(series.reduce((s, d) => s + d.leads, 0), 2);
});

test("financeiro do painel: recebido, a receber, vencidas e mês", () => {
  const kpis = summarizeFinanceKpis(
    [
      { amount: 1000, net_amount: 940, status: "pago", due_date: "2026-12-10", paid_at: "2026-12-10T15:00:00.000Z", created_at: "2026-12-01T12:00:00.000Z" },
      { amount: 500, net_amount: null, status: "pendente", due_date: "2026-12-20", paid_at: null, created_at: "2026-12-01T12:00:00.000Z" },
      { amount: 300, net_amount: null, status: "pendente", due_date: "2026-12-01", paid_at: null, created_at: "2026-11-20T12:00:00.000Z" },
      { amount: 700, net_amount: null, status: "cancelado", due_date: null, paid_at: null, created_at: "2026-12-01T12:00:00.000Z" },
    ],
    [
      { created_at: "2026-12-05T12:00:00.000Z", status: "fechado", total_amount: 2000 },
      { created_at: "2026-11-05T12:00:00.000Z", status: "fechado", total_amount: 900 },
    ],
    "2026-12-16T15:00:00.000Z",
  );
  assert.equal(kpis.received, 940);
  assert.equal(kpis.receivable, 800);
  assert.equal(kpis.overdueCount, 1);
  assert.equal(kpis.salesThisMonth, 1);
  assert.equal(kpis.salesAmountThisMonth, 2000);
  assert.equal(kpis.receivedThisMonth, 940);
  assert.equal(summarizeFinanceKpis([], [], "2026-12-16T15:00:00.000Z").hasData, false);
});

test("donut por origem e meta só quando definida", () => {
  const segments = buildDonutSegments([
    { source: "instagram", total: 62 }, { source: "google_maps", total: 38 },
  ]);
  assert.equal(segments[0].percent, 62);
  assert.equal(segments[1].offset, 0.62);
  assert.deepEqual(buildDonutSegments([]), []);
  assert.equal(goalProgress(null, 500), null);
  assert.equal(goalProgress(0, 500), null);
  assert.deepEqual(goalProgress(1000, 250), { goal: 1000, achieved: 250, percent: 25 });
  assert.equal(goalProgress(1000, 1500).percent, 100);
});
