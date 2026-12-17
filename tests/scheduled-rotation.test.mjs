import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_NICHE_ROTATION,
  SEARCH_SOURCES,
  VALE_DO_PARAIBA_CITIES,
  buildScheduledSearchRow,
  mapScheduledSearchRow,
  nicheForDate,
  parseNicheRotation,
  rotationIndexForDate,
  validateScheduledSearch,
  valeCityForDate,
} from "../src/lib/domain/search.ts";

test("rodízio de nichos: um por dia, na ordem, voltando ao início", () => {
  const rotation = ["barbearia", "restaurante", "academia"];
  const anchor = "2026-12-18";
  assert.equal(nicheForDate(rotation, null, "2026-12-18", anchor), "barbearia");
  assert.equal(nicheForDate(rotation, null, "2026-12-19", anchor), "restaurante");
  assert.equal(nicheForDate(rotation, null, "2026-12-20", anchor), "academia");
  assert.equal(nicheForDate(rotation, null, "2026-12-21", anchor), "barbearia");
  // Data antes da âncora não quebra (índice sempre dentro da lista).
  assert.equal(rotationIndexForDate(3, "2026-12-17", anchor), 2);
  // Sem rodízio, vale o nicho fixo antigo.
  assert.equal(nicheForDate([], "pet shop", "2026-12-18", anchor), "pet shop");
  assert.deepEqual(parseNicheRotation("barbearia\nRestaurante, barbearia; academia "),
    ["barbearia", "Restaurante", "academia"]);
  assert.ok(DEFAULT_NICHE_ROTATION.length >= 7);
});

test("Vale do Paraíba: 39 cidades, SJC primeiro, cidade do dia em rodízio", () => {
  assert.equal(VALE_DO_PARAIBA_CITIES.length, 39);
  assert.equal(new Set(VALE_DO_PARAIBA_CITIES).size, 39);
  assert.equal(VALE_DO_PARAIBA_CITIES[0], "São José dos Campos");
  assert.ok(VALE_DO_PARAIBA_CITIES.includes("Jacareí"));
  assert.ok(VALE_DO_PARAIBA_CITIES.includes("Taubaté"));
  assert.equal(valeCityForDate(null, "2026-12-18", "2026-12-18"), "São José dos Campos");
  assert.equal(valeCityForDate(null, "2026-12-19", "2026-12-18"), "Jacareí");
  // Depois das 39, volta ao início.
  assert.equal(valeCityForDate(null, "2027-01-26", "2026-12-18"), "São José dos Campos");
});

const padrao = {
  source: "google_maps",
  sources: SEARCH_SOURCES.map((s) => s.id),
  niche: "",
  nicheRotation: ["barbearia", "restaurante"],
  country: "Brasil", state: "SP", city: "",
  region: "vale_do_paraiba", quantity: 30, runTime: "07:00",
};

test("agendamento padrão Pabllo: todas as fontes, 30 de cada, Vale, 07h", () => {
  assert.equal(validateScheduledSearch(padrao), null);
  const row = buildScheduledSearchRow(padrao, "user-1");
  assert.deepEqual(row.sources, ["google_maps", "instagram", "threads", "facebook", "google"]);
  assert.equal(row.quantity_per_source, 30);
  assert.equal(row.run_time, "07:00");
  assert.equal(row.region, "vale_do_paraiba");
  assert.equal(row.region_cities.length, 39);
  assert.equal(row.city, "São José dos Campos");
  assert.equal(row.state, "SP");
  assert.deepEqual(row.niche_rotation, ["barbearia", "restaurante"]);
  assert.equal(row.niche, "barbearia");
  assert.match(row.rotation_start_date, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(row.label, /Vale do Paraíba/);
  // Trava de 30/fonte continua.
  assert.match(validateScheduledSearch({ ...padrao, quantity: 31 }), /1 a 30/);
  assert.match(validateScheduledSearch({ ...padrao, sources: [] , source: "invalida"}), /fonte/);
});

test("mapScheduledSearchRow: linha nova e linha antiga sem colunas de rodízio", () => {
  const base = {
    id: "s1", sources: ["google_maps", "instagram"], niche: "barbearia",
    country: "Brasil", state: "SP", city: "São José dos Campos",
    quantity_per_source: 30, run_time: "07:00:00", timezone: "America/Sao_Paulo",
    is_active: true, created_at: "2026-12-17T20:00:00.000Z",
  };
  const nova = mapScheduledSearchRow({
    ...base, niche_rotation: ["barbearia", "restaurante"], region: "vale_do_paraiba",
    region_cities: VALE_DO_PARAIBA_CITIES, rotation_start_date: "2026-12-18",
  });
  assert.equal(nova.region, "vale_do_paraiba");
  assert.equal(nova.regionCities.length, 39);
  assert.deepEqual(nova.nicheRotation, ["barbearia", "restaurante"]);
  const antiga = mapScheduledSearchRow(base);
  assert.equal(antiga.region, "cidade");
  assert.deepEqual(antiga.nicheRotation, []);
  assert.deepEqual(antiga.regionCities, []);
});
