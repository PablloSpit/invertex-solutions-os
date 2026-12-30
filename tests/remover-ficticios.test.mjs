import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const sql = readFileSync(
  new URL("../supabase/migrations/202612300083_remover_dados_ficticios.sql",
    import.meta.url), "utf8");

test("remove só fictício: UUID demo, rótulo demo e comércio de teste", () => {
  assert.match(sql, /de000000-0000-4000-8000-/);
  assert.match(sql, /ilike ''%%demonstra%%''/);
  assert.match(sql, /delete from public\.merchants where is_test/);
  assert.match(sql, /demo_modo_apresentacao/);
});

test("preserva real: settings, chaves, sessões e conversas fora do delete", () => {
  for (const t of ["'settings'", "'agent_keys'", "'vault_secrets'",
    "'whatsapp_settings'", "'whatsapp_sessions'", "'whatsapp_conversations'",
    "'whatsapp_messages'", "'profiles'", "'fcm_devices'"])
    assert.ok(sql.includes(t), t);
  assert.doesNotMatch(sql, /delete from public\.(settings|profiles|agent_keys)\b/);
});

test("não religa automação nem prospecção", () => {
  assert.match(sql, /enabled = false/);
  assert.doesNotMatch(sql, /enabled = true/);
});
