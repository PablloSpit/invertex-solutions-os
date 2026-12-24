import assert from "node:assert/strict";
import test from "node:test";
import {
  NAO_AVALIADO_TEXTO, buildReportContent, channelNotEvaluatedFinding,
  coherenceFindings, diagnosticAssetSignatureMatches, findingsFromCheckup,
  normalizeInstagram, recommendationsFromFindings, scoreForReport,
  validateDiagnosticAsset, validateDiagnosticUrl,
} from "../src/lib/domain/diagnostico.ts";

const NOW = "2026-12-24T12:00:00Z";
const check = (key, status, detail = "detalhe medido") => ({
  key, label: key, status, weight: 15, earned: status === "ok" ? 15 : 0,
  method: "método real", source: "requisição real", checkedAt: NOW,
  detail, limitation: "limitação registrada",
});

test("sem evidência não inventa achado: indicador não avaliado vira nao_avaliado", () => {
  const findings = findingsFromCheckup([
    check("https_ssl", "nao_avaliado"),
    check("disponibilidade", "problema", "Status final 500"),
    check("viewport", "ok", "Viewport declarado: width=device-width"),
  ], { sourceUrl: "https://empresa.com.br/" });
  const naoAvaliado = findings.find((f) => f.findingType === "nao_avaliado");
  assert.equal(naoAvaliado.description, NAO_AVALIADO_TEXTO);
  assert.equal(naoAvaliado.serviceKey, null);
  const problema = findings.find((f) => f.findingType === "ponto_atencao");
  assert.match(problema.description, /Status final 500/);
  assert.match(problema.evidenceReference, /método real/);
  assert.equal(problema.sourceType, "medido");
  const forte = findings.find((f) => f.findingType === "ponto_forte");
  assert.equal(forte.serviceKey, null);
});

test("canal sem material = nao_avaliado com texto exato", () => {
  for (const channel of ["google", "instagram", "site", "integrado"]) {
    const finding = channelNotEvaluatedFinding(channel, { observedAt: NOW });
    assert.equal(finding.findingType, "nao_avaliado");
    assert.equal(finding.description,
      "Não foi possível avaliar com os materiais fornecidos");
    assert.equal(finding.serviceKey, null);
    assert.equal(finding.needsValidation, true);
  }
});

test("recomendação só com achado que justifica (forte/não avaliado não vende)", () => {
  const semAchado = recommendationsFromFindings([
    { findingType: "ponto_forte", title: "HTTPS ok", priority: "baixa", serviceKey: "site" },
    { findingType: "nao_avaliado", title: "Google", priority: "baixa", serviceKey: "otimizacao_google" },
    { findingType: "ponto_atencao", title: "Sem serviço", priority: "alta", serviceKey: null },
    { findingType: "ponto_atencao", title: "Serviço inventado", priority: "alta", serviceKey: "nao_existe" },
  ]);
  assert.equal(semAchado.length, 0);

  const comAchado = recommendationsFromFindings([
    { findingType: "ponto_atencao", title: "Title ausente", priority: "media", serviceKey: "seo_local" },
    { findingType: "oportunidade", title: "Sem sitemap", priority: "alta", serviceKey: "seo_local" },
  ]);
  assert.equal(comAchado.length, 1);
  assert.equal(comAchado[0].serviceKey, "seo_local");
  assert.equal(comAchado[0].priority, "alta");
  assert.equal(comAchado[0].horizon, "imediata");
  assert.match(comAchado[0].justification, /Title ausente/);
  assert.match(comAchado[0].justification, /Sem sitemap/);
});

test("coerência integrada só com dados declarados comparáveis", () => {
  const findings = coherenceFindings([
    { kind: "telefone",
      a: { label: "Formulário", value: "(12) 98852-6733" },
      b: { label: "CRM", value: "+55 12 98852-6733" } },
    { kind: "nome",
      a: { label: "Formulário", value: "Clínica Exemplo" },
      b: { label: "CRM", value: "Clinica Exemplo Matriz" } },
    { kind: "site",
      a: { label: "Formulário", value: "" },
      b: { label: "CRM", value: "https://empresa.com.br" } },
  ], { observedAt: NOW });
  assert.equal(findings.length, 2);
  assert.equal(findings[0].findingType, "ponto_forte");
  assert.equal(findings[1].findingType, "ponto_atencao");
  assert.equal(findings[1].needsValidation, true);
  assert.match(findings[1].evidenceReference, /Clinica Exemplo Matriz/);
});

test("conteúdo do PDF sem nota interna e sem achado não visível", () => {
  const content = buildReportContent({
    diagnostic: {
      companyName: "Empresa Exemplo", scope: "completo", showScore: true,
    },
    findings: [
      { channel: "site", findingType: "ponto_atencao", title: "Title ausente",
        description: "Title ausente no HTML.", evidenceReference: "HTML real",
        priority: "media", serviceKey: "seo_local",
        internalNote: "NOTA INTERNA SECRETA", clientVisible: true },
      { channel: "google", findingType: "ponto_atencao", title: "Oculto",
        description: "Não pode aparecer.", priority: "alta",
        internalNote: "outra nota", clientVisible: false },
      channelNotEvaluatedFinding("instagram", { observedAt: NOW }),
    ],
    recommendations: [{
      serviceKey: "seo_local", justification: "Relacionado ao achado: Title ausente.",
      expectedBenefit: "Benefício sem garantia.", priority: "media",
      horizon: "proxima",
    }],
    contacts: { whatsapp: "12988526733" },
    generatedAt: NOW,
  });
  const serialized = JSON.stringify(content);
  assert.ok(!serialized.includes("NOTA INTERNA SECRETA"));
  assert.ok(!serialized.includes("outra nota"));
  assert.ok(!serialized.includes("Oculto"));
  assert.ok(!serialized.includes("internalNote"));
  assert.ok(serialized.includes("Title ausente"));
  assert.ok(serialized.includes(NAO_AVALIADO_TEXTO));
  assert.deepEqual(content.channelsNotEvaluated, ["google", "instagram", "integrado"]);
  assert.equal(content.recommendations[0].serviceLabel, "SEO local");
});

test("anexo executável e disfarçado são rejeitados; imagem/PDF aceitos", () => {
  for (const name of ["virus.exe", "script.sh", "pagina.html", "logo.svg",
    "setup.msi", "app.apk"]) {
    const result = validateDiagnosticAsset({
      name, mimeType: "application/octet-stream", sizeBytes: 1000,
    });
    assert.equal(result.ok, false, name);
  }
  assert.equal(validateDiagnosticAsset({
    name: "print.png", mimeType: "application/x-msdownload", sizeBytes: 1000,
  }).ok, false);
  assert.equal(validateDiagnosticAsset({
    name: "print.png", mimeType: "image/png", sizeBytes: 16 * 1024 * 1024,
  }).ok, false);
  assert.equal(validateDiagnosticAsset({
    name: "print.png", mimeType: "image/png", sizeBytes: 1000,
  }).ok, true);
  assert.equal(validateDiagnosticAsset({
    name: "relatorio.pdf", mimeType: "application/pdf", sizeBytes: 1000,
  }).ok, true);
  // Assinatura: PNG de verdade x executável renomeado.
  assert.equal(diagnosticAssetSignatureMatches(
    "png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]), true);
  assert.equal(diagnosticAssetSignatureMatches(
    "png", [0x4d, 0x5a, 0x90, 0x00]), false);
  assert.equal(diagnosticAssetSignatureMatches(
    "pdf", [0x25, 0x50, 0x44, 0x46]), true);
});

test("URL inválida e interna são rejeitadas; Instagram normaliza", () => {
  assert.equal(validateDiagnosticUrl("não é url").ok, false);
  assert.equal(validateDiagnosticUrl("ftp://empresa.com.br").ok, false);
  assert.equal(validateDiagnosticUrl("http://localhost:3000").ok, false);
  assert.equal(validateDiagnosticUrl("http://192.168.0.1/admin").ok, false);
  assert.equal(validateDiagnosticUrl("empresa.com.br").ok, true);
  assert.deepEqual(normalizeInstagram("@Empresa.Exemplo"), {
    ok: true, handle: "empresa.exemplo",
    url: "https://www.instagram.com/empresa.exemplo/",
  });
  assert.equal(normalizeInstagram("https://www.instagram.com/empresa/").ok, true);
  assert.equal(normalizeInstagram("@nome com espaço").ok, false);
});

test("score oculto quando configurado, sem check-up ou sem cobertura", () => {
  const checkup = {
    score: 82.5, evaluatedWeight: 90, totalWeight: 100, methodVersion: "v1",
  };
  assert.equal(scoreForReport({ showScore: false, checkup }), null);
  assert.equal(scoreForReport({ showScore: true, checkup: null }), null);
  assert.equal(scoreForReport({
    showScore: true,
    checkup: { ...checkup, evaluatedWeight: 30 },
  }), null);
  assert.equal(scoreForReport({
    showScore: true, checkup: { ...checkup, score: null },
  }), null);
  const shown = scoreForReport({ showScore: true, checkup });
  assert.equal(shown.value, 82.5);
  assert.equal(shown.partial, true);
  assert.match(shown.label, /Avaliação própria da InVertex/);
  assert.match(shown.label, /não é nota oficial/);
});
