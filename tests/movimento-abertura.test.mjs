import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = read("src/app/visual.css");
const motion = read("src/lib/client/motion.ts");
const opening = read("src/components/AppOpening.tsx");

test("movimento: os tempos do CSS e do código são os mesmos e ficam até 300 ms", () => {
  for (const [name, ms] of [["fast", 120], ["base", 200], ["slow", 300]]) {
    assert.ok(css.includes(`--dur-${name}:${ms}ms`));
    assert.match(motion, new RegExp(`${name}: ${ms}\\b`));
  }
  const [, step, max] = motion.match(/STAGGER = \{ step: (\d+), max: (\d+) \}/);
  assert.ok(120 + Number(step) * (Number(max) - 1) <= 300, "a sequência inteira cabe em 300 ms");
});

test("movimento: só transform e opacity nas animações do código", () => {
  const frames = motion.match(/animate\(\[[\s\S]*?\]/g) ?? [];
  assert.ok(frames.length >= 6);
  for (const frame of frames) assert.doesNotMatch(frame, /width|height|\btop:|\bleft:|margin|filter/);
  assert.equal((motion.match(/if \([^)]*reducedMotion\(\)\)|reducedMotion\(\)\) return/g) ?? []).length >= 4, true);
});

test("abertura: só na partida a frio, no Dashboard e sem movimento reduzido", () => {
  assert.match(opening, /sessionStorage/);
  assert.match(opening, /!cold\|\|location\.pathname!=="\/dashboard"\|\|matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches\)return/);
});

test("abertura: monta mais lenta, não prende toque e o Dashboard não corta antes", () => {
  const [, duration, delay] = css.match(/animation:abertura-fundo (\d+)ms ease-out (\d+)ms/);
  const total = Number(duration) + Number(delay);
  // IN mais lento (pacote 29/12): saída aos 2950 ms + 450 ms de subida.
  assert.equal(total, 3400, `${total} ms`);
  const last = 1500 + 8 * 60 + 650;
  assert.ok(last <= Number(delay), "o nome termina de montar antes de a tela sair");
  assert.match(motion, /2950 - \(performance\.now\(\) - startedAt\)/);
  assert.match(css, /@keyframes abertura-sobe\{from\{opacity:1;transform:none\}to\{opacity:0;transform:translateY\(-72px\) scale\(\.94\)\}\}/);
  assert.match(css, /#abertura\{position:fixed[^}]*pointer-events:none/);
  assert.match(read("src/components/modules/DashboardModule.tsx"), /endOpening\(\)/);
});

test("abertura: peças são recortes do PNG oficial, sem desenho novo", () => {
  assert.doesNotMatch(opening, /<svg|<path/);
  assert.equal((opening.match(/clipPath/g) ?? []).length, 2);
});

test("cartão expande no lugar em Clientes, Leads e Contratos, um por vez", () => {
  for (const file of ["ClientsProposalsModule", "LeadsModule", "ContractsModule"]) {
    const source = read(`src/components/modules/${file}.tsx`);
    assert.match(source, /useExpand\(/, file);
    assert.match(source, /markExpand\(/, file);
  }
  assert.match(read("src/components/modules/CompactList.tsx"), /aria-expanded=\{open\}/);
});
