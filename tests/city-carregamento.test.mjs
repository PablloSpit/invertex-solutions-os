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
  assert.match(css, /#abrindo \.giro\{[^}]*animation:abrindo-giro/);
});

test("textura ou carro que não responde não trava a abertura", () => {
  const texturas = read("public/cidade-3d/texturas.js");
  assert.match(texturas, /setTimeout\(\(\) => fim\(reserva\(\)\), 12000\)/);
  assert.match(texturas, /AbortSignal\.timeout\(12000\)/);
  assert.match(texturas, /catch \{ const g = new THREE\.BoxGeometry/);
});
