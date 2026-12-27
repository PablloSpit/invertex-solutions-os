import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  emptyQuoteDraft, parseDecimal, quoteDraftSubtotal, quoteDraftToBody,
  quoteServices, quoteStateLabel,
} from "../src/lib/domain/quote-draft.ts";
import { QUOTE_STATES } from "../src/lib/domain/expansion.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const services = quoteServices([
  { id: "s1", name: "Instalação", billing_model: "fixo", active: true },
  { id: "s2", name: "Mensalidade", billing_model: "recorrente", active: true },
  { id: "s3", name: "Sem valor", billing_model: "fixo", active: true },
  { id: "s4", name: "Desligado", billing_model: "fixo", active: false },
], [
  { service_id: "s1", price_cents: 10000, valid_from: "2026-01-01" },
  { service_id: "s1", price_cents: 29700, valid_from: "2026-12-01" },
  { service_id: "s2", price_cents: 9700, valid_from: "2026-12-01" },
]);
const draft = (values) => ({ ...emptyQuoteDraft(), clientId: "c1", ...values });

test("catálogo usa o preço vigente e esconde serviço desligado", () => {
  assert.deepEqual(services.map((s) => [s.id, s.priceCents, s.recurring]),
    [["s1", 29700, false], ["s2", 9700, true], ["s3", null, false]]);
});

test("quantidade aceita vírgula e recusa texto", () => {
  assert.equal(parseDecimal("1,5"), 1.5);
  for (const value of ["", "abc", "-1", "1e3"]) assert.equal(parseDecimal(value), null);
});

test("prévia separa valor único e mensal", () => {
  assert.deepEqual(quoteDraftSubtotal([
    { serviceId: "s1", quantity: "2" }, { serviceId: "s2", quantity: "1" },
    { serviceId: "s3", quantity: "1" },
  ], services), { oneTimeCents: 59400, recurringCents: 9700 });
});

test("corpo leva vínculos e não envia preço nem custo", () => {
  const result = quoteDraftToBody(draft({
    contractId: "k1", items: [{ serviceId: "s2", quantity: "1" }],
    discountPercent: "10", validUntil: "2027-01-10", conditions: " à vista ",
  }), services);
  assert.equal(result.ok, true);
  assert.deepEqual(result.body, {
    action: "calcular_orcamento", client_id: "c1", contract_id: "k1",
    itens: [{ service_id: "s2", quantity: 1, recurring: true }],
    discount_percent: 10, valid_until: "2027-01-10", conditions: "à vista",
  });
});

test("preenchimento incompleto vira aviso, sem enviar", () => {
  const items = [{ serviceId: "s1", quantity: "1" }];
  for (const [values, message] of [
    [{ clientId: "", items }, /cliente/],
    [{}, /serviço/],
    [{ items: [{ serviceId: "s3", quantity: "1" }] }, /sem preço/],
    [{ items: [{ serviceId: "s1", quantity: "0" }] }, /quantidade/],
    [{ items, discountPercent: "101" }, /desconto/],
  ]) {
    const result = quoteDraftToBody(draft(values), services);
    assert.equal(result.ok, false);
    assert.match(result.error, message);
  }
});

test("todo estado do orçamento tem nome legível", () => {
  for (const state of QUOTE_STATES) assert.notEqual(quoteStateLabel(state), "—", state);
});

test("Orçamentos abre a caixa pelo botão Adicionar orçamento", () => {
  const screen = read("src/components/modules/ExpansionModule.tsx");
  assert.match(screen, /Adicionar orçamento\s*<\/Button>/);
  assert.match(screen, /<QuoteCreateModal open=\{quoteOpen\}/);
  assert.doesNotMatch(screen, /pela API\/tela/);
});
