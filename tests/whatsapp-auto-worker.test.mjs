import assert from "node:assert/strict";
import test from "node:test";
import {
  canOfferNfcOrFideliza, classifyIncoming, decideAction,
  hourlyLimitReached, humanDelayMs, phoneFromJid, shouldHandleJid,
} from "../worker/whatsapp-auto/src/rules.mjs";

const baseSettings = { pilot_approval: true, emergency_paused: false };
const baseConv = { human_takeover: false, resolved: false, stage: "novo" };
const noFlags = { stop: false, wantsHuman: false, suspectsRobot: false,
  angry: false, scam: false };

test("grupo, status e broadcast são ignorados", () => {
  assert.equal(shouldHandleJid("5511999999999@s.whatsapp.net"), true);
  assert.equal(shouldHandleJid("120207@g.us"), false);
  assert.equal(shouldHandleJid("status@broadcast"), false);
  assert.equal(phoneFromJid("5511999999999:3@s.whatsapp.net"), "5511999999999");
});

test("classificação: parar, humano, robô, golpe", () => {
  assert.equal(classifyIncoming("para de mandar mensagem").stop, true);
  assert.equal(classifyIncoming("quero falar com humano").wantsHuman, true);
  assert.equal(classifyIncoming("você é um robô?").suspectsRobot, true);
  assert.equal(classifyIncoming("confirme o código de verificação").scam, true);
});

test("decisão: piloto sugere, emergência e assumir param", () => {
  assert.equal(decideAction({ settings: baseSettings, conversation: baseConv,
    flags: noFlags }), "sugerir");
  assert.equal(decideAction({
    settings: { ...baseSettings, pilot_approval: false },
    conversation: baseConv, flags: noFlags }), "responder");
  assert.equal(decideAction({
    settings: { ...baseSettings, emergency_paused: true },
    conversation: baseConv, flags: noFlags }), "notificar_dono");
  assert.equal(decideAction({ settings: baseSettings,
    conversation: { ...baseConv, human_takeover: true },
    flags: noFlags }), "notificar_dono");
  assert.equal(decideAction({ settings: baseSettings, conversation: baseConv,
    flags: { ...noFlags, stop: true } }), "parar");
  assert.equal(decideAction({ settings: baseSettings, conversation: baseConv,
    flags: { ...noFlags, wantsHuman: true } }), "transferir_humano");
  assert.equal(decideAction({ settings: baseSettings, conversation: baseConv,
    flags: { ...noFlags, suspectsRobot: true } }), "notificar_dono");
});

test("NFC/Fideliza só nas duas cidades", () => {
  assert.equal(canOfferNfcOrFideliza("Jacareí"), true);
  assert.equal(canOfferNfcOrFideliza("são josé dos campos"), true);
  assert.equal(canOfferNfcOrFideliza("Taubaté"), false);
  assert.equal(canOfferNfcOrFideliza(null), false);
});

test("limite por hora e atraso humano", () => {
  const now = 10 * 3600 * 1000;
  assert.equal(hourlyLimitReached([now - 1000, now - 2000], 2, now), true);
  assert.equal(hourlyLimitReached([now - 3700 * 1000], 1, now), false);
  assert.equal(humanDelayMs({ delaySeconds: 60, consecutiveSent: 0,
    random: () => 0 }), 60000);
  assert.equal(humanDelayMs({ delaySeconds: 60, consecutiveSent: 5,
    random: () => 0 }), 180000);
});
