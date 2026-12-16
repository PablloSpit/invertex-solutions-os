import assert from "node:assert/strict";
import test from "node:test";
import {
  buildNfcMessage, buildNfcTaskFilters, isNfcLead, nfcReviewInfo,
  starFilterValue, validateNfcSearch, whatsappLink,
} from "../src/lib/domain/nfc-search.ts";
import { NAV_ITEMS } from "../src/lib/navigation.ts";

const base = {
  niche: "barbearia", country: "Brasil", state: "SP", city: "Campinas",
  neighborhood: "Centro", quantity: 30, maxReviews: 20,
  minRating: null, maxRating: null, website: "qualquer", onlyWhatsapp: true,
};

test("nfc buscar: validação — máx 30, avaliações e nota", () => {
  assert.equal(validateNfcSearch(base), null);
  assert.match(validateNfcSearch({ ...base, quantity: 31 }), /1 a 30/);
  assert.match(validateNfcSearch({ ...base, niche: " " }), /nicho/);
  assert.match(validateNfcSearch({ ...base, city: "" }), /cidade/);
  assert.match(validateNfcSearch({ ...base, maxReviews: -1 }), /avaliações/);
  assert.match(validateNfcSearch({ ...base, minRating: 4.5, maxRating: 4 }), /Nota mínima/);
  // Brasil inteiro: qualquer cidade vale, sem trava de entrega.
  assert.equal(validateNfcSearch({ ...base, city: "Fortaleza", state: "CE" }), null);
});

test("nfc buscar: filtros da tarefa — só Maps, poucas avaliações, WhatsApp", () => {
  const filters = buildNfcTaskFilters(base);
  assert.equal(filters.nfc_placa, true);
  assert.equal(filters.fonte_unica, "google_maps");
  assert.equal(filters.max_avaliacoes, 20);
  assert.equal(filters.bairro, "Centro");
  assert.equal(filters.somente_com_whatsapp, true);
  assert.equal(filters.telefone_obrigatorio, true);
  assert.equal(filters.anti_repeticao, true);
  assert.equal(filters.aprovacao_manual, true);
  assert.equal(filters.entrega_nfc_somente, undefined);
});

test("nfc buscar: marcador de origem, avaliações e WhatsApp visível", () => {
  const lead = { otherLinks: { origem_nfc: true, avaliacoes: 7, nota: 4.8 }, notes: null };
  assert.equal(isNfcLead(lead), true);
  assert.equal(isNfcLead({ otherLinks: {}, notes: "Origem: NFC Buscar" }), true);
  assert.equal(isNfcLead({ otherLinks: {}, notes: null }), false);
  assert.deepEqual(nfcReviewInfo(lead), { reviews: 7, rating: 4.8 });
  assert.equal(whatsappLink("(12) 98852-6733"), "https://wa.me/5512988526733");
  assert.equal(whatsappLink("+55 12 98852-6733"), "https://wa.me/5512988526733");
  assert.equal(whatsappLink("123"), null);
  assert.equal(whatsappLink(null), null);
});

test("nfc buscar: mensagem da plaquinha com assinatura só do nome", () => {
  const text = buildNfcMessage({
    companyName: "Barbearia do Zé", city: "Campinas", reviews: 7, senderName: "Pablo",
  });
  assert.match(text, /7 avaliações no Google/);
  assert.match(text, /plaquinha NFC/);
  assert.ok(text.trimEnd().endsWith("Pablo"));
  assert.doesNotMatch(text, /InVertex/);
});

test("nfc buscar: menu próprio logo depois de Buscar", () => {
  const labels = NAV_ITEMS.map((item) => item.label);
  assert.equal(labels[labels.indexOf("Buscar") + 1], "NFC Buscar");
  assert.equal(NAV_ITEMS.find((item) => item.label === "NFC Buscar")?.href, "/nfc-buscar");
});

test("filtro de estrelas: clicar em N filtra até N, clicar de novo limpa", () => {
  assert.equal(starFilterValue(null, 2), 2);
  assert.equal(starFilterValue(2, 2), null);
  assert.equal(starFilterValue(2, 4), 4);
  assert.equal(starFilterValue(null, 5), 5);
  assert.equal(starFilterValue(3, 0), 3);
  assert.equal(starFilterValue(3, 6), 3);
  const filters = buildNfcTaskFilters({ ...base, maxRating: starFilterValue(null, 2) });
  assert.equal(filters.nota_maxima, 2);
});
