import assert from "node:assert/strict";
import test from "node:test";
import {
  buildLowTicketTaskFilters, ideasForOffer, isEscalando, isStaleOffer,
  offerDedupeKey, scoreOffer, validateLowTicketSearch,
} from "../src/lib/domain/low-ticket.ts";
import { NAV_ITEMS } from "../src/lib/navigation.ts";

const base = { niche: "", quantity: 15, country: "BR", minDaysActive: 15, priceBand: "ate_97" };

test("espião: validação — padrão 15, nicho opcional, mínimo 15 dias", () => {
  assert.equal(validateLowTicketSearch(base), null);
  assert.equal(validateLowTicketSearch({ ...base, niche: "maternidade" }), null);
  assert.match(validateLowTicketSearch({ ...base, quantity: 31 }), /1 e 30/);
  assert.match(validateLowTicketSearch({ ...base, minDaysActive: 14 }), /15 dias/);
});

test("espião: filtros da tarefa levam a régua do skill", () => {
  const filters = buildLowTicketTaskFilters({ ...base, niche: "maternidade" });
  assert.equal(filters.low_ticket_espiao, true);
  assert.equal(filters.nicho, "maternidade");
  assert.equal(filters.anuncio_ativo_min_dias, 15);
  assert.equal(filters.preco_conferido_na_pagina, true);
  assert.match(filters.url_biblioteca, /facebook\.com\/ads\/library/);
  assert.match(filters.url_biblioteca, /country=BR/);
  assert.equal(buildLowTicketTaskFilters(base).nicho, null);
});

test("espião: nota 0–10 pela régua, sem inventar número", () => {
  assert.equal(scoreOffer({ daysActive: 15, activeAds: 1 }), 2);
  assert.equal(scoreOffer({ daysActive: 30, activeAds: 5 }), 5);
  assert.equal(scoreOffer({ daysActive: 60, activeAds: 10 }), 7);
  assert.equal(scoreOffer({
    daysActive: 90, activeAds: 12, sameCreativeCount: 4, sameOfferAdvertisers: 3,
  }), 10);
  assert.equal(scoreOffer({ daysActive: null, activeAds: null }), 0);
});

test("espião: selo ESCALANDO com 5+ anúncios", () => {
  assert.equal(isEscalando(5), true);
  assert.equal(isEscalando(4), false);
  assert.equal(isEscalando(null), false);
});

test("espião: anti-duplicação por link ou anunciante+nome", () => {
  const a = offerDedupeKey({ pageUrl: "https://www.exemplo.site/oferta/?utm=1" });
  const b = offerDedupeKey({ pageUrl: "http://exemplo.site/oferta" });
  assert.equal(a, b);
  assert.equal(
    offerDedupeKey({ advertiser: "Loja X", name: "Guia de Receitas" }),
    offerDedupeKey({ advertiser: "loja x", name: "guia de receitas" }),
  );
  assert.equal(offerDedupeKey({ name: "Só nome" }), null);
});

test("espião: 30+ dias sem atualizar ganha aviso", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  assert.equal(isStaleOffer("2026-11-01T12:00:00Z", now), true);
  assert.equal(isStaleOffer("2026-12-10T12:00:00Z", now), false);
  assert.equal(isStaleOffer(null, now), false);
});

test("espião: ideias trocam público, ângulo e formato, preço 19,90–47", () => {
  const ideas = ideasForOffer({
    name: "120 Atividades", niche: "educação", audience: "professoras",
    productFormat: "apostila", price: 27.9,
  });
  assert.deepEqual(ideas.map((i) => i.kind),
    ["trocar_publico", "trocar_angulo", "trocar_formato"]);
  for (const idea of ideas) {
    assert.ok(idea.suggestedPrice >= 19.9 && idea.suggestedPrice <= 47);
  }
});

test("espião: menu próprio Low Ticket Espião", () => {
  const item = NAV_ITEMS.find((i) => i.href === "/espiao-ticket");
  assert.equal(item?.label, "Espião Ticket");
});

test("espião: faixas de preço — low ticket abaixo de R$ 97 e superiores", async () => {
  const { priceInBand } = await import("../src/lib/domain/low-ticket.ts");
  assert.equal(priceInBand(47, "ate_97"), true);
  assert.equal(priceInBand(97, "ate_97"), true);
  assert.equal(priceInBand(147, "ate_97"), false);
  assert.equal(priceInBand(147, "97_197"), true);
  assert.equal(priceInBand(297, "197_497"), true);
  assert.equal(priceInBand(997, "acima_497"), true);
  assert.equal(priceInBand(997, "todas"), true);
  assert.equal(priceInBand(null, "ate_97"), false);
  assert.equal(priceInBand(null, "todas"), true);
});

test("espião: outros países e faixa vão nos filtros da tarefa", () => {
  const filters = buildLowTicketTaskFilters(
    { ...base, country: "PT", priceBand: "197_497" });
  assert.equal(filters.pais, "PT");
  assert.match(filters.url_biblioteca, /country=PT/);
  assert.equal(filters.faixa_preco, "197_497");
  assert.equal(filters.preco_minimo, 197);
  assert.equal(filters.preco_maximo, 497);
});

test("espião: calculadora de viabilidade e CPA máximo", async () => {
  const { viability } = await import("../src/lib/domain/low-ticket.ts");
  const r = viability({ price: 47, feesPercent: 10, refundPercent: 5, targetMarginPercent: 20 });
  assert.ok(Math.abs(r.netPerSale - 39.95) < 0.01);
  assert.ok(Math.abs(r.maxCpa - 39.95) < 0.01);
  assert.ok(Math.abs(r.targetCpa - 30.55) < 0.01);
  assert.equal(r.viable, true);
  assert.equal(viability({ price: 19.9, productCost: 25 }).viable, false);
});

test("espião: ranking de nichos por escalando", async () => {
  const { rankNiches } = await import("../src/lib/domain/low-ticket.ts");
  const ranking = rankNiches([
    { niche: "educação", activeAds: 8, score: 7 },
    { niche: "educação", activeAds: 1, score: 3 },
    { niche: "saúde", activeAds: 2, score: 9 },
    { niche: null, activeAds: 20, score: 10 },
  ]);
  assert.equal(ranking[0].niche, "educação");
  assert.equal(ranking[0].escalando, 1);
});

test("espião: briefing de virar produto leva dado real da oferta", async () => {
  const { productBriefingMarkdown } = await import("../src/lib/domain/low-ticket.ts");
  const md = productBriefingMarkdown({
    title: "Meu produto", niche: "educação", suggestedPrice: 27.9,
    sourceOfferName: "Oferta X", daysActive: 40, activeAds: 8, score: 7,
  });
  assert.match(md, /# Meu produto/);
  assert.match(md, /Anúncio ativo há 40 dias/);
  assert.match(md, /R\$ 27,90/);
});

test("espião: checklist de lançamento com progresso", async () => {
  const { checklistProgress, LAUNCH_CHECKLIST } =
    await import("../src/lib/domain/low-ticket.ts");
  assert.ok(LAUNCH_CHECKLIST.some((i) => i.key === "pixel"));
  assert.ok(LAUNCH_CHECKLIST.some((i) => i.key === "checkout"));
  const progress = checklistProgress(["pagina", "checkout", "pagina", "invalido"]);
  assert.equal(progress.done, 2);
  assert.equal(progress.total, LAUNCH_CHECKLIST.length);
});
