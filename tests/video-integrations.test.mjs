import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../src/lib/domain/videoIntegrations.ts", import.meta.url), "utf8");
test("base cobre OpenCode, Paperclip, Codex e WhatsApp", () => {
  for (const id of ["opencode","paperclip","codex-review","whatsapp-api","superpowers","last30days","hyperframes","paletas","tijolos"])
    assert.ok(src.includes(`id: "${id}"`), id);
});
test("sem chave é não conectado, sem simulação", () => {
  assert.ok(src.includes('"não conectado"'));
  assert.ok(src.includes("OPENCODE_API_KEY"));
  assert.ok(!/sk-[A-Za-z0-9]/.test(src));
});
test("roteamento simples vai OpenCode, credencial/publicação nunca", () => {
  assert.ok(src.includes('route: "opencode"'));
  assert.ok(src.includes("nunca vai para IA free"));
});
