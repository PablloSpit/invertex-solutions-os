import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  DEFAULT_PRICING, OFFICIAL_PRODUCTS, formatPriceCents,
  officialProductForCakto, parsePricingSettings, pricingScriptLines,
} from "../src/lib/domain/pricing.ts";
import {
  CONTRACTS_SHEET_HEADERS, PAYMENTS_SHEET_HEADERS,
  SUBSCRIPTIONS_SHEET_HEADERS, subscriptionsSheetSpec,
} from "../src/lib/domain/sheetRows.ts";
import { SALES_SCRIPTS } from "../src/lib/domain/scripts.ts";

test("preços oficiais de 26/12/2026: entrada e mensalidade", () => {
  const byId = Object.fromEntries(OFFICIAL_PRODUCTS.map((p) => [p.id, p]));
  assert.equal(byId.otimizacao_google.setupCents, 29700);
  assert.equal(byId.otimizacao_google.monthlyCents, 11700);
  assert.equal(byId.fideliza.setupCents, 29700);
  assert.equal(byId.fideliza.monthlyCents, 9700);
  assert.deepEqual(byId.placa_nfc.offersCents, [8500, 15000]);
  assert.deepEqual(byId.site_usd.offersCents,
    [19700, 29700, 39700, 49700, 59700, 89700, 99700, 109700, 159700, 199700]);
  assert.equal(DEFAULT_PRICING.otimizacaoMonthlyCents, 11700);
});

test("reconhecimento Cakto por ID conhecido, configurado e nome", () => {
  assert.equal(officialProductForCakto({
    productExternalId: "3354c7c5-1c53-493b-86af-f41da6c37c1c",
    productName: null,
  })?.id, "site_usd");
  assert.equal(officialProductForCakto({
    productExternalId: "novo-id", productName: null,
    configured: { fideliza: "novo-id" },
  })?.id, "fideliza");
  assert.equal(officialProductForCakto({
    productExternalId: null,
    productName: "INVERTEX SOLUTIONS | Otimização Google",
  })?.id, "otimizacao_google");
  assert.equal(officialProductForCakto({
    productExternalId: null, productName: "INVERTEX SOLUTIONS | Placa NFC",
  })?.id, "placa_nfc");
  // Mesmo nome dos dois sites: moeda desempata.
  assert.equal(officialProductForCakto({
    productExternalId: null, currency: "USD",
    productName: "INVERTEX SOLUTIONS | Seu Site Profissional em Poucas Horas.",
  })?.id, "site_usd");
  assert.equal(officialProductForCakto({
    productExternalId: null, productName: "Outro produto",
  }), null);
});

test("padrão editável: settings.pricing inválido cai no oficial", () => {
  assert.deepEqual(parsePricingSettings(null), DEFAULT_PRICING);
  const custom = parsePricingSettings({ fidelizaMonthlyCents: 12700 });
  assert.equal(custom.fidelizaMonthlyCents, 12700);
  assert.equal(custom.otimizacaoSetupCents, 29700);
  assert.equal(formatPriceCents(29700), "R$ 297");
  assert.match(pricingScriptLines().otimizacao, /117\/mês/);
});

test("Scripts em português trazem os valores oficiais", () => {
  const text = SALES_SCRIPTS.pt.map((s) => s.text).join("\n");
  assert.match(text, /entrada de R\$\s?297/);
  assert.match(text, /117\/mês/);
  assert.match(text, /97\/mês/);
  assert.match(text, /R\$\s?85/);
  assert.match(text, /R\$\s?150/);
});

test("planilhas ganham produto/entrada/mensalidade sem remover coluna", () => {
  for (const header of ["Produto oficial", "Entrada (assinatura)", "Mensalidade"]) {
    assert.ok(CONTRACTS_SHEET_HEADERS.includes(header), header);
  }
  for (const header of ["Produto oficial", "Tipo (entrada/mensalidade)", "Moeda"]) {
    assert.ok(PAYMENTS_SHEET_HEADERS.includes(header), header);
  }
  const spec = subscriptionsSheetSpec([{
    id: "sub-1", companyName: "Loja", officialProduct: "Fideliza",
    setupAmount: 297, monthlyAmount: 97, state: "ativa",
  }]);
  assert.equal(spec.tab, "Assinaturas");
  assert.deepEqual(spec.headers, SUBSCRIPTIONS_SHEET_HEADERS);
  assert.equal(spec.rows[0].values["Entrada"], "297,00");
  assert.equal(spec.rows[0].values["Mensalidade"], "97,00");
});

test("migration 047 semeia calculadora e settings sem sobrescrever", () => {
  const sql = readFileSync(new URL(
    "../supabase/migrations/202612260047_precos_oficiais_produtos_cakto.sql",
    import.meta.url), "utf8");
  assert.match(sql, /official_product/);
  assert.match(sql, /on conflict \(code\) do nothing/);
  assert.match(sql, /on conflict \(key\) do nothing/);
  assert.doesNotMatch(sql, /delete|drop table|truncate/i);
});
