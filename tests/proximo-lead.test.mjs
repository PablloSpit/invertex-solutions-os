import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildApproachScript, buildProximoLeadTaskFilters, destinationFromFilters,
  distanceKm, googleMapsRouteUrl, idealProduct, parseGeocodeResult, planRoute,
  normalizeDestinationIcon, profileSnapshot, suggestDestinationIcon,
  validateProximoLead, validateSavedDestination, wazeUrl,
  projectRoutePoints, nextStopIndex, routeProgress,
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

test("destino final: última parada é a mais perto de casa", () => {
  const casa = { label: "Casa", address: "Rua Exemplo, 1", coords: { lat: -23.31, lng: -45.90 } };
  const leads = [
    { id: "perto-casa", otherLinks: { lat: -23.30, lng: -45.90 } },
    { id: "perto-origem", otherLinks: { lat: -23.23, lng: -45.90 } },
    { id: "meio", otherLinks: { lat: -23.26, lng: -45.90 } },
    { id: "sem", otherLinks: {} },
  ];
  const stops = planRoute(origin, leads, casa);
  assert.deepEqual(stops.map((stop) => stop.lead.id), ["perto-origem", "meio", "perto-casa", "sem"]);
  assert.equal(stops[2].isLastNearDestination, true);
  assert.ok(stops[2].toDestinationKm < stops[0].toDestinationKm);
  assert.equal(stops[3].toDestinationKm, null);
  // Sem destino, ordem antiga preservada.
  assert.equal(planRoute(origin, leads)[2].isLastNearDestination, false);
});

test("destino final vai nos filtros e volta dos filtros", () => {
  const casa = { label: "Casa", icon: "casa", address: "Rua Exemplo, 1", coords: { lat: -23.31, lng: -45.9 } };
  const filters = buildProximoLeadTaskFilters({
    niche: "barbearia", radiusKm: 5, quantity: 30, origin, destination: casa,
  });
  assert.deepEqual(destinationFromFilters(filters), casa);
  assert.equal(destinationFromFilters({}), null);
  assert.equal(destinationFromFilters({ destino_final: { label: "X", address: "", lat: null, lng: null } }), null);
  const semDestino = buildProximoLeadTaskFilters({ niche: "barbearia", radiusKm: 5, quantity: 30, origin });
  assert.equal(semDestino.destino_final, null);
});

test("validação de destino salvo e geocodificação", () => {
  assert.equal(validateSavedDestination({ label: "Casa da avó", address: "Rua A, 2", coords: null }), null);
  assert.match(validateSavedDestination({ label: "", address: "Rua A, 2", coords: null }), /nome/);
  assert.match(validateSavedDestination({ label: "Casa", address: "", coords: null }), /endereço/);
  assert.match(
    validateProximoLead({
      niche: "barbearia", radiusKm: 5, quantity: 30, origin,
      destination: { label: "Casa", address: "", coords: null },
    }),
    /endereço/,
  );
  assert.deepEqual(parseGeocodeResult([{ lat: "-23.31", lon: "-45.90" }]), { lat: -23.31, lng: -45.9 });
  assert.equal(parseGeocodeResult([]), null);
  assert.equal(parseGeocodeResult([{ lat: "x", lon: "y" }]), null);
});

test("rota no Maps termina no destino final com paradas de passagem", () => {
  const casa = { label: "Casa", address: "Rua Exemplo, 1, São José dos Campos", coords: null };
  const url = googleMapsRouteUrl(origin, [{ lat: -23.23, lng: -45.9 }], casa);
  assert.match(decodeURIComponent(url.replaceAll("+", " ")), /destination=Rua Exemplo, 1/);
  assert.match(url, /waypoints=/);
  const comCoords = googleMapsRouteUrl(origin, [{ lat: -23.23, lng: -45.9 }],
    { label: "Casa", address: "", coords: { lat: -23.31, lng: -45.9 } });
  assert.match(decodeURIComponent(comCoords), /destination=-23.31,-45.9/);
});

test("migration 025 cria destinos salvos com RLS do dono", () => {
  const sql = readFileSync("supabase/migrations/202612200025_destinos_salvos.sql", "utf8");
  assert.match(sql, /create table if not exists public\.saved_destinations/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /profile_id = auth\.uid\(\)/);
});

test("ícone do destaque: sugestão pelo nome e normalização", () => {
  assert.equal(suggestDestinationIcon("Casa"), "casa");
  assert.equal(suggestDestinationIcon("Trabalho"), "trabalho");
  assert.equal(suggestDestinationIcon("Casa da avó"), "familia");
  assert.equal(suggestDestinationIcon("Academia"), "academia");
  assert.equal(suggestDestinationIcon("Qualquer"), "outro");
  assert.equal(normalizeDestinationIcon("casa"), "casa");
  assert.equal(normalizeDestinationIcon("desconhecido"), "outro");
  const sql = readFileSync("supabase/migrations/202612200025_destinos_salvos.sql", "utf8");
  assert.match(sql, /icon text not null default 'outro'/);
});

test("mapa da rota: projeta pinos dentro do viewBox", () => {
  const pts = projectRoutePoints([origin, { lat: -23.2, lng: -45.88 }, { lat: -23.25, lng: -45.93 }]);
  assert.equal(pts.length, 3);
  for (const pt of pts) { assert.ok(pt.x >= 0 && pt.x <= 640); assert.ok(pt.y >= 0 && pt.y <= 420); }
  assert.deepEqual(projectRoutePoints([]), []);
});

test("próxima parada avança até finalizar a rota", () => {
  assert.equal(nextStopIndex(3, []), 0);
  assert.equal(nextStopIndex(3, [0, 1]), 2);
  assert.equal(nextStopIndex(3, [0, 1, 2]), -1);
  assert.deepEqual(routeProgress(4, 1), { done: 1, remaining: 3, percent: 25, finished: false });
  assert.equal(routeProgress(4, 4).finished, true);
});
