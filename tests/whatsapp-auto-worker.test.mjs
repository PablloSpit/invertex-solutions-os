import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  LidResolver, bridgeDelayMs, canOfferNfcOrFideliza, classifyIncoming,
  decideAction, hourlyLimitReached, humanDelayMs, isExcludedJid,
  isLidJid, isPanelJid, phoneFromJid, shouldHandleJid,
  syncChatFromBaileys, syncMessageFromBaileys, outgoingContent,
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
  assert.match(worker, /bridge\.post\(\{ type: "enviada", messageId: id,/);
  assert.match(worker, /awaitingConfirm\.has\(id\)/);
  assert.match(worker, /scripts: cfg\.scripts/);
});

test("envio de arquivo: tipo certo e rótulo interno nunca vira legenda", () => {
  const midia = (tipo, mime, nome = null) =>
    ({ url: "https://exemplo.test/a", tipo, mime, nome });
  assert.deepEqual(outgoingContent("Oi", undefined), { text: "Oi" });
  assert.deepEqual(outgoingContent("[áudio]", midia("audio", "audio/ogg")),
    { audio: { url: "https://exemplo.test/a" }, ptt: true,
      mimetype: "audio/ogg; codecs=opus" });
  assert.equal(outgoingContent("[imagem]", midia("imagem", "image/png")).caption, undefined);
  assert.equal(outgoingContent("Veja", midia("imagem", "image/png")).caption, "Veja");
  assert.equal(outgoingContent("[documento]",
    midia("documento", "application/pdf", "proposta.pdf")).fileName, "proposta.pdf");
});

test("arquivo só vai para worker que sabe enviar; apagada some sem excluir", () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const route = read("src/app/api/whatsapp-auto/worker/route.ts");
  assert.match(route, /if \(!acceptsMedia\) queue = queue\.is\("media_path", null\)/);
  assert.match(route, /update\(\{ deleted_at: receipt\.at \}\)/);
  const worker = read("worker/whatsapp-auto/src/index.mjs");
  assert.match(worker, /midia=1/);
  assert.match(worker, /sock\.ev\.on\("messages\.delete"/);
  const sql = read("supabase/migrations/202612280067_whatsapp_envio_midia.sql");
  assert.doesNotMatch(sql, /drop (table|column)|delete from|truncate/i);
  assert.match(sql, /storage\.foldername\(name\)\)\[1\] = auth\.uid\(\)::text/);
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
  // Contato sem conversa (sem hora de última mensagem) não entra.
  assert.equal(syncChatFromBaileys({
    id: "5511977776666@s.whatsapp.net", unreadCount: 0,
  }, "Contato"), null);
  assert.equal(chat.name, "Rafaela");
  assert.equal(chat.unreadCount, 2);
});

test("lid resolvido por contato vira número no chat e na mensagem", () => {
  const resolver = new LidResolver();
  const lid = "123456789012345@lid";
  const jid = "5511999999999@s.whatsapp.net";
  assert.equal(isLidJid(lid), true);
  // Sem mapa, @lid não entra (não vira conversa fantasma).
  assert.equal(syncChatFromBaileys({ id: lid, unreadCount: 1 },
    null, resolver), null);
  assert.equal(syncMessageFromBaileys({
    key: { remoteJid: lid, id: "L1", fromMe: false },
    messageTimestamp: 1797956460, message: { conversation: "oi" },
  }, false, resolver), null);
  resolver.learnContact({ id: lid, lid, jid, name: "Cliente" });
  const chat = syncChatFromBaileys({ id: lid, unreadCount: 2,
    conversationTimestamp: 1797956460 }, "Cliente", resolver);
  assert.equal(chat.jid, jid);
  assert.equal(chat.unreadCount, 2);
  const msg = syncMessageFromBaileys({
    key: { remoteJid: lid, id: "L2", fromMe: true },
    messageTimestamp: 1797956520,
    message: { conversation: "resposta" },
  }, false, resolver);
  assert.equal(msg.jid, jid);
  assert.equal(msg.fromMe, true);
});

test("lid resolve por remoteJidAlt, participantAlt e chat.jid", () => {
  const jid = "5511988887777@s.whatsapp.net";
  const byAlt = syncMessageFromBaileys({
    key: { remoteJid: "999888777666555@lid", remoteJidAlt: jid,
      id: "L3", fromMe: false },
    messageTimestamp: 1797956460, message: { conversation: "oi" },
  }, true, new LidResolver());
  assert.equal(byAlt.jid, jid);
  const byParticipantAlt = syncMessageFromBaileys({
    key: { remoteJid: "999888777666555@lid",
      participant: "999888777666555@lid", participantAlt: jid,
      id: "L4", fromMe: false },
    messageTimestamp: 1797956460, message: { conversation: "oi" },
  }, true, new LidResolver());
  assert.equal(byParticipantAlt.jid, jid);
  const chat = syncChatFromBaileys(
    { id: "999888777666555@lid", jid, unreadCount: 0,
      conversationTimestamp: 1797956460 },
    null, new LidResolver());
  assert.equal(chat.jid, jid);
  // Sem resolver, o alternativo da própria mensagem também resolve.
  const noResolver = syncMessageFromBaileys({
    key: { remoteJid: "999888777666555@lid", remoteJidAlt: jid,
      id: "L5", fromMe: false },
    messageTimestamp: 1797956460, message: { conversation: "oi" },
  });
  assert.equal(noResolver.jid, jid);
});

test("grupo, status, broadcast e newsletter fora sempre", () => {
  const resolver = new LidResolver();
  resolver.learn("123456789012345@lid", "5511999999999@s.whatsapp.net");
  for (const jid of ["120207123456@g.us", "status@broadcast",
    "123456789@broadcast", "120207123456@newsletter"]) {
    assert.equal(isExcludedJid(jid), true);
    assert.equal(syncChatFromBaileys({ id: jid }, null, resolver), null);
    assert.equal(syncMessageFromBaileys({
      key: { remoteJid: jid, id: "X9", fromMe: false,
        participant: "123456789012345@lid",
        participantAlt: "5511999999999@s.whatsapp.net" },
      messageTimestamp: 1797956460, message: { conversation: "oi" },
    }, true, resolver), null);
  }
});

test("pendente @lid reprocessa quando o mapa aprende, com teto", () => {
  const resolver = new LidResolver();
  const lid = "123456789012345@lid";
  const jid = "5511999999999@s.whatsapp.net";
  assert.equal(resolver.enqueuePending(lid, {
    kind: "chat", chat: { id: lid }, pendingKey: `chat:${lid}`,
  }), true);
  // Dedupe pela chave do item.
  assert.equal(resolver.enqueuePending(lid, {
    kind: "chat", chat: { id: lid }, pendingKey: `chat:${lid}`,
  }), false);
  assert.equal(resolver.enqueuePending(lid, {
    kind: "message", pendingKey: "msg:L6",
    msg: { key: { remoteJid: lid, id: "L6" } },
  }), true);
  assert.equal(resolver.pendingCount, 2);
  assert.deepEqual(resolver.drainResolved(), []);
  resolver.learnContact({ id: lid, lid, jid });
  const ready = resolver.drainResolved();
  assert.equal(ready.length, 2);
  assert.ok(ready.every((entry) => entry.jid === jid));
  assert.equal(resolver.pendingCount, 0);
  // Teto: o mais antigo sai e a perda é contada.
  const capped = new LidResolver(2);
  for (const n of [1, 2, 3]) {
    capped.enqueuePending(`${100000000000000 + n}@lid`,
      { kind: "chat", pendingKey: `chat:${n}` });
  }
  assert.equal(capped.pendingCount, 2);
  assert.equal(capped.droppedPending, 1);
});

test("worker: resync completo, histórico antigo e log só com contagens", () => {
  const worker = readFileSync(new URL(
    "../worker/whatsapp-auto/src/index.mjs", import.meta.url), "utf8");
  assert.match(worker, /syncFullHistory: true/);
  for (const collection of ["critical_block", "critical_unblock_low",
    "regular_high", "regular_low", "regular"]) {
    assert.match(worker, new RegExp(`"${collection}"`));
  }
  assert.match(worker, /resyncAppState\(APP_STATE_COLLECTIONS, false\)/);
  assert.match(worker, /fetchMessageHistory\(50, entry\.key, entry\.timestamp\)/);
  assert.match(worker, /chats\.phoneNumberShare/);
  assert.match(worker, /Histórico recebido:/);
  assert.match(worker, /lid resolvidos/);
  assert.match(worker, /pendentes/);
  assert.match(worker, /sincronizados/);
  // Log sem nome, telefone ou JID de cliente.
  assert.doesNotMatch(worker, /RECEBIDA nome=/);
  assert.doesNotMatch(worker, /CONECTADO numero=/);
  assert.doesNotMatch(worker, /APROVADA ENVIADA id=\$\{id\} telefone=/);
});
