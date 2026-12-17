import assert from "node:assert/strict";
import test from "node:test";
import {
  contractSheetSpec, monthlyChargePayments, otimizacaoSheetSpecs,
  paymentsSheetSpec, planTabUpserts,
} from "../src/lib/domain/sheetRows.ts";

// Dados 100% fictícios.
const PROJECT = {
  code: "CL-0001", companyName: "Barbearia Fictícia", officialName: "Barbearia Fictícia",
  contactName: "Responsável Fictício", whatsapp: "5500000000000",
  email: "ficticio@exemplo.com", city: "Cidade Fictícia", state: "SP",
  niche: "barbearia", mapsUrl: "https://maps.exemplo/ficticio",
  origin: "otimizacao_buscar", status: "otimizacao_em_andamento",
  paymentStatus: "parcial", proposedAmount: 900, discountAmount: 100,
  contractedAmount: 800, paymentMethod: "Pix", startedAt: "2026-12-17",
  deadline: "2026-12-24", driveFolderUrl: "https://drive.exemplo/pasta",
  createdAt: "2026-12-16T12:00:00-03:00",
  monthlyPlanStatus: "ativo", monthlyAmount: 197, monthlyDay: 10,
};

function fullState() {
  return {
    project: PROJECT,
    onboarding: {
      answers: { nome_comercial_exato: "Barbearia Fictícia", whatsapp: "5500000000000" },
      completeness: 80, submittedAt: "2026-12-17T10:00:00-03:00",
    },
    access: {
      status: "confirmado", profileVerified: "sim", ownerKnown: "sim",
      inviteSent: true, inviteAccepted: true, managerConfirmed: true,
      confirmedAt: "2026-12-17T11:00:00-03:00", duplicated: false, suspended: false,
    },
    audit: {
      criteria: { perfil_encontrado: "ok", foto_capa: "nao" },
      score: 62, priorities: "Foto de capa", competitors: "Concorrente fictício",
      metrics: { nota: 4.2, avaliacoes: 18, fotos: 6 },
      auditedAt: "2026-12-17T12:00:00-03:00",
    },
    checklist: [{
      stage: "Etapa 1 — Preparação", label: "Criar ID e ficha do cliente",
      status: "concluida", completedAt: "2026-12-17T12:00:00-03:00",
      createdAt: "2026-12-17T09:00:00-03:00",
    }],
    monthlyCharges: [{
      period: "2027-01", amount: 197, dueDate: "2027-01-10",
      method: "Pix", status: "pendente",
    }],
    monthlyTasks: [
      { period: "2027-01", status: "concluida" },
      { period: "2027-01", status: "nao_iniciada" },
    ],
    contractPayments: [{
      id: "pag-ficticio-1", contractId: "contrato-ficticio",
      companyName: "Barbearia Fictícia", installmentNumber: 1, installments: 2,
      amount: 400, status: "pago", dueDate: "2026-12-17",
      paidAt: "2026-12-17T13:00:00-03:00", method: "Pix", origin: "Contrato",
    }],
  };
}

test("upsert: aba vazia acrescenta; linha existente edita sem duplicar", () => {
  const spec = contractSheetSpec({
    id: "contrato-ficticio", companyName: "Empresa Fictícia", city: "Cidade",
    services: [{ name: "Site", amount: 1500 }], items: [],
    totalAmount: 1500, paymentMethod: "Pix", installments: 1,
    status: "gerado", createdAt: "2026-12-17T12:00:00-03:00",
  });
  const first = planTabUpserts([], spec);
  assert.equal(first.appends.length, 1);
  assert.equal(first.updates.length, 0);
  assert.equal(first.appends[0][0], "contrato-ficticio");

  const existing = [spec.headers, first.appends[0]];
  const again = planTabUpserts(existing, spec);
  assert.equal(again.appends.length, 0);
  assert.equal(again.updates.length, 0); // igual: nenhuma edição

  const changed = contractSheetSpec({
    id: "contrato-ficticio", companyName: "Empresa Fictícia", city: "Cidade",
    services: [{ name: "Site", amount: 1500 }], items: [],
    totalAmount: 1500, paymentMethod: "Pix", installments: 1,
    status: "fechado", createdAt: "2026-12-17T12:00:00-03:00",
  });
  const plan = planTabUpserts(existing, changed);
  assert.equal(plan.appends.length, 0);
  assert.equal(plan.updates.length, 1);
  assert.equal(plan.updates[0].value, "fechado");
  assert.equal(plan.updates[0].rowIndex, 1);
});

test("upsert casa cabeçalho real com acento/ordem diferentes e chave composta", () => {
  const spec = {
    tab: "CHECKLIST DE OTIMIZACAO",
    headers: ["ID cliente", "Etapa", "Tarefa", "Status"],
    rows: [{
      keyHeaders: ["ID cliente", "Etapa", "Tarefa"],
      values: {
        "ID cliente": "CL-0001", "Etapa": "Etapa 1", "Tarefa": "Ficha", "Status": "Concluída",
      },
    }],
  };
  const existing = [
    ["Status", "Tarefa", "Etapa", "ID Cliente"],
    ["Não iniciada", "Ficha", "Etapa 1", "CL-0001"],
    ["Não iniciada", "Outra", "Etapa 1", "CL-0001"],
  ];
  const plan = planTabUpserts(existing, spec);
  assert.equal(plan.appends.length, 0);
  assert.deepEqual(plan.updates, [{ column: 0, rowIndex: 1, value: "Concluída" }]);
});

test("ficha de otimização gera todas as abas da mestre com chave CL-0001", () => {
  const specs = otimizacaoSheetSpecs(fullState());
  assert.deepEqual(specs.map((s) => s.tab), [
    "LEADS", "PROPOSTAS E VENDAS", "CLIENTES", "ONBOARDING", "ACESSO GOOGLE",
    "AUDITORIA", "METRICAS INICIAIS", "CHECKLIST DE OTIMIZACAO",
    "FINANCEIRO", "MENSAL RECORRENTE",
  ]);
  const clientes = specs.find((s) => s.tab === "CLIENTES");
  assert.equal(clientes.rows[0].values["ID do cliente"], "CL-0001");
  assert.equal(clientes.rows[0].values["Valor contratado"], "800,00");
  const onboarding = specs.find((s) => s.tab === "ONBOARDING");
  assert.equal(onboarding.rows[0].values["ID do cliente"], "CL-0001");
  assert.ok(Object.values(onboarding.rows[0].values).includes("Barbearia Fictícia"));
  const auditoria = specs.find((s) => s.tab === "AUDITORIA");
  assert.equal(auditoria.rows[0].values["Nota interna de auditoria (0 a 100)"], "62");
  const financeiro = specs.find((s) => s.tab === "FINANCEIRO");
  assert.equal(financeiro.rows.length, 2); // parcela do contrato + mensal
  assert.equal(financeiro.rows[1].values["ID lancamento"], "CL-0001-mensal-2027-01");
  const mensal = specs.find((s) => s.tab === "MENSAL RECORRENTE");
  assert.equal(mensal.rows[0].values["Tarefas do mes concluidas"], "1");
  assert.equal(mensal.rows[0].values["Tarefas do mes total"], "2");
});

test("sem onboarding/auditoria/mensal, abas vazias não são geradas", () => {
  const specs = otimizacaoSheetSpecs({
    project: { ...PROJECT, monthlyPlanStatus: "inativo" },
    checklist: [], monthlyCharges: [], monthlyTasks: [], contractPayments: [],
  });
  assert.deepEqual(specs.map((s) => s.tab), ["LEADS", "PROPOSTAS E VENDAS", "CLIENTES"]);
});

test("cobrança mensal vira pagamento financeiro com chave estável", () => {
  const payments = monthlyChargePayments(fullState());
  assert.equal(payments.length, 1);
  assert.equal(payments[0].id, "otimizacao-CL-0001-2027-01");
  const spec = paymentsSheetSpec(payments);
  assert.equal(spec.tab, "Pagamentos");
  assert.equal(spec.rows[0].values["Valor"], "197,00");
  assert.match(spec.rows[0].values["Origem"], /mensal 2027-01/);
});
