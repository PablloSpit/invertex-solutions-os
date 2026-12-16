import test from "node:test";
import assert from "node:assert/strict";
import { caktoFeePercent, chargeForMethod } from "../src/lib/domain/finance.ts";

test("cobrança: Pix direto sem taxa", () => {
  const r = chargeForMethod({ netAmount: 1000, method: "pix" });
  assert.equal(r.ok, true); assert.equal(r.value.chargeAmount, 1000); assert.equal(r.value.feeAmount, 0);
});
test("cobrança: Cakto à vista 0% e 12x 35,94% repassados", () => {
  assert.equal(caktoFeePercent(1), 0); assert.equal(caktoFeePercent(12), 35.94);
  assert.equal(chargeForMethod({ netAmount: 1000, method: "cakto", installments: 1 }).value.chargeAmount, 1000);
  const r = chargeForMethod({ netAmount: 1000, method: "cakto", installments: 12 });
  assert.equal(r.value.chargeAmount, 1561.04); assert.equal(r.value.installmentValue, 130.09);
});
test("cobrança: parcela Cakto intermediária e Infinity exigem taxa real, sem inventar", () => {
  assert.equal(chargeForMethod({ netAmount: 1000, method: "cakto", installments: 6 }).ok, false);
  assert.equal(chargeForMethod({ netAmount: 1000, method: "infinity" }).ok, false);
  const r = chargeForMethod({ netAmount: 1000, method: "infinity", installments: 2, manualFeePercent: 10 });
  assert.equal(r.value.chargeAmount, 1111.11);
});
