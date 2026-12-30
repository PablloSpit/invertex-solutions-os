import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const nav = readFileSync(new URL("../src/lib/navigation.ts", import.meta.url), "utf8");
const shell = readFileSync(new URL("../src/components/AppShell.tsx", import.meta.url), "utf8");
const page = readFileSync(
  new URL("../src/app/(app)/integracoes-ia/page.tsx", import.meta.url), "utf8");
const sw = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");

test("AI City e Integrações IA visíveis no menu, grupo Visão geral aberto", () => {
  assert.match(nav, /href: "\/ai-city"[^}]*group: "Visão geral"[^}]*badge: "Novo"/);
  assert.match(nav, /href: "\/integracoes-ia", label: "Integrações IA"/);
  assert.match(shell, /label !== "Visão geral"/);
  assert.match(shell, /invertex-menu-visao-geral-aberta-v1/);
  assert.match(shell, /"integracoes-ia": \(/);
});

test("tela Integrações IA lista estado honesto e cache novo", () => {
  assert.match(page, /videoIntegrationStatus\(process\.env\)/);
  assert.match(page, /O que falta/);
  assert.match(sw, /invertex-shell-v12/);
});
