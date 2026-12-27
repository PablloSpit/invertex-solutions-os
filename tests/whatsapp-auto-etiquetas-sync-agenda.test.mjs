import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  analyzeWhatsappConversation, detectWhatsappScheduleRequest,
  normalizeTags, parseWhatsappSyncBatch, whatsappSamePhone,
  whatsappScheduleDueAction,
} from "../src/lib/domain/whatsapp-auto.ts";
import {
  LidResolver, syncLabelAssociationFromBaileys,
  syncLabelFromBaileys,
} from "../worker/whatsapp-auto/src/rules.mjs";

const NOW = "2026-12-27T15:00:00.000Z"; // domingo 12h em São Paulo

test("etiquetas oficiais incluem interessado e comprou", () => {
  assert.deepEqual(
    normalizeTags(["comprou", "interessado", "quente", "x"]),
    ["quente", "interessado", "comprou"]);
});

test("lote de sincronização aceita etiquetas e associações", () => {
  const { batch, error } = parseWhatsappSyncBatch({
    type: "sincronizar", chats: [], messages: [], receipts: [],
    labels: [{ externalId: "12", name: "Cliente novo", color: 3,
      predefinedId: "1", deleted: false },
    { externalId: "", name: "sem id" }],
    labelAssociations: [
      { jid: "5511999999999@s.whatsapp.net", labelExternalId: "12",
        action: "add" },
      { jid: "120207@g.us", labelExternalId: "12", action: "add" },
      { jid: "5511999999999@s.whatsapp.net", labelExternalId: "12",
        action: "explode" },
    ],
  }, NOW);
  assert.equal(error, undefined);
  assert.equal(batch.labels.length, 1);
  assert.equal(batch.labelAssociations.length, 1);
  assert.equal(batch.labelAssociations[0].phone, "5511999999999");
});

test("worker: labels.edit e labels.association do Baileys", () => {
  assert.deepEqual(
    syncLabelFromBaileys({ id: "7", name: "Quente", color: 3,
      deleted: false }),
    { externalId: "7", name: "Quente", color: 3,
      predefinedId: null, deleted: false });
  assert.equal(syncLabelFromBaileys({ id: "7", name: "" }), null);
  const resolver = new LidResolver();
  resolver.learn("123456@lid", "5511999999999@s.whatsapp.net");
  assert.deepEqual(syncLabelAssociationFromBaileys({
    association: { type: "label_jid", chatId: "123456@lid",
      labelId: "7" }, type: "add",
  }, resolver), {
    jid: "5511999999999@s.whatsapp.net",
    labelExternalId: "7", action: "add",
  });
  // Grupo, associação de mensagem e @lid sem resolução ficam fora.
  assert.equal(syncLabelAssociationFromBaileys({
    association: { type: "label_jid", chatId: "120207@g.us",
      labelId: "7" }, type: "add",
  }, resolver), null);
  assert.equal(syncLabelAssociationFromBaileys({
    association: { type: "label_message",
      chatId: "5511999999999@s.whatsapp.net", labelId: "7",
      messageId: "m1" }, type: "add",
  }, resolver), null);
  assert.equal(syncLabelAssociationFromBaileys({
    association: { type: "label_jid", chatId: "999@lid",
      labelId: "7" }, type: "remove",
  }, resolver), null);
});

test("reanálise por regras: interesse, objeção, compra, suporte", () => {
  const interesse = analyzeWhatsappConversation([
    { direction: "recebida", body: "Quanto custa um site?" },
  ], { isLead: true });
  assert.equal(interesse.stage, "interessado");
  assert.deepEqual(interesse.tags, ["interessado"]);

  const objecao = analyzeWhatsappConversation([
    { direction: "recebida", body: "Quero fechar mas achei caro" },
  ], { isLead: true });
  assert.equal(objecao.objection, "Preço");
  assert.match(objecao.nextStep, /objeção/);

  const compra = analyzeWhatsappConversation([
    { direction: "recebida", body: "Já paguei, segue o comprovante" },
  ], {});
  assert.equal(compra.stage, "fechado");
  assert.deepEqual(compra.tags, ["fechado", "comprou"]);

  const suporte = analyzeWhatsappConversation([
    { direction: "recebida", body: "Meu site não abre, deu erro" },
  ], { isClient: true });
  assert.equal(suporte.stage, "suporte");
  assert.deepEqual(suporte.tags, ["suporte"]);

  const parar = analyzeWhatsappConversation([
    { direction: "recebida", body: "Para de mandar mensagem" },
  ], { isLead: true });
  assert.equal(parar.stage, "bloqueado");

  // Pessoal sem vínculo e sem sinal comercial não vira lead.
  const pessoal = analyzeWhatsappConversation([
    { direction: "recebida", body: "Domingo tem almoço aqui em casa" },
  ], {});
  assert.equal(pessoal.stage, null);
  assert.deepEqual(pessoal.tags, []);
});

test("reanálise cruza contrato e pagamento já gravados", () => {
  const confirmado = analyzeWhatsappConversation([], {
    isClient: true, contractClosed: true, paymentConfirmed: true,
  });
  assert.equal(confirmado.stage, "fechado");
  assert.ok(confirmado.tags.includes("comprou"));
  assert.ok(confirmado.signals.some((s) => s.includes("Cakto")));

  const pendente = analyzeWhatsappConversation([], {
    isClient: true, contractClosed: true, paymentPending: true,
  });
  assert.equal(pendente.stage, "aguardando_pagamento");
  assert.ok(pendente.tags.includes("aguardando_pagamento"));
});

test("telefone casa com/sem DDI e com/sem nono dígito", () => {
  assert.equal(whatsappSamePhone("+55 11 99999-9999", "11999999999"),
    true);
  assert.equal(whatsappSamePhone("5511999999999", "11 9999-9999"),
    true);
  assert.equal(whatsappSamePhone("5511999999999", "5521999999999"),
    false);
  assert.equal(whatsappSamePhone(null, "11999999999"), false);
});

test("agendamento: amanhã, dia da semana, dia X, período", () => {
  const amanha = detectWhatsappScheduleRequest(
    "Me chama amanhã às 9h pra gente fechar", NOW, "Maria Silva");
  assert.equal(amanha.scheduledFor, "2026-12-28T12:00:00.000Z");
  assert.match(amanha.messageBody, /Oi, Maria!/);
  assert.match(amanha.excerpt, /amanhã/);

  const sexta = detectWhatsappScheduleRequest(
    "fala comigo sexta 14h30", NOW);
  assert.equal(sexta.scheduledFor, "2027-01-01T17:30:00.000Z");

  const dia = detectWhatsappScheduleRequest(
    "pode me chamar dia 5 às 10h?", NOW);
  assert.equal(dia.scheduledFor, "2027-01-05T13:00:00.000Z");

  const noite = detectWhatsappScheduleRequest(
    "me manda mensagem hoje à noite", NOW);
  assert.equal(noite.scheduledFor, "2026-12-27T22:00:00.000Z");

  const semHora = detectWhatsappScheduleRequest(
    "me lembra depois de amanhã", NOW);
  assert.equal(semHora.scheduledFor, "2026-12-29T12:00:00.000Z");

  // Hora de hoje já passada rola para amanhã.
  const passada = detectWhatsappScheduleRequest(
    "me chama às 8h", NOW);
  assert.equal(passada.scheduledFor, "2026-12-28T11:00:00.000Z");
});

test("agendamento: sem pedido de contato não agenda", () => {
  assert.equal(detectWhatsappScheduleRequest(
    "amanhã às 9h vou viajar", NOW), null);
  assert.equal(detectWhatsappScheduleRequest(
    "quanto custa?", NOW), null);
  assert.equal(detectWhatsappScheduleRequest(null, NOW), null);
  assert.equal(detectWhatsappScheduleRequest(
    "me chama quando puder", NOW), null);
});

test("no horário: piloto sugere, sem piloto só com autorização", () => {
  assert.equal(whatsappScheduleDueAction({
    pilotApproval: true, emergencyPaused: false,
    clientAuthorized: true }), "sugerir");
  assert.equal(whatsappScheduleDueAction({
    pilotApproval: true, emergencyPaused: false,
    clientAuthorized: false }), "sugerir");
  assert.equal(whatsappScheduleDueAction({
    pilotApproval: false, emergencyPaused: false,
    clientAuthorized: true }), "enviar");
  assert.equal(whatsappScheduleDueAction({
    pilotApproval: false, emergencyPaused: false,
    clientAuthorized: false }), "notificar");
  assert.equal(whatsappScheduleDueAction({
    pilotApproval: false, emergencyPaused: true,
    clientAuthorized: true }), "notificar");
});

test("migration 060 aditiva: etiquetas, sync, agenda, RLS por dono", () => {
  const sql = readFileSync(new URL(
    "../supabase/migrations/"
    + "202612270060_whatsapp_auto_etiquetas_sync_agenda.sql",
    import.meta.url), "utf8");
  for (const table of ["whatsapp_labels",
    "whatsapp_conversation_labels", "whatsapp_sync_requests",
    "whatsapp_schedules"]) {
    assert.match(sql, new RegExp(`create table if not exists public\\.${table}`));
    assert.match(sql, new RegExp(
      `alter table public\\.${table}\\s+enable row level security`));
  }
  assert.match(sql, /'interessado', 'comprou'/);
  assert.match(sql, /pendente_envio/);
  assert.match(sql, /client_authorized/);
  assert.doesNotMatch(sql, /drop table|delete from|truncate/i);
});

test("worker escreve etiqueta e sincroniza sob pedido, sem simular", () => {
  const worker = readFileSync(new URL(
    "../worker/whatsapp-auto/src/index.mjs", import.meta.url), "utf8");
  assert.match(worker, /labels\.edit/);
  assert.match(worker, /labels\.association/);
  assert.match(worker, /addChatLabel/);
  assert.match(worker, /removeChatLabel/);
  assert.match(worker, /etiqueta_resultado/);
  assert.match(worker, /sincronizacao_status/);
  assert.match(worker, /resyncAppState/);
  const route = readFileSync(new URL(
    "../src/app/api/whatsapp-auto/worker/route.ts",
    import.meta.url), "utf8");
  assert.match(route, /reanalyzeWhatsappConversations/);
  assert.match(route, /processDueWhatsappSchedules/);
  assert.match(route, /etiquetas/);
  const aba = readFileSync(new URL(
    "../src/components/modules/WhatsappAutoModule.tsx",
    import.meta.url), "utf8");
  const flutuante = readFileSync(new URL(
    "../src/components/WhatsappFloating.tsx", import.meta.url),
    "utf8");
  for (const ui of [aba, flutuante]) {
    assert.match(ui, /Sincronizar/);
    assert.match(ui, /requestSync/);
    assert.match(ui, /cancelSchedule/);
    assert.match(ui, /label:/);
  }
});
