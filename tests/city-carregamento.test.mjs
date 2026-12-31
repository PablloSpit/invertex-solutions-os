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

test("principal define vista0/verAndar/focar usados na abertura, sem passeio", () => {
  const js = read("public/cidade-3d/principal.js");
  for (const nome of ["const vista0", "function verAndar", "function verSala", "function focar", "function ajustarCorte"]) assert.ok(js.includes(nome), nome);
  assert.ok(!js.includes("function passeio") && !js.includes("const eu ="));
});

test("animação é os arcos da logo girando em torno do IN, sem círculo externo", () => {
  const html = read("public/cidade-3d/index.html");
  const css = read("public/cidade-3d/estilo.css");
  assert.match(html, /class="arcos" src="data:image\/png;base64,/);
  assert.match(html, /class="in" src="data:image\/png;base64,/);
  assert.doesNotMatch(html, /class="anel"/);
  assert.match(css, /\.logo-carga \.arcos\{animation:abrindo-giro/);
});

test("arte aceita índice fracionário sem quebrar a abertura (85%)", () => {
  const js = read("public/cidade-3d/predios.js");
  assert.match(js, /Math\.abs\(Math\.round\(k\)\) % 3/);
  const css = read("public/cidade-3d/estilo.css");
  // camadas próprias da logo, sem máscara dura; giro bem lento
  assert.doesNotMatch(css, /logo-carga \.arcos\{[^}]*mask/);
  assert.match(css, /abrindo-giro 9s linear/);
});

test("cada sócio só monta o próprio escritório, sem telhado", () => {
  const principal = read("public/cidade-3d/principal.js");
  const predios = read("public/cidade-3d/predios.js");
  const simul = read("public/cidade-3d/simul.js");
  assert.match(principal, /montarPredios\(cena, ceu, meu\)/);
  assert.match(predios, /for \(const b of \[meu\]\)/);
  assert.doesNotMatch(predios, /cobertura:|ligação envidraçada/);
  assert.match(simul, /INICIAIS\.filter\(\(f\) => f\.dono === dono\)/);
  assert.match(simul, /guarda = `\$\{GUARDA_ANTIGA\}-\$\{dono\}`/);
});

test("qualidade adaptativa chega a Ultra 4K", () => {
  const principal = read("public/cidade-3d/principal.js");
  assert.match(principal, /Extrema \(4K\).*dpr: 4/);
  assert.match(principal, /est\.nivel < 3/);
});

test("etiqueta só nome e função, equipe adiciona e telão sem pilares centrais", () => {
  const principal = read("public/cidade-3d/principal.js");
  const telas = read("public/cidade-3d/telas.js");
  const predios = read("public/cidade-3d/predios.js");
  assert.doesNotMatch(principal, /q\.textContent = at/);
  assert.match(telas, /Adicionar funcionário/);
  assert.match(telas, /formEditar\(f\)/);
  assert.doesNotMatch(predios, /\[-3, 9\], \[3, 9\], \[-3, -9\], \[3, -9\]/);
  assert.match(principal, /PCFSoftShadowMap/);
});
