import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  approvalLinkUsable, approvalOutcome, calculateQuote, canTransitionRequest,
  caktoIdempotencyKey, caktoStateTransition, clientQuoteView,
  evaluateConditions, expiryAlert, findDocumentDuplicates,
  identifyCaktoClient, infinityCanRelease, infinityDuplicateWarning,
  jobBackoffSeconds, mapCaktoState, maskDocument, metricPresence,
  monitorTransition, normalizeDocument, planRuleExecution, quoteViewLeaksSecret,
  releaseDecision, scopeAlert, scopeBalance, signatureActivatesContract,
  suggestClassification, validateDocument,
} from "../src/lib/domain/expansion.ts";
import { validateMonitorUrl, isPrivateIp } from "../src/lib/domain/automations.ts";
import { activeNavHref, NAV_ITEMS } from "../src/lib/navigation.ts";
import { formatActivityDetail } from "../src/lib/domain/activities.ts";
import { classifyLead, DEFAULT_RADAR_RULES, radarBandLabel } from "../src/lib/domain/radar.ts";

const NOW = new Date("2026-12-24T15:00:00Z");

test("CPF/CNPJ: validação, CNPJ alfanumérico, normalização e máscara", () => {
  assert.equal(validateDocument("529.982.247-25").ok, true);
  assert.equal(validateDocument("52998224724").ok, false);
  assert.equal(validateDocument("11.222.333/0001-81").ok, true);
  // CNPJ alfanumérico vigente: DV calculado com ASCII-48.
  const base = "12ABC34501DE";
  const value = (ch) => ch.charCodeAt(0) - 48;
  const digit = (doc, len) => {
    let sum = 0; let weight = len - 7;
    for (let i = 0; i < len; i += 1) {
      sum += value(doc[i]) * weight;
      weight = weight === 2 ? 9 : weight - 1;
    }
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  const d1 = digit(base, 12);
  const d2 = digit(base + d1, 13);
  const alpha = `${base}${d1}${d2}`;
  assert.equal(validateDocument(alpha).ok, true, alpha);
  assert.equal(normalizeDocument("12.abc.345/01de-35"), "12ABC34501DE35");
  assert.equal(maskDocument("52998224725"), "*********25");
  const dup = findDocumentDuplicates([
    { id: "a", document: "529.982.247-25" },
    { id: "b", document: "52998224725" },
    { id: "c", document: null },
  ]);
  assert.deepEqual(dup, [{ document: "52998224725", clientIds: ["a", "b"] }]);
});

test("T04 solicitação percorre estados válidos e bloqueia salto inválido", () => {
  assert.equal(canTransitionRequest("rascunho", "aberta"), true);
  assert.equal(canTransitionRequest("aberta", "em_analise"), true);
  assert.equal(canTransitionRequest("classificada", "liberada"), true);
  assert.equal(canTransitionRequest("aberta", "concluida"), false);
  assert.equal(canTransitionRequest("concluida", "aberta"), false);
});

test("T05/T07 falha da entrega não cobra; indefinido bloqueia execução", () => {
  const suggestion = suggestClassification({
    requestType: "correcao_entrega", scopeItemFound: false,
    balance: null, quantity: 1,
  });
  assert.equal(suggestion.suggestion, "correcao_entrega");
  assert.equal(releaseDecision({
    classification: "correcao_entrega", approved: false, paid: false,
  }).allowed, true);
  assert.equal(releaseDecision({
    classification: "indefinido", approved: true, paid: true,
  }).allowed, false);
  assert.equal(releaseDecision({
    classification: "adicional", approved: true, paid: false,
  }).allowed, false);
  assert.equal(releaseDecision({
    classification: "adicional", approved: false, paid: false,
    manualReleaseByPartner: true, manualReason: "Cliente estratégico",
  }).allowed, true);
  assert.equal(releaseDecision({
    classification: "incluido", approved: false, paid: false,
    emergency: true,
  }).allowed, false); // DP-02
});

test("T06 excedente com saldo correto e alerta só configurado", () => {
  assert.deepEqual(scopeBalance(5, 7),
    { contracted: 5, used: 7, balance: 0, excess: 2 });
  const suggestion = suggestClassification({
    requestType: "alteracao", scopeItemFound: true, balance: 1, quantity: 3,
  });
  assert.equal(suggestion.suggestion, "excedente");
  assert.equal(scopeAlert(10, 9, null), false); // DP-03 sem alerta
  assert.equal(scopeAlert(10, 9, 80), true);
});

test("T08/T09 link expirado/revogado/substituído não aceita; abrir não aprova", () => {
  for (const state of ["expirada", "revogada", "substituida", "aprovada"]) {
    assert.equal(approvalLinkUsable({
      state, expiresAt: null, now: NOW,
    }).usable, false, state);
  }
  assert.equal(approvalLinkUsable({
    state: "enviada", expiresAt: "2026-12-01T00:00:00Z", now: NOW,
  }).usable, false);
  assert.equal(approvalLinkUsable({
    state: "visualizada", expiresAt: "2027-01-01T00:00:00Z", now: NOW,
  }).usable, true);
  assert.equal(approvalOutcome("todos", ["aprovada"], 2), "pendente");
  assert.equal(approvalOutcome("todos", ["aprovada", "aprovada"], 2), "aprovada");
  assert.equal(approvalOutcome("um", ["aprovada"], 3), "aprovada");
});

test("T11–T14 calculadora: ordem, sigilo, sem preço bloqueia", () => {
  const items = [{
    serviceId: "s1", name: "Site", quantity: 2, unitPriceCents: 100000,
    internalCostCents: 40000, complexityMultiplier: 1.5,
  }, {
    serviceId: "s2", name: "Manutenção", quantity: 1, unitPriceCents: 50000,
    internalCostCents: 10000, recurring: true,
  }];
  const result = calculateQuote(items, {
    urgencyPercent: 10, discountPercent: 10, taxPercent: 0,
    maxDiscountPercent: 5, minMarginPercent: 90,
  });
  assert.equal(result.ok, true);
  // único: 100000*2*1.5=300000, +10% urgência=330000, -10% desconto=297000
  assert.equal(result.oneTimeCents, 297000);
  assert.equal(result.recurringCents, 49500);
  assert.equal(result.needsPartnerApproval, true);
  assert.equal(result.calcVersion, "calc-v1");
  assert.ok(result.memory.length >= 3);
  const view = clientQuoteView({
    number: "1", version: 1, items, result,
    validUntil: null, deadline: null, conditions: null,
  });
  assert.equal(quoteViewLeaksSecret(view), false);
  assert.equal(JSON.stringify(view).includes("40000"), false);
  const noPrice = calculateQuote([{
    serviceId: "x", name: "Novo", quantity: 1, unitPriceCents: null,
  }]);
  assert.equal(noPrice.ok, false);
  assert.match(noPrice.errors[0], /Preço não configurado/);
});

test("T15–T17 calendário/assinatura: todos assinam para ativar", () => {
  assert.equal(signatureActivatesContract(["assinado", "pendente"]), false);
  assert.equal(signatureActivatesContract(["assinado", "assinado"]), true);
  assert.equal(signatureActivatesContract([]), false);
});

test("T18–T22 Cakto: idempotência, CPF exato, anti-regressão, estorno", () => {
  assert.equal(caktoIdempotencyKey("purchase_approved", "abc"),
    "cakto:purchase_approved:abc");
  assert.equal(mapCaktoState("purchase_approved", "paid"), "confirmado");
  assert.equal(mapCaktoState("refund", "refunded"), "reembolsado");
  assert.equal(caktoStateTransition("reembolsado", "confirmado").apply, false);
  assert.equal(caktoStateTransition("confirmado", "reembolsado").apply, true);
  assert.equal(caktoStateTransition("confirmado", "confirmado").apply, false);
  const exact = identifyCaktoClient({
    document: "529.982.247-25",
    matches: [{ id: "c1", document: "52998224725" }],
  });
  assert.equal(exact.action, "vincular");
  const similarName = identifyCaktoClient({
    document: "111.444.777-35",
    matches: [{ id: "c1", document: "52998224725" }],
  });
  assert.equal(similarName.action, "fila_nao_identificado");
  const noDoc = identifyCaktoClient({ document: null, matches: [] });
  assert.equal(noDoc.action, "conciliacao_manual");
});

test("T23/T24 Infinity: origem manual, duplicidade, conferência", () => {
  const warning = infinityDuplicateWarning(
    { clientId: "c1", grossCents: 10000, receivedOn: "2026-12-24", transactionId: "t1" },
    [{ clientId: "c1", grossCents: 10000, receivedOn: "2026-12-24", transactionId: "t1", state: "confirmado" }],
  );
  assert.match(warning, /duplicidade/);
  assert.equal(infinityCanRelease({
    state: "confirmado", hasReceipt: false,
    registeredBy: "a", checkedBy: "b",
  }).allowed, false);
  assert.equal(infinityCanRelease({
    state: "confirmado", hasReceipt: true,
    registeredBy: "a", checkedBy: "a",
  }).allowed, false);
  assert.equal(infinityCanRelease({
    state: "confirmado", hasReceipt: true,
    registeredBy: "a", checkedBy: "b",
  }).allowed, true);
});

test("T25–T28 monitor: N falhas, um incidente, recuperação, SSRF", () => {
  const base = {
    failureThreshold: 3, successThreshold: 2,
    hasOpenIncident: false, inMaintenance: false,
    consecutiveSuccesses: 0,
  };
  assert.equal(monitorTransition({
    ...base, consecutiveFailures: 1,
  }).action, "nenhuma");
  assert.equal(monitorTransition({
    ...base, consecutiveFailures: 3,
  }).action, "abrir_incidente");
  assert.equal(monitorTransition({
    ...base, consecutiveFailures: 0, consecutiveSuccesses: 2,
    hasOpenIncident: true,
  }).action, "recuperar_incidente");
  assert.equal(expiryAlert("2026-12-30T00:00:00Z", NOW, 15), true);
  assert.equal(validateMonitorUrl("http://127.0.0.1/admin").ok, false);
  assert.equal(validateMonitorUrl("http://169.254.169.254/latest").ok, false);
  assert.equal(validateMonitorUrl("https://empresa.com.br").ok, true);
  assert.equal(isPrivateIp("10.0.0.5"), true);
});

test("T29/T30 Google: sem dado ≠ zero ≠ sem permissão", () => {
  assert.equal(metricPresence(null, true), "sem_dado");
  assert.equal(metricPresence(0, true), "zero");
  assert.equal(metricPresence(10, false), "sem_permissao");
  assert.equal(metricPresence(10, true), "valor");
});

test("T31–T33 automação: simulação sem efeito, ciclo, externa sem autorização", () => {
  const event = {
    id: "e1", type: "solicitacao.criada", origin: "app",
    entityType: "change_request", entityId: "r1", clientId: "c1",
    correlationId: "corr", payload: {}, createdAt: NOW.toISOString(),
  };
  const rule = {
    id: "rule1", version: 1, state: "ativa",
    triggerEvent: "solicitacao.criada", conditions: null,
    actions: [{ type: "notificar" }], externalAuthorized: false,
  };
  const plan = planRuleExecution({
    rule, event, context: {}, depth: 0, globalStop: false,
  });
  assert.equal(plan.decision, "executar");
  assert.equal(plan.actions[0].dedupeKey,
    "regra:rule1:v1:evento:e1:acao:0");
  assert.equal(planRuleExecution({
    rule, event, context: {}, depth: 9, globalStop: false,
  }).decision, "bloquear");
  assert.equal(planRuleExecution({
    rule: { ...rule, actions: [{ type: "preparar_mensagem" }] },
    event, context: {}, depth: 0, globalStop: false,
  }).decision, "bloquear");
  assert.equal(planRuleExecution({
    rule: { ...rule, actions: [{ type: "aprovar_orcamento" }] },
    event, context: {}, depth: 0, globalStop: false,
  }).decision, "bloquear");
  assert.equal(planRuleExecution({
    rule, event, context: {}, depth: 0, globalStop: true,
  }).decision, "bloquear");
  assert.equal(evaluateConditions({
    combinator: "OU",
    conditions: [
      { field: "tipo", operator: "igual", value: "urgencia" },
      {
        combinator: "E",
        conditions: [
          { field: "valor", operator: "maior", value: 100 },
          { field: "cliente", operator: "existe" },
        ],
      },
    ],
  }, { tipo: "alteracao", valor: 200, cliente: "c1" }), true);
  assert.equal(jobBackoffSeconds(1), 30);
  assert.ok(jobBackoffSeconds(5) > jobBackoffSeconds(2));
});

test("correções: menu ativo único, radar faixa≠confiança, auditoria amigável", () => {
  assert.equal(activeNavHref("/diagnosticos/novo", NAV_ITEMS),
    "/diagnosticos/novo");
  assert.equal(activeNavHref("/diagnosticos", NAV_ITEMS), "/diagnosticos");
  assert.equal(activeNavHref("/solicitacoes", NAV_ITEMS), "/solicitacoes");
  assert.equal(radarBandLabel("alta"), "Prioridade alta");
  const classified = classifyLead({
    company_name: "Teste", phone: "12999999999", email: null,
    website: null, instagram_url: null, city: "Jacareí",
    niche: "clínica", source: "google_maps",
    last_activity_at: NOW.toISOString(), created_at: NOW.toISOString(),
    last_contact_at: null, status: "frio",
  }, DEFAULT_RADAR_RULES, NOW);
  assert.notEqual(classified.bandLabel, classified.confidenceLabel);
  const detail = formatActivityDetail({
    entity: "change_requests", motivo: "cliente pediu", keys: ["contato_instagram"],
  });
  assert.match(detail, /Solicitação/);
  assert.doesNotMatch(detail, /change_requests|contato_instagram/);
});

test("migrations 039/040 aditivas, sem preço inventado, regras desativadas", () => {
  const m039 = readFileSync(new URL(
    "../supabase/migrations/202612240039_expansao_solicitacoes_escopo_orcamentos_financeiro.sql",
    import.meta.url), "utf8");
  const m040 = readFileSync(new URL(
    "../supabase/migrations/202612240040_expansao_calendar_assinatura_monitor_google_automacoes.sql",
    import.meta.url), "utf8");
  for (const sql of [m039, m040]) {
    assert.match(sql, /^--/);
    assert.match(sql, /\bbegin;/);
    assert.match(sql, /\bcommit;/);
    assert.doesNotMatch(sql, /drop table|delete from|truncate/i);
  }
  assert.match(m039, /client_document_duplicates/);
  assert.match(m039, /Aguardando configuração/);
  assert.doesNotMatch(m039, /insert into public\.service_catalog/i);
  assert.match(m040, /'pausada'/);
  assert.match(m040, /external_connection_secrets/);
  assert.match(m040, /monitor_incidents_one_open_idx/);
});
