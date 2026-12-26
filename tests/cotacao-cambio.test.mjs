import assert from "node:assert/strict";
import test from "node:test";
import {
  buildClosingRows, currencyByCode, formatMoney, parseFrankfurterRates,
  parseOpenErApiRates, quoteFromSnapshot, rateLabel, saoPauloDateKey,
} from "../src/lib/domain/currency.ts";

const OPEN_ER_PAYLOAD = {
  result: "success",
  base_code: "BRL",
  time_last_update_unix: 1798243351, // 2026-12-26T00:02:31Z
  time_next_update_unix: 1798329751,
  rates: { BRL: 1, USD: 0.177, EUR: 0.15, JPY: 28, XXX: 0, YYY: "nada" },
};

test("ExchangeRate-API: inverte para BRL por unidade, descarta inválidas", () => {
  const snapshot = parseOpenErApiRates(OPEN_ER_PAYLOAD);
  assert.ok(snapshot);
  assert.equal(snapshot.quotedAt, "2026-12-26T00:02:31.000Z");
  assert.ok(Math.abs(snapshot.ratesBrl.USD - 1 / 0.177) < 1e-9);
  assert.equal(snapshot.ratesBrl.BRL, undefined);
  assert.equal(snapshot.ratesBrl.XXX, undefined);
  assert.equal(snapshot.ratesBrl.YYY, undefined);
  assert.ok(snapshot.nextUpdateAt);
  const quote = quoteFromSnapshot(snapshot, "USD", "exchangerate-api");
  assert.equal(quote.sourceLabel, "ExchangeRate-API (open.er-api.com)");
  assert.equal(quote.stale, false);
  // Moeda fora da fonte: sem cotação, sem inventar.
  assert.equal(quoteFromSnapshot(snapshot, "KPW", "exchangerate-api"), null);
});

test("payload de erro/inválido da fonte vira null", () => {
  assert.equal(parseOpenErApiRates(null), null);
  assert.equal(parseOpenErApiRates({ result: "error", "error-type": "unsupported-code" }), null);
  assert.equal(parseOpenErApiRates({ ...OPEN_ER_PAYLOAD, base_code: "USD" }), null);
  assert.equal(parseOpenErApiRates({ ...OPEN_ER_PAYLOAD, rates: {} }), null);
  assert.equal(parseFrankfurterRates(null), null);
  assert.equal(parseFrankfurterRates({ base: "EUR", date: "2026-12-24", rates: { USD: 1.1 } }), null);
});

test("Frankfurter (reserva): data da cotação e inversão", () => {
  const snapshot = parseFrankfurterRates({
    amount: 1, base: "BRL", date: "2026-12-24", rates: { USD: 0.18 },
  });
  assert.ok(snapshot);
  assert.equal(snapshot.quotedAt, "2026-12-24T00:00:00.000Z");
  assert.ok(Math.abs(snapshot.ratesBrl.USD - 1 / 0.18) < 1e-9);
});

test("rótulo honesto: real com data, último conhecido, indisponível", () => {
  const usd = currencyByCode("USD");
  const quote = {
    code: "USD", rateBrl: 5.6482, source: "exchangerate-api",
    sourceLabel: "ExchangeRate-API (open.er-api.com)",
    quotedAt: "2026-12-26T00:02:31.000Z", stale: false,
  };
  assert.match(rateLabel(usd, quote, "live"), /Cotação real: 1 USD = R\$ 5,6482/);
  assert.match(rateLabel(usd, quote, "live"), /25\/12\/2026, 21:02/);
  assert.match(
    rateLabel(usd, { ...quote, stale: true }, "stale"),
    /último valor conhecido/);
  assert.match(rateLabel(usd, null, "unavailable"), /indisponível/);
  assert.match(rateLabel(usd, null, "loading"), /Buscando cotação real/);
  assert.match(rateLabel(currencyByCode("BRL"), null, "live"), /real/);
  assert.equal(formatMoney(564.82, usd, null), "Indisponível");
  assert.match(formatMoney(564.82, usd, 5.6482), /100/);
});

test("fechamento diário: linhas só de moedas cotadas, data em São Paulo", () => {
  // 2026-12-27T02:30Z = 23h30 de 26/12 em America/Sao_Paulo (cron).
  assert.equal(saoPauloDateKey(new Date("2026-12-27T02:30:00Z")), "2026-12-26");
  const snapshot = parseOpenErApiRates(OPEN_ER_PAYLOAD);
  const rows = buildClosingRows(snapshot, "exchangerate-api", "2026-12-26");
  const codes = rows.map((r) => r.currency_code);
  assert.ok(codes.includes("USD") && codes.includes("EUR") && codes.includes("JPY"));
  assert.ok(!codes.includes("BRL"));
  assert.ok(!codes.includes("KPW")); // sem cotação não entra no histórico
  for (const row of rows) {
    assert.equal(row.closing_date, "2026-12-26");
    assert.equal(row.source, "exchangerate-api");
    assert.equal(row.quoted_at, snapshot.quotedAt);
    assert.ok(row.rate_brl > 0);
  }
});
