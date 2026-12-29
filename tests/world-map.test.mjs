import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  WORLD_MAP_HEIGHT,
  WORLD_MAP_VIEWBOX, WORLD_MAP_WIDTH, WORLD_OUTLINE_PATHS, WORLD_PLACES,
  buildSaleEntries, locateWorldCity, normalizeCountry, projectWorld,
  summarizeWorldMap,
} from "../src/lib/domain/world-map.ts";

test("projeção mundial: cantos, centro e ordem geográfica", () => {
  assert.equal(WORLD_MAP_VIEWBOX, "0 0 720 360");
  assert.deepEqual(projectWorld(90, -180), { x: 0, y: 0 });
  assert.deepEqual(projectWorld(-90, 180), { x: WORLD_MAP_WIDTH, y: WORLD_MAP_HEIGHT });
  assert.deepEqual(projectWorld(0, 0), { x: 360, y: 180 });
  // Fora do intervalo é preso na borda, nunca sai do viewBox.
  assert.deepEqual(projectWorld(120, 999), { x: 720, y: 0 });
  const saoPaulo = projectWorld(-23.55, -46.63);
  const lisboa = projectWorld(38.72, -9.14);
  const toquio = projectWorld(35.68, 139.69);
  assert.ok(lisboa.y < saoPaulo.y && lisboa.x > saoPaulo.x); // Lisboa acima e à direita de SP
  assert.ok(toquio.x > lisboa.x); // Tóquio bem mais a leste
  for (const place of WORLD_PLACES) {
    const { x, y } = projectWorld(place.lat, place.lng);
    assert.ok(x >= 0 && x <= WORLD_MAP_WIDTH && y >= 0 && y <= WORLD_MAP_HEIGHT, place.city);
  }
});

test("contorno mundial: caminhos fechados dentro do viewBox, sem CDN", () => {
  assert.ok(WORLD_OUTLINE_PATHS.length >= 10);
  for (const path of WORLD_OUTLINE_PATHS) {
    assert.match(path, /^M[\d.]+,[\d.]+ L/);
    assert.ok(path.endsWith(" Z"));
    for (const [, x, y] of path.matchAll(/([\d.]+),([\d.]+)/g)) {
      assert.ok(Number(x) >= 0 && Number(x) <= WORLD_MAP_WIDTH);
      assert.ok(Number(y) >= 0 && Number(y) <= WORLD_MAP_HEIGHT);
    }
  }
});

test("tabela: capitais BR, SJC/Jacareí e principais cidades do exterior", () => {
  assert.equal(locateWorldCity("São José dos Campos", "SP", "Brasil").country, "Brasil");
  assert.equal(locateWorldCity("Jacareí", "SP").region, "SP");
  assert.equal(locateWorldCity("Manaus", "AM").city, "Manaus");
  assert.equal(locateWorldCity("Lisboa", null, "Portugal").country, "Portugal");
  assert.equal(locateWorldCity("Ciudad de México", null, "México").city, "Cidade do México");
  assert.equal(locateWorldCity("New York", "NY", "United States").city, "Nova York");
  assert.equal(locateWorldCity("Miami, FL").city, "Miami");
  assert.equal(locateWorldCity("Lisboa, Portugal").city, "Lisboa");
  assert.equal(locateWorldCity("São Paulo - SP").city, "São Paulo");
  assert.equal(normalizeCountry("Brazil"), "Brasil");
  assert.equal(normalizeCountry("EUA"), "Estados Unidos");
  assert.equal(normalizeCountry("País Inventado"), null);
});

test("sem inventar ponto: desconhecida, ambígua ou contraditória fica sem localização", () => {
  assert.equal(locateWorldCity("Cidade Inventada", "SP", "Brasil"), null);
  assert.equal(locateWorldCity(null, "SP", "Brasil"), null); // UF sozinha não vira capital
  assert.equal(locateWorldCity("", null, "Portugal"), null); // país sozinho não vira capital
  assert.equal(locateWorldCity("São Paulo", "RJ", "Brasil"), null); // UF não bate
  assert.equal(locateWorldCity("Lisboa", null, "Brasil"), null); // país não bate
  assert.equal(locateWorldCity("Lisboa", null, "País Inventado"), null); // país não reconhecido
  assert.equal(locateWorldCity("Mérida"), null); // México x Venezuela: ambíguo sem país
  assert.equal(locateWorldCity("Mérida", null, "México").country, "México");
  assert.equal(locateWorldCity("Mérida", null, "Venezuela").country, "Venezuela");
});

test("agrupamento: cidade exata, alfinete do país sem cidade conhecida e sem localização", () => {
  const summary = summarizeWorldMap([
    { id: "1", name: "A", city: "São José dos Campos", state: "SP", country: "Brasil" },
    { id: "2", name: "B", city: "Jacareí", state: "SP", country: "Brasil" },
    { id: "3", name: "C", city: "São José dos Campos", state: "SP", country: "Brasil" },
    { id: "4", name: "D", city: "Ciudad de México", country: "México" },
    { id: "5", name: "E", city: "Cidade Inventada", state: "SP", country: "Brasil" },
    { id: "6", name: "F" },
  ]);
  assert.equal(summary.total, 6);
  // Cidade fora da tabela com país conhecido vira alfinete do país
  // (pacote 29/12), nunca ponto inventado numa cidade.
  assert.equal(summary.locatedTotal, 5);
  assert.equal(summary.points.length, 4);
  assert.ok(summary.points.some((p) => p.city === "Brasil" && p.country === "Brasil"));
  assert.equal(summary.points[0].city, "São José dos Campos");
  assert.equal(summary.points[0].total, 2);
  assert.deepEqual(summary.byCountry.map((g) => [g.country, g.total]),
    [["Brasil", 4], ["México", 1]]);
  assert.deepEqual(summary.byCountry[0].cities.map((c) => [c.city, c.region, c.total]),
    [["São José dos Campos", "SP", 2], ["Brasil", undefined, 1], ["Jacareí", "SP", 1]]);
  assert.deepEqual(summary.unlocated.map((u) => [u.id, u.placeLabel]),
    [["6", "cidade não informada"]]);
});

test("vendas: lead fechado + contrato sem contar a mesma venda duas vezes", () => {
  const leads = [
    { id: "l1", companyName: "Fechou com contrato", city: "Jacareí", state: "SP", country: "Brasil", status: "fechado" },
    { id: "l2", companyName: "Fechou sem contrato", city: "Lisboa", country: "Portugal", status: "fechado" },
    { id: "l3", companyName: "Ainda frio", city: "São Paulo", state: "SP", status: "frio" },
    { id: "l4", companyName: "Em negociação com contrato", city: "Miami", country: "Estados Unidos", status: "em_negociacao" },
  ];
  const contracts = [
    { id: "c1", leadId: "l1", clientId: "cl1", city: "Jacareí", status: "gerado" },
    { id: "c2", leadId: "l4", clientId: "cl2", city: null, status: "fechado" },
    { id: "c3", leadId: null, clientId: "cl3", city: null, status: "gerado" },
    { id: "c4", leadId: null, clientId: "cl3", city: "Porto", status: "rascunho" },
    { id: "c5", leadId: null, clientId: "cl3", city: "Porto", status: "cancelado" },
  ];
  const clients = [
    { id: "cl1", companyName: "Fechou com contrato", city: "Jacareí", state: "SP", country: "Brasil" },
    { id: "cl2", companyName: "Em negociação com contrato", city: null, state: null, country: null },
    { id: "cl3", companyName: "Cliente direto", city: "Porto", state: null, country: "Portugal" },
  ];
  const entries = buildSaleEntries(leads, contracts, clients);
  assert.deepEqual(entries.map((e) => e.id),
    ["lead:l1", "lead:l2", "contract:c2", "contract:c3"]);
  // c2 sem cidade própria/cliente: usa a cidade do lead. c3: cidade do cliente.
  assert.equal(entries.find((e) => e.id === "contract:c2").city, "Miami");
  assert.equal(entries.find((e) => e.id === "contract:c3").city, "Porto");
  const map = summarizeWorldMap(entries);
  assert.equal(map.locatedTotal, 4);
  assert.deepEqual(map.byCountry.map((g) => [g.country, g.total]),
    [["Portugal", 2], ["Brasil", 1], ["Estados Unidos", 1]]);
});

test("Dashboard: mapa-múndi só de vendas, sem prospecção nem textos técnicos", () => {
  const dashboard = readFileSync(
    new URL("../src/components/modules/DashboardModule.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(dashboard, /Supabase|\[DEFINIR\]/);
  assert.doesNotMatch(dashboard, /brazil-map/);
  assert.match(dashboard, /world-map/);
  assert.match(dashboard, /Mapa-múndi/);
  // Dashboard é financeiro/vendas: prospecção e contagem de leads
  // ficam só no Leads/CRM.
  assert.doesNotMatch(dashboard, /Prospecção/);
  assert.match(dashboard, /Vendas/);
  assert.match(dashboard, /Sem localização exata/);
});

test("mapa com bandeiras: países, bandeiras e estados completos", () => {
  const data = (name) => JSON.parse(readFileSync(
    new URL(`../public/maps/${name}`, import.meta.url), "utf8"));
  const world = data("world.json");
  const byName = new Map(world.countries.map((c) => [c[1], c]));
  for (const [name, code] of [["Brasil", "BR"], ["Estados Unidos", "US"],
    ["Portugal", "PT"], ["França", "FR"], ["China", "CN"], ["Austrália", "AU"]]) {
    assert.equal(byName.get(name)?.[0], code, name);
  }
  for (const [code, name, , , groups] of world.countries) {
    if (code) assert.ok(world.flags.includes(code), `bandeira de ${name}`);
    assert.ok(groups.length > 0, name);
    for (const ring of groups.flat()) {
      assert.ok(ring.length >= 6 && ring.length % 2 === 0, name);
    }
  }
  const { states, flags } = data("states.json");
  const brazil = states.filter((s) => s[0] === "BR");
  assert.equal(brazil.length, 27);
  assert.ok(brazil.some((s) => s[1] === "Distrito Federal" && s[5] === "BR-DF"));
  for (const state of states) assert.match(flags[state[0]], /^<svg /);
});

test("Dashboard e Hoje usam o mesmo mapa-múndi interativo", () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  // Mapa interativo do pacote 29/12 (alfinetes, zoom, busca de país)
  // nas duas telas, com os mesmos pontos agrupados.
  assert.match(read("src/components/modules/DashboardModule.tsx"), /<WorldMapInteractive/);
  assert.match(read("src/components/modules/TodayModule.tsx"), /<WorldMapInteractive pins=\{leadPoints\}/);
  const map = read("src/components/modules/WorldMapInteractive.tsx");
  for (const label of ["Buscar país", "Diminuir zoom", "Voltar ao mapa-múndi"]) assert.ok(map.includes(label), label);
});
