import assert from "node:assert/strict";
import test from "node:test";
import {
  batchHasRunningTask,
  groupPendingByBatch,
  mapBatchRow,
  mapTaskRow,
  validateCreateSearch,
} from "../src/lib/data/search.ts";

const base = {
  sources: [{ source: "google_maps", quantity: 30 }, { source: "instagram", quantity: 10 }],
  niche: "barbearia", country: "Brasil", state: "SP", city: "São José dos Campos",
};

test("buscar real: quantidade 1–30 por fonte, sem somar", () => {
  assert.equal(validateCreateSearch(base), null);
  assert.match(validateCreateSearch({ ...base, sources: [{ source: "instagram", quantity: 31 }] }), /1 a 30/);
  assert.match(validateCreateSearch({ ...base, sources: [] }), /pelo menos uma fonte/);
  assert.match(validateCreateSearch({ ...base, niche: " " }), /nicho/);
  assert.match(validateCreateSearch({ ...base, city: "" }), /cidade/);
});

test("buscar real: mapeamento de tarefa/lote e trava de fonte rodando", () => {
  const task = mapTaskRow({
    id: "t1", batch_id: "b1", source: "facebook", niche: "salão", country: "Brasil",
    state: "SP", city: "Jacareí", quantity: 5, status: "running",
    result_count: null, error_message: null, created_at: "2026-12-16T12:00:00.000Z", finished_at: null,
  });
  assert.equal(task.source, "facebook");
  assert.equal(batchHasRunningTask([task], "b1"), true);
  assert.equal(batchHasRunningTask([{ ...task, status: "done" }], "b1"), false);
  assert.equal(batchHasRunningTask([task], "outro"), false);
  assert.equal(mapBatchRow({
    id: "b1", origin: "manual", status: "aguardando_aprovacao",
    created_at: "2026-12-16T12:00:00.000Z", approved_at: null,
  }).status, "aguardando_aprovacao");
});

test("buscar real: leads pendentes agrupados por lote", () => {
  const groups = groupPendingByBatch([
    { id: "l1", batchId: "b1" }, { id: "l2", batchId: "b1" }, { id: "l3" },
  ]);
  assert.equal(groups.get("b1").length, 2);
  assert.equal(groups.get("").length, 1);
});
