import assert from "node:assert/strict";
import test from "node:test";
import {
  agentKeyPrefix, canClaimTask, canWorkTask, isAgentKeyFormat,
  parseBearerKey, partitionAgentLeads, taskBelongsToOwner,
  validateAgentLead,
} from "../src/lib/domain/agentBridge.ts";

const KEY = `invx_${"a".repeat(43)}`;
const NOW = "2026-12-16T12:00:00.000Z";
const PABLO = "profile-pablo";
const MATHEUS = "profile-matheus";
const task = (over = {}) => ({
  requestedBy: PABLO, status: "queued", claimedBy: null, ...over,
});
const lead = (over = {}) => ({
  companyName: "Barbearia Exemplo", city: "São Paulo",
  phone: "+55 (11) 90000-0001", lastActivityAt: "2026-12-15T12:00:00.000Z",
  ...over,
});

test("chave de agente: formato, prefixo e Bearer", () => {
  assert.equal(isAgentKeyFormat(KEY), true);
  assert.equal(isAgentKeyFormat("invx_curta"), false);
  assert.equal(isAgentKeyFormat("outra_coisa"), false);
  assert.equal(agentKeyPrefix(KEY), "invx_aaaaaaa");
  assert.equal(parseBearerKey(`Bearer ${KEY}`), KEY);
  assert.equal(parseBearerKey(`bearer ${KEY}`), KEY);
  assert.equal(parseBearerKey(KEY), null);
  assert.equal(parseBearerKey("Bearer senha-qualquer"), null);
  assert.equal(parseBearerKey(null), null);
});

test("escopo: chave só acessa tarefa do próprio dono", () => {
  assert.equal(taskBelongsToOwner(PABLO, task()), true);
  assert.equal(taskBelongsToOwner(MATHEUS, task()), false);
  // Matheus não assume tarefa do Pablo, e vice-versa.
  assert.equal(canClaimTask(MATHEUS, task()), false);
  assert.equal(canClaimTask(PABLO, task()), true);
  assert.equal(canClaimTask(PABLO, task({ status: "claimed" })), false);
  assert.equal(canClaimTask(PABLO, task({ requestedBy: null })), false);
});

test("trabalhar na tarefa exige claim desta chave", () => {
  const claimed = task({ status: "claimed", claimedBy: "agent:key-1" });
  assert.equal(canWorkTask(PABLO, "key-1", claimed), true);
  assert.equal(canWorkTask(PABLO, "key-2", claimed), false);
  assert.equal(canWorkTask(MATHEUS, "key-1", claimed), false);
  assert.equal(canWorkTask(PABLO, "key-1", task()), false);
  assert.equal(canWorkTask(PABLO, "key-1", task({ status: "done", claimedBy: "agent:key-1" })), false);
});

test("validação do lead devolvido: contato e atividade", () => {
  assert.deepEqual(validateAgentLead(lead(), "google_maps", NOW).errors, []);
  assert.ok(validateAgentLead(lead({ phone: null }), "google_maps", NOW)
    .errors.some((e) => e.includes("contato")));
  assert.ok(validateAgentLead(lead({ companyName: " " }), "google_maps", NOW)
    .errors.some((e) => e.includes("empresa")));
  assert.ok(validateAgentLead(lead({ lastActivityAt: "2026-12-01T12:00:00.000Z" }), "instagram", NOW)
    .errors.some((e) => e.includes("7 dias")));
  // Facebook: 48h.
  assert.ok(validateAgentLead(lead({ lastActivityAt: "2026-12-13T12:00:00.000Z" }), "facebook", NOW)
    .errors.some((e) => e.includes("48h")));
  assert.deepEqual(
    validateAgentLead(lead({ lastActivityAt: "2026-12-15T12:00:00.000Z" }), "facebook", NOW).errors,
    [],
  );
  // Google Maps: sem data de atividade entra (decisão de Pabllo 19/12/2026).
  assert.deepEqual(validateAgentLead(lead({ lastActivityAt: null }), "google_maps", NOW).errors, []);
  assert.deepEqual(validateAgentLead(lead({ lastActivityAt: "2026-01-01T12:00:00.000Z" }), "google_maps", NOW).errors, []);
  // Demais fontes seguem exigindo data ≤7 dias.
  assert.ok(validateAgentLead(lead({ lastActivityAt: null }), "instagram", NOW)
    .errors.some((e) => e.includes("atividade")));
});

test("devolução: repetido e inválido são descartados, novo entra", () => {
  const existing = [{
    companyName: "Outra Empresa", city: "Campinas",
    phone: "(19) 98888-7777", status: "bloqueado",
  }];
  const { accepted, duplicates, invalid } = partitionAgentLeads(
    [
      lead(),
      lead({ companyName: "Cópia", phone: "11 90000-0001" }), // repete o 1º
      lead({ companyName: "Bloqueada", city: "Campinas", phone: "+55 19 98888-7777" }),
      lead({ companyName: "Sem Contato", phone: null }),
    ],
    existing, "google_maps", NOW,
  );
  assert.equal(accepted.length, 1);
  assert.equal(accepted[0].companyName, "Barbearia Exemplo");
  assert.deepEqual(duplicates.map((d) => d.index).sort(), [1, 2]);
  assert.deepEqual(invalid.map((d) => d.index), [3]);
});
