import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  bridgeDelayMs, canOfferNfcOrFideliza, classifyIncoming, decideAction,
  hourlyLimitReached, humanDelayMs, isPanelJid, phoneFromJid,
  shouldHandleJid, syncChatFromBaileys, syncMessageFromBaileys,
} from "../worker/whatsapp-auto/src/rules.mjs";
import {
  buildScriptsPrompt, buildSystemPrompt, generateReply,
} from "../worker/whatsapp-auto/src/ai.mjs";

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

test("atraso curto da ponte fica entre 3 e 10 segundos", () => {
  assert.equal(bridgeDelayMs(() => 0), 3000);
  assert.equal(bridgeDelayMs(() => 0.999), 9993);
});

test("scripts guiados: só produto/etapa conhecidos, com teto", () => {
  const prompt = buildScriptsPrompt({
    sites: { abertura: "Nome + dor + print.", oferta: "x".repeat(5000),
      inventada: "não entra" },
    nfc_fideliza: { qualificacao: "Confirmar cidade." },
    produto_inventado: { abertura: "não entra" },
    otimizacao: { abertura: "   " },
  });
  assert.match(prompt, /Produto Sites:/);
  assert.match(prompt, /- Abertura: Nome \+ dor \+ print\./);
  assert.match(prompt, /Produto Placa NFC \/ Fideliza:/);
  assert.doesNotMatch(prompt, /não entra/);
  assert.doesNotMatch(prompt, /Produto Otimização Google:/);
  assert.ok(prompt.length < 4600);
  assert.equal(buildScriptsPrompt(null), "");
  assert.equal(buildScriptsPrompt({}), "");
});

test("prompt da IA leva scripts e regras da casa", () => {
  const system = buildSystemPrompt({
    tone: "direto",
    conversation: { company_name: "Loja X", city: "Taubaté" },
    scripts: { sites: { fechamento: "Link oficial após interesse." } },
  });
  assert.match(system, /Scripts guiados do dono/);
  assert.match(system, /- Fechamento: Link oficial após interesse\./);
  assert.match(system, /sem 'oi, tudo bem', sem preço e sem link/);
  assert.match(system, /só em São José dos Campos e Jacareí/);
  assert.match(system, /Nunca invente preço, prazo ou resultado/);
  assert.match(system, /Desconto só com aprovação do dono/);
});

test("sem chave de IA, nada é simulado", async () => {
  assert.equal(await generateReply({
    env: {}, conversation: {}, history: [],
    scripts: { sites: { abertura: "oi" } },
  }), null);
});

test("IA recebe settings.scripts no prompt enviado ao provedor", async () => {
  const originalFetch = globalThis.fetch;
  let sentBody = null;
  globalThis.fetch = async (_url, init) => {
    sentBody = JSON.parse(init.body);
    return {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: "resposta" } }],
      }),
    };
  };
  try {
    const reply = await generateReply({
      env: { AI_API_KEY: "chave-de-teste", AI_MODEL: "modelo-teste" },
      conversation: {}, history: [{ role: "user", content: "oi" }],
      settings: { scripts: {
        link_inteligente: { apresentacao: "Mostrar o link funcionando." },
      } },
    });
    assert.equal(reply, "resposta");
    assert.match(sentBody.messages[0].content,
      /Produto Link inteligente \/ Mini app:/);
    assert.match(sentBody.messages[0].content,
      /Mostrar o link funcionando\./);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("API ponte: GET aprovadas do dono e enviada só de aprovada dele", () => {
  const route = readFileSync(new URL(
    "../src/app/api/whatsapp-auto/worker/route.ts", import.meta.url), "utf8");
  assert.match(route, /export async function GET/);
  assert.match(route, /authenticateWorker\(request\)/);
  assert.match(route, /requireAgentScope\(auth\.agent, "tasks:work"\)/);
  assert.match(route, /\.eq\("owner_profile_id", owner\)\.eq\("status", "aprovada"\)/);
  assert.match(route, /telefone: target\.telefone/);
  assert.match(route, /parseWhatsappSyncBatch/);
  assert.match(route, /parseSentEvent\(body\)/);
  assert.match(route, /\.update\(\{ status: "enviada" \}\)/);
  assert.match(route, /\.eq\("id", sent\.messageId\)\.eq\("owner_profile_id", owner\)/);
  assert.match(route, /Mensagem aprovada não encontrada/);
});

test("worker ponte busca aprovadas a cada 15s; local-test não envia", () => {
  const worker = readFileSync(new URL(
    "../worker/whatsapp-auto/src/index.mjs", import.meta.url), "utf8");
  assert.match(worker, /bridgeMode = Boolean\(bridge\) && env\.WHATSAPP_LOCAL_TEST !== "1"/);
  assert.match(worker, /drainBridgeApproved\(shared, bridge, log\)/);
  assert.match(worker, /\}, 15000\);/);
  assert.match(worker, /bridge\.approved\(\)/);
  assert.match(worker, /sendMessage\(jid,/);
  assert.match(worker, /messaging-history\.set/);
  assert.match(worker, /chats\.upsert/);
  assert.match(worker, /contacts\.upsert/);
  assert.match(worker, /message-receipt\.update/);
  assert.match(worker, /bridge\.post\(\{ type: "enviada", messageId: id \}\)/);
  assert.match(worker, /awaitingConfirm\.has\(id\)/);
  assert.match(worker, /scripts: cfg\.scripts/);
});

test("painel: só individual, grupo e @lid fora, fromMe entra", () => {
  assert.equal(isPanelJid("120207@g.us"), false);
  assert.equal(isPanelJid("123456789012345@lid"), false);
  assert.equal(isPanelJid("5511999999999@s.whatsapp.net"), true);
  assert.equal(isPanelJid("status@broadcast"), false);
  const group = syncMessageFromBaileys({
    key: { remoteJid: "120207123456@g.us", id: "X1", fromMe: false,
      participant: "5511988887777@s.whatsapp.net" },
    pushName: "Rafaela", messageTimestamp: 1797956460,
    message: { conversation: "oi" },
  }, true);
  assert.equal(group, null);
  const mine = syncMessageFromBaileys({
    key: { remoteJid: "5511999999999@s.whatsapp.net", id: "X2",
      fromMe: true },
    messageTimestamp: { low: 1797956520 },
    message: { extendedTextMessage: { text: "minha resposta" } },
  });
  assert.equal(mine.fromMe, true);
  assert.equal(mine.body, "minha resposta");
  assert.equal(syncMessageFromBaileys({
    key: { remoteJid: "status@broadcast", id: "X3" },
    message: { conversation: "status" },
  }), null);
  assert.equal(syncChatFromBaileys({
    id: "120207123456@g.us", name: "Família", unreadCount: 2,
    conversationTimestamp: 1797956460,
  }), null);
  const chat = syncChatFromBaileys({
    id: "5511988887777@s.whatsapp.net", unreadCount: 2,
    conversationTimestamp: 1797956460,
  }, "Rafaela");
  assert.equal(chat.name, "Rafaela");
  assert.equal(chat.unreadCount, 2);
});
