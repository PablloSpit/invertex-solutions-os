import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  caktoSellerForProfile, caktoSellerLabel, parseCaktoSellers,
  resolveCaktoSeller, summarizeCaktoBySeller,
} from "../src/lib/domain/cakto.ts";
import {
  buildPaymentLinks, mergePaymentLinksForUser, parsePaymentLinksForUser,
} from "../src/lib/domain/payment-links.ts";
import { verifyCaktoWebhookMulti } from "../src/lib/server/caktoWebhook.ts";

test("dono da venda: secret manda, produto desempata, sem chute", () => {
  const ids = { pabllo: ["prod-p"], matheus: ["prod-m"] };
  assert.equal(resolveCaktoSeller({
    secretSeller: "matheus", productExternalId: "prod-m",
    productIdsBySeller: ids,
  }).seller, "matheus");
  assert.equal(resolveCaktoSeller({
    secretSeller: null, productExternalId: "prod-p",
    productIdsBySeller: ids,
  }).seller, "pabllo");
  const conflito = resolveCaktoSeller({
    secretSeller: "pabllo", productExternalId: "prod-m",
    productIdsBySeller: ids,
  });
  assert.equal(conflito.seller, "pabllo");
  assert.match(conflito.reason, /conferir/);
  assert.equal(resolveCaktoSeller({
    secretSeller: null, productExternalId: "desconhecido",
    productIdsBySeller: ids,
  }).seller, null);
  assert.equal(caktoSellerLabel("matheus"), "Matheus");
  assert.equal(caktoSellerLabel(null), "Sócio não identificado");
});

test("webhook multi-secret identifica qual conta validou", () => {
  const rawBody = JSON.stringify({ event: "purchase_approved", data: { id: "1" } });
  const ts = String(Math.floor(Date.now() / 1000));
  const sign = (secret) => "v1=" + createHmac("sha256", secret)
    .update(`${ts}.`).update(rawBody).digest("hex");
  const secrets = [
    { seller: "pabllo", secret: "segredo-pabllo" },
    { seller: "matheus", secret: "segredo-matheus" },
  ];
  const doMatheus = verifyCaktoWebhookMulti({
    rawBody, timestamp: ts, signature: sign("segredo-matheus"),
    bodySecret: null, secrets,
  });
  assert.equal(doMatheus.ok, true);
  assert.equal(doMatheus.seller, "matheus");
  const doPabllo = verifyCaktoWebhookMulti({
    rawBody, timestamp: ts, signature: null,
    bodySecret: "segredo-pabllo", secrets,
  });
  assert.equal(doPabllo.seller, "pabllo");
  const invalido = verifyCaktoWebhookMulti({
    rawBody, timestamp: ts, signature: sign("outro"),
    bodySecret: null, secrets,
  });
  assert.equal(invalido.ok, false);
  assert.equal(invalido.seller, null);
  // Só um secret configurado: o outro sócio ainda não conectou.
  const soPabllo = verifyCaktoWebhookMulti({
    rawBody, timestamp: ts, signature: sign("segredo-matheus"),
    bodySecret: null, secrets: [{ seller: "pabllo", secret: "segredo-pabllo" }],
  });
  assert.equal(soPabllo.ok, false);
});

test("links por pessoa: cada sócio só vê e grava os próprios", () => {
  const stored = {
    byUser: {
      "user-pabllo": { "site-brl-997": "https://pay.cakto.com.br/p997" },
      "user-matheus": { "site-brl-997": "https://pay.cakto.com.br/m997" },
    },
  };
  assert.deepEqual(parsePaymentLinksForUser(stored, "user-pabllo"),
    { "site-brl-997": "https://pay.cakto.com.br/p997" });
  assert.deepEqual(parsePaymentLinksForUser(stored, "user-matheus"),
    { "site-brl-997": "https://pay.cakto.com.br/m997" });
  // Mapa plano legado não vaza para ninguém (migration 049 move).
  assert.deepEqual(parsePaymentLinksForUser(
    { "site-brl-997": "https://pay.cakto.com.br/legado" }, "user-matheus"), {});
  const merged = mergePaymentLinksForUser(stored, "user-matheus", {
    "placa-nfc-1": "https://pay.cakto.com.br/mplaca",
  });
  assert.deepEqual(merged.byUser["user-pabllo"],
    { "site-brl-997": "https://pay.cakto.com.br/p997" });
  assert.deepEqual(merged.byUser["user-matheus"],
    { "placa-nfc-1": "https://pay.cakto.com.br/mplaca" });
  // Link conhecido do Pabllo não aparece para o Matheus.
  assert.equal(buildPaymentLinks(undefined, {}, "matheus")
    .find((i) => i.key === "otimizacao-assinatura").url, null);
});

test("identidade do sócio por profile/e-mail em settings.cakto_sellers", () => {
  const sellers = parseCaktoSellers({
    pabllo: { label: "Pabllo", email: "P@Exemplo.com", profileId: "u1" },
    matheus: { label: "Matheus", email: "m@exemplo.com" },
  });
  assert.equal(caktoSellerForProfile(sellers, { id: "u1" }), "pabllo");
  assert.equal(caktoSellerForProfile(sellers,
    { id: "u2", email: "M@exemplo.com" }), "matheus");
  assert.equal(caktoSellerForProfile(sellers, { id: "u3" }), null);
  assert.equal(caktoSellerForProfile(parseCaktoSellers(null), { id: "u1" }), null);
});

test("total e por sócio: só confirmado, dólar pelo equivalente em BRL", () => {
  const totals = summarizeCaktoBySeller([
    { state: "confirmado", seller: "pabllo", currency: "BRL", gross_cents: 99700 },
    { state: "confirmado", seller: "matheus", currency: "USD", gross_cents: 59700, gross_brl_cents: 320000 },
    { state: "confirmado", seller: null, currency: "BRL", gross_cents: 8500 },
    { state: "recusado", seller: "matheus", currency: "BRL", gross_cents: 29700 },
    // USD sem cotação: não entra no total (nada convertido no chute).
    { state: "confirmado", seller: "pabllo", currency: "USD", gross_cents: 19700, gross_brl_cents: null },
  ]);
  assert.equal(totals.totalBrlCents, 99700 + 320000 + 8500);
  assert.equal(totals.count, 3);
  assert.equal(totals.bySeller.pabllo.brlCents, 99700);
  assert.equal(totals.bySeller.matheus.brlCents, 320000);
  assert.equal(totals.bySeller.sem_dono.count, 1);
});

test("migration 049 aditiva: seller nas tabelas e links por usuário", () => {
  const sql = readFileSync(new URL(
    "../supabase/migrations/202612260049_cakto_por_socio.sql", import.meta.url),
  "utf8");
  for (const table of ["expansion_payments", "cakto_subscriptions",
    "cakto_unidentified", "webhook_events"]) {
    assert.match(sql, new RegExp(`alter table public\\.${table}`));
  }
  assert.match(sql, /seller in \('pabllo', 'matheus'\)/);
  assert.match(sql, /'byUser'/);
  assert.match(sql, /'cakto_sellers'/);
  assert.doesNotMatch(sql, /drop table|delete from|truncate/i);
});
