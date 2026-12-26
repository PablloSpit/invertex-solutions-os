import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  addAgendaDays, agendaBuckets, canTransitionProposal, clientHealth,
  findClientDuplicates,
  groupTasksByDay, isSlaBreached, isTaskOverdue, mergeTimeline,
  onboardingProgress, proposalEffectiveStatus, proposalTotals,
  renewalAlert, slaDueAt, splitInstallmentsCents, summarizeBilling,
  validateProposal,
} from "../src/lib/domain/operations.ts";
import { canModule } from "../src/lib/domain/permissions.ts";
import { NAV_ITEMS } from "../src/lib/navigation.ts";

const migration = readFileSync(
  new URL("../supabase/migrations/202612240034_fluxo_operacional.sql",
    import.meta.url), "utf8");

test("lead -> cliente: duplicidade forte/fraca com motivo, sem mesclar sozinho", () => {
  const existing = [
    { id: "1", companyName: "Padaria Sol", document: "12.345.678/0001-90",
      email: "a@sol.com", phone: "(12) 98888-0000", city: "Jacareí" },
    { id: "2", companyName: "Outra Loja", email: "b@loja.com",
      phone: "12977770000", city: "Jacareí" },
  ];
  const strong = findClientDuplicates(
    { companyName: "Padaria Sol LTDA", email: "A@sol.com",
      phone: "5512988880000", city: "Jacareí" }, existing);
  assert.equal(strong.length, 1);
  assert.equal(strong[0].strength, "forte");
  assert.ok(strong[0].reasons.includes("mesmo e-mail"));
  const weak = findClientDuplicates(
    { companyName: "Outra Loja", city: "Jacarei" }, existing);
  assert.equal(weak[0].strength, "fraca");
  assert.deepEqual(findClientDuplicates(
    { companyName: "Nova", email: "n@n.com", city: "Taubaté" }, existing), []);
  // RPC exige confirmação e reaproveita cliente do lead (idempotente).
  assert.match(migration, /convert_lead_to_client/);
  assert.match(migration, /Possível cliente duplicado/);
  assert.match(migration, /where lead_id = p_lead_id/);
});

test("proposta: totais em centavos, desconto autorizado e transições", () => {
  const items = [
    { name: "Site", quantity: 1, unitAmountCents: 150000, discountCents: 10000 },
    { name: "NFC", quantity: 2, unitAmountCents: 19990 },
  ];
  assert.deepEqual(proposalTotals(items, 5000), {
    subtotalCents: 189980, discountCents: 15000, totalCents: 174980,
  });
  assert.equal(validateProposal({
    clientId: "c1", items, discountCents: 5000,
  }), "Desconto precisa de quem autorizou.");
  assert.equal(validateProposal({
    clientId: "c1", items, discountCents: 5000,
    discountAuthorizedBy: "socio",
  }), null);
  assert.equal(validateProposal({ items }), "Selecione o cliente ou o lead da proposta.");
  assert.equal(canTransitionProposal("rascunho", "enviada"), true);
  assert.equal(canTransitionProposal("aprovada", "enviada"), false);
  assert.equal(proposalEffectiveStatus("enviada", "2026-12-20", "2026-12-24"),
    "expirada");
  assert.equal(proposalEffectiveStatus("aprovada", "2026-12-20", "2026-12-24"),
    "aprovada");
});

test("proposta -> contrato preservando valores e idempotente na migration", () => {
  assert.match(migration, /convert_proposal_to_contract/);
  assert.match(migration, /Só proposta aprovada vira contrato/);
  assert.match(migration, /where proposal_id = p_proposal_id/);
  assert.match(migration, /v_proposal\.total_amount/);
  assert.match(migration, /contracts_proposal_idx/);
});

test("onboarding -> projeto: progresso e itens obrigatórios", () => {
  assert.deepEqual(onboardingProgress([
    { status: "concluido", required: true },
    { status: "pendente", required: true },
    { status: "pendente", required: false },
  ]), { done: 1, total: 3, percent: 33, canComplete: false });
  assert.equal(onboardingProgress([
    { status: "concluido", required: true },
    { status: "nao_aplicavel", required: true },
  ]).canComplete, true);
  assert.match(migration, /complete_onboarding/);
  assert.match(migration, /onboarding-item:/);
  assert.match(migration, /Nunca pedir senha/);
});

test("faturamento sem duplicar: parcelas somam o total cobrado", () => {
  for (const [total, n] of [[100000, 3], [99999, 12], [1, 12], [50000, 1]]) {
    const parts = splitInstallmentsCents(total, n);
    assert.equal(parts.length, Math.min(12, n));
    assert.equal(parts.reduce((a, b) => a + b, 0), total);
  }
  assert.match(migration, /generate_contract_billing/);
  assert.match(migration, /on conflict \(idempotency_key\) do nothing/);
  assert.match(migration, /Parcelas devem ser de 1 a 12/);
  const summary = summarizeBilling({
    contracts: [
      { totalAmount: 1000, status: "fechado" },
      { totalAmount: 500, status: "rascunho" },
      { totalAmount: 200, status: "cancelado" },
    ],
    payments: [
      { amount: 400, status: "pago", dueDate: "2026-12-01", paidAt: "2026-12-02" },
      { amount: 300, status: "previsto", dueDate: "2027-01-10", paidAt: null },
      { amount: 300, status: "previsto", dueDate: "2026-12-10", paidAt: null },
    ],
    todayIso: "2026-12-24",
  });
  assert.deepEqual(summary, {
    billedCents: 100000, receivedCents: 40000, forecastCents: 30000,
    overdueCents: 30000, openCents: 60000,
  });
});

test("saúde do cliente sempre com motivo objetivo", () => {
  const risk = clientHealth({
    overduePayments: 1, openCriticalTickets: 0, openTickets: 0,
    lastContactAt: "2026-12-20", nextRenewalAt: null,
    pendingOnboardingItems: 0, overdueTasks: 0, todayIso: "2026-12-24",
  });
  assert.equal(risk.level, "risco");
  assert.ok(risk.reasons[0].includes("vencido"));
  const good = clientHealth({
    overduePayments: 0, openCriticalTickets: 0, openTickets: 0,
    lastContactAt: "2026-12-23", nextRenewalAt: "2027-06-01",
    pendingOnboardingItems: 0, overdueTasks: 0, todayIso: "2026-12-24",
  });
  assert.equal(good.level, "boa");
  const attention = clientHealth({
    overduePayments: 0, openCriticalTickets: 0, openTickets: 1,
    lastContactAt: null, nextRenewalAt: "2027-01-10",
    pendingOnboardingItems: 2, overdueTasks: 1, todayIso: "2026-12-24",
  });
  assert.equal(attention.level, "atencao");
  assert.ok(attention.reasons.length >= 3);
});

test("tarefas, SLA, renovação e linha do tempo", () => {
  assert.equal(isTaskOverdue("pendente", "2026-12-20T10:00:00Z",
    "2026-12-24T10:00:00Z"), true);
  assert.equal(isTaskOverdue("concluida", "2026-12-20T10:00:00Z",
    "2026-12-24T10:00:00Z"), false);
  assert.equal(slaDueAt("2026-12-24T00:00:00Z", "critica"),
    "2026-12-24T04:00:00.000Z");
  assert.equal(isSlaBreached({
    status: "aberto", slaDueAt: "2026-12-24T04:00:00Z",
    resolvedAt: null, nowIso: "2026-12-24T05:00:00Z",
  }), true);
  assert.equal(renewalAlert("2027-01-10", 30, "2026-12-24").level, "proximo");
  assert.equal(renewalAlert("2026-12-01", 30, "2026-12-24").level, "vencido");
  const grouped = groupTasksByDay([
    { dueAt: "2026-12-24T15:00:00Z" }, { dueAt: null },
    { dueAt: "2026-12-24T02:00:00Z" },
  ]);
  assert.equal(grouped[grouped.length - 1].day, "sem-prazo");
  const timeline = mergeTimeline([
    { id: "a", at: "2026-12-20", kind: "x", title: "A" },
    { id: "a", at: "2026-12-21", kind: "x", title: "A duplicado" },
    { id: "b", at: "2026-12-22", kind: "x", title: "B" },
  ]);
  assert.deepEqual(timeline.map((e) => e.id), ["b", "a"]);
});

test("agenda separa vencidas, hoje, próximos dias e concluídas de hoje", () => {
  const now = "2026-12-26T15:00:00-03:00";
  const tasks = [
    { id: "vencida", status: "pendente", priority: "normal",
      dueAt: "2026-12-25T12:00:00-03:00" },
    { id: "hoje-cedo", status: "pendente", priority: "baixa",
      dueAt: "2026-12-26T08:00:00-03:00" },
    { id: "hoje", status: "em_andamento", priority: "critica",
      dueAt: "2026-12-26T18:00:00-03:00" },
    { id: "amanha", status: "pendente", priority: "alta",
      dueAt: "2026-12-27T09:00:00-03:00" },
    { id: "sete-dias", status: "aguardando", priority: "normal",
      dueAt: "2027-01-02T09:00:00-03:00" },
    { id: "depois", status: "pendente", priority: "normal",
      dueAt: "2027-01-03T09:00:00-03:00" },
    { id: "sem-prazo", status: "pendente", priority: "alta", dueAt: null },
    { id: "feita-hoje", status: "concluida", priority: "normal",
      dueAt: "2026-12-26T10:00:00-03:00",
      completedAt: "2026-12-26T11:00:00-03:00" },
    { id: "cancelada", status: "cancelada", priority: "normal",
      dueAt: "2026-12-26T10:00:00-03:00" },
  ];
  const agenda = agendaBuckets(tasks, now);
  assert.equal(agenda.todayKey, "2026-12-26");
  assert.deepEqual(agenda.overdue.map((t) => t.id), ["vencida"]);
  assert.deepEqual(agenda.today.map((t) => t.id), ["hoje-cedo", "hoje"]);
  assert.deepEqual(agenda.nextSevenDays.map((t) => t.id),
    ["amanha", "sete-dias"]);
  assert.deepEqual(agenda.later.map((t) => t.id), ["depois"]);
  assert.deepEqual(agenda.noDue.map((t) => t.id), ["sem-prazo"]);
  assert.deepEqual(agenda.completedToday.map((t) => t.id), ["feita-hoje"]);
  assert.equal(agenda.days.length, 7);
  assert.equal(agenda.days[0].day, "2026-12-26");
  assert.equal(agenda.days[6].day, "2027-01-01");
  assert.deepEqual(agenda.days[1].tasks.map((t) => t.id), ["amanha"]);
  assert.equal(addAgendaDays("2026-12-31", 1), "2027-01-01");
});

test("permissão negada nos módulos novos e sócios com acesso total", () => {
  assert.equal(canModule("estoque", "propostas", "view"), false);
  assert.equal(canModule("financeiro", "atendimento", "view"), false);
  assert.equal(canModule("comercial", "propostas", "create"), true);
  assert.equal(canModule("atendimento", "atendimento", "create"), true);
  assert.equal(canModule("somente_leitura", "tarefas", "create"), false);
  for (const mod of ["propostas", "tarefas", "atendimento"]) {
    assert.equal(canModule("admin_master", mod, "admin"), true);
  }
  // RLS da migration usa a mesma matriz granular.
  for (const table of ["proposals", "tasks", "support_tickets",
    "onboardings", "deliverables", "opportunities", "client_contacts"]) {
    assert.ok(migration.includes(`('${table}',`), table);
  }
  assert.match(migration, /has_permission/);
});

test("migration 034 aditiva, transacional e sem apagar dados", () => {
  assert.match(migration, /^-- Fase 2/m);
  assert.match(migration, /\nbegin;/);
  assert.match(migration, /\ncommit;/);
  assert.doesNotMatch(migration, /drop table/i);
  assert.doesNotMatch(migration, /delete from/i);
  assert.doesNotMatch(migration, /truncate/i);
  assert.match(migration, /BACKUP OBRIGATÓRIO/);
  assert.match(migration, /pendente_configuracao/);
  for (const table of ["client_contacts", "proposals", "proposal_items",
    "contract_templates", "onboarding_templates", "onboardings",
    "onboarding_items", "tasks", "task_comments", "task_attachments",
    "deliverables", "approval_decisions", "support_tickets",
    "support_messages", "opportunities"]) {
    assert.ok(migration.includes(`create table if not exists public.${table}`),
      table);
  }
});

test("menu da Fase 2 sem página vazia e sem esconder função", () => {
  const hrefs = NAV_ITEMS.map((item) => item.href);
  for (const href of ["/clientes", "/propostas", "/contratos",
    "/onboarding", "/tarefas", "/aprovacoes", "/atendimento",
    "/dashboard", "/buscar", "/leads", "/projetos", "/financeiro",
    "/comercio-fideliza"]) {
    assert.ok(hrefs.includes(href), href);
  }
  assert.equal(new Set(hrefs).size, hrefs.length);
});
