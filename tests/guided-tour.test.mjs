import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildTourSteps, TOUR_TEXT_BY_HREF } from "../src/lib/domain/guided-tour.ts";
import { NAV_GROUPS, NAV_ITEMS } from "../src/lib/navigation.ts";

test("guia cobre todas as abas do menu, na ordem do menu", () => {
  const steps = buildTourSteps();
  const menuOrder = NAV_GROUPS.flatMap((group) =>
    group.items.map((item) => item.href));
  const tourHrefs = steps.map((step) => step.href).filter(Boolean);
  assert.deepEqual(tourHrefs, menuOrder);
  assert.equal(tourHrefs.length, NAV_ITEMS.length);
  // Abertura e encerramento sem rota.
  assert.equal(steps[0].href, null);
  assert.equal(steps[steps.length - 1].href, null);
});

test("toda aba tem texto próprio do guia, curto e em português", () => {
  for (const item of NAV_ITEMS) {
    const text = TOUR_TEXT_BY_HREF[item.href];
    assert.ok(text, `sem texto do guia: ${item.href}`);
    assert.ok(text.length >= 40 && text.length <= 260,
      `texto fora do tamanho em ${item.href}: ${text.length}`);
    assert.notEqual(text, item.hint);
  }
  const extras = Object.keys(TOUR_TEXT_BY_HREF)
    .filter((href) => !NAV_ITEMS.some((item) => item.href === href));
  assert.deepEqual(extras, []);
});

test("guia respeita permissão: só as abas visíveis entram", () => {
  const steps = buildTourSteps(["/dashboard", "/links", "/cobrancas"]);
  assert.deepEqual(
    steps.map((step) => step.href),
    [null, "/dashboard", "/links", "/cobrancas", null],
  );
});

test("componente navega, destaca e tem Pular/Voltar/Próximo", () => {
  const src = readFileSync("src/components/GuidedTour.tsx", "utf8");
  assert.match(src, /router\.push\(target\.href\)/);
  assert.match(src, /tour-ring/);
  assert.match(src, /Pular tour/);
  assert.match(src, /Voltar/);
  assert.match(src, /Próximo/);
  assert.match(src, /Passo \{step \+ 1\} de \{steps\.length\}/);
  const shell = readFileSync("src/components/AppShell.tsx", "utf8");
  assert.match(shell, /<GuidedTour visibleHrefs=/);
});

test("tour aparece de verdade: portal no body, fora da topbar", () => {
  // Regressão 26/12/2026: o overlay fixed dentro da topbar sumia,
  // porque o backdrop-filter dela prende o fixed à faixa da topbar
  // e a rolagem do .shell-main recorta o resto.
  const src = readFileSync("src/components/GuidedTour.tsx", "utf8");
  assert.match(src, /createPortal\(/);
  assert.match(src, /document\.body/);
  assert.match(src, /tour-open-btn/);
  const css = readFileSync("src/app/globals.css", "utf8");
  assert.match(css, /\.tour-overlay\{position:fixed;inset:0;z-index:130\}/);
  assert.match(css, /\.tour-card\{position:absolute;z-index:2;/);
  assert.match(css, /\.tour-ring\{position:absolute;z-index:1;/);
});
