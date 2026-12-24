import assert from "node:assert/strict";
import test from "node:test";
import {
  chamadoCriticoCandidate, contratoVencendoCandidate, countAvailableUnits,
  dayKey, dedupeKey, estoqueBaixoCandidate, isPrivateIp, isUniqueViolation,
  leadSemContatoCandidate, monthKey, nextConsecutiveFailures,
  normalizeRuleConfig, oportunidadeGrowthCandidate, parseManualMetrics,
  projetoAtrasadoCandidate, propostaAprovadaCandidate,
  propostaPendenteCandidate, simulationDedupeKey, siteCheckDue,
  siteIndisponivelCandidate, slugify, tarefaAtrasadaCandidate,
  taskSourceKey, validateMonitorUrl, validateRuleConfig,
} from "../src/lib/domain/automations.ts";

// 2026-12-24 12:00 em São Paulo (UTC-3).
const NOW = new Date("2026-12-24T15:00:00.000Z");

test("janelas usam o dia civil de São Paulo", () => {
  assert.equal(dayKey(NOW), "2026-12-24");
  // 02:00Z ainda é dia 23 em São Paulo.
  assert.equal(dayKey(new Date("2026-12-24T02:00:00.000Z")), "2026-12-23");
  assert.equal(monthKey(NOW), "2026-12");
});

test("config: padrão, válida e inválida rejeitada", () => {
  assert.deepEqual(validateRuleConfig("lead_sem_contato", {}),
    { ok: true, config: { dias_sem_contato: 3 } });
  assert.deepEqual(validateRuleConfig("site_indisponivel", { falhas_para_incidente: 5 }),
    { ok: true, config: { falhas_para_incidente: 5 } });
  assert.equal(validateRuleConfig("lead_sem_contato", { dias_sem_contato: 0 }).ok, false);
  assert.equal(validateRuleConfig("lead_sem_contato", { dias_sem_contato: 2.5 }).ok, false);
  assert.equal(validateRuleConfig("lead_sem_contato", { dias_sem_contato: "3" }).ok, false);
  assert.equal(validateRuleConfig("lead_sem_contato", { outro: 3 }).ok, false);
  assert.equal(validateRuleConfig("proposta_aprovada", { dias: 3 }).ok, false);
  assert.equal(validateRuleConfig("estoque_baixo", "x").ok, false);
  // Config gravada inválida cai para o padrão sem quebrar o motor.
  assert.deepEqual(normalizeRuleConfig("contrato_vencendo", { dias_antes: -1 }),
    { dias_antes: 30 });
});

test("A lead sem contato: janela determinística e status", () => {
  const config = { dias_sem_contato: 3 };
  const lead = {
    id: "l1", status: "quente",
    last_contact_at: "2026-12-20T15:00:00.000Z",
    created_at: "2026-12-01T15:00:00.000Z",
  };
  const candidate = leadSemContatoCandidate(lead, config, NOW);
  assert.equal(candidate.daysWithoutContact, 4);
  assert.equal(candidate.window, "2026-12-23"); // contato + 3 dias
  assert.equal(candidate.dedupeKey, "auto:lead_sem_contato:l1:2026-12-23");
  assert.equal(taskSourceKey("A", "l1", candidate.window), "auto:A:l1:2026-12-23");
  // Rodar de novo no dia seguinte, sem novo contato: mesma janela/chave.
  const tomorrow = leadSemContatoCandidate(
    lead, config, new Date("2026-12-25T15:00:00.000Z"));
  assert.equal(tomorrow.dedupeKey, candidate.dedupeKey);
  // Contato recente, status fechado e lead novo não disparam.
  assert.equal(leadSemContatoCandidate(
    { ...lead, last_contact_at: "2026-12-23T15:00:00.000Z" }, config, NOW), null);
  assert.equal(leadSemContatoCandidate(
    { ...lead, status: "fechado" }, config, NOW), null);
  assert.equal(leadSemContatoCandidate(
    { ...lead, last_contact_at: null, created_at: "2026-12-23T15:00:00.000Z" },
    config, NOW), null);
  // Nunca contatado usa a criação como referência.
  const never = leadSemContatoCandidate(
    { ...lead, last_contact_at: null }, config, NOW);
  assert.equal(never.window, "2026-12-04");
});

test("B/C propostas: pendente por atualização, aprovada sem contrato", () => {
  const pending = propostaPendenteCandidate(
    { id: "p1", status: "enviada", updated_at: "2026-12-20T15:00:00.000Z" },
    { dias_sem_atualizacao: 3 }, NOW);
  assert.equal(pending.dedupeKey, "auto:proposta_pendente:p1:2026-12-20");
  assert.equal(taskSourceKey("B", "p1", pending.window), "auto:B:p1:2026-12-20");
  assert.equal(propostaPendenteCandidate(
    { id: "p1", status: "enviada", updated_at: "2026-12-23T15:00:00.000Z" },
    { dias_sem_atualizacao: 3 }, NOW), null);
  assert.equal(propostaPendenteCandidate(
    { id: "p1", status: "rascunho", updated_at: "2026-12-01T15:00:00.000Z" },
    { dias_sem_atualizacao: 3 }, NOW), null);

  const approved = propostaAprovadaCandidate(
    { id: "p2", status: "aprovada", converted_contract_id: null });
  assert.equal(approved.dedupeKey, "auto:proposta_aprovada:p2:sem-contrato");
  assert.equal(taskSourceKey("C", "p2"), "auto:C:p2");
  assert.equal(propostaAprovadaCandidate(
    { id: "p2", status: "aprovada", converted_contract_id: "c1" }), null);
});

test("D contrato vencendo: janela, alerta do contrato e vencido", () => {
  const config = { dias_antes: 30 };
  const soon = contratoVencendoCandidate(
    { id: "c1", status: "fechado", ends_on: "2027-01-10", renewal_alert_days: 30 },
    config, NOW);
  assert.equal(soon.daysUntilEnd, 17);
  assert.equal(soon.dedupeKey, "auto:contrato_vencendo:c1:2027-01-10");
  assert.equal(taskSourceKey("D", "c1", "2027-01-10"), "auto:D:c1:2027-01-10");
  // Fora da janela não dispara; alerta menor do contrato é respeitado.
  assert.equal(contratoVencendoCandidate(
    { id: "c1", status: "fechado", ends_on: "2027-03-01", renewal_alert_days: 30 },
    config, NOW), null);
  assert.equal(contratoVencendoCandidate(
    { id: "c1", status: "fechado", ends_on: "2027-01-10", renewal_alert_days: 7 },
    config, NOW), null);
  // Vencido e ainda fechado precisa de renovação (uma vez, pela data).
  const overdue = contratoVencendoCandidate(
    { id: "c2", status: "gerado", ends_on: "2026-12-01", renewal_alert_days: 30 },
    config, NOW);
  assert.equal(overdue.daysUntilEnd, -23);
  assert.equal(contratoVencendoCandidate(
    { id: "c3", status: "cancelado", ends_on: "2026-12-25", renewal_alert_days: 30 },
    config, NOW), null);
  assert.equal(contratoVencendoCandidate(
    { id: "c3", status: "fechado", ends_on: null, renewal_alert_days: 30 },
    config, NOW), null);
});

test("E/F atrasados e chamado crítico: dedupe por dia/status", () => {
  const project = projetoAtrasadoCandidate(
    { id: "pr1", status: "em_producao", due_on: "2026-12-20" }, NOW);
  assert.equal(project.daysLate, 4);
  assert.equal(project.dedupeKey, "auto:projeto_atrasado:project:pr1:2026-12-24");
  assert.equal(projetoAtrasadoCandidate(
    { id: "pr1", status: "entregue", due_on: "2026-12-20" }, NOW), null);
  assert.equal(projetoAtrasadoCandidate(
    { id: "pr1", status: "em_producao", due_on: "2026-12-24" }, NOW), null);

  const task = tarefaAtrasadaCandidate(
    { id: "t1", status: "pendente", due_at: "2026-12-24T14:00:00.000Z" }, NOW);
  assert.equal(task.dedupeKey, "auto:projeto_atrasado:task:t1:2026-12-24");
  assert.equal(tarefaAtrasadaCandidate(
    { id: "t1", status: "concluida", due_at: "2026-12-20T14:00:00.000Z" }, NOW), null);

  const ticket = chamadoCriticoCandidate(
    { id: "ch1", priority: "critica", status: "aberto" });
  assert.equal(ticket.dedupeKey, "auto:chamado_critico:ch1:aberto");
  assert.equal(chamadoCriticoCandidate(
    { id: "ch1", priority: "critica", status: "resolvido" }), null);
  assert.equal(chamadoCriticoCandidate(
    { id: "ch1", priority: "alta", status: "aberto" }), null);
});

test("G oportunidade Growth: sem contato e sem oportunidade aberta", () => {
  const config = { dias_sem_contato: 60 };
  const client = {
    id: "cl1", status: "active", last_contact_at: "2026-09-01T15:00:00.000Z",
  };
  const candidate = oportunidadeGrowthCandidate(client, false, config, NOW);
  assert.equal(candidate.window, "2026-12");
  assert.equal(candidate.dedupeKey, "auto:oportunidade_growth:cl1:2026-12");
  // Já existe oportunidade aberta: não duplica revisão.
  assert.equal(oportunidadeGrowthCandidate(client, true, config, NOW), null);
  // Contato recente não dispara; nunca contatado dispara.
  assert.equal(oportunidadeGrowthCandidate(
    { ...client, last_contact_at: "2026-12-20T15:00:00.000Z" }, false, config, NOW), null);
  const never = oportunidadeGrowthCandidate(
    { ...client, last_contact_at: null }, false, config, NOW);
  assert.equal(never.daysWithoutContact, null);
  assert.equal(oportunidadeGrowthCandidate(
    { ...client, status: "inactive" }, false, config, NOW), null);
});

test("H estoque baixo: cálculo por unidades em estoque", () => {
  const counts = countAvailableUnits([
    { product_id: "p1", status: "em_estoque" },
    { product_id: "p1", status: "em_estoque" },
    { product_id: "p1", status: "vendido" },
    { product_id: "p2", status: "reservado" },
  ]);
  assert.equal(counts.get("p1"), 2);
  assert.equal(counts.get("p2") ?? 0, 0);

  const low = estoqueBaixoCandidate(
    { id: "p1", min_stock: 5, status: "active" }, counts.get("p1"), NOW);
  assert.equal(low.available, 2);
  assert.equal(low.missing, 3);
  assert.equal(low.dedupeKey, "auto:estoque_baixo:p1:2:2026-12-24");
  assert.equal(estoqueBaixoCandidate(
    { id: "p1", min_stock: 5, status: "active" }, 5, NOW), null);
  assert.equal(estoqueBaixoCandidate(
    { id: "p1", min_stock: 0, status: "active" }, 0, NOW), null);
});

test("I site indisponível: falhas para incidente e intervalo", () => {
  const config = { falhas_para_incidente: 3 };
  const site = {
    id: "s1", active: true, consecutive_failures: 3,
    last_checked_at: "2026-12-24T10:00:00.000Z",
  };
  const candidate = siteIndisponivelCandidate(site, config);
  assert.equal(candidate.dedupeKey, "auto:site_indisponivel:s1:2026-12-24");
  assert.equal(taskSourceKey("I", "s1", candidate.window), "auto:I:s1:2026-12-24");
  assert.equal(siteIndisponivelCandidate(
    { ...site, consecutive_failures: 2 }, config), null);
  assert.equal(siteIndisponivelCandidate({ ...site, active: false }, config), null);

  assert.equal(nextConsecutiveFailures(2, false), 3);
  assert.equal(nextConsecutiveFailures(2, true), 0);
  assert.equal(siteCheckDue(
    { active: true, check_interval_minutes: 60, last_checked_at: null }, NOW), true);
  assert.equal(siteCheckDue(
    { active: true, check_interval_minutes: 60, last_checked_at: "2026-12-24T14:30:00.000Z" },
    NOW), false);
  assert.equal(siteCheckDue(
    { active: true, check_interval_minutes: 60, last_checked_at: "2026-12-24T13:59:00.000Z" },
    NOW), true);
  assert.equal(siteCheckDue(
    { active: false, check_interval_minutes: 60, last_checked_at: null }, NOW), false);
});

test("idempotência: retry usa a mesma chave; simulação não bloqueia o real", () => {
  // A chave real é função só de regra+entidade+janela: qualquer retry
  // na mesma janela colide na unicidade e não repete a ação.
  const real = dedupeKey("estoque_baixo", "p1", "2:2026-12-24");
  assert.equal(real, dedupeKey("estoque_baixo", "p1", "2:2026-12-24"));
  assert.equal(isUniqueViolation({ code: "23505" }), true);
  assert.equal(isUniqueViolation({ code: "42501" }), false);
  assert.equal(isUniqueViolation(null), false);
  // Simulação tem prefixo e carimbo próprios: nunca ocupa a chave real,
  // e simular duas vezes gera registros distintos.
  const sim1 = simulationDedupeKey("estoque_baixo", "p1", "2:2026-12-24", "t1");
  const sim2 = simulationDedupeKey("estoque_baixo", "p1", "2:2026-12-24", "t2");
  assert.notEqual(sim1, real);
  assert.notEqual(sim1, sim2);
  assert.ok(sim1.startsWith("sim:"));
});

test("SSRF: bloqueia localhost, IP privado, metadata e esquemas", () => {
  for (const url of [
    "http://localhost/admin",
    "http://app.localhost/",
    "https://servidor.local/",
    "http://metadata.google.internal/computeMetadata/v1/",
    "http://169.254.169.254/latest/meta-data/",
    "http://127.0.0.1:8080/",
    "http://10.0.0.5/",
    "http://172.16.0.1/",
    "http://192.168.1.1/",
    "http://[::1]/",
    "http://[fe80::1]/",
    "http://[fd00::1]/",
    "ftp://exemplo.com.br/",
    "file:///etc/passwd",
    "https://usuario:senha@exemplo.com.br/",
    "não é url",
  ]) {
    assert.equal(validateMonitorUrl(url).ok, false, url);
  }
  assert.equal(validateMonitorUrl("https://exemplo.com.br/pagina").ok, true);
  assert.equal(validateMonitorUrl("http://8.8.8.8/").ok, true);

  assert.equal(isPrivateIp("203.0.113.10"), true); // TEST-NET-3
  assert.equal(isPrivateIp("::ffff:127.0.0.1"), true);
  assert.equal(isPrivateIp("::ffff:8.8.8.8"), false);
  assert.equal(isPrivateIp("lixo"), true); // não reconhecível: bloqueia
});

test("marketing/conhecimento: slug e métricas manuais", () => {
  assert.equal(slugify("Procedimento de Onboarding — ção!"),
    "procedimento-de-onboarding-cao");
  assert.equal(slugify("   "), "artigo");

  const parsed = parseManualMetrics("cliques=1.234\ncusto=56,78\nnota=manual\n");
  assert.deepEqual(parsed, {
    ok: true, metrics: { cliques: 1234, custo: 56.78, nota: "manual" },
  });
  assert.equal(parseManualMetrics("cliques 120").ok, false);
  assert.equal(parseManualMetrics("=120").ok, false);
  assert.deepEqual(parseManualMetrics(""), { ok: true, metrics: {} });
});
