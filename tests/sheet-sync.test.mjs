import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import {
  buildCellUpdates,
  buildNewRow,
  columnLetter,
  enteredContactLabel,
  findLeadRow,
  resolveColumns,
  sheetStatusLabel,
  tabForStatus,
} from "../src/lib/domain/sheetSync.ts";

// Cabeçalho fictício no formato real da CRM (sem dado real).
const HEADERS = [
  "Data", "Nome da empresa", "Endereço da empresa", "Telefone de contato", "E-mail",
  "Site", "ID do Lead", "Segmento", "Último contato", "Próximo contato", "Status",
  "Observações", "URL do site", "Google Maps", "Instagram", "Primeiro contato",
  "Última resposta", "Tentativas de contato", "Entrou em contato", "Origem",
  "Última atividade", "Quem chamou", "Quem prospectou",
];

test("status → aba: frio/enviado em Frios, resposta em Quentes, recusa em Bloqueados", () => {
  assert.equal(tabForStatus("frio"), "Leads Frios");
  assert.equal(tabForStatus("enviado"), "Leads Frios");
  assert.equal(tabForStatus("respondeu"), "Leads Quentes");
  assert.equal(tabForStatus("interessado"), "Leads Quentes");
  assert.equal(tabForStatus("fechado"), "Leads Quentes");
  assert.equal(tabForStatus("sem_interesse"), "Leads Mornos");
  assert.equal(tabForStatus("morno"), "Leads Mornos");
  assert.equal(tabForStatus("nunca_abordar"), "Leads Bloqueados");
  assert.equal(tabForStatus("bloqueado"), "Leads Bloqueados");
  // Aguardando aprovação não entra na CRM.
  assert.equal(tabForStatus("aguardando_aprovacao"), null);
});

test("rótulos da planilha e Entrou em contato", () => {
  assert.equal(sheetStatusLabel("frio"), "Não contatado");
  assert.equal(sheetStatusLabel("enviado"), "Aguardando resposta");
  assert.equal(enteredContactLabel({ status: "frio", attempts: 0 }), "Não enviado");
  assert.equal(enteredContactLabel({ status: "enviado", attempts: 1 }), "Enviado");
  assert.equal(enteredContactLabel({ status: "respondeu", attempts: 1 }), "Enviado");
});

test("colunas resolvidas pelo cabeçalho real, com acento", () => {
  const columns = resolveColumns(HEADERS);
  assert.equal(columns.externalLeadId, 6);
  assert.equal(columns.status, 10);
  assert.equal(columns.attempts, 17);
  assert.equal(columns.enteredContact, 18);
  assert.equal(columns.calledByName, 21);
});

test("células de sincronização: status, contato, tentativas, datas e quem chamou", () => {
  const updates = buildCellUpdates({
    externalLeadId: "lead-ficticio-1",
    status: "enviado",
    attempts: 1,
    lastContactAt: "2026-12-16T15:00:00.000Z",
    nextContactAt: "2026-12-18T15:00:00.000Z",
    calledByName: "Pablo",
  }, HEADERS);
  const byField = Object.fromEntries(updates.map((u) => [u.field, u]));
  assert.equal(byField.status.value, "Aguardando resposta");
  assert.equal(byField.status.column, 10);
  assert.equal(byField.enteredContact.value, "Enviado");
  assert.equal(byField.attempts.value, "1");
  assert.equal(byField.lastContactAt.value, "16/12/2026");
  assert.equal(byField.nextContactAt.value, "18/12/2026");
  assert.equal(byField.calledByName.value, "Pablo");
  // Não sobrescreve cadastro editado à mão.
  assert.equal(byField.companyName, undefined);
  assert.equal(byField.phone, undefined);
});

test("linha nova de lead aprovado respeita a ordem das colunas", () => {
  const row = buildNewRow({
    externalLeadId: "lead-ficticio-2",
    companyName: "Empresa Fictícia",
    niche: "barbearia",
    source: "instagram",
    phone: "5500000000000",
    status: "frio",
    attempts: 0,
    createdAt: "2026-12-16T15:00:00.000Z",
  }, HEADERS);
  assert.equal(row.length, HEADERS.length);
  assert.equal(row[1], "Empresa Fictícia");
  assert.equal(row[6], "lead-ficticio-2");
  assert.equal(row[10], "Não contatado");
  assert.equal(row[18], "Não enviado");
  assert.equal(row[19], "Instagram");
});

test("localiza lead pelo ID do Lead e monta letra de coluna", () => {
  const values = [HEADERS, ["16/12/2026", "Empresa Fictícia", "", "", "", "", "lead-ficticio-3"]];
  assert.equal(findLeadRow(values, "lead-ficticio-3").rowIndex, 1);
  assert.equal(findLeadRow(values, "inexistente"), null);
  assert.equal(columnLetter(0), "A");
  assert.equal(columnLetter(18), "S");
  assert.equal(columnLetter(26), "AA");
});

test("envio do lead só lê colunas que existem na tabela leads", () => {
  const root = new URL("../", import.meta.url);
  const worker = readFileSync(new URL("src/lib/server/syncWorker.ts", root), "utf8");
  const select = worker.match(/from\("leads"\)\.select\(\s*"(id,external_lead_id,company_name[^"]*)"/);
  assert.ok(select, "seleção do lead encontrada");
  const dir = new URL("supabase/migrations/", root);
  const sql = readdirSync(dir).filter((name) => name.endsWith(".sql"))
    .map((name) => readFileSync(new URL(name, dir), "utf8")).join("\n");
  const table = sql.match(/create table public\.leads \(([\s\S]*?)\n\);/)[1];
  const added = (sql.match(/alter table (?:only )?public\.leads\b[^;]*;/g) ?? []).join("\n");
  for (const column of select[1].split(",")) {
    const exists = new RegExp(`(?:^|,)\\s*${column} `, "m").test(table)
      || new RegExp(`add column (?:if not exists )?${column} `).test(added);
    assert.ok(exists, `coluna ${column} não existe em leads`);
  }
  assert.match(worker, /eq\("batch_id", lead\.search_batch_id\)/);
});
