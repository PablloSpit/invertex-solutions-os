import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { awaitingReturnLeads, followUpLeads, isFollowUpLead } from "../src/lib/domain/leads.ts";

const lead = (id, patch = {}) => ({
  id, companyName: `Empresa ${id}`, source: "instagram",
  status: "frio", attempts: 0, lastContactAt: null, nextContactAt: null, ...patch,
});
const now = "2026-12-18T15:00:00Z";

test("após 2 dias sai de Enviados e entra só em Follow-ups", () => {
  const leads = [
    lead("dentro", { status: "enviado", attempts: 1, nextContactAt: "2026-12-20T15:00:00Z" }),
    lead("hoje", { status: "enviado", attempts: 1, nextContactAt: "2026-12-18T20:00:00Z" }),
    lead("vencido", { status: "enviado", attempts: 1, nextContactAt: "2026-12-16T15:00:00Z" }),
    lead("frio"),
  ];
  assert.deepEqual(awaitingReturnLeads(leads, now).map((l) => l.id), ["dentro"]);
  assert.deepEqual(followUpLeads(leads, now).map((l) => l.id), ["vencido", "hoje"]);
  assert.equal(isFollowUpLead(leads[0], now), false);
});

test("limpar todos: RPC só ADM Master, enfileira delete na planilha", () => {
  const sql = readFileSync(new URL("../supabase/migrations/202612180021_limpar_todos_leads.sql", import.meta.url), "utf8");
  assert.match(sql, /delete_all_leads/);
  assert.match(sql, /is_admin_master/);
  assert.match(sql, /'delete', 'crm'/);
  assert.doesNotMatch(sql, /status = 'frio'/);
  const ui = readFileSync(new URL("../src/components/modules/LeadsModule.tsx", import.meta.url), "utf8");
  assert.match(ui, /Follow-ups/);
  assert.match(ui, /Confirmar limpeza total/);
  assert.match(ui, /role === "admin_master" && leads\.length > 0/);
});
