import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  AUDIT_CRITERIA, DRIVE_SUBFOLDERS, MONTHLY_TASKS, ONBOARDING_FIELDS,
  ONBOARDING_SECTIONS, OTIMIZACAO_CHECKLIST, OTIMIZACAO_CHECKLIST_TASKS,
  OTIMIZACAO_SHEET_HEADERS, OTIMIZACAO_SHEET_TABS, auditPriorities, auditScore,
  buildBaseTexts, buildClientMessages, buildFinalReport,
  buildOtimizacaoSyncPayload, checklistProgress, currentPeriod,
  driveFolderName, nextActionsAndQuestions, onboardingCompleteness,
  onboardingSheetRow, otimizacaoSheetTabForEvent, profileSnapshot,
  statusAfterOnboarding, summarizeOtimizacao, validateOtimizacaoProject,
} from "../src/lib/domain/otimizacao-google.ts";
import { NAV_ITEMS } from "../src/lib/navigation.ts";

const answers = {
  nome_comercial_exato: "Barbearia do Zé",
  responsavel: "Zé",
  whatsapp: "12999998888",
  tipo_atendimento: "No local",
  horarios: "seg a sex 9h–19h",
  servicos_lista: "Corte\nBarba",
  servico_principal: "Corte masculino",
  objetivo_principal: "Mais WhatsApp",
  autoriza_imagens: "Sim",
  perfil_verificado: "Não sei",
  tem_acesso_perfil: "Sim",
  confirma_gerenciador: "Sim",
  autoriza_edicao: "Sim",
  declaracao_veracidade: "Sim",
};

test("menu: Otimização Google na Operação, depois de Contratos", () => {
  const item = NAV_ITEMS.find((i) => i.href === "/otimizacao-google");
  assert.equal(item.label, "Otimização Google");
  assert.equal(item.group, "Operação");
  const hrefs = NAV_ITEMS.map((i) => i.href);
  assert.ok(hrefs.indexOf("/otimizacao-google") > hrefs.indexOf("/contratos"));
  assert.ok(hrefs.indexOf("/otimizacao-google") < hrefs.indexOf("/studio"));
  // Dashboard 1º e Buscar 2º continuam.
  assert.equal(hrefs[0], "/dashboard");
  assert.equal(hrefs[1], "/buscar");
});

test("onboarding A–F completo, completude e transição de status", () => {
  assert.deepEqual(ONBOARDING_SECTIONS.map((s) => s.key), [
    "a_empresa", "b_funcionamento", "c_servicos",
    "d_concorrencia", "e_fotos", "f_acesso",
  ]);
  assert.ok(ONBOARDING_FIELDS.length >= 40);
  const complete = onboardingCompleteness(answers);
  assert.equal(complete.requiredPercent, 100);
  assert.equal(complete.missingRequired.length, 0);
  const empty = onboardingCompleteness({});
  assert.equal(empty.requiredPercent, 0);
  assert.ok(empty.missingRequired.length > 0);
  assert.equal(statusAfterOnboarding({}, false, "onboarding_pendente"), "aguardando_dados");
  assert.equal(statusAfterOnboarding(answers, false, "onboarding_pendente"), "aguardando_acesso_google");
  assert.equal(statusAfterOnboarding(answers, true, "aguardando_acesso_google"), "auditoria_em_andamento");
  // Concluído não regride ao salvar onboarding de novo.
  assert.equal(statusAfterOnboarding(answers, true, "concluido"), "concluido");
});

test("auditoria: nota 0–100 ponderada e prioridades", () => {
  assert.equal(AUDIT_CRITERIA.length, 19);
  const allOk = Object.fromEntries(AUDIT_CRITERIA.map((c) => [c.key, "ok"]));
  assert.equal(auditScore(allOk), 100);
  assert.equal(auditScore({}), 0);
  const partial = { ...allOk, categoria_principal: "nao", descricao_adequada: "parcial" };
  const score = auditScore(partial);
  assert.ok(score > 80 && score < 100);
  const priorities = auditPriorities(partial);
  assert.ok(priorities.critica.some((label) => /Categoria principal/.test(label)));
  assert.ok(priorities.media.some((label) => /Descrição/.test(label)));
  // Não aplicável sai do denominador.
  assert.equal(auditScore({ ...allOk, produtos_cardapio: "nao_aplicavel" }), 100);
});

test("checklist real: 6 etapas, progresso e pasta Drive do cliente", () => {
  assert.equal(OTIMIZACAO_CHECKLIST.length, 6);
  assert.equal(OTIMIZACAO_CHECKLIST_TASKS.length, 54);
  const items = OTIMIZACAO_CHECKLIST_TASKS.slice(0, 27)
    .map((task) => ({ item_key: task.key, status: "concluida" }));
  const progress = checklistProgress(items);
  assert.equal(progress.done, 27);
  assert.equal(progress.percent, 50);
  assert.equal(DRIVE_SUBFOLDERS.length, 7);
  assert.equal(
    driveFolderName("CL-0001", "Barbearia do Zé", "São José dos Campos"),
    "CL-0001 | Barbearia do Zé | São José dos Campos");
  assert.equal(driveFolderName("CL-0002", "Loja / Teste", null), "CL-0002 | Loja Teste");
});

test("snapshot da busca, textos-base e relatório só com dado real", () => {
  const snapshot = profileSnapshot({
    avaliacoes: 12, nota: 4.2, fotos: 3, perfil_incompleto: true,
    problemas: ["horário errado", ""],
  });
  assert.deepEqual(snapshot.problemas, ["horário errado"]);
  const client = {
    code: "CL-0001", companyName: "Barbearia do Zé",
    city: "São José dos Campos", state: "SP",
  };
  const texts = buildBaseTexts(client, answers);
  assert.match(texts, /Barbearia do Zé/);
  assert.match(texts, /Corte masculino/);
  assert.match(texts, /nunca avaliação falsa/);
  const emptyTexts = buildBaseTexts(client, {});
  assert.match(emptyTexts, /\[preencher/);
  const report = buildFinalReport({
    client, answers, snapshot,
    audit: { score: 55, criteria: {} },
    checklist: [{ item_key: "prep_ficha", status: "concluida" }],
    responsibleName: "Pablo", dateLabel: "17/12/2026",
  });
  assert.match(report, /12 avaliações no Google/);
  assert.match(report, /Nota interna de auditoria inicial: 55\/100/);
  assert.match(report, /não garante posição/);
});

test("próximas ações e perguntas geradas do estado real", () => {
  const { actions, questions } = nextActionsAndQuestions({
    project: {
      status: "aguardando_dados", paymentStatus: "pendente",
      deadline: "2026-12-16", driveFolderUrl: null, monthlyPlanStatus: "ativo",
    },
    answers: {},
    access: { status: "pendente", inviteSent: false, managerConfirmed: false, duplicated: false, suspended: false },
    auditDone: false,
    checklist: [],
    filesCount: 0,
    openPendencias: 1,
    monthlyPendingTasks: 3,
    todayIso: "2026-12-17T12:00:00.000Z",
  });
  assert.ok(actions.some((a) => a.priority === "critica" && /Prazo vencido/.test(a.label)));
  assert.ok(actions.some((a) => /pasta do cliente no Drive/.test(a.label)));
  assert.ok(actions.some((a) => /Onboarding incompleto/.test(a.label)));
  assert.ok(actions.some((a) => /Plano mensal/.test(a.label)));
  assert.ok(questions.some((q) => /Nome comercial exato/.test(q)));
  assert.ok(questions.some((q) => /gerenciador/.test(q)));
  assert.ok(questions.some((q) => /fotos e vídeos reais/.test(q)));
  const messages = buildClientMessages({
    client: { companyName: "Barbearia do Zé" }, senderName: "Pablo",
    missingQuestions: questions,
  });
  assert.match(messages.instrucaoGerenciador, /não precisa passar sua senha/);
  assert.match(messages.pendencias, /1\. /);
});

test("mensal recorrente, resumo do Dashboard e validação", () => {
  assert.ok(MONTHLY_TASKS.length >= 8);
  assert.match(currentPeriod(new Date("2026-12-17T15:00:00Z")), /^\d{4}-\d{2}$/);
  const summary = summarizeOtimizacao([
    {
      status: "otimizacao_em_andamento", paymentStatus: "pago",
      contractedAmount: 500, deadline: "2026-12-10", deliveredAt: null,
      createdAt: "2026-12-02T12:00:00Z", monthlyPlanStatus: "ativo", monthlyAmount: 150,
    },
    {
      status: "interessado", paymentStatus: "pendente",
      contractedAmount: null, deadline: null, deliveredAt: null,
      createdAt: "2026-12-03T12:00:00Z", monthlyPlanStatus: "inativo", monthlyAmount: null,
    },
  ], "2026-12-17T12:00:00.000Z");
  assert.equal(summary.total, 2);
  assert.equal(summary.interessados, 1);
  assert.equal(summary.emExecucao, 1);
  assert.equal(summary.atrasados, 1);
  assert.equal(summary.vendidoNoMes, 500);
  assert.equal(summary.ticketMedio, 500);
  assert.equal(summary.mensalRecorrente, 150);
  assert.match(validateOtimizacaoProject({ companyName: " " }), /estabelecimento/);
  assert.match(validateOtimizacaoProject({ companyName: "Loja", monthlyDay: 31 }), /1 e 28/);
  assert.equal(validateOtimizacaoProject({ companyName: "Loja", monthlyDay: 10 }), null);
});

test("planilha mestre: abas, cabeçalhos, linha do onboarding e payload do job", () => {
  assert.equal(otimizacaoSheetTabForEvent("onboarding_recebido"), OTIMIZACAO_SHEET_TABS.onboarding);
  assert.equal(otimizacaoSheetTabForEvent("auditoria_registrada"), OTIMIZACAO_SHEET_TABS.auditoria);
  assert.equal(otimizacaoSheetTabForEvent("checklist_atualizada"), OTIMIZACAO_SHEET_TABS.checklist);
  assert.equal(otimizacaoSheetTabForEvent("cobranca_mensal"), OTIMIZACAO_SHEET_TABS.mensal);
  assert.equal(otimizacaoSheetTabForEvent("venda_fechada"), OTIMIZACAO_SHEET_TABS.propostasVendas);
  for (const tab of Object.values(OTIMIZACAO_SHEET_TABS)) {
    if (tab === OTIMIZACAO_SHEET_TABS.dashboard) continue;
    assert.ok(OTIMIZACAO_SHEET_HEADERS[tab]?.length > 0, `cabeçalhos da aba ${tab}`);
  }
  const row = onboardingSheetRow("CL-0001", "Barbearia do Zé", answers, "2026-12-17T12:00:00Z");
  assert.equal(row.length, OTIMIZACAO_SHEET_HEADERS[OTIMIZACAO_SHEET_TABS.onboarding].length);
  assert.equal(row[0], "CL-0001");
  assert.equal(row[3], "100");
  const payload = buildOtimizacaoSyncPayload({
    projectId: "p1", code: "CL-0001", companyName: "Barbearia do Zé",
    city: "São José dos Campos", status: "onboarding_pendente",
    paymentStatus: "pendente", contractedAmount: 500, deadline: null,
    driveFolderUrl: null, eventType: "onboarding_recebido",
  });
  assert.equal(payload.planilha, "CRM — OTIMIZACAO PERFIL DA EMPRESA NO GOOGLE");
  assert.equal(payload.aba_planilha, "ONBOARDING");
  assert.equal(payload.chave_linha, "CL-0001");
  assert.equal(payload.pasta_drive_nome, "CL-0001 | Barbearia do Zé | São José dos Campos");
  assert.equal(payload.subpastas_drive.length, 7);
});

test("migration 017: tabelas, RLS, código CL e sem senha de cliente", () => {
  const sql = readFileSync(
    new URL("../supabase/migrations/202612170017_otimizacao_google.sql", import.meta.url),
    "utf8");
  for (const table of [
    "otimizacao_google_projects", "otimizacao_google_onboarding",
    "otimizacao_google_access", "otimizacao_google_audits",
    "otimizacao_google_checklist", "otimizacao_google_files",
    "otimizacao_google_pendencias", "otimizacao_google_reports",
    "otimizacao_google_events", "otimizacao_google_monthly_tasks",
    "otimizacao_google_monthly_charges",
  ]) {
    assert.ok(sql.includes(`create table public.${table}`), table);
    assert.ok(sql.includes(`'${table}'`), `RLS de ${table}`);
  }
  assert.match(sql, /enable row level security/);
  assert.match(sql, /CL-' \|\| lpad/);
  assert.match(sql, /unique \(project_id, period, item_key\)/);
  assert.doesNotMatch(sql, /password|senha_do_cliente/i);
});
