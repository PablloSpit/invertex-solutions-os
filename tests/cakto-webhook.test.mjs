import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  caktoAlertForState, convertCentsToBrl, formatCaktoAmount,
  normalizeCurrencyCode, parseCaktoOrder,
} from "../src/lib/domain/cakto.ts";
import { caktoPaymentAlertPayload } from "../src/lib/domain/notifications.ts";

test("Cakto BRL: payload conhecido, moeda assumida BRL sem inventar", () => {
  const order = parseCaktoOrder("purchase_approved", {
    id: "pedido-1", amount: 997, fees: 49.9, status: "paid",
    paymentMethod: "credit_card", installments: 3,
    customer: { docNumber: "123", name: "Cliente", email: "c@x.com" },
    product: { id: "prod-brl" }, offer: { id: "oferta-997" },
  });
  assert.equal(order.externalId, "pedido-1");
  assert.equal(order.grossCents, 99700);
  assert.equal(order.feeCents, 4990);
  assert.equal(order.currency, "BRL");
  assert.equal(order.currencyFromPayload, false);
  assert.equal(order.productExternalId, "prod-brl");
});

test("Cakto USD: moeda lida do pedido/oferta/produto, conversão pela cotação", () => {
  for (const raw of [
    { id: "p2", amount: 297, currency: "usd" },
    { id: "p2", amount: "297.00", offer: { id: "o", currency: "USD" } },
    { id: "p2", amount: 297, product: { id: "pr", currency: "USD" } },
  ]) {
    const order = parseCaktoOrder("purchase_approved", raw);
    assert.equal(order.currency, "USD");
    assert.equal(order.currencyFromPayload, true);
    assert.equal(order.grossCents, 29700);
  }
  assert.equal(convertCentsToBrl(29700, 5.5), 163350);
  assert.equal(convertCentsToBrl(29700, null), null);
  assert.equal(normalizeCurrencyCode("dólar"), null);
  assert.match(formatCaktoAmount(29700, "USD"), /297/);
});

test("Cakto: recusado/chargeback/reembolso alertam; aprovado não", () => {
  assert.equal(caktoAlertForState("recusado")?.kind, "pagamento_recusado");
  assert.equal(caktoAlertForState("chargeback")?.kind, "chargeback");
  assert.equal(caktoAlertForState("reembolsado")?.kind, "reembolso");
  assert.equal(caktoAlertForState("confirmado"), null);
  const payload = caktoPaymentAlertPayload({
    externalId: "p9", title: "Chargeback na Cakto", amountLabel: "US$ 297,00",
  });
  assert.equal(payload.url, "/financeiro");
  assert.match(payload.body, /p9/);
});

test("Migration 045: moeda original aditiva, sem apagar", () => {
  const sql = readFileSync(new URL(
    "../supabase/migrations/202612260045_cakto_moeda_original.sql",
    import.meta.url), "utf8");
  assert.match(sql, /expansion_payments[\s\S]*currency text/);
  assert.match(sql, /gross_brl_cents/);
  assert.doesNotMatch(sql, /drop table|delete from|truncate/i);
});

import {
  caktoServiceForProduct, classifyCaktoEvent, matchCaktoCandidate,
} from "../src/lib/domain/cakto.ts";

test("32 eventos: classificação tolerante pt/en", () => {
  const cases = [
    ["purchase_approved", "confirmado"], ["purchase_refused", "recusado"],
    ["pix_generated", "pendente"], ["pix_expired", "cancelado"],
    ["boleto_generated", "pendente"], ["boleto_expired", "cancelado"],
    ["chargeback", "chargeback"], ["refund", "reembolsado"],
    ["refund_requested", "em_revisao"], ["dispute_opened", "em_revisao"],
    ["checkout_abandonment", null], ["subscription_renewed", "confirmado"],
    ["subscription_overdue", "recusado"], ["subscription_canceled", "cancelado"],
    ["subscription_paused", "em_revisao"], ["installment_paid", "confirmado"],
    ["oxxo_generated", "pendente"], ["evento_desconhecido_xyz", null],
  ];
  for (const [event, state] of cases) {
    assert.equal(classifyCaktoEvent(event).state, state, event);
  }
  assert.equal(classifyCaktoEvent("subscription_renewed").subscription, "ativar");
  assert.equal(classifyCaktoEvent("subscription_overdue").subscription, "atrasar");
  assert.equal(classifyCaktoEvent("subscription_canceled").subscription, "cancelar");
});

test("vínculo: documento > e-mail > nome completo, só único", () => {
  const norm = (v) => (v ?? "").replace(/\D/g, "");
  const candidates = [
    { id: "a", document: "111.222.333-44", email: "a@x.com", names: ["Ana Souza"] },
    { id: "b", document: null, email: "b@x.com", names: ["Bruno Lima"] },
    { id: "c", document: null, email: "b@x.com", names: ["Bruno Lima"] },
  ];
  assert.equal(matchCaktoCandidate(
    { document: "11122233344", email: null, name: null }, candidates, norm).id, "a");
  assert.equal(matchCaktoCandidate(
    { document: null, email: "A@X.com", name: null }, candidates, norm).by, "email");
  assert.equal(matchCaktoCandidate(
    { document: null, email: "b@x.com", name: null }, candidates, norm).id, null);
  assert.equal(matchCaktoCandidate(
    { document: null, email: null, name: "ana souza" }, candidates, norm).by, "nome");
  assert.equal(matchCaktoCandidate(
    { document: null, email: null, name: "Ana" }, candidates, norm).id, null);
});

test("assinatura: serviço por ID configurado ou nome do produto", () => {
  assert.equal(caktoServiceForProduct({
    productExternalId: "p1", productName: null,
    configured: { otimizacao_google: "p1" },
  }), "otimizacao_google");
  assert.equal(caktoServiceForProduct({
    productExternalId: null, productName: "Fideliza Wallet mensal",
    configured: {},
  }), "fideliza");
  assert.equal(caktoServiceForProduct({
    productExternalId: "x", productName: "Site profissional", configured: {},
  }), null);
});
