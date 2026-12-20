import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildApproachScript, buildProximoLeadTaskFilters, distanceKm,
  googleMapsRouteUrl, idealProduct, planRoute, profileSnapshot,
  validateProximoLead, wazeUrl,
} from "../src/lib/domain/proximo-lead.ts";
import { NAV_ITEMS } from "../src/lib/navigation.ts";

const origin = { lat: -23.2237, lng: -45.9009 }; // São José dos Campos

test("Próximo Lead no menu, depois de Otimização Buscar", () => {
  const hrefs = NAV_ITEMS.map((item) => item.href);
  assert.equal(NAV_ITEMS.find((i) => i.label === "Próximo Lead")?.href, "/proximo-lead");
  assert.ok(hrefs.indexOf("/proximo-lead") > hrefs.indexOf("/otimizacao-buscar"));
});

test("validação: raio 1–14 km, nicho e localização obrigatórios", () => {
  assert.equal(validateProximoLead({ niche: "barbearia", radiusKm: 5, quantity: 30, origin }), null);
  assert.match(validateProximoLead({ niche: "barbearia", radiusKm: 0, quantity: 30, origin }), /entre 1 e 14/);
  assert.match(validateProximoLead({ niche: "barbearia", radiusKm: 15, quantity: 30, origin }), /entre 1 e 14/);
  assert.match(validateProximoLead({ niche: "", radiusKm: 5, quantity: 30, origin }), /nicho/);
  assert.match(validateProximoLead({ niche: "barbearia", radiusKm: 5, quantity: 30, origin: null }), /localização/);
});

test("filtros da fila levam localização, raio e foco NFC", () => {
  const filters = buildProximoLeadTaskFilters({ niche: "pet shop", radiusKm: 3, quantity: 20, origin });
  assert.equal(filters.proximo_lead, true);
  assert.equal(filters.latitude, origin.lat);
  assert.equal(filters.raio_km, 3);
  assert.equal(filters.produto_foco, "placa_nfc_avaliacao");
  assert.equal(filters.atividade_max_dias, null);
});

test("rota ordena pela parada mais perto e sem coordenadas vai ao fim", () => {
  const leads = [
    { id: "longe", otherLinks: { lat: -23.30, lng: -45.90 } },
    { id: "perto", otherLinks: { lat: -23.23, lng: -45.90 } },
    { id: "sem", otherLinks: {} },
    { id: "meio", otherLinks: { lat: -23.26, lng: -45.90 } },
  ];
  const stops = planRoute(origin, leads);
  assert.deepEqual(stops.map((s) => s.lead.id), ["perto", "meio", "longe", "sem"]);
  assert.ok(stops[0].legKm < stops[2].totalKm);
  assert.equal(stops[3].legKm, null);
  assert.ok(distanceKm(origin, origin) === 0);
});

test("links de rota Maps e Waze", () => {
  const url = googleMapsRouteUrl(origin, [{ lat: -23.23, lng: -45.9 }, { lat: -23.26, lng: -45.9 }]);
  assert.match(url, /google\.com\/maps\/dir/);
  assert.match(url, /waypoints=/);
  assert.match(wazeUrl({ lat: -23.23, lng: -45.9 }), /waze\.com\/ul\?ll=/);
});

test("produto ideal: precário vira NFC + Otimização, saudável só NFC", () => {
  assert.equal(idealProduct(profileSnapshot({ otherLinks: { avaliacoes: 8, nota: 4.8, fotos: 20 } })), "nfc");
  assert.equal(idealProduct(profileSnapshot({ otherLinks: { avaliacoes: 8, fotos: 1 } })), "nfc_otimizacao");
  assert.equal(idealProduct(profileSnapshot({ otherLinks: { perfil_incompleto: true } })), "nfc_otimizacao");
  assert.equal(idealProduct(profileSnapshot({ otherLinks: {} })), "nfc");
});

test("script usa só dado registrado e assina só quem visita", () => {
  const script = buildApproachScript({
    companyName: "Barbearia X",
    snapshot: profileSnapshot({ otherLinks: { avaliacoes: 6, nota: 4.9, fotos: 2 } }),
    senderName: "Pablo",
  });
  assert.match(script, /só 6 avaliações/);
  assert.match(script, /Otimização Google/);
  assert.match(script, /Eu sou o Pablo/);
  assert.doesNotMatch(script, /InVertex/);
  const clean = buildApproachScript({
    companyName: "Loja Y", snapshot: profileSnapshot({ otherLinks: {} }), senderName: "Matheus",
  });
  assert.doesNotMatch(clean, /avaliações no Google\./);
  assert.match(clean, /plaquinha NFC/);
});

test("migration 024 libera origin proximo_lead", () => {
  const sql = readFileSync("supabase/migrations/202612200024_proximo_lead.sql", "utf8");
  assert.match(sql, /'proximo_lead'/);
});
