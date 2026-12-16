import assert from "node:assert/strict";
import test from "node:test";
import {
  buildOtimizacaoTaskFilters, isOtimizacaoLead, otimizacaoProfileInfo,
  validateOtimizacaoSearch,
} from "../src/lib/domain/otimizacao-search.ts";
import {
  buildLeadMessage, leadMessageVariants, messagePainFor,
} from "../src/lib/domain/messages.ts";
import { NAV_ITEMS } from "../src/lib/navigation.ts";

const base = {
  niche: "restaurante", country: "Brasil", state: "SP", city: "Campinas",
  neighborhood: "Centro", quantity: 30, maxReviews: 50,
  minRating: null, maxRating: null, website: "qualquer", onlyWhatsapp: true,
  photoFilter: "poucas_fotos", maxPhotos: 5,
  onlyIncompleteProfile: true, onlyOutdatedPhotos: false,
};

test("otimização buscar: validação — máx 30, fotos e avaliações opcionais", () => {
  assert.equal(validateOtimizacaoSearch(base), null);
  assert.match(validateOtimizacaoSearch({ ...base, quantity: 31 }), /1 a 30/);
  assert.match(validateOtimizacaoSearch({ ...base, niche: " " }), /nicho/);
  assert.match(validateOtimizacaoSearch({ ...base, maxPhotos: 0 }), /fotos/);
  assert.equal(validateOtimizacaoSearch({ ...base, maxReviews: null }), null);
  // Brasil inteiro, sem trava de cidade.
  assert.equal(validateOtimizacaoSearch({ ...base, city: "Fortaleza", state: "CE" }), null);
});

test("otimização buscar: filtros da tarefa — só Maps, perfil mal cuidado", () => {
  const filters = buildOtimizacaoTaskFilters(base);
  assert.equal(filters.otimizacao_google, true);
  assert.equal(filters.fonte_unica, "google_maps");
  assert.equal(filters.fotos, "poucas_fotos");
  assert.equal(filters.max_fotos, 5);
  assert.equal(filters.somente_perfil_incompleto, true);
  assert.equal(filters.max_avaliacoes, 50);
  assert.equal(filters.somente_com_whatsapp, true);
  assert.equal(filters.anti_repeticao, true);
  assert.equal(filters.aprovacao_manual, true);
  assert.match(filters.regra, /perfil mal cuidado/);
});

test("otimização buscar: marcador, dados do perfil e menu", () => {
  const lead = {
    otherLinks: {
      origem_otimizacao: true, fotos: 2, perfil_incompleto: true,
      fotos_desatualizadas: true, problemas: ["horário errado", "sem descrição"],
    },
    notes: null,
  };
  assert.equal(isOtimizacaoLead(lead), true);
  assert.equal(isOtimizacaoLead({ otherLinks: {}, notes: "Origem: Otimização Buscar" }), true);
  assert.equal(isOtimizacaoLead({ otherLinks: {}, notes: null }), false);
  assert.deepEqual(otimizacaoProfileInfo(lead), {
    photos: 2, incomplete: true, outdatedPhotos: true,
    problems: ["horário errado", "sem descrição"],
  });
  const hrefs = NAV_ITEMS.map((item) => item.href);
  assert.ok(hrefs.indexOf("/otimizacao-buscar") > hrefs.indexOf("/nfc-buscar"));
  assert.ok(hrefs.indexOf("/otimizacao-buscar") < hrefs.indexOf("/leads"));
});

test("otimização buscar: mensagem curta com dado real, 3 variações, só nome", () => {
  const lead = {
    id: "lead-1", companyName: "Restaurante Sabor", city: "Campinas",
    source: "google_maps", website: null, phone: "19999998888",
    otherLinks: { origem_otimizacao: true, avaliacoes: 12, fotos: 2, perfil_incompleto: true },
  };
  assert.equal(messagePainFor(lead), "otimizacao_google");
  const variants = leadMessageVariants(lead, "Pablo");
  assert.equal(variants.length, 3);
  for (const text of variants) {
    assert.match(text, /otimiza/i);
    assert.doesNotMatch(text, /InVertex/);
  }
  const { text } = buildLeadMessage(lead, "Pablo", 0);
  assert.match(text, /só 2 fotos/);
  assert.ok(text.trimEnd().endsWith("Pablo"));
  // Sem dado registrado, nada é inventado.
  const generic = buildLeadMessage(
    { ...lead, otherLinks: { origem_otimizacao: true } }, "Matheus", 0,
  ).text;
  assert.doesNotMatch(generic, /só \d+ (foto|avalia)/);
});
