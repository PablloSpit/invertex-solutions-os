import assert from "node:assert/strict";
import test from "node:test";
import {
  CHECKUP_WEIGHTS, checkupTotalWeight, computeCheckupScore,
  isPrivateOrReservedIp, normalizeCheckupUrl, parseHtmlSignals,
} from "../src/lib/domain/checkup.ts";
import {
  DEFAULT_RADAR_RULES, classifyLead, radarConfidenceLabel,
  radarOfferConfidence, validateRadarRuleUpdates,
} from "../src/lib/domain/radar.ts";
import { canModule } from "../src/lib/domain/permissions.ts";

const check = (key, weight, earned, status = "ok") => ({
  key, label: key, status, weight, earned,
  method: "teste", source: "teste", checkedAt: "2026-12-24T00:00:00Z",
  detail: "", limitation: "",
});

test("pesos do método v1 somam 100", () => {
  assert.equal(checkupTotalWeight(), 100);
  assert.equal(CHECKUP_WEIGHTS.reduce((s, i) => s + i.weight, 0), 100);
});

test("score: não avaliado sai do denominador", () => {
  const result = computeCheckupScore([
    check("disponibilidade", 20, 20),
    check("https_ssl", 15, 15),
    check("tempo_resposta", 10, 5, "atencao"),
    check("title_description", 15, 15),
    check("acessibilidade", 10, 0, "nao_avaliado"),
  ]);
  assert.equal(result.evaluatedWeight, 60);
  assert.equal(result.score, 91.67);
  assert.equal(result.insufficient, false);
});

test("score: peso avaliado abaixo de 50 => null (dados insuficientes)", () => {
  const result = computeCheckupScore([
    check("disponibilidade", 20, 0, "problema"),
    check("https_ssl", 15, 0, "nao_avaliado"),
    check("title_description", 15, 0, "nao_avaliado"),
  ]);
  assert.equal(result.score, null);
  assert.equal(result.insufficient, true);
});

test("parse de HTML: title, meta, OG, viewport, lang, h1, alt e presença declarada", () => {
  const signals = parseHtmlSignals(`<!doctype html><html lang="pt-BR"><head>
    <title>Clínica Exemplo em São José dos Campos</title>
    <meta name="description" content="Atendimento completo com agendamento pelo WhatsApp para toda a família na região central da cidade.">
    <meta property="og:title" content="Clínica Exemplo">
    <meta property="og:description" content="Agende sua avaliação">
    <meta property="og:image" content="https://exemplo.com.br/og.jpg">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="icon" href="/favicon.ico"></head><body>
    <h1>Bem-vindo</h1>
    <img src="a.jpg" alt="Fachada"><img src="b.jpg">
    <a href="https://instagram.com/clinicaexemplo">Instagram</a>
    <a href="https://wa.me/5512999999999" aria-label="WhatsApp"></a>
    <a href="/sobre"></a>
    <button>Agendar</button>
    </body></html>`);
  assert.equal(signals.title, "Clínica Exemplo em São José dos Campos");
  assert.ok(signals.metaDescription.includes("agendamento"));
  assert.equal(signals.ogTitle, "Clínica Exemplo");
  assert.equal(signals.ogImage, "https://exemplo.com.br/og.jpg");
  assert.match(signals.viewport, /device-width/);
  assert.equal(signals.lang, "pt-BR");
  assert.equal(signals.h1Count, 1);
  assert.equal(signals.imagesTotal, 2);
  assert.equal(signals.imagesWithAlt, 1);
  assert.equal(signals.controlsTotal, 4);
  assert.equal(signals.controlsWithText, 3);
  assert.equal(signals.favicon, "/favicon.ico");
  assert.deepEqual(signals.declaredLinks.map((l) => l.network),
    ["Instagram", "WhatsApp"]);
});

test("normalização aceita domínio sem https e bloqueia SSRF", () => {
  const ok = normalizeCheckupUrl("empresa.com.br/contato");
  assert.equal(ok.ok, true);
  assert.equal(ok.domain, "empresa.com.br");
  assert.match(ok.url, /^https:\/\//);
  for (const blocked of [
    "localhost", "http://localhost:3000", "127.0.0.1", "http://10.0.0.5",
    "192.168.1.10", "169.254.169.254", "http://[::1]/", "intranet",
    "servidor.local", "ftp://empresa.com.br", "https://user:pass@empresa.com.br",
  ]) {
    assert.equal(normalizeCheckupUrl(blocked).ok, false, blocked);
  }
  assert.equal(isPrivateOrReservedIp("8.8.8.8"), false);
  assert.equal(isPrivateOrReservedIp("172.16.0.1"), true);
  assert.equal(isPrivateOrReservedIp("::ffff:127.0.0.1"), true);
  assert.equal(isPrivateOrReservedIp("fe80::1"), true);
});

const leadBase = {
  id: "00000000-0000-0000-0000-000000000001",
  company_name: "Empresa Exemplo",
  niche: "assistência técnica",
  source: "google_maps",
  city: "São José dos Campos",
  state: "SP",
  phone: "12999999999",
  email: null,
  website: null,
  instagram_url: "https://instagram.com/exemplo",
  status: "frio",
  last_activity_at: "2026-12-23T12:00:00Z",
  last_contact_at: null,
  created_at: "2026-12-23T12:00:00Z",
};

test("radar: classificação explicável, motivos somam o score", () => {
  const result = classifyLead(leadBase, DEFAULT_RADAR_RULES,
    new Date("2026-12-24T12:00:00Z"));
  // 20 contato + 20 atividade + 15 sem site registrado + 10 google
  // + 10 cidade + 10 nicho + 5 instagram = 90
  assert.equal(result.score, 90);
  assert.equal(result.band, "alta");
  assert.equal(result.confidence, "alta");
  assert.equal(
    result.reasons.reduce((sum, r) => sum + r.points, 0), result.rawScore);
  assert.equal(result.source, "google_maps");
  assert.ok(result.collectedAt);
  assert.ok(result.criterion.length > 0);
});

test("radar: nunca afirma ausência de site/perfil", () => {
  const result = classifyLead(leadBase, DEFAULT_RADAR_RULES,
    new Date("2026-12-24T12:00:00Z"));
  const semSite = result.reasons.find((r) => r.key === "sem_site_registrado");
  assert.match(semSite.evidence, /Sem site registrado nas fontes verificadas/);
  assert.match(semSite.evidence, /não prova/);
  for (const reason of result.reasons) {
    assert.doesNotMatch(reason.evidence, /não tem site|não possui site|sem perfil/i);
  }
});

test("radar: já contatado reduz, regra desligada não aplica, confiança cai sem dados", () => {
  const rules = DEFAULT_RADAR_RULES.map((rule) =>
    rule.key === "instagram_registrado" ? { ...rule, enabled: false } : rule);
  const result = classifyLead(
    { ...leadBase, last_contact_at: "2026-12-20T12:00:00Z" },
    rules, new Date("2026-12-24T12:00:00Z"));
  assert.equal(result.score, 70); // 90 - 5 (desligada) - 15 (já contatado)
  assert.ok(!result.reasons.some((r) => r.key === "instagram_registrado"));

  const sparse = classifyLead(
    { ...leadBase, phone: null, email: null, source: null, last_activity_at: null },
    DEFAULT_RADAR_RULES, new Date("2026-12-24T12:00:00Z"));
  assert.equal(sparse.confidence, "baixa");
});

test("radar: validação de regras rejeita chave/pontos inválidos", () => {
  assert.equal(validateRadarRuleUpdates({
    rules: [{ key: "contato_confirmado", points: 25, enabled: true }],
  }).ok, true);
  assert.equal(validateRadarRuleUpdates({
    rules: [{ key: "inventada", points: 10, enabled: true }],
  }).ok, false);
  assert.equal(validateRadarRuleUpdates({
    rules: [{ key: "contato_confirmado", points: 101, enabled: true }],
  }).ok, false);
});

test("permissões: comercial exporta check-up; estoque não vê check-up nem radar", () => {
  assert.equal(canModule("comercial", "checkup", "export"), true);
  assert.equal(canModule("comercial", "radar", "edit"), true);
  assert.equal(canModule("estoque", "checkup", "view"), false);
  assert.equal(canModule("estoque", "radar", "view"), false);
});

test("radar: confiança de lead e de oferta usam o mesmo rótulo (lista = detalhe)", () => {
  assert.equal(radarConfidenceLabel("alta"), "Alta");
  assert.equal(radarConfidenceLabel("media"), "Média");
  assert.equal(radarConfidenceLabel("baixa"), "Baixa");
  const validated = radarOfferConfidence({ days_active: 20, price: 49.9 });
  assert.deepEqual(validated, { confidence: "alta", confidenceLabel: "Alta" });
  assert.deepEqual(radarOfferConfidence({ days_active: 20, price: null }),
    { confidence: "media", confidenceLabel: "Média" });
  assert.deepEqual(radarOfferConfidence({ days_active: 3, price: 49.9 }),
    { confidence: "baixa", confidenceLabel: "Baixa" });
  // O rótulo da oferta é exatamente o da classificação de lead.
  const lead = classifyLead(leadBase, DEFAULT_RADAR_RULES,
    new Date("2026-12-24T12:00:00Z"));
  assert.equal(lead.confidenceLabel, radarConfidenceLabel(lead.confidence));
  assert.equal(validated.confidenceLabel,
    radarConfidenceLabel(validated.confidence));
});
