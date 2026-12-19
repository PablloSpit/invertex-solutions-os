import assert from "node:assert/strict";
import test from "node:test";
import { approveBatch, claimLead, dedupeLeads, isReactivationEligible, leadActionPatch, leadEligibility, registerManualSend, registerResponse, renderTemplate } from "../src/lib/domain/leads.ts";
import { cancelTask, claimTask, createSearchTasks, facebookPostEligible, validateSearchRequest } from "../src/lib/domain/search.ts";
import { contractTotal, generateContractMarkdown } from "../src/lib/domain/contracts.ts";
import { generateProjectMarkdown, nextMarkdownVersion } from "../src/lib/domain/studio.ts";
import { commission, grossUp, profitSplit, projectMargin, roi, validateFinanceSettings } from "../src/lib/domain/finance.ts";
import { availableStock, stockBalance, transitionUnit, validateMovement } from "../src/lib/domain/inventory.ts";
import { can, guardLastAdminMaster, validateInvite } from "../src/lib/domain/roles.ts";
import { enqueueSyncJob, markSyncDone, retryDelaySeconds } from "../src/lib/domain/sync.ts";
import { summarizeDashboard } from "../src/lib/domain/dashboard.ts";

const NOW = "2026-12-16T12:00:00.000Z";
const lead = (over = {}) => ({
  id: "l1", companyName: "Empresa Fictícia", source: "google_maps", city: "Cidade Exemplo",
  phone: "5500000000000", lastActivityAt: "2026-12-15T12:00:00.000Z",
  status: "aguardando_aprovacao", batchId: "b1", attempts: 0, ...over,
});

test("elegibilidade: contato, atividade ≤7 dias e nunca abordar", () => {
  assert.equal(leadEligibility(lead(), NOW).ok, true);
  assert.equal(leadEligibility(lead({ phone: undefined }), NOW).ok, false);
  assert.equal(leadEligibility(lead({ source: "instagram", lastActivityAt: "2026-12-01T12:00:00.000Z" }), NOW).ok, false);
  // Google Maps sem data de atividade entra (decisão de Pabllo 19/12/2026).
  assert.equal(leadEligibility(lead({ lastActivityAt: null }), NOW).ok, true);
  assert.equal(leadEligibility(lead({ status: "nunca_abordar" }), NOW).ok, false);
  assert.equal(facebookPostEligible("2026-12-15T12:00:00.000Z", NOW, true), true);
  assert.equal(facebookPostEligible("2026-12-13T12:00:00.000Z", NOW, true), false);
  assert.equal(facebookPostEligible("2026-12-15T12:00:00.000Z", NOW, false), false);
});

test("dedupe por telefone/e-mail/instagram", () => {
  const out = dedupeLeads([lead(), lead({ id: "l2" }), lead({ id: "l3", phone: "5511111111111", companyName: "Outra Fictícia" })]);
  assert.equal(out.length, 2);
});

test("lote: aprovação bloqueada com fonte rodando; aprovado vira frio, inelegível descartado", () => {
  const batch = { id: "b1", status: "aguardando_aprovacao", sourcesRunning: ["instagram"], createdAt: NOW };
  assert.equal(approveBatch(batch, [lead()], "p1", NOW).ok, false);
  const done = approveBatch({ ...batch, sourcesRunning: [] },
    [lead(), lead({ id: "l2", phone: undefined, companyName: "Sem Contato Fictícia" })], "p1", NOW);
  assert.equal(done.ok, true);
  assert.equal(done.value.batch.status, "aprovado");
  assert.equal(done.value.leads[0].status, "frio");
  assert.equal(done.value.discarded.length, 1);
});

test("trava de assumir, envio manual com follow-up 2 dias, reativação 60 dias", () => {
  const claimed = claimLead(lead({ status: "frio" }), "pablo", NOW);
  assert.equal(claimed.ok, true);
  assert.equal(claimLead(claimed.value, "matheus", NOW).ok, false);
  const sent = registerManualSend(claimed.value, NOW);
  assert.equal(sent.value.nextContactAt, "2026-12-18T12:00:00.000Z");
  assert.equal(registerManualSend(lead(), NOW).ok, false); // aguardando aprovação
  const old = { ...sent.value, lastContactAt: "2026-10-01T12:00:00.000Z" };
  assert.equal(isReactivationEligible(old, NOW), true);
  assert.equal(isReactivationEligible(registerResponse(old, "nunca_abordar", NOW), NOW), false);
});

test("modelo: assinatura somente com nome de quem chama", () => {
  const text = renderTemplate("Olá, {{empresa}}! Posso ajudar?", { companyName: "Loja Fictícia", senderName: "Pablo" });
  assert.match(text, /Pablo$/);
  assert.doesNotMatch(text, /InVertex/);
});

test("busca: 1–30 por fonte, tarefas idempotentes, claim único, cancelar só na fila", () => {
  const req = { sources: ["google_maps", "instagram"], niche: "barbearia", country: "Brasil", city: "Cidade Exemplo", quantityPerSource: 30 };
  assert.equal(validateSearchRequest({ ...req, quantityPerSource: 31 }).ok, false);
  const tasks = createSearchTasks(req, "b1", NOW).value;
  assert.equal(tasks.length, 2);
  const claimed = claimTask(tasks[0], "muse", NOW);
  assert.equal(claimed.ok, true);
  assert.equal(claimTask(claimed.value, "muse", NOW).ok, false);
  assert.equal(cancelTask(tasks[1]).ok, true);
  assert.equal(cancelTask(claimed.value).ok, false);
});

test("contrato Markdown: total com domínio extra e termos vigentes", () => {
  const input = {
    companyName: "Empresa Fictícia", city: "Cidade Exemplo",
    services: [{ name: "Site institucional", amount: 1000 }], domainYears: 3,
    paymentMethod: "Pix", sellerName: "Pablo",
  };
  // Domínio 3 anos: Registro.br R$ 112 no total, 1º ano (R$ 40) incluso,
  // cliente paga a diferença de R$ 72.
  assert.equal(contractTotal(input), 1072);
  const md = generateContractMarkdown(input).value;
  assert.match(md, /Registro\.br R\$\s?112,00/);
  assert.match(md, /Adicional pago pelo cliente.*R\$\s?72,00/);
  assert.match(md, /Garantia de 15 dias/);
  assert.match(md, /2 alterações gratuitas/);
  assert.match(md, /\[preencher\]/);
});

test("Studio: somente Markdown, licença exigida, versões incrementam", () => {
  const brief = { projectName: "Projeto Fictício", clientName: "Cliente Fictício", niche: "exemplo", objective: "testar", pages: ["Início"], features: [] };
  assert.match(generateProjectMarkdown(brief).value, /Preview primeiro/);
  assert.equal(generateProjectMarkdown({ ...brief, referenceRepo: "exemplo/repo" }).ok, false);
  assert.equal(nextMarkdownVersion([{ version: 2, title: "t", content: "c", createdAt: NOW }], "t", "c2", NOW).version, 3);
});

test("financeiro: gross-up, comissão [DEFINIR], margem, ROI e divisão de lucro", () => {
  assert.equal(grossUp(100, 10).value, 111.11);
  assert.equal(commission(1000, null).ok, false);
  assert.equal(commission(1000, 10).value, 100);
  assert.deepEqual(projectMargin(1000, 400), { margin: 600, marginPercent: 60 });
  assert.equal(roi(150, 100), 50);
  // Formato antigo: só % gravado continua valendo como percentual.
  const split = profitSplit({
    netRevenue: 10000, costs: 2000, commissions: 500,
    settings: { profitSharePercent: { Pablo: 50, Matheus: 50 }, commissionPercent: null, cashReserveAmount: null, cashReservePercent: 10 },
  });
  assert.equal(split.ok, true);
  assert.equal(split.value.reserve, 750);
  assert.equal(split.value.reserveMode, "percent-legacy");
  assert.equal(split.value.shares.Pablo, 3375);
  assert.equal(profitSplit({ netRevenue: 1, costs: 0, commissions: 0, settings: { profitSharePercent: {}, commissionPercent: null, cashReserveAmount: null, cashReservePercent: null } }).ok, false);
});

test("reserva de caixa é valor em R$: 500 aceito, sem teto percentual", () => {
  // Caso do Pabllo: lucro 50/50, comissão 50, reserva 500, meta 1000.
  assert.deepEqual(validateFinanceSettings({
    profitSharePercent: { Pablo: 50, Matheus: 50 },
    commissionPercent: 50, cashReserveAmount: 500, monthlyGoal: 1000,
  }), {});
  const split = profitSplit({
    netRevenue: 10000, costs: 2000, commissions: 500,
    settings: { profitSharePercent: { Pablo: 50, Matheus: 50 }, commissionPercent: 50, cashReserveAmount: 500, cashReservePercent: 10 },
  });
  assert.equal(split.ok, true);
  assert.equal(split.value.reserveMode, "amount"); // R$ vence o % antigo
  assert.equal(split.value.reserve, 500);
  assert.equal(split.value.distributable, 7000);
  assert.equal(split.value.shares.Pablo, 3500);
  // Reserva maior que a base: separa até a base, distribuível não fica negativo.
  const capped = profitSplit({
    netRevenue: 300, costs: 0, commissions: 0,
    settings: { profitSharePercent: { Pablo: 50, Matheus: 50 }, commissionPercent: null, cashReserveAmount: 500 },
  });
  assert.equal(capped.value.reserve, 300);
  assert.equal(capped.value.distributable, 0);
  // Erros por campo, não genéricos.
  const errors = validateFinanceSettings({
    profitSharePercent: { Pablo: 40, Matheus: 50 },
    commissionPercent: 150, cashReserveAmount: -1, monthlyGoal: 0,
  });
  assert.match(errors.commission, /Comissão/);
  assert.match(errors.reserve, /R\$/);
  assert.match(errors.goal, /Meta mensal/);
  assert.match(errors.profitTotal, /somam 90%/);
  assert.equal(validateFinanceSettings({
    profitSharePercent: {}, commissionPercent: null, cashReserveAmount: null, monthlyGoal: null,
  }).reserve, undefined); // vazio = [DEFINIR], não erro
});

test("estoque NFC: saldo, reserva, venda sem estoque e sem baixa dupla", () => {
  const moves = [
    { id: "m1", productSku: "NFC-X", kind: "entrada", quantity: 10, createdAt: NOW },
    { id: "m2", productSku: "NFC-X", kind: "reserva", quantity: 3, createdAt: NOW },
  ];
  assert.equal(stockBalance(moves, "NFC-X"), 10);
  assert.equal(availableStock(moves, "NFC-X"), 7);
  assert.equal(validateMovement(moves, { id: "m3", productSku: "NFC-X", kind: "reserva", quantity: 8, createdAt: NOW }).ok, false);
  const unit = { id: "u1", productSku: "NFC-X", status: "vendida" };
  assert.equal(transitionUnit(unit, "vendida").ok, false);
  assert.equal(transitionUnit(unit, "instalada").ok, true);
});

test("papéis: permissões, convite só ADM Master, último master protegido", () => {
  assert.equal(can("admin_master", "users.manage"), true);
  assert.equal(can("comercial", "finance.write"), false);
  assert.equal(validateInvite("pessoa@exemplo.com", "comercial", "comercial").ok, false);
  assert.equal(validateInvite(" Pessoa@Exemplo.com ", "comercial", "admin_master").value.email, "pessoa@exemplo.com");
  const profiles = [{ id: "a", email: "a@exemplo.com", role: "admin_master", status: "active" }];
  assert.equal(guardLastAdminMaster(profiles, "a").ok, false);
});

test("sync: fila idempotente, backoff e conflito não conclui", () => {
  const first = enqueueSyncJob([], { eventType: "lead.message_sent", entityId: "l1", version: 1, payload: {} }, NOW);
  const again = enqueueSyncJob(first.queue, { eventType: "lead.message_sent", entityId: "l1", version: 1, payload: {} }, NOW);
  assert.equal(again.deduplicated, true);
  assert.equal(again.queue.length, 1);
  assert.equal(retryDelaySeconds(1), 5);
  assert.equal(retryDelaySeconds(20), 3600);
  assert.equal(markSyncDone({ ...first.job, status: "conflict" }).ok, false);
});

test("dashboard: resumo honesto sem dados e contagens com dados fictícios", () => {
  assert.equal(summarizeDashboard([], NOW).hasData, false);
  const summary = summarizeDashboard([lead(), lead({ id: "l2", status: "frio" })], NOW);
  assert.equal(summary.awaitingApproval, 1);
  assert.equal(summary.notCalled, 1);
});

test("mapLeadRow: snake_case do Supabase para o domínio, sem inventar", async () => {
  const { mapLeadRow } = await import("../src/lib/data/repositories.ts");
  const mapped = mapLeadRow({
    id: "uuid-1", company_name: "Empresa Real", niche: "barbearia", source: "instagram",
    state: "SP", city: "São Paulo", phone: "5511999999999", email: null, website: null,
    instagram_url: "https://instagram.com/empresa", last_activity_at: "2026-12-15T12:00:00.000Z",
    score: 80, status: "enviado", assigned_to: null, claimed_at: null, attempts: 1,
    last_contact_at: "2026-12-16T12:00:00.000Z", next_contact_at: "2026-12-18T12:00:00.000Z",
  });
  assert.equal(mapped.companyName, "Empresa Real");
  assert.equal(mapped.instagramUrl, "https://instagram.com/empresa");
  assert.equal(mapped.email, undefined);
  assert.equal(mapped.status, "enviado");
  const summary = summarizeDashboard([mapped, lead({ id: "l9", status: "frio", source: "instagram" })], NOW);
  assert.equal(summary.sent, 1);
  assert.equal(summary.cold, 1);
  assert.deepEqual(summary.bySource, [{ source: "instagram", total: 2 }]);
});

test("ações reais de lead: patch de envio/resposta/sem interesse/nunca abordar", () => {
  const frio = lead({ status: "frio", attempts: 0 });
  const sent = leadActionPatch(frio, "marcar_enviado", NOW);
  assert.equal(sent.ok, true);
  assert.equal(sent.value.status, "enviado");
  assert.equal(sent.value.attempts, 1);
  assert.equal(sent.value.lastContactAt, NOW);
  assert.equal(sent.value.nextContactAt, "2026-12-18T12:00:00.000Z");
  assert.equal(sent.value.eventType, "message_sent");
  assert.equal(leadActionPatch(lead(), "marcar_enviado", NOW).ok, false); // aguardando aprovação
  const replied = leadActionPatch({ ...frio, status: "enviado", attempts: 1 }, "respondeu", NOW);
  assert.equal(replied.value.status, "respondeu");
  const interested = leadActionPatch(frio, "interessado", NOW);
  assert.equal(interested.value.status, "interessado");
  const noInterest = leadActionPatch(frio, "sem_interesse", NOW);
  assert.equal(noInterest.value.status, "sem_interesse");
  assert.equal(noInterest.value.nextContactAt, "2027-02-14T12:00:00.000Z"); // +60 dias
  const never = leadActionPatch({ ...frio, assignedTo: "p1", claimedAt: NOW }, "nunca_abordar", NOW);
  assert.equal(never.value.status, "nunca_abordar");
  assert.equal(never.value.assignedTo, null);
  assert.equal(never.value.nextContactAt, null);
  assert.equal(leadActionPatch(never.value && { ...frio, status: "nunca_abordar" }, "respondeu", NOW).ok, false);
});
