import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
const shell = readFileSync(
  new URL("../src/components/AppShell.tsx", import.meta.url), "utf8");
const tour = readFileSync(
  new URL("../src/components/GuidedTour.tsx", import.meta.url), "utf8");
const install = readFileSync(
  new URL("../src/components/InstallApp.tsx", import.meta.url), "utf8");

// Pedido do Pabllo (26/12/2026): rolar a página não pode levar o menu
// lateral junto. O visual novo (contagem, divisor, título fixo) foi
// reprovado por captura no mesmo dia: volta o padrão anterior, com
// itens de ícone e nome, mantendo grupos fechados abrindo no clique,
// menu fixo com rolagem própria e ícones clicáveis no minimizado.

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
});

test("padrão visual anterior: sem contagem, divisor nem título fixo", () => {
  assert.ok(!/nav-group-count/.test(css));
  assert.ok(!/nav-group-count/.test(shell));
  assert.ok(!/\.nav-group\+\.nav-group\{border-top:/.test(css));
  assert.ok(!/\.nav-group-toggle\{position:sticky/.test(css));
  // Item com ícone e nome, como antes.
  assert.match(shell, /className="nav-icon"/);
  assert.match(shell, /className="nav-label"/);
  // Grupo fechado compacto, um título embaixo do outro.
  assert.match(css, /\.nav-group\.closed\{margin-bottom:2px\}/);
});

test("minimizado mostra os ícones clicáveis, mesmo com grupo fechado", () => {
  // Sem título de grupo nem setinha solta no minimizado.
  assert.match(css,
    /\.shell\.sidebar-collapsed \.nav-group-toggle\{display:none\}/);
  // A lista de itens aparece mesmo com o grupo fechado: os ícones
  // são links de navegação (nome no title).
  assert.match(css,
    /\.shell\.sidebar-collapsed \.nav-group\.closed \.nav-list\{display:flex\}/);
  assert.match(shell, /title=\{item\.label\}/);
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
  // Nem o grupo da tela atual abre sozinho.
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

test("minimizado: Instalar aplicativo só ícone, com dica ao passar o mouse", () => {
  assert.match(install, /title="Instalar aplicativo"/);
  assert.match(install, /aria-label="Instalar aplicativo"/);
  assert.match(install, /<span>Instalar aplicativo<\/span>/);
  // Ícone padronizado com os do menu: 20px, traço 1.8.
  assert.match(install, /strokeWidth="1\.8"/);
  assert.match(css, /\.install-app-btn svg\{width:20px;height:20px/);
  assert.match(css,
    /\.shell\.sidebar-collapsed \.install-app-btn span,[^}]*display:none/);
  assert.match(css,
    /\.shell\.sidebar-collapsed \.install-app-btn\{width:48px;height:48px/);
});
