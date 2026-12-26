import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  MINI_APP_TEMPLATES, miniAppPath, miniAppSlug, miniAppTemplate,
  summarizeEntries, templatesForNiche, validateMiniAppEntry,
} from "../src/lib/domain/studio-mini-apps.ts";
import {
  DEFAULT_CONCIERGE, buildLeadNotes, computeMetrics, normalizeConcierge,
  recommendOffer, smartLinkPath, smartLinkSlug, validateAnswers,
  validateLeadCapture,
} from "../src/lib/domain/studio-smart-link.ts";

test("catálogo de mini apps cobre os modelos pedidos", () => {
  const keys = MINI_APP_TEMPLATES.map((t) => t.key);
  for (const key of ["agenda", "controle_fiado", "orcamento",
    "calculadora_preco", "cardapio_lista", "controle_ganhos", "checklist"]) {
    assert.ok(keys.includes(key), key);
  }
  for (const template of MINI_APP_TEMPLATES) {
    assert.ok(template.fields.length >= 3, template.key);
    assert.ok(template.fields.some((f) => f.key === template.titleField));
  }
});

test("modelo sugerido por nicho, sem acento", () => {
  assert.equal(templatesForNiche("manicure")[0].key, "agenda");
  assert.equal(templatesForNiche("Mercadinho")[0].key, "controle_fiado");
  assert.equal(templatesForNiche("nicho-inexistente").length,
    MINI_APP_TEMPLATES.length);
});

test("slug e caminho do mini app", () => {
  assert.equal(miniAppSlug("Studio Unhas da Ana", "agenda"),
    "studio-unhas-da-ana-agenda");
  assert.equal(miniAppPath("loja-agenda"), "/app/loja-agenda");
});

test("registro público valida esquema, descarta lixo e normaliza valor", () => {
  const template = miniAppTemplate("controle_fiado");
  const ok = validateMiniAppEntry(template, {
    cliente: "Maria", tipo: "Compra fiada", valor: "1.234,56",
    campo_inventado: "x",
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.amount, 1234.56);
  assert.equal(ok.title, "Maria");
  assert.equal("campo_inventado" in ok.data, false);

  assert.equal(validateMiniAppEntry(template, {
    cliente: "Maria", tipo: "Compra fiada",
  }).ok, false);
  assert.equal(validateMiniAppEntry(template, {
    cliente: "Maria", tipo: "Outro", valor: 10,
  }).ok, false);
  assert.equal(validateMiniAppEntry(miniAppTemplate("agenda"), {
    nome: "Ana", telefone: "123", servico: "Unha", data: "2026-12-26",
  }).ok, false);
});

test("resumo de registros só soma o que foi salvo", () => {
  assert.deepEqual(summarizeEntries([
    { amount: 10.5, status: "novo" },
    { amount: null, status: "concluido" },
    { amount: 2, status: "novo" },
  ]), { total: 3, pendentes: 2, soma: 12.5 });
});

test("concierge padrão: 3 perguntas, modo regras", () => {
  assert.equal(DEFAULT_CONCIERGE.questions.length, 3);
  assert.equal(DEFAULT_CONCIERGE.mode, "regras");
  assert.deepEqual(normalizeConcierge(null), DEFAULT_CONCIERGE);
  assert.deepEqual(normalizeConcierge({ questions: "lixo" }).questions,
    DEFAULT_CONCIERGE.questions);
  assert.equal(normalizeConcierge({ enabled: false }).enabled, false);
});

test("respostas fora do fluxo são recusadas", () => {
  const good = DEFAULT_CONCIERGE.questions.map((q) => ({
    questionKey: q.key, optionLabel: q.options[0].label,
  }));
  assert.equal(validateAnswers(DEFAULT_CONCIERGE, good).ok, true);
  assert.equal(validateAnswers(DEFAULT_CONCIERGE, [
    { questionKey: "momento", optionLabel: "Inventada" },
  ]).ok, false);
  assert.equal(validateAnswers(
    { ...DEFAULT_CONCIERGE, enabled: false }, null).ok, true);
});

test("recomendação por etiquetas, sem inventar oferta", () => {
  const offers = [
    { id: "1", title: "Básico", description: null, price: null,
      ctaLabel: "Quero", ctaUrl: null, tags: ["inicio", "basico"],
      active: true, sortOrder: 0 },
    { id: "2", title: "Escala", description: null, price: 997,
      ctaLabel: "Quero", ctaUrl: null, tags: ["crescimento", "escala", "vendas"],
      active: true, sortOrder: 1 },
    { id: "3", title: "Oculta", description: null, price: null,
      ctaLabel: "Quero", ctaUrl: null, tags: ["inicio"],
      active: false, sortOrder: 2 },
  ];
  const answers = [
    { questionKey: "momento", questionLabel: "?", optionLabel: "x",
      tags: ["crescimento", "escala"] },
    { questionKey: "busca", questionLabel: "?", optionLabel: "y",
      tags: ["vendas"] },
  ];
  assert.equal(recommendOffer(offers, answers).id, "2");
  assert.equal(recommendOffer([], answers), null);
  assert.equal(recommendOffer(offers, []).id, "1");
});

test("captura exige nome, WhatsApp válido e consentimento", () => {
  assert.equal(validateLeadCapture({
    name: "Ana", phone: "(12) 99999-0000", consent: true,
  }).ok, true);
  assert.equal(validateLeadCapture({
    name: "Ana", phone: "12999990000", consent: false,
  }).ok, false);
  assert.equal(validateLeadCapture({
    name: "A", phone: "12999990000", consent: true,
  }).ok, false);
  assert.equal(validateLeadCapture({
    name: "Ana", phone: "12999990000", email: "invalido", consent: true,
  }).ok, false);
});

test("nota do lead e métricas reais", () => {
  const notes = buildLeadNotes({
    businessName: "Clínica Sorriso",
    answers: [{ questionKey: "momento", questionLabel: "Momento?",
      optionLabel: "Começando", tags: [] }],
    recommendedTitle: "Avaliação",
  });
  assert.match(notes, /link inteligente de Clínica Sorriso/);
  assert.match(notes, /Avaliação/);

  const metrics = computeMetrics([
    { event_type: "view", offer_id: null, button_key: null },
    { event_type: "view", offer_id: null, button_key: null },
    { event_type: "click", offer_id: "o1", button_key: "oferta_detalhe" },
    { event_type: "lead", offer_id: "o1", button_key: null },
    { event_type: "agendamento", offer_id: null, button_key: null },
  ]);
  assert.equal(metrics.views, 2);
  assert.equal(metrics.clicks, 1);
  assert.equal(metrics.leads, 1);
  assert.equal(metrics.conversionRate, 50);
  assert.equal(metrics.clicksByOffer.o1, 1);
  assert.equal(computeMetrics([]).conversionRate, 0);
});

test("slug e caminho do link inteligente", () => {
  assert.equal(smartLinkSlug("Clínica Sorriso!"), "clinica-sorriso");
  assert.equal(smartLinkPath("clinica-sorriso"), "/link/clinica-sorriso");
});

test("migration 042: tabelas, RLS studio, sem policy anon, source novo", () => {
  const sql = readFileSync(
    new URL("../supabase/migrations/202612250042_studio_mini_apps_link_inteligente.sql",
      import.meta.url), "utf8");
  for (const table of ["studio_mini_apps", "studio_mini_app_entries",
    "studio_smart_links", "studio_smart_link_offers",
    "studio_smart_link_events", "studio_smart_link_appointments"]) {
    assert.match(sql, new RegExp(`create table if not exists public\\.${table}`));
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`));
  }
  assert.match(sql, /has_permission\(''studio'',''view''\)/);
  assert.doesNotMatch(sql, /to anon/);
  assert.match(sql, /'link_inteligente'/);
  assert.match(sql, /^begin;/m);
  assert.match(sql, /^commit;/m);
});

test("rotas públicas liberadas no proxy e Studio sem aba nova", () => {
  const proxy = readFileSync(new URL("../src/proxy.ts", import.meta.url), "utf8");
  assert.match(proxy, /startsWith\("\/app\/"\)/);
  assert.match(proxy, /startsWith\("\/link\/"\)/);
  const studio = readFileSync(
    new URL("../src/components/modules/StudioModule.tsx", import.meta.url), "utf8");
  assert.match(studio, /StudioMiniApps/);
  assert.match(studio, /StudioSmartLinks/);
});
