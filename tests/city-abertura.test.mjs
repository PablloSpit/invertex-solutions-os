// Prova de abertura da City IA (padrão permanente: testar antes de publicar).
// Executa de verdade a montagem do escritório (montarPredios) em Node, com
// canvas/Image/fetch mínimos, para pegar erro de runtime que trava a tela de
// carregamento (ex.: trava em 85% de 31/12/2026) antes de ir para produção.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { register } from "node:module";

// 'three' é resolvido pelo importmap no navegador; aqui aponta para a lib local.
register(
  "data:text/javascript," +
    encodeURIComponent(
      `export async function resolve(spec, ctx, next) {
         if (spec === 'three') return { url: new URL('../public/cidade-3d/lib/three.module.min.js', ${JSON.stringify(import.meta.url)}).href, shortCircuit: true };
         return next(spec, ctx);
       }`,
    ),
);

const gradiente = { addColorStop() {} };
const ctx2d = new Proxy(
  {
    canvas: null,
    createLinearGradient: () => gradiente,
    createRadialGradient: () => gradiente,
    createPattern: () => ({}),
    measureText: () => ({ width: 10 }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
  },
  {
    get: (alvo, prop) => (prop in alvo ? alvo[prop] : () => {}),
    set: () => true,
  },
);
const elemento = () => ({
  width: 0,
  height: 0,
  style: {},
  getContext: () => ctx2d,
  toDataURL: () => "",
  addEventListener() {},
  removeEventListener() {},
  setAttribute() {},
});
globalThis.document = { createElement: elemento, createElementNS: elemento };
globalThis.window = globalThis;
globalThis.Image = class {
  set src(_v) {
    queueMicrotask(() => this.onerror?.());
  }
};
globalThis.fetch = async () => {
  throw new Error("sem rede no teste de abertura");
};

test("City abre: montarPredios executa sem erro e gera os postos das salas", async () => {
  const predios = await import("../public/cidade-3d/predios.js");
  const THREE = await import("../public/cidade-3d/lib/three.module.min.js");
  for (const meu of [0, 1]) {
    const cena = new THREE.Scene();
    const ceu = { alvoCubo: { texture: new THREE.Texture() } };
    const r = predios.montarPredios(cena, ceu, meu);
    assert.ok(r.andares[meu][0], `andar do sócio ${meu} montado`);
    assert.ok(cena.children.length > 0, "cena recebeu o escritório");
  }
  assert.ok(predios.postos.length > 50, `postos gerados: ${predios.postos.length}`);
  // planta da referência: salas laterais + fileira inferior (fundo) com caminho
  const zonas = new Set(predios.postos.map((p) => p.zona));
  for (const z of ["coordenacao", "prospeccao", "suporte", "diretoria", "financeiro", "comercial", "criacao", "atendimento", "principal"]) {
    assert.ok(zonas.has(z), `sala ${z} com postos`);
  }
  for (const p of predios.postos) {
    assert.ok(Array.isArray(p.via) && p.via.length > 0, `posto ${p.id} tem caminho`);
    for (const [x, z] of p.via) assert.ok(Number.isFinite(x) && Number.isFinite(z), `caminho finito no posto ${p.id}`);
  }
});

test("planta do zero fiel à imagem, quarteirão inteiro e sem blur no topo", async () => {
  const predios = await import("../public/cidade-3d/predios.js");
  const nomes = predios.SALAS.map((s) => s.nome);
  for (const n of ["Sala de Jogos", "Sala de TI", "Sala de Marketing", "Sala do CEO", "Sala de Projetos", "Sala de Design", "Sala de Suporte", "Sala de Reuniões", "Sala de Inovação", "Sala de Atendimento", "Sala de Vendas", "Sala de Operações", "Sala de Estratégia", "Sala Jurídico", "Sala Financeira"]) assert.ok(nomes.includes(n), n);
  assert.equal(predios.SALAS.length, 15, "15 salas da planta"); assert.ok(predios.W * predios.ESC >= 84 && predios.D * predios.ESC >= 52, "ocupa o quarteirão");
  for (const p of predios.postos) assert.ok(Math.abs(p.x) <= 42 && Math.abs(p.z) <= 26.3, `posto ${p.id} dentro do quarteirão`);
  const estilo = readFileSync(new URL("../public/cidade-3d/estilo.css", import.meta.url), "utf8");
  assert.ok(!estilo.includes("backdrop-filter"), "sem blur em nenhum elemento da City");
});
