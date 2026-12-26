import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
const shell = readFileSync(
  new URL("../src/components/AppShell.tsx", import.meta.url), "utf8");
const tour = readFileSync(
  new URL("../src/components/GuidedTour.tsx", import.meta.url), "utf8");

// Pedido do Pabllo (26/12/2026): rolar a página não pode levar o menu
// lateral junto — menu e conteúdo com rolagens independentes, menu
// mais organizado e bonito (grupos claros, item ativo evidente).

test("shell ocupa a tela e conteúdo rola separado do menu", () => {
  assert.match(css, /\.shell\{height:100vh;height:100dvh;overflow:hidden\}/);
  assert.match(css, /\.shell-main\{[^}]*overflow-y:auto/);
  assert.match(css, /\.shell-main\{[^}]*overscroll-behavior-y:contain/);
  // overflow-x:hidden em html/body quebrava o sticky e fazia a página
  // inteira rolar; o padrão é clip.
  assert.ok(!/html,body\{[^}]*overflow-x:hidden/.test(css));
});

test("menu lateral tem rolagem própria, logo e rodapé fixos", () => {
  assert.match(css, /\.sidebar-nav\{[^}]*overflow-y:auto/);
  assert.match(css, /\.sidebar-nav\{[^}]*overscroll-behavior:contain/);
  assert.match(css, /\.sidebar-head\{flex:none/);
  assert.match(css, /\.sidebar-foot\{flex:none/);
  assert.match(css, /\.sidebar\{[^}]*min-height:0/);
  // Barra de rolagem do menu visível e discreta (Atlas).
  assert.match(css, /\.sidebar-nav::-webkit-scrollbar\{width:6px\}/);
});

test("grupos claros: divisor, título fixo na rolagem e contagem", () => {
  assert.match(css, /\.nav-group\+\.nav-group\{border-top:/);
  assert.match(css, /\.nav-group-toggle\{position:sticky/);
  assert.match(css, /\.nav-group\.has-active \.nav-group-toggle/);
  assert.match(shell, /nav-group-count/);
  assert.match(shell, /hasActive \? "has-active"/);
});

test("item ativo evidente: fundo, barra lateral e ícone cheio", () => {
  assert.match(css, /\.nav-item\.active::before\{display:block/);
  assert.match(css, /\.nav-item\.active \.nav-icon\{background:var\(--blue\)/);
  assert.match(css, /\.nav-item\.active \.nav-label\{font-weight:800\}/);
});

test("item ativo entra na vista do menu e tela nova volta ao topo", () => {
  assert.match(shell, /querySelector<HTMLElement>\("\.nav-item\.active"\)/);
  assert.match(shell, /scrollIntoView\(\{ block: "center" \}\)/);
  assert.match(shell, /mainRef\.current\?\.scrollTo\(\{ top: 0 \}\)/);
});

test("grupos fechados por padrão, abrindo só no clique", () => {
  // Estado inicial: todos os grupos fechados.
  assert.match(shell,
    /new Set\(NAV_GROUPS\.map\(\(group\) => group\.label\)\)/);
  // Nem o grupo da tela atual abre sozinho; ele só fica destacado.
  assert.match(shell, /const closed = closedGroups\.has\(group\.label\);/);
  assert.ok(!/closedGroups\.has\(group\.label\) && !hasActive/.test(shell));
  // Abrir/fechar é pelo clique no título do grupo.
  assert.match(shell, /onClick=\{\(\) => toggleGroup\(group\.label\)\}/);
});

test("preferências do menu salvas no aparelho", () => {
  assert.match(shell, /invertex-menu-grupos-fechados/);
  assert.match(shell, /invertex-menu-recolhido/);
});

test("tour guiado rola o conteúdo, não a janela", () => {
  assert.match(tour, /querySelector<HTMLElement>\("\.shell-main"\)/);
  assert.match(tour, /scroller\.scrollTo/);
});
