import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  LidResolver, mediaOf, syncLabelFromBaileys, syncMessageFromBaileys,
} from "../worker/whatsapp-auto/src/rules.mjs";
import {
  isWhatsappLabelId, isWhatsappNotice, nextWhatsappLabelId,
  parseWhatsappSyncBatch, whatsappPreview, whatsappServiceStopped,
} from "../src/lib/domain/whatsapp-auto.ts";

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const NOW = "2026-12-28T15:00:00.000Z";
const JID = "5511999999999@s.whatsapp.net";
const sync = (message, extra = {}) => syncMessageFromBaileys({
  key: { remoteJid: JID, id: "M1", fromMe: false },
  messageTimestamp: 1797956460, message, ...extra,
}, false, new LidResolver());

test("aviso interno do WhatsApp não vira mensagem nem conversa", () => {
  assert.equal(sync({ protocolMessage: { type: 5 } }), null);
  assert.equal(sync({ senderKeyDistributionMessage: {} }), null);
  assert.equal(sync(null, { messageStubType: 68 }), null);
  assert.equal(sync({ conversation: "   " }), null);
  assert.equal(sync({ conversation: "oi" }).body, "oi");
});

test("lote do serviço antigo: aviso é descartado sem travar o envio", () => {
  const { batch, error } = parseWhatsappSyncBatch({
    type: "sincronizar",
    messages: [{ jid: JID, externalId: "A", kind: "texto",
      body: "[mensagem]", sentAt: NOW }],
  }, NOW);
  assert.equal(error, undefined);
  assert.equal(batch.messages.length, 0);
  assert.equal(batch.chats.length, 0);
  const mixed = parseWhatsappSyncBatch({
    type: "sincronizar",
    messages: [
      { jid: JID, kind: "texto", body: "[mensagem]", sentAt: NOW },
      { jid: JID, kind: "audio", body: null, sentAt: NOW },
      { jid: JID, kind: "texto", body: "oi", sentAt: NOW },
    ],
  }, NOW).batch.messages;
  assert.deepEqual(mixed.map((m) => m.kind), ["audio", "texto"]);
  assert.match(parseWhatsappSyncBatch(
    { type: "sincronizar" }, NOW).error, /vazio/);
  assert.equal(isWhatsappNotice("audio", null), false);
  assert.equal(isWhatsappNotice("texto", "[mensagem]"), true);
});

test("contato só com hora, sem mensagem, não cria conversa", () => {
  const route = read("src/app/api/whatsapp-auto/worker/route.ts");
  assert.match(route, /if \(!existing && !chat\.preview\) continue;/);
  const data = read("src/lib/data/whatsappAuto.ts");
  assert.match(data, /await keepRealConversations\(/);
});

test("mídia: figurinha, vídeo redondo e arquivo dentro de envelope", () => {
  assert.equal(sync({ stickerMessage: {} }).kind, "imagem");
  assert.equal(sync({ ptvMessage: {} }).body, "[vídeo]");
  const file = { mimetype: "application/pdf" };
  assert.equal(mediaOf({ documentWithCaptionMessage: {
    message: { documentMessage: file } } }), file);
  assert.equal(mediaOf({ conversation: "oi" }), null);
  assert.equal(sync({ locationMessage: {
    degreesLatitude: -23.2, degreesLongitude: -45.9 } }).body,
  "https://www.google.com/maps?q=-23.2,-45.9");
  assert.equal(whatsappPreview("imagem", "[vídeo]"), "Vídeo");
  assert.equal(whatsappPreview("imagem", null), "Foto");
});

test("etiqueta: número cabe no aparelho e não renomeia a do dono", () => {
  assert.equal(isWhatsappLabelId("1798407748155"), false);
  assert.equal(nextWhatsappLabelId(["1", "3", "1798407748155"]), "101");
  assert.equal(nextWhatsappLabelId(["1", "104"]), "105");
  assert.deepEqual(syncLabelFromBaileys({ id: "7", deleted: true }), {
    externalId: "7", name: "", color: null, predefinedId: null,
    deleted: true });
  const gone = parseWhatsappSyncBatch({ type: "sincronizar",
    labels: [{ externalId: "7", name: "", deleted: true }] }, NOW);
  assert.equal(gone.batch.labels[0].deleted, true);
});

test("serviço parado aparece depois de 5 minutos sem sinal", () => {
  const now = Date.parse(NOW);
  assert.equal(whatsappServiceStopped("2026-12-28T14:58:00.000Z", now), false);
  assert.equal(whatsappServiceStopped("2026-12-28T14:50:00.000Z", now), true);
  assert.equal(whatsappServiceStopped(null, now), true);
});
