import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { batchesForSource, pendingBatchCards } from "../src/lib/domain/search.ts";
import { isOverdueFollowUpPullable, isPullableLead, selectPullCandidates } from "../src/lib/data/pullLeads.ts";

const tasks = [
  { batchId: "b1", source: "google_maps", status: "done", niche: "salão de beleza", city: "Jacareí", state: "SP" },
  { batchId: "b1", source: "instagram", status: "running", niche: "salão de beleza", city: "Jacareí", state: "SP" },
  { batchId: "b2", source: "google_maps", status: "done", niche: "barbearia", city: "São José dos Campos", state: "SP" },
  { batchId: "b3", source: "threads", status: "done", niche: "barbearia", city: "São José dos Campos", state: "SP" },
];
const batches = [
  { id: "b1", status: "em_execucao", createdAt: "2026-12-18T10:28:00Z" },
  { id: "b2", status: "aguardando_aprovacao", createdAt: "2026-12-18T10:00:00Z" },
  { id: "b3", status: "aprovado", createdAt: "2026-12-17T10:00:00Z" },
];
const leads = [
  { batchId: "b1", source: "google_maps" },
  { batchId: "b1", source: "google_maps" },
  { batchId: "b1", source: "instagram" },
];

test("card do topo: lote vazio/concluído some; total por fonte e trava com fonte rodando", () => {
  const cards = pendingBatchCards(tasks, batches, leads);
  assert.equal(cards.length, 1); // b2 vazio e b3 aprovado somem
  assert.equal(cards[0].batchId, "b1");
  assert.equal(cards[0].total, 3);
  assert.deepEqual(cards[0].niches, ["salão de beleza"]);
  assert.equal(cards[0].region, "Jacareí/SP");
  assert.deepEqual(cards[0].countsBySource, [
    { source: "google_maps", count: 2, running: false },
    { source: "instagram", count: 1, running: true },
  ]);
  assert.equal(cards[0].canApproveAll, false);
  const done = pendingBatchCards(
    tasks.map((t) => ({ ...t, status: "done" })), batches, leads);
  assert.equal(done[0].canApproveAll, true);
});

test("aba da fonte: lote sem lead da fonte some", () => {
  assert.deepEqual(batchesForSource(tasks, batches, leads, "threads"), []);
  assert.deepEqual(batchesForSource(tasks, batches, leads, "google_maps").map((b) => b.batchId), ["b1"]);
});

const NOW = "2026-12-18T18:00:00.000Z";
const hoursAgo = (h) => new Date(new Date(NOW).getTime() - h * 3600000).toISOString();
const lead = (id, patch = {}) => ({
  id, companyName: `Empresa ${id}`, niche: "barbearia", source: "instagram",
  status: "frio", attempts: 0, assignedTo: null, ...patch,
});

test("puxar: frio não chamado + follow-up vencido há mais de 24h", () => {
  const followUp = lead("fu", {
    status: "enviado", attempts: 1, lastContactAt: hoursAgo(72),
    nextContactAt: hoursAgo(25), assignedTo: "matheus", claimedAt: hoursAgo(72),
  });
  assert.equal(isOverdueFollowUpPullable(followUp, NOW), true);
  assert.equal(isPullableLead(followUp, "eu", NOW), true); // transfere de outra pessoa
  // Vencido há menos de 24h ainda não entra no Puxar.
  const recent = { ...followUp, nextContactAt: hoursAgo(2) };
  assert.equal(isPullableLead(recent, "eu", NOW), false);
  // Enviado dentro dos 2 dias, respondido e bloqueado nunca entram.
  assert.equal(isPullableLead(lead("a", { status: "enviado", attempts: 1, nextContactAt: hoursAgo(-24) }), "eu", NOW), false);
  assert.equal(isPullableLead(lead("b", { status: "respondeu", nextContactAt: hoursAgo(48) }), "eu", NOW), false);
  assert.equal(isPullableLead({ ...followUp, refusalCount: 3 }, "eu", NOW), false);
  // Follow-up vencido vem primeiro na fila do puxar.
  const order = selectPullCandidates([lead("frio1"), followUp, lead("frio2")],
    { quantity: 10, niche: "todos" }, "eu", () => 0.999, NOW);
  assert.equal(order[0].id, "fu");
  assert.equal(order.length, 3);
});

test("migration 023: aprovar por fonte e claim de follow-up vencido", () => {
  const sql = readFileSync(
    new URL("../supabase/migrations/202612180023_aprovar_por_fonte_pull_followup.sql", import.meta.url),
    "utf8");
  assert.match(sql, /approve_batch_source/);
  assert.match(sql, /next_contact_at <= now\(\) - interval '24 hours'/);
  const ui = readFileSync(new URL("../src/components/modules/SearchModule.tsx", import.meta.url), "utf8");
  assert.match(ui, /Busca de hoje/);
  assert.match(ui, /Aprovar lote \(/);
  assert.match(ui, /Aprovar só/);
  assert.doesNotMatch(ui, /Aprovar lote inteiro \(0\)|Nenhum lead de .* aguardando neste lote/);
});

import { leadStage, leadsByStage, LEAD_STAGES } from "../src/lib/domain/leads.ts";

test("abas por etapa em Leads: frios, aguardando, respondido, interessado, fechou, follow-ups", () => {
  assert.deepEqual(LEAD_STAGES.map((s) => s.label),
    ["Frios", "Aguardando resposta", "Respondido", "Interessado", "Fechou contrato", "Follow-ups"]);
  const all = [
    lead("f", { status: "frio" }),
    lead("a", { status: "enviado", attempts: 1, nextContactAt: hoursAgo(-24) }),
    lead("fu", { status: "enviado", attempts: 1, nextContactAt: hoursAgo(1) }),
    lead("r", { status: "respondeu" }),
    lead("i", { status: "interessado" }),
    lead("n", { status: "em_negociacao" }),
    lead("c", { status: "fechado" }),
    lead("x", { status: "bloqueado" }),
  ];
  assert.equal(leadStage(all[1], NOW), "aguardando_resposta");
  assert.equal(leadStage(all[2], NOW), "followups");
  assert.deepEqual(leadsByStage(all, "frios", NOW).map((l) => l.id), ["f"]);
  assert.deepEqual(leadsByStage(all, "interessado", NOW).map((l) => l.id), ["i", "n"]);
  assert.deepEqual(leadsByStage(all, "fechou_contrato", NOW).map((l) => l.id), ["c"]);
  assert.equal(leadStage(all[7], NOW), null);
  const ui = readFileSync(new URL("../src/components/modules/LeadsModule.tsx", import.meta.url), "utf8");
  assert.match(ui, /Fechou contrato/);
  assert.match(ui, /\/contratos\?lead=/);
  const contracts = readFileSync(new URL("../src/components/modules/ContractsModule.tsx", import.meta.url), "utf8");
  assert.match(contracts, /deepLeadId/);
  const modules = readFileSync(new URL("../src/lib/data/modules.ts", import.meta.url), "utf8");
  assert.match(modules, /contract_closed/); // lead fechado sincroniza na hora (kick)
});

test("aprovação do lote: Google Maps não depende de data de atividade", () => {
  // Vale a última definição de cada função nas migrations.
  const dir = new URL("../supabase/migrations/", import.meta.url);
  const sql = readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()
    .map((name) => readFileSync(new URL(name, dir), "utf8")).join("\n");
  for (const name of ["approve_batch", "approve_batch_source"]) {
    const start = sql.lastIndexOf(`create or replace function public.${name}(`);
    assert.ok(start >= 0, `${name} encontrada`);
    const body = sql.slice(start, sql.indexOf("end; $$;", start));
    assert.match(body,
      /\(source = 'google_maps'\s+or last_activity_at >= now\(\) - interval '7 days'\)/);
    assert.doesNotMatch(body, /last_activity_at is not null/);
  }
});
