import assert from "node:assert/strict";
import test from "node:test";
import {
  SEARCH_COMMON_RULES,
  SEARCH_SOURCE_DETAILS,
  SEARCH_SOURCES,
  batchesForSource,
  buildScheduledSearchRow,
  mapScheduledSearchRow,
  nextScheduledRun,
  validateScheduledSearch,
} from "../src/lib/domain/search.ts";

test("abas por fonte: toda fonte tem regras próprias resumidas", () => {
  for (const source of SEARCH_SOURCES) {
    assert.ok(SEARCH_SOURCE_DETAILS[source.id].length >= 3, source.id);
  }
  assert.match(SEARCH_SOURCE_DETAILS.facebook.join(" "), /48 horas/);
  assert.match(SEARCH_SOURCE_DETAILS.google_maps.join(" "), /São José dos Campos e Jacareí/);
  assert.match(SEARCH_COMMON_RULES.join(" "), /Anti-repetição/);
});

test("lote por fonte: só lote com tarefa ou lead da fonte; multi-fonte expõe o resto", () => {
  const tasks = [
    { batchId: "b1", source: "instagram", status: "done" },
    { batchId: "b2", source: "google_maps", status: "done" },
    { batchId: "b2", source: "instagram", status: "running" },
    { batchId: "b3", source: "threads", status: "done" },
  ];
  const batches = [{ id: "b1" }, { id: "b2" }, { id: "b3" }];
  const leads = [
    { batchId: "b1", source: "instagram" },
    { batchId: "b2", source: "google_maps" },
    { batchId: "b2", source: "instagram" },
    { batchId: "b3", source: "threads" },
    { source: "instagram" }, // sem lote: não entra em aba nenhuma
  ];
  const ig = batchesForSource(tasks, batches, leads, "instagram");
  assert.deepEqual(ig.map((b) => b.batchId), ["b1", "b2"]);
  assert.equal(ig[0].sourceLeadCount, 1);
  assert.equal(ig[0].otherLeadCount, 0);
  assert.equal(ig[1].sourceLeadCount, 1);
  assert.equal(ig[1].otherLeadCount, 1); // aprovar vale para o lote inteiro
  assert.deepEqual(ig[1].taskSources, ["google_maps", "instagram"]);
  assert.deepEqual(batchesForSource(tasks, batches, leads, "facebook"), []);
});

const schedule = {
  source: "instagram", niche: "barbearia", country: "Brasil", state: "SP",
  city: "Jacareí", quantity: 20, runTime: "07:00",
};

test("programar: validação e linha de scheduled_searches", () => {
  assert.equal(validateScheduledSearch(schedule), null);
  assert.match(validateScheduledSearch({ ...schedule, quantity: 31 }), /1 a 30/);
  assert.match(validateScheduledSearch({ ...schedule, runTime: "7h" }), /HH:MM/);
  assert.match(validateScheduledSearch({ ...schedule, niche: " " }), /nicho/);
  const row = buildScheduledSearchRow(schedule, "user-1");
  assert.deepEqual(row.sources, ["instagram"]);
  assert.equal(row.quantity_per_source, 20);
  assert.equal(row.run_time, "07:00");
  assert.equal(row.timezone, "America/Sao_Paulo");
  assert.equal(row.is_active, true);
  assert.equal(row.created_by, "user-1");
  const mapped = mapScheduledSearchRow({
    id: "s1", sources: ["instagram", "invalida"], niche: "barbearia", country: "Brasil",
    state: "SP", city: "Jacareí", quantity_per_source: 20, run_time: "07:00:00",
    timezone: "America/Sao_Paulo", is_active: true, created_at: "2026-12-16T12:00:00.000Z",
  });
  assert.deepEqual(mapped.sources, ["instagram"]);
  assert.equal(mapped.runTime, "07:00");
});

test("programar: próxima execução às 07h de São Paulo (UTC-3)", () => {
  // 2026-12-16 12:00 em SP (15:00Z): 07h de hoje já passou → amanhã 10:00Z.
  assert.equal(
    nextScheduledRun("07:00", new Date("2026-12-16T15:00:00.000Z")).toISOString(),
    "2026-12-17T10:00:00.000Z",
  );
  // 2026-12-16 06:00 em SP (09:00Z): ainda hoje, 10:00Z.
  assert.equal(
    nextScheduledRun("07:00", new Date("2026-12-16T09:00:00.000Z")).toISOString(),
    "2026-12-16T10:00:00.000Z",
  );
  // Virada de ano: 2026-12-31 23:30 em SP (2027-01-01 02:30Z) → 2027-01-01 10:00Z.
  assert.equal(
    nextScheduledRun("07:00", new Date("2027-01-01T02:30:00.000Z")).toISOString(),
    "2027-01-01T10:00:00.000Z",
  );
});
