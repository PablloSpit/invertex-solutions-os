import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  awaitingReturnLeads, followUpState, isAwaitingReturnLead, isColdNotCalledLead,
} from "../src/lib/domain/leads.ts";

const lead = (id, patch = {}) => ({
  id, companyName: `Empresa ${id}`, source: "instagram",
  status: "frio", attempts: 0, lastContactAt: null, nextContactAt: null, ...patch,
});

// Datas relativas a hoje: data fixa vira follow-up vencido/hoje com o passar
// dos dias e o lead sai da aba Enviados, quebrando o teste sem mudança de código.
const daysFromNow = (days) =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

test("aba Enviados: só status enviado, follow-up mais próximo primeiro", () => {
  const leads = [
    lead("frio"),
    lead("b", { status: "enviado", attempts: 1, nextContactAt: daysFromNow(2) }),
    lead("a", { status: "enviado", attempts: 1, nextContactAt: daysFromNow(1) }),
    lead("resp", { status: "respondeu", attempts: 1 }),
    lead("sem-data", { status: "enviado", attempts: 1 }),
  ];
  assert.deepEqual(awaitingReturnLeads(leads).map((l) => l.id), ["a", "b", "sem-data"]);
  assert.equal(isAwaitingReturnLead(leads[1]), true);
  assert.equal(isAwaitingReturnLead(leads[0]), false);
});

test("follow-up de 2 dias: vencido, hoje, próximo e sem data (dia SP)", () => {
  const now = "2026-12-18T15:00:00Z"; // 12h em São Paulo
  assert.equal(followUpState({ nextContactAt: "2026-12-17T15:00:00Z" }, now), "vencido");
  assert.equal(followUpState({ nextContactAt: "2026-12-18T20:00:00Z" }, now), "hoje");
  assert.equal(followUpState({ nextContactAt: "2026-12-20T15:00:00Z" }, now), "proximo");
  assert.equal(followUpState({ nextContactAt: null }, now), "sem_data");
});

test("apagar em massa: só frio nunca chamado; enviado/chamado fica", () => {
  assert.equal(isColdNotCalledLead(lead("x")), true);
  assert.equal(isColdNotCalledLead(lead("x", { status: "enviado", attempts: 1 })), false);
  assert.equal(isColdNotCalledLead(lead("x", { attempts: 1 })), false);
  assert.equal(isColdNotCalledLead(lead("x", { lastContactAt: daysFromNow(-1) })), false);
  assert.equal(isColdNotCalledLead(lead("x", { status: "quente" })), false);
});

test("migration: RPC só ADM Master, enfileira remoção e preserva chamados", () => {
  const sql = readFileSync(
    new URL("../supabase/migrations/202612180020_apagar_frios_enviados.sql", import.meta.url), "utf8");
  assert.match(sql, /is_admin_master\(\)/);
  assert.match(sql, /status = 'frio'/);
  assert.match(sql, /attempts, 0\) = 0/);
  assert.match(sql, /last_contact_at is null/);
  assert.match(sql, /'delete', 'crm'/);
  assert.match(sql, /deleted_cold/);
});

test("worker remove lead apagado da planilha em vez de procurar no banco", () => {
  const worker = readFileSync(new URL("../src/lib/server/syncWorker.ts", import.meta.url), "utf8");
  assert.match(worker, /deleteLeadFromSheet/);
  assert.match(worker, /job\.operation === "delete"/);
});

test("apagar frios confirma na tela, sem window.confirm", () => {
  const module_ = readFileSync(
    new URL("../src/components/modules/LeadsModule.tsx", import.meta.url), "utf8");
  const deleteCold = module_.slice(
    module_.indexOf("async function runDeleteCold"),
    module_.indexOf("const filtersActive"));
  assert.doesNotMatch(deleteCold, /window\.confirm/);
  assert.match(module_, /confirmingDeleteCold/);
  assert.match(module_, /Confirmar exclusão de \$\{plural\(coldCount, "lead", "leads"\)\}/);
  assert.match(module_, /Essa exclusão não tem volta/);
  assert.match(module_, />\s*Cancelar\s*</);
});
