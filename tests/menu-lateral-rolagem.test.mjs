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

test("instalações compactas e só no navegador (27/12)", () => {
  assert.match(install, /install-compact/);
  assert.match(install, /InVertexApp\|Electron/);
  assert.match(install, /display-mode: standalone/);
  assert.match(install, />Celular</);
  assert.doesNotMatch(install, />Windows</);
  assert.doesNotMatch(install, />Extensão</);
  assert.doesNotMatch(install, /Mac \(\.dmg\)|Linux \(\.AppImage\)/);
  assert.match(css, /\.install-compact-help\{[^}]*overflow-y:auto/);
  // Responsivo mobile/tablet/desktop: quebra de linha, ajuda em largura
  // total com rolagem própria e ajuste em telas até 900px.
  assert.match(css, /\.install-compact\{[^}]*flex-wrap:wrap/);
  assert.match(css, /\.install-compact-help\{[^}]*flex:1 1 100%/);
  assert.match(css, /@media \(max-width:900px\)[\s\S]*\.install-compact-help\{max-height:30dvh\}/);
  assert.match(install, /Android — baixar o APK e instalar/);
  assert.match(install, /iPhone\/iPad: no Safari/);
});
