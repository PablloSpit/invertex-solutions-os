import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8")
  .replace(/\r\n/g, "\n");
const ui = read("src/components/ui/index.tsx");
const hook = ui.slice(ui.indexOf("function useDialog"), ui.indexOf("export function Modal"));
const modules = "src/components/modules/";

test("trocar onClose ao digitar não refoca a janela", () => {
  assert.match(hook, /\}, \[open\]\);/);
  assert.doesNotMatch(hook, /\[open, onClose/);
});

test("foco fica preso na janela e volta para quem abriu", () => {
  assert.match(hook, /event\.key !== "Tab"/);
  assert.match(hook, /restoreFocus\(opener\)/);
  assert.equal(ui.match(/useDialog<HTML\w*Element>\(open, onClose/g).length, 2);
});

test("salvando não fecha, e arrastar para fora não conta como clique fora", () => {
  assert.match(hook, /if \(!busy\) onClose\(\)/);
  assert.match(hook, /pressedOutside\.current/);
  assert.doesNotMatch(ui, /modal-overlay" role="presentation" onClick=\{onClose\}/);
});

test("toda janela com gravação mostra o erro dentro da caixa", () => {
  assert.match(ui, /modal-error" role="alert"/);
  for (const [file, count] of [
    ["AutomationsModule.tsx", 1], ["KnowledgeModule.tsx", 2],
    ["MarketingModule.tsx", 3], ["DiagnosticoDetalheModule.tsx", 6],
    ["QuoteCreateModal.tsx", 1],
  ]) {
    const source = read(`${modules}${file}`);
    const windows = source.match(/<(?:Modal|CreateBox|ConfirmDialog)\b/g).length;
    const errors = source.match(/error=\{(?:\w*Error|error)\}/g).length;
    assert.equal(windows, count, file);
    assert.equal(errors, count, file);
  }
});

test("erro ao salvar achado não apaga o que foi digitado", () => {
  const source = read(`${modules}DiagnosticoDetalheModule.tsx`);
  assert.match(source, /if \(!saved\) \{ setError/);
  assert.match(source, /if \(saved\) setEditing\(false\)/);
});
