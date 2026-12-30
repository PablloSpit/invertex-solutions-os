import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { buildCityRevenue, buildCitySetup, buildCityView, CITY_COUNTS, CITY_ROOMS } from "../src/lib/domain/ai-city.ts";
import { NAV_ITEMS } from "../src/lib/navigation.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const all = new Set(CITY_COUNTS.map((count) => count.module));

test("número que falhou vira indisponível, nunca zero", () => {
  const view = buildCityView({ tarefasAbertas: 0, tarefasAtrasadas: null }, all, {});
  const [aberta, atrasada] = view.salas[0].numeros;
  assert.equal(aberta.valor, 0);
  assert.equal(atrasada.valor, null);
  assert.deepEqual(view.decidir, []);
});

test("sala sem permissão some e pendência não vaza", () => {
  const view = buildCityView({ cobrancas: 4, chamados: 2 }, new Set(["atendimento"]), {});
  assert.deepEqual(view.salas.map((room) => room.sala), ["Atendimento", "Suporte"]);
  assert.deepEqual(view.decidir, [{ rotulo: "Chamados abertos", valor: 2, href: "/atendimento" }]);
});

test("toda sala tem número, consulta e link para aba que existe", () => {
  const route = read("src/app/api/ai-city/route.ts");
  for (const room of CITY_ROOMS) assert.ok(CITY_COUNTS.some((count) => count.room === room), room);
  for (const count of CITY_COUNTS) {
    assert.ok(NAV_ITEMS.some((item) => item.href === count.href), count.href);
    assert.match(route, new RegExp(`\\b${count.key}: \\(\\) =>`), count.key);
  }
});

test("a cidade só lê: nenhuma escrita na rota e WhatsApp só da própria conta", () => {
  const route = read("src/app/api/ai-city/route.ts");
  assert.doesNotMatch(route, /\.(insert|update|upsert|delete|rpc)\(/);
  assert.doesNotMatch(route, /export (async function|const) (POST|PUT|PATCH|DELETE)/);
  for (const table of ["whatsapp_conversations", "whatsapp_messages"]) {
    const uses = route.split(`"${table}"`).slice(1);
    assert.ok(uses.length > 0);
    for (const use of uses) assert.match(use.slice(0, 160), /owner_profile_id", profile\.id/);
  }
});

test("arquivos da cidade existem e os nomes das salas batem", () => {
  for (const file of ["index.html", "principal.js", "lib/three.module.min.js", "lib/LICENSE-three.txt"]) {
    assert.ok(existsSync(new URL(`../public/cidade-3d/${file}`, import.meta.url)), file);
  }
  const simul = read("public/cidade-3d/simul.js");
  for (const room of CITY_ROOMS) assert.ok(simul.includes(`['${room}', [`), room);
});

test("moldura liberada só para o próprio sistema", () => {
  const config = read("next.config.ts");
  assert.match(config, /cidadeCsp = \[\.\.\.cspBase, "frame-ancestors 'self'"\]/);
  assert.match(config, /source: "\/cidade-3d\/index\.html"/);
});

test("faturamento do dia soma Pablo e Matheus sem converter moeda", () => {
  const r = buildCityRevenue([
    { amount: 100, net_amount: 90, currency: "BRL", seller: "Pablo Victor" },
    { amount: 50, net_amount: null, currency: "BRL", seller: "Matheus" },
    { amount: 20, net_amount: 20, currency: "USD", seller: "Pabllo" },
  ]);
  assert.deepEqual(r.moedas.BRL, { empresa: 140, pablo: 90, matheus: 50, semVendedor: 0 });
  assert.equal(r.moedas.USD.empresa, 20);
});
test("primeira abertura lista o que falta configurar", () => {
  assert.deepEqual(buildCitySetup({ whatsapp: false, ia: true, agentes: false }).faltas.map((f) => f.chave), ["whatsapp", "agentes"]);
  assert.equal(buildCitySetup({ whatsapp: true, ia: true, agentes: true }).completa, true);
});

test("City cobre todas as funções do sistema e agentes Makers", async () => {
  const { NAV_ITEMS } = await import("../src/lib/navigation.ts");
  const simul = readFileSync("public/cidade-3d/simul.js", "utf8");
  for (const item of NAV_ITEMS) {
    assert.ok(simul.includes(`'${item.label}'`), `falta na City: ${item.label}`);
  }
  for (const cargo of ["Produtor de Vídeo", "Designer de Carrossel",
    "Calendário e Publicação", "Captador Social"]) {
    assert.ok(simul.includes(cargo), `falta agente: ${cargo}`);
  }
  assert.match(simul, /'Produtor de Vídeo', 'Criação', d, 'claude'/);
  assert.match(simul, /'Designer de Carrossel', 'Criação', d, 'codex'/);
  assert.match(simul, /'Calendário e Publicação', 'Criação', d, 'muse'/);
});
