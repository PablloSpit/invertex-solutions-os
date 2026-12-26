import assert from "node:assert/strict";
import test from "node:test";
import {
  COUNTRIES, countryByCode, countryByName, internationalFilters,
  messageLanguageFor, regionsFor,
} from "../src/lib/domain/countries.ts";
import { buildLeadListFilters, validateLeadList } from "../src/lib/domain/lead-list.ts";
import { buildLeadMessage, leadMessageLanguage } from "../src/lib/domain/messages.ts";
import { buildGenerationBrief, buildPreviewMessage } from "../src/lib/domain/studio-generation.ts";

test("160+ países com código, idioma e moeda; Brasil padrão", () => {
  assert.ok(COUNTRIES.length >= 160, COUNTRIES.length);
  assert.equal(COUNTRIES[0].code, "BR");
  assert.equal(countryByCode("US").currency, "USD");
  assert.equal(countryByName("Estados Unidos").code, "US");
  assert.equal(messageLanguageFor(countryByCode("MX")), "es");
  assert.equal(messageLanguageFor(countryByCode("JP")), "en");
  assert.ok(regionsFor(countryByCode("US")).includes("Texas"));
  assert.ok(regionsFor(countryByCode("ES")).includes("Andaluzia"));
});

test("lista internacional valida região e grava filtros do país", () => {
  const input = {
    niche: "barbearia", city: "Austin", state: "", region: "Texas",
    countryCode: "US", sources: ["google_maps", "instagram"],
    quantityPerSource: 30, quality: ["sem_site"],
  };
  assert.equal(validateLeadList(input), null);
  assert.match(validateLeadList({ ...input, region: "" }), /região/);
  const f = buildLeadListFilters(input);
  assert.equal(f.abrangencia, "internacional");
  assert.equal(f.pais_codigo, "US");
  assert.equal(f.idioma_abordagem, "en");
  assert.equal(f.aprovacao_manual, true);
  const br = buildLeadListFilters({ ...input, countryCode: "BR", city: "Jacareí", state: "SP", region: "SP" });
  assert.equal(br.abrangencia, "brasil_inteiro");
});

test("mensagem no idioma do país, assinatura só nome", () => {
  const lead = { companyName: "Fade Co", city: "Austin", source: "google_maps", countryCode: "US" };
  assert.equal(leadMessageLanguage(lead), "en");
  assert.match(buildLeadMessage(lead, "Pablo").text, /website/);
  const mx = { ...lead, countryCode: "MX", city: "Guadalajara" };
  assert.match(buildLeadMessage(mx, "Pablo").text, /sitio web/);
  const br = { ...lead, countryCode: "BR", city: "Jacareí" };
  assert.match(buildLeadMessage(br, "Pablo").text, /site/);
});

test("site gerado e preview no idioma do país", () => {
  const brief = buildGenerationBrief({
    mode: "demonstrativo",
    candidate: { companyName: "Fade Co", city: "Austin", state: "Texas", countryCode: "US" },
  });
  assert.equal(brief.business.country, "Estados Unidos");
  assert.equal(brief.business.language, "en");
  assert.match(brief.instructions.join(" "), /inglês/);
  assert.match(buildPreviewMessage({
    companyName: "Fade Co", mode: "demonstrativo",
    previewUrl: "https://x/preview/fade", senderName: "Pablo", countryCode: "US",
  }), /preview/);
  assert.equal(internationalFilters(countryByCode("BR")).internacional, false);
});

import { SALES_SCRIPTS, openingMessage, renderScript } from "../src/lib/domain/scripts.ts";
import { DISPLAY_CURRENCIES, convertFromBrl, formatMoney, currencyByCode } from "../src/lib/domain/currency.ts";

test("scripts por idioma com tradução pt e abertura curta com link", () => {
  for (const lang of ["pt", "en", "es", "fr", "de", "it"]) {
    const stages = new Set(SALES_SCRIPTS[lang].map((s) => s.stage));
    for (const stage of ["abertura", "duvidas", "objecoes", "followup", "fechamento"]) {
      assert.ok(stages.has(stage), `${lang}/${stage}`);
    }
    for (const script of SALES_SCRIPTS[lang]) assert.ok(script.portuguese.length > 10);
  }
  const opening = openingMessage("en",
    { empresa: "Fade Co", cidade: "Austin", link: "https://x/preview/fade-co" }, "Pablo");
  assert.match(opening, /preview/);
  assert.match(opening, /https:\/\/x\/preview\/fade-co/);
  assert.ok(opening.length < 420, opening.length);
  const pt = renderScript(SALES_SCRIPTS.en[0],
    { empresa: "Fade Co", link: "https://x/p" }, "Pablo", true);
  assert.match(pt, /prévia/);
});

test("todas as moedas dos países no seletor, conversão pela cotação real", () => {
  const codes = new Set(DISPLAY_CURRENCIES.map((c) => c.code));
  for (const country of COUNTRIES) assert.ok(codes.has(country.currency), country.currency);
  assert.ok(DISPLAY_CURRENCIES.length >= 100);
  // Sem taxa editável/padrão inventado: moeda não carrega cotação embutida.
  for (const c of DISPLAY_CURRENCIES) assert.ok(!("defaultRateBrl" in c), c.code);
  assert.equal(convertFromBrl(540, 5.4), 100);
  assert.match(formatMoney(540, currencyByCode("USD"), 5.4), /100/);
  assert.match(formatMoney(100, currencyByCode("BRL"), null), /100/);
  // Sem cotação da fonte: indisponível, nunca taxa 1 falsa.
  assert.equal(formatMoney(100, currencyByCode("USD"), null), "Indisponível");
});
