import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  KNOWN_PAYMENT_LINKS, PAYMENT_LINK_CATEGORIES, PAYMENT_LINK_KEYS,
  buildPaymentLinks, filterPaymentLinks, groupPaymentLinks,
  normalizeCheckoutUrl,
  parsePaymentLinks, validatePaymentLinks,
} from "../src/lib/domain/payment-links.ts";
import { DEFAULT_PRICING } from "../src/lib/domain/pricing.ts";
import { NAV_ITEMS } from "../src/lib/navigation.ts";

test("catálogo: sites BRL/USD, entradas, assinaturas e placas 1 ou 2", () => {
  const items = buildPaymentLinks();
  assert.equal(items.length, 37);
  const byKey = Object.fromEntries(items.map((i) => [i.key, i]));
  const label = (i) => i.priceLabel.replace(/\u00a0/g, " ");
  assert.equal(label(byKey["site-brl-997"]), "R$ 997");
  assert.equal(byKey["site-brl-97"].priceCents, 9700);
  assert.equal(byKey["site-usd-197"].currency, "USD");
  assert.equal(byKey["site-usd-1997"].priceCents, 199700);
  assert.equal(label(byKey["otimizacao-entrada"]), "R$ 297");
  assert.equal(label(byKey["otimizacao-assinatura"]), "R$ 117/mês");
  assert.equal(label(byKey["fideliza-entrada"]), "R$ 297");
  assert.equal(label(byKey["fideliza-assinatura"]), "R$ 97/mês");
  assert.equal(label(byKey["placa-nfc-1"]), "R$ 85");
  assert.equal(label(byKey["placa-nfc-2"]), "R$ 150");
  assert.equal(new Set(PAYMENT_LINK_KEYS).size, PAYMENT_LINK_KEYS.length);
});

test("só links conhecidos existem, e só para o dono; nenhuma URL inventada", () => {
  const items = buildPaymentLinks(undefined, {}, "pabllo");
  const withUrl = items.filter((i) => i.url);
  // Otimização + 12 checkouts Makers reais (30/12/2026).
  assert.equal(withUrl.length, 13);
  assert.equal(withUrl[0].key, "otimizacao-assinatura");
  assert.equal(withUrl[0].url, "https://pay.cakto.com.br/arhixa5_1556037");
  assert.equal(Object.keys(KNOWN_PAYMENT_LINKS).length, 13);
  const byKey = Object.fromEntries(items.map((i) => [i.key, i.url]));
  assert.equal(byKey["makers-captacao-assinatura"], "https://pay.cakto.com.br/qzq7u5a");
  assert.equal(byKey["makers-captacao-oferta-1197"], "https://pay.cakto.com.br/ku7s6md");
  assert.equal(byKey["makers-conteudo-assinatura"], "https://pay.cakto.com.br/idjewjp");
  assert.equal(byKey["makers-conteudo-oferta-2097"], "https://pay.cakto.com.br/3872k55");
  assert.equal(byKey["makers-completo-assinatura"], "https://pay.cakto.com.br/35oisyj");
  assert.equal(byKey["makers-completo-oferta-3497"], "https://pay.cakto.com.br/6zic3ss");
  // Outro sócio (ou dono desconhecido) nunca vê o link do Pabllo.
  assert.equal(buildPaymentLinks(undefined, {}, "matheus")
    .filter((i) => i.url).length, 0);
  assert.equal(buildPaymentLinks().filter((i) => i.url).length, 0);
});

test("link colado em Configurações vence e preço editado reflete", () => {
  const items = buildPaymentLinks(
    { ...DEFAULT_PRICING, fidelizaMonthlyCents: 10700 },
    { "fideliza-assinatura": "https://pay.cakto.com.br/abc123" },
  );
  const fideliza = items.find((i) => i.key === "fideliza-assinatura");
  assert.equal(fideliza.url, "https://pay.cakto.com.br/abc123");
  assert.equal(fideliza.priceLabel.replace(/\u00a0/g, " "), "R$ 107/mês");
});

test("filtros por categoria, com entrada/assinatura cruzando produto", () => {
  const items = buildPaymentLinks();
  assert.deepEqual(
    PAYMENT_LINK_CATEGORIES.map((c) => c.label),
    ["Todos", "Sites em real", "Sites internacionais",
      "Otimização Google", "Fideliza", "Placas NFC",
      "Social Media / Makers", "Entradas", "Assinaturas"],
  );
  assert.equal(filterPaymentLinks(items, "todos").length, 37);
  assert.equal(filterPaymentLinks(items, "makers").length, 12);
  // Real e internacional separados, sem misturar moeda.
  const brl = filterPaymentLinks(items, "sites-brl");
  const usd = filterPaymentLinks(items, "sites-usd");
  assert.equal(brl.length, 9);
  assert.equal(usd.length, 10);
  assert.ok(brl.every((i) => i.currency === "BRL"));
  assert.ok(usd.every((i) => i.currency === "USD"));
  // Visão Todos agrupa sem duplicar oferta.
  const groups = groupPaymentLinks(items);
  assert.deepEqual(groups.map((g) => g.label),
    ["Sites em real", "Sites internacionais", "Otimização Google",
      "Fideliza", "Placas NFC", "Social Media / Makers"]);
  assert.equal(groups.reduce((n, g) => n + g.items.length, 0), 37);
  assert.equal(filterPaymentLinks(items, "otimizacao").length, 2);
  assert.equal(filterPaymentLinks(items, "fideliza").length, 2);
  assert.equal(filterPaymentLinks(items, "placas").length, 2);
  assert.deepEqual(
    filterPaymentLinks(items, "entradas").map((i) => i.key),
    ["otimizacao-entrada", "fideliza-entrada"],
  );
  assert.deepEqual(
    filterPaymentLinks(items, "assinaturas").map((i) => i.key),
    ["otimizacao-assinatura", "fideliza-assinatura",
      "makers-captacao-assinatura", "makers-captacao-oferta-697",
      "makers-captacao-oferta-897", "makers-captacao-oferta-1197",
      "makers-conteudo-assinatura", "makers-conteudo-oferta-1497",
      "makers-conteudo-oferta-1797", "makers-conteudo-oferta-2097",
      "makers-completo-assinatura", "makers-completo-oferta-2497",
      "makers-completo-oferta-2997", "makers-completo-oferta-3497"],
  );
});

test("validação: só checkout https da Cakto; vazio é pendente, não erro", () => {
  assert.equal(normalizeCheckoutUrl(" https://pay.cakto.com.br/x1 "),
    "https://pay.cakto.com.br/x1");
  assert.equal(normalizeCheckoutUrl("http://pay.cakto.com.br/x1"), null);
  assert.equal(normalizeCheckoutUrl("https://exemplo.com/x1"), null);
  assert.equal(normalizeCheckoutUrl("pay.cakto.com.br/x1"), null);
  assert.equal(normalizeCheckoutUrl(""), null);
  const { links, errors } = validatePaymentLinks({
    "placa-nfc-1": "https://pay.cakto.com.br/placa1",
    "placa-nfc-2": "",
    "site-brl-997": "https://outro.site/checkout",
  });
  assert.deepEqual(links, { "placa-nfc-1": "https://pay.cakto.com.br/placa1" });
  assert.deepEqual(Object.keys(errors), ["site-brl-997"]);
  // Leitura do banco ignora chave fora do catálogo e URL inválida.
  assert.deepEqual(parsePaymentLinks({
    "placa-nfc-1": "https://pay.cakto.com.br/placa1",
    inventada: "https://pay.cakto.com.br/x",
    "site-usd-197": "http://pay.cakto.com.br/x",
  }), { "placa-nfc-1": "https://pay.cakto.com.br/placa1" });
});

test("aba no menu e migration 048 só semeia o link conhecido", () => {
  const nav = NAV_ITEMS.find((i) => i.href === "/links");
  assert.equal(nav.label, "Links de pagamento");
  assert.equal(nav.group, "Comercial");
  const sql = readFileSync(new URL(
    "../supabase/migrations/202612260048_links_pagamento_cakto.sql",
    import.meta.url), "utf8");
  assert.match(sql, /payment_links/);
  assert.match(sql, /arhixa5_1556037/);
  assert.match(sql, /on conflict \(key\) do nothing/);
});
