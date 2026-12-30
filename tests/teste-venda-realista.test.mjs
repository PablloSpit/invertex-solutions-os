import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("084: scripts vazios e teste de venda interligado removível", () => {
  const sql = read(
    "supabase/migrations/202612300084_teste_venda_realista_scripts_vazios.sql");
  assert.match(sql, /update public\.whatsapp_settings/);
  assert.match(sql, /scripts = '\{\}'::jsonb/);
  for (const table of ["leads", "clients", "digital_diagnostics",
    "diagnostic_findings", "proposals", "quotes", "quote_items",
    "contracts", "projects", "payments", "charges", "documents",
    "tasks"]) {
    assert.match(sql, new RegExp(`insert into public\\.${table}\\b`), table);
  }
  // Identificável e removível depois, sem tocar em dado real.
  assert.match(sql, /7e570000-0000-4000-8000-/);
  assert.match(sql, /\[TESTE\]/);
  // Nada pago, nada enviado: contrato aguardando assinatura.
  assert.match(sql, /'gerado'/);
  assert.doesNotMatch(sql, /'pago'|'confirmado'/);
  // Valores oficiais: site 997 + entrada 297 = 1294, mensal 117.
  assert.match(sql, /1294/);
  assert.match(sql, /117/);
  const m = read("src/components/modules/WhatsappAutoModule.tsx");
  assert.doesNotMatch(m, /Roteiros para gravar hoje/);
});
