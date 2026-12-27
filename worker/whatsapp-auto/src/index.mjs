/**
 * Worker WhatsApp Auto — processo contínuo fora da Vercel.
 * Um worker por sócio/número. QR no terminal na primeira conexão;
 * sessão salva em WHATSAPP_SESSION_DIR (nunca no GitHub).
 * Piloto: resposta da IA nasce 'sugerida' e só sai após aprovação
 * na aba. Emergência/assumir param a IA. Grupos ignorados.
 */
import { createClient } from "@supabase/supabase-js";
import qrcode from "qrcode-terminal";
import {
  bridgeDelayMs, classifyIncoming, decideAction, hourlyLimitReached,
  humanDelayMs, phoneFromJid, shouldHandleJid,
} from "./rules.mjs";
import { aiConfigured, generateReply, transcribeAudio } from "./ai.mjs";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const env = process.env;

/**
 * Ponte com a aba (27/12/2026): WHATSAPP_BRIDGE_URL aponta para
 * /api/whatsapp-auto/worker e WHATSAPP_AGENT_KEY_FILE para o arquivo
 * local com a chave de agente do dono (fora do GitHub, nunca no log).
 * Posta QR, conectado, desconectado e mensagem recebida; no modo
 * ponte (sem WHATSAPP_LOCAL_TEST=1) também busca as aprovadas do
 * dono a cada 15s, envia pelo socket e confirma com "enviada".
 * Sem ponte ou sem chave legível, nada é buscado nem enviado.
 * Emergência bloqueia a aprovação na aba; o que a API devolver
 * como aprovada é o que sai, sem decisão nova aqui.
 */
function bridgeClient(log) {
  const url = env.WHATSAPP_BRIDGE_URL;
  const keyFile = env.WHATSAPP_AGENT_KEY_FILE;
  if (!url || !keyFile) return null;
  let key = "";
  try { key = readFileSync(keyFile, "utf8").trim(); } catch { key = ""; }
  if (!key) {
    log("Ponte sem chave legível no arquivo indicado; só log local.");
    return null;
  }
  const headers = { authorization: `Bearer ${key}` };
  return {
    /** Posta evento; true só com HTTP ok (confirmação de envio usa). */
    async post(event) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { ...headers, "content-type": "application/json" },
          body: JSON.stringify(event),
        });
        log(`Ponte ${event.type}: HTTP ${res.status}`);
        return res.ok;
      } catch (e) {
        log(`Ponte ${event.type} falhou: ${e.message}`);
        return false;
      }
    },
    /** Aprovadas aguardando envio; erro de rede/HTTP vira fila vazia. */
    async approved() {
      try {
        const res = await fetch(url, { method: "GET", headers });
        if (!res.ok) {
          log(`Ponte aprovadas: HTTP ${res.status}`);
          return [];
        }
        const data = await res.json().catch(() => null);
        return Array.isArray(data?.messages) ? data.messages : [];
      } catch (e) {
        log(`Ponte aprovadas falhou: ${e.message}`);
        return [];
      }
    },
  };
}

const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Fila da ponte: envia aprovadas pelo socket conectado, uma por
 * vez, com atraso curto humano, e confirma "enviada" na API.
 * Id já enviado aguardando confirmação nunca é reenviado — só a
 * confirmação é repetida no ciclo seguinte. Falha de envio não
 * marca nada e tenta de novo após 60s, sem martelar o número.
 */
async function drainBridgeApproved(shared, bridge, log) {
  if (shared.draining || !shared.connected || !shared.sock) return;
  shared.draining = true;
  try {
    for (const messageId of [...shared.awaitingConfirm]) {
      const ok = await bridge.post({ type: "enviada", messageId });
      if (ok) shared.awaitingConfirm.delete(messageId);
    }
    const approved = await bridge.approved();
    for (const msg of approved) {
      if (!shared.connected || !shared.sock) break;
      const id = typeof msg?.id === "string" ? msg.id : "";
      const telefone = typeof msg?.telefone === "string"
        ? msg.telefone.replace(/\D/g, "") : "";
      const corpo = typeof msg?.corpo === "string" ? msg.corpo.trim() : "";
      if (!id || telefone.length < 8 || telefone.length > 15 || !corpo) {
        log("Ponte aprovada inválida ignorada (id/telefone/corpo).");
        continue;
      }
      if (shared.awaitingConfirm.has(id)) continue;
      if (Date.now() - (shared.failedAt.get(id) ?? 0) < 60000) continue;
      await sleepMs(bridgeDelayMs());
      if (!shared.connected || !shared.sock) break;
      try {
        await shared.sock.sendMessage(`${telefone}@s.whatsapp.net`,
          { text: corpo });
      } catch (e) {
        shared.failedAt.set(id, Date.now());
        log(`Envio aprovado falhou id=${id}: ${e.message}`);
        continue;
      }
      shared.failedAt.delete(id);
      shared.awaitingConfirm.add(id);
      log(`APROVADA ENVIADA id=${id} telefone=${telefone}`);
      const ok = await bridge.post({ type: "enviada", messageId: id });
      if (ok) shared.awaitingConfirm.delete(id);
    }
  } finally {
    shared.draining = false;
  }
}

/**
 * Ponte e teste local, sem banco direto. Modo ponte (ponte + chave,
 * sem WHATSAPP_LOCAL_TEST=1): eventos para a aba e aprovadas saem
 * pelo socket a cada 15s. WHATSAPP_LOCAL_TEST=1: sem envio nunca,
 * mesmo com a ponte configurada — só QR, status, recebidas e log.
 * `shared` sobrevive à reconexão: um timer só, socket atual e ids
 * já enviados aguardando confirmação não duplicam.
 */
async function localTestMain(shared = {
  sock: null, connected: false, draining: false, timer: null,
  awaitingConfirm: new Set(), failedAt: new Map(),
}) {
  const logPath = env.WHATSAPP_LOCAL_LOG
    || join(homedir(), "workspace", "whatsapp-auto-local.log");
  const qrPath = env.WHATSAPP_QR_PNG
    || join(homedir(), "workspace", "whatsapp-auto-qr.png");
  const log = (line) => {
    const stamp = new Date().toISOString();
    appendFileSync(logPath, `${stamp} ${line}\n`);
    console.log(line);
  };
  const bridge = bridgeClient(log);
  const postBridge = bridge ? bridge.post : null;
  const bridgeMode = Boolean(bridge) && env.WHATSAPP_LOCAL_TEST !== "1";
  const baileys = await import("@whiskeysockets/baileys");
  const QRCode = (await import("qrcode")).default;
  const sessionDir = env.WHATSAPP_SESSION_DIR
    || join(homedir(), "workspace", "whatsapp-auto-session");
  mkdirSync(sessionDir, { recursive: true });
  const { state, saveCreds } = await baileys.useMultiFileAuthState(sessionDir);
  const { version } = await baileys.fetchLatestBaileysVersion().catch(() => ({}));
  const proxyUrl = env.HTTPS_PROXY || env.https_proxy;
  const agent = proxyUrl
    ? new (await import("https-proxy-agent")).HttpsProxyAgent(proxyUrl)
    : undefined;
  const sock = baileys.default({
    auth: state, printQRInTerminal: false, version, agent,
    browser: ["InVertex Solutions", "Chrome", "1.0"],
  });
  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("connection.update", async ({ connection, qr, lastDisconnect }) => {
    if (qr) {
      await QRCode.toFile(qrPath, qr, { width: 512, margin: 2 });
      log(`QR gerado em ${qrPath} (expira em ~20-60s, novo QR é gerado sozinho)`);
      qrcode.generate(qr, { small: true });
      if (postBridge) {
        await postBridge({ type: "qr", qrCode: qr, qrTtlSeconds: 60 });
      }
    }
    if (connection === "open") {
      shared.sock = sock;
      shared.connected = true;
      const phone = phoneFromJid(sock.user?.id) || "?";
      log(`CONECTADO numero=${phone} modo=${bridgeMode ? "ponte" : "local-test sem-envio"}`);
      if (postBridge && phone !== "?") {
        await postBridge({ type: "conectado", phone });
      }
      if (bridgeMode) {
        void drainBridgeApproved(shared, bridge, log)
          .catch((e) => log(`Ponte aprovadas erro: ${e.message}`));
      }
    }
    if (connection === "close") {
      if (shared.sock === sock) shared.connected = false;
      const code = lastDisconnect?.error?.output?.statusCode;
      log(`DESCONECTADO codigo=${code ?? "?"}`);
      if (postBridge && code !== baileys.DisconnectReason.restartRequired) {
        await postBridge({ type: "desconectado" });
      }
      if (code !== baileys.DisconnectReason.loggedOut) {
        setTimeout(() => localTestMain(shared)
          .catch((e) => log(`ERRO ${e.message}`)), 5000);
      } else {
        log("Sessao encerrada no aparelho. Apague a pasta de sessao e escaneie de novo.");
      }
    }
  });
  sock.ev.on("messages.upsert", ({ messages, type }) => {
    if (type !== "notify") return;
    for (const msg of messages) {
      const jid = msg.key.remoteJid;
      if (!shouldHandleJid(jid) || msg.key.fromMe) continue;
      const m = msg.message ?? {};
      const text = m.conversation || m.extendedTextMessage?.text
        || m.imageMessage?.caption || m.documentMessage?.caption
        || (m.audioMessage ? "[audio]" : "[sem texto]");
      log(`RECEBIDA nome=${msg.pushName || "?"} telefone=${phoneFromJid(jid)} texto=${JSON.stringify(text)}`);
      if (postBridge) {
        const kind = m.audioMessage ? "audio"
          : m.imageMessage ? "imagem"
            : m.documentMessage ? "documento" : "texto";
        void postBridge({
          type: "mensagem", phone: phoneFromJid(jid),
          name: msg.pushName || null, kind,
          body: kind === "audio" ? null : text,
          transcription: null, externalId: msg.key.id || null,
        });
      }
    }
  });
  if (bridgeMode && !shared.timer) {
    shared.timer = setInterval(() => {
      void drainBridgeApproved(shared, bridge, log)
        .catch((e) => log(`Ponte aprovadas erro: ${e.message}`));
    }, 15000);
  }
  log(bridgeMode
    ? "Worker ponte iniciado: QR/status/mensagens para a aba; aprovadas enviadas a cada 15s."
    : postBridge
      ? "Worker local-test iniciado: eventos para a aba, sem envio de mensagens."
      : "Worker local-test iniciado: sem banco, sem envio de mensagens.");
}

if (env.WHATSAPP_LOCAL_TEST === "1"
  || (env.WHATSAPP_BRIDGE_URL && env.WHATSAPP_AGENT_KEY_FILE)) {
  localTestMain().catch((e) => { console.error(e); process.exit(1); });
} else {
const ownerId = env.WHATSAPP_OWNER_PROFILE_ID;
if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || !ownerId) {
  console.error("Faltam SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY ou WHATSAPP_OWNER_PROFILE_ID.");
  process.exit(1);
}
const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const sentAt = [];
let consecutiveSent = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function settings() {
  const { data } = await db.from("whatsapp_settings")
    .select("*").eq("owner_profile_id", ownerId).maybeSingle();
  return data ?? { pilot_approval: true, emergency_paused: false,
    delay_seconds: 60, hourly_limit: 30, tone: "" };
}

async function audit(conversationId, action, detail = "") {
  await db.from("whatsapp_audit").insert({
    owner_profile_id: ownerId, conversation_id: conversationId, action, detail,
  });
}

/** Central de notificações do sistema + push se VAPID configurado. */
async function notify(kind, title, body) {
  await db.from("notifications").insert({
    profile_id: ownerId, kind, title, body, link: "/whatsapp-auto",
    event_key: `whatsapp:${kind}:${Date.now()}`,
  }).then(() => undefined, () => undefined);
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return;
  try {
    const webpush = (await import("web-push")).default;
    webpush.setVapidDetails(env.VAPID_SUBJECT || "mailto:contato@example.com",
      env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
    const { data: subs } = await db.from("push_subscriptions")
      .select("endpoint,p256dh,auth").eq("profile_id", ownerId);
    for (const s of subs ?? []) {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ title, body, url: "/whatsapp-auto" }),
      ).catch(() => undefined);
    }
  } catch { /* push é opcional; central já recebeu */ }
}

async function upsertConversation(phone, name) {
  const { data: existing } = await db.from("whatsapp_conversations")
    .select("*").eq("owner_profile_id", ownerId)
    .eq("contact_phone", phone).maybeSingle();
  if (existing) return existing;
  const { data, error } = await db.from("whatsapp_conversations").insert({
    owner_profile_id: ownerId, contact_phone: phone,
    contact_name: name || null, stage: "novo", waiting_owner: true,
  }).select("*").single();
  if (error) throw error;
  await notify("whatsapp_interessado", "Novo interessado no WhatsApp",
    name ? `${name} chamou no WhatsApp.` : "Um cliente novo chamou no WhatsApp.");
  return data;
}

async function sendText(sock, conversation, text, sender = "ia") {
  const cfg = await settings();
  if (hourlyLimitReached(sentAt, cfg.hourly_limit, Date.now())) {
    await audit(conversation.id, "limite_hora", "Envio segurado pelo limite por hora.");
    return false;
  }
  await sleep(humanDelayMs({ delaySeconds: cfg.delay_seconds, consecutiveSent }));
  await sock.sendMessage(`${conversation.contact_phone}@s.whatsapp.net`,
    { text });
  sentAt.push(Date.now());
  consecutiveSent += 1;
  await db.from("whatsapp_messages").insert({
    owner_profile_id: ownerId, conversation_id: conversation.id,
    direction: "enviada", kind: "texto", body: text, sender,
    status: "enviada",
  });
  await db.from("whatsapp_conversations").update({
    waiting_owner: false, waiting_client: true,
    last_message_at: new Date().toISOString(),
  }).eq("id", conversation.id);
  return true;
}

/** Fila do piloto: mensagens aprovadas na aba saem por aqui. */
async function drainApproved(sock) {
  const { data: approved } = await db.from("whatsapp_messages")
    .select("id,body,conversation_id")
    .eq("owner_profile_id", ownerId).eq("status", "aprovada")
    .eq("direction", "enviada").order("created_at").limit(5);
  for (const msg of approved ?? []) {
    const { data: conv } = await db.from("whatsapp_conversations")
      .select("*").eq("id", msg.conversation_id).maybeSingle();
    if (!conv || !msg.body) continue;
    const cfg = await settings();
    if (cfg.emergency_paused || conv.human_takeover) continue;
    const ok = await sendText(sock, conv, msg.body);
    await db.from("whatsapp_messages")
      .update({ status: ok ? "enviada" : "falhou" }).eq("id", msg.id);
  }
}

async function handleIncoming(sock, msg) {
  const jid = msg.key.remoteJid;
  if (!shouldHandleJid(jid) || msg.key.fromMe) return;
  const phone = phoneFromJid(jid);
  const m = msg.message ?? {};
  let kind = "texto";
  let body = m.conversation || m.extendedTextMessage?.text || "";
  let transcription = null;
  if (m.audioMessage) {
    kind = "audio";
    try {
      const { downloadMediaMessage } = await import("@whiskeysockets/baileys");
      const buffer = await downloadMediaMessage(msg, "buffer", {});
      transcription = await transcribeAudio({ buffer });
      body = transcription || "";
    } catch { body = ""; }
  } else if (m.imageMessage) { kind = "imagem"; body = m.imageMessage.caption || ""; }
  else if (m.documentMessage) { kind = "documento"; body = m.documentMessage.caption || ""; }

  const conversation = await upsertConversation(phone, msg.pushName);
  await db.from("whatsapp_messages").insert({
    owner_profile_id: ownerId, conversation_id: conversation.id,
    direction: "recebida", kind, body: body || null, transcription,
    sender: "cliente", status: "recebida", external_id: msg.key.id,
  });
  await db.from("whatsapp_conversations").update({
    waiting_owner: true, waiting_client: false, resolved: false,
    last_message_at: new Date().toISOString(),
  }).eq("id", conversation.id);
  consecutiveSent = 0;

  const cfg = await settings();
  const flags = classifyIncoming(body);
  const action = decideAction({ settings: cfg, conversation, flags });

  if (action === "parar") {
    await db.from("whatsapp_conversations")
      .update({ stage: "bloqueado", waiting_owner: false })
      .eq("id", conversation.id);
    await audit(conversation.id, "pediu_parar", "Cliente pediu para parar; nunca recebe de novo.");
    return;
  }
  if (action === "transferir_humano" || action === "notificar_dono") {
    await db.from("whatsapp_conversations")
      .update({ human_takeover: action === "transferir_humano" })
      .eq("id", conversation.id);
    await notify("whatsapp_humano", "Cliente precisa de você no WhatsApp",
      flags.suspectsRobot
        ? "Cliente desconfiou de robô. Mande um áudio seu para assumir."
        : "Conversa transferida para você.");
    await audit(conversation.id, action, body.slice(0, 200));
    return;
  }
  if (!aiConfigured()) {
    await audit(conversation.id, "sem_ia", "IA sem chave; aguardando o dono.");
    return;
  }
  const { data: recent } = await db.from("whatsapp_messages")
    .select("direction,body").eq("conversation_id", conversation.id)
    .order("created_at", { ascending: false }).limit(12);
  const history = (recent ?? []).reverse()
    .filter((r) => r.body)
    .map((r) => ({ role: r.direction === "recebida" ? "user" : "assistant",
      content: r.body }));
  const reply = await generateReply({
    tone: cfg.tone, conversation, history, scripts: cfg.scripts,
  }).catch(() => null);
  if (!reply) return;
  if (action === "sugerir") {
    await db.from("whatsapp_messages").insert({
      owner_profile_id: ownerId, conversation_id: conversation.id,
      direction: "enviada", kind: "texto", body: reply, sender: "ia",
      status: "sugerida",
    });
    await notify("whatsapp_aprovacao", "Resposta aguardando sua aprovação",
      "A IA preparou uma resposta no piloto.");
  } else {
    await sendText(sock, conversation, reply);
  }
  await audit(conversation.id, action, reply.slice(0, 200));
}

async function main() {
  const baileys = await import("@whiskeysockets/baileys");
  const { state, saveCreds } = await baileys.useMultiFileAuthState(
    env.WHATSAPP_SESSION_DIR || "./session");
  const sock = baileys.default({
    auth: state,
    printQRInTerminal: false,
    browser: ["InVertex Solutions", "Chrome", "1.0"],
  });
  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("connection.update", async ({ connection, qr, lastDisconnect }) => {
    if (qr) {
      console.log("Escaneie o QR com o WhatsApp do número (piloto: secundário):");
      qrcode.generate(qr, { small: true });
      await db.from("whatsapp_sessions").upsert({
        owner_profile_id: ownerId, status: "aguardando_conexao",
      }, { onConflict: "owner_profile_id" });
    }
    if (connection === "open") {
      const now = new Date();
      await db.from("whatsapp_sessions").upsert({
        owner_profile_id: ownerId, status: "conectado",
        phone: phoneFromJid(sock.user?.id),
        connected_at: now.toISOString(),
        expires_at: new Date(now.getTime() + 90 * 864e5).toISOString(),
        last_seen_at: now.toISOString(),
      }, { onConflict: "owner_profile_id" });
      console.log("WhatsApp conectado.");
    }
    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      await db.from("whatsapp_sessions").upsert({
        owner_profile_id: ownerId, status: "desconectado",
        last_seen_at: new Date().toISOString(),
      }, { onConflict: "owner_profile_id" });
      await notify("whatsapp_sessao", "Sessão do WhatsApp caiu",
        "Reconecte escaneando o QR de novo. A fila fica guardada.");
      if (code !== baileys.DisconnectReason.loggedOut) {
        console.log("Reconectando…");
        setTimeout(main, 5000);
      } else {
        console.error("Sessão encerrada no aparelho. Apague a pasta session e escaneie de novo.");
      }
    }
  });
  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;
    for (const msg of messages) {
      await handleIncoming(sock, msg).catch((e) =>
        console.error("Erro ao tratar mensagem:", e.message));
    }
  });
  setInterval(() => drainApproved(sock).catch(() => undefined), 15000);
}

main().catch((e) => { console.error(e); process.exit(1); });
}
