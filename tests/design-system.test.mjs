import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
const ui = readFileSync(
  new URL("../src/components/ui/index.tsx", import.meta.url), "utf8");

test("tokens centralizados com a paleta vigente do Pabllo", () => {
  for (const token of [
    "--navy:#0A1628", "--blue:#0057FF", "--muted:#5B6B82",
    "--space-4:16px", "--radius-sm:12px", "--z-modal:",
    "--text-base:", "--control-h:",
  ]) {
    assert.ok(css.includes(token), `token ausente: ${token}`);
  }
  // Hex do TXT não entra sem aprovação dele.
  assert.ok(!css.includes("#0B5EF1"));
  assert.ok(!css.includes("#0B141F"));
});

test("componentes globais obrigatórios existem na biblioteca", () => {
  for (const name of [
    "Button", "IconButton", "Field", "TextInput", "Select", "Textarea",
    "SearchInput", "FilterBar", "StatCard", "StatusBadge", "DataTable",
    "EmptyState", "LoadingState", "ErrorState", "Tabs", "Modal",
    "ConfirmDialog", "Drawer", "Toast", "PageHeader", "PermissionGate",
  ]) {
    assert.match(ui, new RegExp(`export function ${name}\\b`), name);
  }
  // Sem emoji como ícone de interface na biblioteca.
  assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(ui));
});

test("sem rolagem horizontal global e foco visível", () => {
  assert.match(css, /overflow-x:clip/);
  assert.match(css, /:focus-visible/);
});
