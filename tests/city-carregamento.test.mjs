import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("carregamento da City tem logo em loop, porcentagem e saída se travar", () => {
  const html = read("public/cidade-3d/index.html");
  const css = read("public/cidade-3d/estilo.css");
  assert.match(html, /id="carga-pct">0%/);
  assert.match(html, /carga-retry/);
  assert.match(html, /__cidadeCarga/);
  assert.match(css, /@keyframes abrindo-giro/);
  assert.match(css, /\.logo-carga \.arcos\{animation:abrindo-giro/);
});

test("textura ou carro que não responde não trava a abertura", () => {
  const texturas = read("public/cidade-3d/texturas.js");
  assert.match(texturas, /setTimeout\(\(\) => fim\(reserva\(\)\), 12000\)/);
  assert.match(texturas, /AbortSignal\.timeout\(12000\)/);
  assert.match(texturas, /catch \{ const g = new THREE\.BoxGeometry/);
});

test("principal define vista0/verAndar/focar/passeio/eu usados na abertura", () => {
  const js = read("public/cidade-3d/principal.js");
  for (const nome of ["const vista0", "function verAndar", "function focar", "function ajustarCorte", "const eu =", "const alvoChao", "function passeio"]) assert.ok(js.includes(nome), nome);
});

test("animação é os arcos da logo girando em torno do IN, sem círculo externo", () => {
  const html = read("public/cidade-3d/index.html");
  const css = read("public/cidade-3d/estilo.css");
  assert.match(html, /class="arcos" src="img\/icon\.png"/);
  assert.match(html, /class="in" src="img\/icon\.png"/);
  assert.doesNotMatch(html, /class="anel"/);
  assert.match(css, /\.logo-carga \.arcos\{animation:abrindo-giro/);
});
