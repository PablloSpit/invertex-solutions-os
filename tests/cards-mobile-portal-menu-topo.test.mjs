import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ui = readFileSync("src/components/ui/index.tsx", "utf8");
const wa = readFileSync("src/components/modules/WhatsappAutoModule.tsx", "utf8");

test("modal, drawer e toast abrem por portal no body (fixed = tela)", () => {
  assert.match(ui, /import \{ createPortal \} from "react-dom"/);
  assert.equal((ui.match(/createPortal\(/g) ?? []).length, 3);
  assert.equal((ui.match(/document\.body,/g) ?? []).length, 3);
});

test("menu de seções do WhatsApp Auto fica no topo, antes da conexão", () => {
  const tabs = wa.indexOf('<Tabs label="Seções do WhatsApp Auto"');
  const conexao = wa.indexOf('className="card compact-card"');
  const stats = wa.indexOf('className="grid stats-grid"');
  assert.ok(tabs > 0 && tabs < conexao && tabs < stats);
});

test("banco clicado mostra conteúdo no topo, sem conexão no meio", () => {
  assert.match(wa, /\{tab === "conversas" && \(<>\s*<section className="card compact-card">/);
  for (const tab of ["audios", "imagens", "videos"]) {
    assert.ok(wa.indexOf(`{tab === "${tab}"`) > wa.indexOf('className="grid stats-grid"'), tab);
  }
});
