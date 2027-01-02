import assert from "node:assert/strict";
import test from "node:test";
import {
  maskWhatsappPhone, maskWhatsappPreview, receivedCountBySlot,
  searchWhatsappHub, whatsappDaySummary, whatsappWatchdog,
} from "../src/lib/domain/whatsapp-hub.ts";

const conv = (over = {}) => ({
  id: "c1", contact_name: "Marcos", company_name: "Padaria Pão Dourado",
  contact_phone: "5512988526733", city: "São José dos Campos",
  is_group: false, waiting_owner: true, waiting_client: false,
  resolved: false, human_takeover: false, unread_count: 2,
  stage: "negociacao", temperature: 8,
  last_message_preview: "Quanto fica o site?",
  last_message_at: "2027-01-02T13:00:00.000Z",
  summary_next_step: null, slot: 1, ...over,
});
const msg = (over = {}) => ({
  id: "m1", conversation_id: "c1", direction: "recebida",
  body: "Vocês fazem otimização do Google?", transcription: null,
  status: "recebida", sent_at: "2027-01-02T13:00:00.000Z",
  created_at: "2027-01-02T13:00:00.000Z", ...over,
});

test("busca por pessoa e por palavra, sem grupo", () => {
  const group = conv({ id: "g1", is_group: true, company_name: "Grupo Padaria" });
  const hits = searchWhatsappHub([conv(), group], [msg()], "padaria");
  assert.equal(hits.length, 1);
  assert.equal(hits[0].matchedIn, "pessoa");
  const word = searchWhatsappHub([conv()], [msg()], "otimizacao");
  assert.equal(word.length, 1);
  assert.equal(word[0].matchedIn, "mensagem");
  assert.match(word[0].snippet, /otimização/i);
  assert.equal(searchWhatsappHub([conv()], [msg()], "x").length, 0);
});

test("olhinho esconde número e prévia", () => {
  assert.equal(maskWhatsappPhone("5512988526733"), "•••• 6733");
  assert.equal(maskWhatsappPhone("123"), "••••");
  assert.equal(maskWhatsappPreview("segredo"), "••••••••");
  assert.equal(maskWhatsappPreview(null), "");
});

test("resumo do dia separa pendências e decisões", () => {
  const summary = whatsappDaySummary({
    conversations: [conv()],
    messages: [
      msg(),
      msg({ id: "m2", body: "E o preço, dá desconto no Pix?" }),
      msg({ id: "m3", direction: "enviada", status: "sugerida",
        body: "Resposta sugerida" }),
    ],
    schedules: [],
    sessionStatus: "conectado",
    nowIso: "2027-01-02T15:00:00.000Z",
  });
  assert.equal(summary.receivedToday, 2);
  assert.ok(summary.pendencias.some((p) => p.name.includes("Padaria")));
  assert.ok(summary.decisoes.length >= 1);
  assert.match(summary.supervisorNote, /Nada foi enviado sem o seu sim/);
});

test("vigia: conectado, sem sinal e desconectado", () => {
  const now = "2027-01-02T15:00:00.000Z";
  assert.equal(whatsappWatchdog({ status: "conectado",
    lastSeenAt: "2027-01-02T14:55:00.000Z", nowIso: now }).state,
    "conectado");
  const stale = whatsappWatchdog({ status: "conectado",
    lastSeenAt: "2027-01-02T14:00:00.000Z", nowIso: now });
  assert.equal(stale.state, "sem_sinal");
  assert.equal(stale.needsReconnect, true);
  assert.equal(whatsappWatchdog({ status: "desconectado",
    lastSeenAt: null, nowIso: now }).needsReconnect, true);
});

test("contagem de recebidas por telinha", () => {
  const counts = receivedCountBySlot(
    [conv(), conv({ id: "c2", slot: 2 })],
    [msg(), msg({ id: "m2" }),
     msg({ id: "m3", conversation_id: "c2" }),
     msg({ id: "m4", direction: "enviada" })]);
  assert.equal(counts.get(1), 2);
  assert.equal(counts.get(2), 1);
});
