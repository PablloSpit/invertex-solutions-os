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
  assert.match(BRAZIL_OUTLINE_PATH, /^M[\d.]+,[\d.]+ L/);
  assert.ok(BRAZIL_OUTLINE_PATH.endsWith("Z"));
  const sp = projectBrazil(-23.55, -46.63);
  const ma = projectBrazil(-3.12, -60.02);
  assert.ok(ma.y < sp.y && ma.x < sp.x); // Manaus acima e à esquerda de SP
});
