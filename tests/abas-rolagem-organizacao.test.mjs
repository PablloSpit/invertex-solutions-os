import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const ui = read("src/components/ui/index.tsx");
const css = read("src/app/globals.css");
const expansion = read("src/components/modules/ExpansionModule.tsx");

test("fileira de abas tem botões ‹ › e arrastar com o mouse", () => {
  assert.match(ui, /export function ScrollableTabRow\b/);
  assert.match(ui, /Rolar \$\{label\} para a esquerda/);
  assert.match(ui, /Rolar \$\{label\} para a direita/);
  assert.match(ui, /onPointerDown/);
  assert.match(ui, /pointerType !== "mouse"/);
  // Arrastar não pode disparar o clique da aba ao soltar.
  assert.match(ui, /suppressClickRef/);
  assert.match(css, /\.tabs-scroll-btn\{/);
  assert.match(css, /\.tabs-scroll>\.tabs\.is-dragging\{cursor:grabbing/);
});

test("abas equivalentes do sistema usam a fileira rolável", () => {
  for (const path of [
    "src/components/modules/LeadsModule.tsx",
    "src/components/modules/ComercioFidelizaModule.tsx",
    "src/components/modules/OperationsModules.tsx",
    "src/components/modules/StudioGeneration.tsx",
    "src/components/modules/SearchModule.tsx",
  ]) {
    assert.match(read(path), /<ScrollableTabRow /, path);
  }
  // Nenhuma fileira .tabs manual sobrou sem os botões de rolagem.
  for (const path of [
    "src/components/modules/LeadsModule.tsx",
    "src/components/modules/ComercioFidelizaModule.tsx",
    "src/components/modules/OperationsModules.tsx",
    "src/components/modules/StudioGeneration.tsx",
    "src/components/modules/SearchModule.tsx",
  ]) {
    assert.doesNotMatch(read(path), /className="tabs" role="tablist"/, path);
  }
});

test("Orçamentos/Solicitações: cada aba com título próprio, sem misturar", () => {
  for (const title of [
    "Pendências", "Solicitações", "Escopo contratado",
    "Aprovações formais", "Orçamentos", "Cakto e Infinity", "InVertex Monitor",
  ]) {
    assert.match(expansion, new RegExp(`title: "${title}"`), title);
  }
  assert.match(expansion, /title=\{SECTIONS\[tab\]\.title\}/);
  assert.doesNotMatch(expansion, /title="Solicitações e escopo"/);
  // Sem fileira de abas: cada item do menu abre só a sua tela.
  assert.doesNotMatch(expansion, /<Tabs /);
  assert.match(expansion, /const tab = section;/);
  const nav = read("src/lib/navigation.ts");
  for (const href of [
    "/pendencias", "/solicitacoes", "/escopo", "/aprovacoes-formais",
    "/orcamentos", "/cakto-infinity", "/monitor",
  ]) {
    assert.match(nav, new RegExp(`href: "${href}"`), href);
  }
  for (const route of ["pendencias", "cakto-infinity"]) {
    assert.match(
      read(`src/app/(app)/${route}/page.tsx`), /ExpansionModule section=/);
  }
});
