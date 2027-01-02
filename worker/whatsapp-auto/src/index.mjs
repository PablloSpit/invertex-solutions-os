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
  LidResolver, bridgeDelayMs, classifyIncoming, decideAction,
  hourlyLimitReached, humanDelayMs, isExcludedJid, isLidJid,
  isPanelJid, normalizePanelJid, phoneFromJid, shouldHandleJid,
  syncChatFromBaileys, syncLabelAssociationFromBaileys,
  syncLabelFromBaileys, syncMessageFromBaileys, timestampToIso, outgoingContent,
  mediaOf,
} from "./rules.mjs";
import { aiConfigured, generateReply, transcribeAudio } from "./ai.mjs";
import { randomBytes } from "node:crypto";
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
const SLOT = Math.min(10, Math.max(1, Math.round(Number(env.WHATSAPP_SLOT) || 1)));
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
          body: JSON.stringify({ slot: SLOT, ...event }),
        });
        log(`Ponte ${event.type}: HTTP ${res.status}`);
        return res.ok;
      } catch (e) {
        log(`Ponte ${event.type} falhou: ${e.message}`);
        return false;
      }
    },
    /**
     * Fila da ponte: aprovadas aguardando envio, etiquetas
     * aguardando escrita no WhatsApp e pedido de sincronização
     * (060). Erro de rede/HTTP vira fila vazia.
     */
    /** Mídia real baixada do WhatsApp -> bucket privado via API. */
    async postMedia(externalId, buffer, mime, name) {
      try {
        // Acima de 4 MB o arquivo não passa pela Vercel: vai direto ao bucket.
        if (buffer.length > 4 * 1024 * 1024) {
          const step = (etapa) => fetch(`${url}/media`, {
            method: "POST",
            headers: { ...headers, "content-type": "application/json" },
            body: JSON.stringify({ etapa, externalId, mime,
              size: buffer.length, name: name || "" }),
          });
          const prepared = await step("preparar");
          const data = await prepared.json().catch(() => null);
          if (!prepared.ok || !data?.uploadUrl) return prepared.status;
          const sent = await fetch(data.uploadUrl, { method: "PUT",
            headers: { "content-type": mime, "x-upsert": "true" },
            body: buffer });
          log(`Ponte mídia grande: HTTP ${sent.status}`);
          return sent.ok ? (await step("concluir")).status : 0;
        }
        const res = await fetch(`${url}/media`, {
          method: "POST",
          headers: { ...headers, "content-type": mime,
            "x-external-id": externalId,
            "x-media-name": encodeURIComponent(name || "") },
          body: buffer,
        });
        log(`Ponte mídia: HTTP ${res.status}`);
        return res.status;
      } catch (e) {
        log(`Ponte mídia falhou: ${e.message}`);
        return 0;
      }
    },
    /** Registra erro/transcrição da mídia na mensagem (070). */
    async postMediaStatus(externalId, payload) {
      try {
        const res = await fetch(`${url}/media`, {
          method: "POST",
          headers: { ...headers, "content-type": "application/json" },
          body: JSON.stringify({ externalId, ...payload }),
        });
        return res.status;
      } catch { return 0; }
    },
    async approved() {
      try {
        const res = await fetch(`${url}?slot=${SLOT}&midia=1`, { method: "GET", headers });
        if (!res.ok) {
          log(`Ponte aprovadas: HTTP ${res.status}`);
          return { messages: [], etiquetas: [], sincronizacao: null, pareamento: null, midiasRetry: [] };
        }
        const data = await res.json().catch(() => null);
        return {
          messages: Array.isArray(data?.messages) ? data.messages : [],
          etiquetas: Array.isArray(data?.etiquetas)
            ? data.etiquetas : [],
          sincronizacao: data?.sincronizacao ?? null,
          pareamento: data?.pareamento ?? null,
          midiasRetry: Array.isArray(data?.midiasRetry)
            ? data.midiasRetry : [],
        };
      } catch (e) {
        log(`Ponte aprovadas falhou: ${e.message}`);
        return { messages: [], etiquetas: [], sincronizacao: null, pareamento: null, midiasRetry: [] };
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
/**
 * Código de pareamento: enquanto não registrado, consulta a ponte
 * a cada 10s; se a caixinha pediu código para um número, gera pelo
 * Baileys e posta de volta. Conectado/registrado nunca pede de novo
 * (a sessão não tem prazo). Código nunca vai para o log.
 */
function startPairingPoll(shared, bridge, log, isRegistered) {
  if (!bridge || shared.pairingTimer) return;
  let busy = false;
  shared.pairingTimer = setInterval(async () => {
    if (busy || shared.connected || isRegistered() || !shared.sock) return;
    busy = true;
    try {
      const queue = await bridge.approved();
      const phone = typeof queue.pareamento?.telefone === "string"
        ? queue.pareamento.telefone.replace(/\D/g, "") : "";
      if (phone.length < 12 || phone.length > 15) return;
      if (shared.pairingPhone === phone
        && Date.now() - (shared.pairingAt ?? 0) < 120_000) return;
      const code = await shared.sock.requestPairingCode(phone);
      shared.pairingPhone = phone;
      shared.pairingAt = Date.now();
      await bridge.post({ type: "pairing_code", pairingCode: code });
      log("Código de pareamento gerado e enviado à caixinha.");
    } catch (e) {
      log(`Pareamento falhou: ${e.message}`);
    } finally { busy = false; }
  }, 10_000);
}

async function drainBridgeApproved(shared, bridge, log) {
  if (shared.draining || !shared.connected || !shared.sock) return;
  shared.draining = true;
  try {
    for (const messageId of [...shared.awaitingConfirm]) {
      const ok = await bridge.post({ type: "enviada", messageId,
        externalId: shared.sentIds.get(messageId) });
      if (ok) shared.awaitingConfirm.delete(messageId);
    }
    const queue = await bridge.approved();
    for (const msg of queue.messages) {
      if (!shared.connected || !shared.sock) break;
      const id = typeof msg?.id === "string" ? msg.id : "";
      const telefone = typeof msg?.telefone === "string"
        ? msg.telefone.replace(/\D/g, "") : "";
      const jid = isPanelJid(msg?.jid) ? msg.jid
        : `${telefone}@s.whatsapp.net`;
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
        // Id definido aqui: o eco do próprio envio não vira outra bolha.
        const externalId = `3EB0${randomBytes(9).toString("hex").toUpperCase()}`;
        shared.sentIds.set(id, externalId);
        await shared.sock.sendMessage(jid,
          outgoingContent(corpo, msg.midia), { messageId: externalId });
      } catch (e) {
        shared.failedAt.set(id, Date.now());
        log(`Envio aprovado falhou id=${id}: ${e.message}`);
        continue;
      }
      shared.failedAt.delete(id);
      shared.awaitingConfirm.add(id);
      log(`APROVADA ENVIADA id=${id}`);
      const ok = await bridge.post({ type: "enviada", messageId: id,
        externalId: shared.sentIds.get(id) });
      if (ok) shared.awaitingConfirm.delete(id);
    }
    retryMedia(shared, bridge, log, queue.midiasRetry);
    await applyPendingLabels(shared, bridge, log, queue.etiquetas);
    if (queue.sincronizacao?.id) {
      void runSyncRequest(shared, bridge, log, queue.sincronizacao.id,
        queue.sincronizacao.ancoras)
        .catch((e) => log(`Sincronização pedida erro: ${e.message}`));
    }
  } finally {
    shared.draining = false;
  }
}

/**
 * Escrita de etiqueta de volta ao WhatsApp (060): cria a etiqueta
 * do sistema se preciso (addLabel) e associa/remove na conversa
 * (addChatLabel/removeChatLabel). Confirma cada uma na API; sem
 * confirmação, a tela mantém "aguardando enviar ao WhatsApp".
 */
async function applyPendingLabels(shared, bridge, log, etiquetas) {
  for (const item of etiquetas ?? []) {
    if (!shared.connected || !shared.sock) break;
    const id = typeof item?.id === "string" ? item.id : "";
    const jid = isPanelJid(item?.jid) ? item.jid : null;
    const labelId = typeof item?.labelExternalId === "string"
      ? item.labelExternalId : "";
    if (!id || !jid || !labelId) continue;
    if (Date.now() - (shared.labelFailedAt?.get(id) ?? 0) < 60000) {
      continue;
    }
    try {
      if (item.acao === "remover") {
        await shared.sock.removeChatLabel(jid, labelId);
      } else {
        if (item.criarEtiqueta) {
          await shared.sock.addLabel(jid, {
            id: labelId,
            name: typeof item.labelName === "string"
              ? item.labelName : labelId,
            ...(typeof item.labelColor === "number"
              ? { color: item.labelColor } : {}),
          });
        }
        await shared.sock.addChatLabel(jid, labelId);
      }
      log(`Etiqueta ${item.acao} aplicada id=${id}`);
      await bridge.post({ type: "etiqueta_resultado", id, ok: true });
    } catch (e) {
      shared.labelFailedAt = shared.labelFailedAt ?? new Map();
      shared.labelFailedAt.set(id, Date.now());
      log(`Etiqueta ${item.acao} falhou id=${id}: ${e.message}`);
      await bridge.post({
        type: "etiqueta_resultado", id, ok: false,
        detail: String(e.message).slice(0, 300),
      });
    }
    await sleepMs(800);
  }
}

/**
 * Botão Sincronizar (060): resync do app-state (conversas,
 * contatos e etiquetas), histórico mais antigo das conversas
 * conhecidas e confirmação para o servidor reanalisar tudo por
 * regras locais. Um pedido por vez; reconexão não duplica.
 */
async function runSyncRequest(shared, bridge, log, requestId, anchors = []) {
  if (!shared.connected || !shared.sock) return;
  if (shared.syncRequestId === requestId) return;
  shared.syncRequestId = requestId;
  const sock = shared.sock;
  try {
    await bridge.post({
      type: "sincronizacao_status", id: requestId,
      status: "em_execucao",
    });
    if (typeof sock.resyncAppState === "function") {
      await sock.resyncAppState(APP_STATE_COLLECTIONS, false);
    }
    // Conversa com mídia faltando: pede o histórico a partir da mensagem
    // mais nova; cada Sincronizar seguinte continua de onde parou.
    const sync = ensureSync(shared);
    sync.anchored = sync.anchored ?? new Set();
    for (const a of anchors) {
      const seconds = Math.floor(Date.parse(a?.sentAt) / 1000);
      if (!isPanelJid(a?.jid) || !a.externalId || !(seconds > 0)
        || sync.anchored.has(a.jid)) continue;
      sync.anchored.add(a.jid);
      sync.oldestByJid.set(a.jid, {
        key: { remoteJid: a.jid, id: a.externalId, fromMe: a.fromMe === true },
        timestamp: seconds,
      });
    }
    await fetchOlderHistory(shared, sock, log, true);
    // Dá tempo de os lotes do resync/histórico chegarem e saírem
    // para a API antes de pedir a reanálise completa.
    await sleepMs(8000);
    await flushSync(shared, bridge, log);
    await bridge.post({
      type: "sincronizacao_status", id: requestId,
      status: "concluida",
      detail: "Resync app-state + histórico solicitados.",
    });
    log("Sincronização pedida concluída; servidor reanalisa.");
  } catch (e) {
    await bridge.post({
      type: "sincronizacao_status", id: requestId,
      status: "falhou", detail: String(e.message).slice(0, 300),
    }).catch(() => undefined);
    log(`Sincronização pedida falhou: ${e.message}`);
  } finally {
    if (shared.syncRequestId === requestId) {
      shared.syncRequestId = null;
    }
  }
}


/**
 * Fila de sincronização do painel completo: histórico e tempo real
 * em lotes de 50, com retry sem duplicar (API deduplica por
 * external_id). Nada aqui envia mensagem; só posta para a aba.
 */
function ensureSync(shared) {
  if (!shared.sync) {
    shared.sync = {
      chats: new Map(), messages: new Map(), receipts: [],
      labels: new Map(), labelAssociations: [],
      flushing: false, retryTimer: null, contactNames: new Map(),
      avatarTried: new Set(), avatarQueue: [], avatarRunning: false,
      // @lid -> número + fila pendente; sobrevive à reconexão.
      lidResolver: new LidResolver(),
      // Mensagem mais antiga conhecida por conversa (fetch histórico).
      oldestByJid: new Map(),
    };
  }
  return shared.sync;
}

async function flushSync(shared, bridge, log) {
  const sync = ensureSync(shared);
  if (!bridge || sync.flushing) return;
  sync.flushing = true;
  try {
    while (sync.chats.size || sync.messages.size || sync.receipts.length
      || sync.labels.size || sync.labelAssociations.length) {
      const chats = [...sync.chats.values()].slice(0, 50);
      const messages = [...sync.messages.values()].slice(0, 50);
      const receipts = sync.receipts.slice(0, 50);
      const labels = [...sync.labels.values()].slice(0, 50);
      // Vínculo só vai depois de todas as etiquetas que ele pode citar.
      const labelAssociations = sync.labels.size > 50
        ? [] : sync.labelAssociations.slice(0, 50);
      const ok = await bridge.post({
        type: "sincronizar", chats, messages, receipts,
        labels, labelAssociations,
      });
      if (!ok) {
        if (!sync.retryTimer) {
          sync.retryTimer = setTimeout(() => {
            sync.retryTimer = null;
            void flushSync(shared, bridge, log);
          }, 30000);
        }
        return;
      }
      for (const c of chats) sync.chats.delete(c.jid);
      for (const m of messages) {
        sync.messages.delete(m.externalId || `${m.jid}:${m.sentAt}`);
      }
      sync.receipts.splice(0, receipts.length);
      for (const l of labels) sync.labels.delete(l.externalId);
      sync.labelAssociations.splice(0, labelAssociations.length);
      log(`Sincronizado painel: ${chats.length} conversas, `
        + `${messages.length} mensagens, `
        + `${labels.length + labelAssociations.length} etiquetas.`);
    }
  } finally {
    sync.flushing = false;
  }
}

function enqueueSync(shared, bridge, log, batch) {
  const sync = ensureSync(shared);
  for (const chat of batch.chats ?? []) {
    if (!chat) continue;
    const prev = sync.chats.get(chat.jid);
    sync.chats.set(chat.jid, {
      ...prev, ...chat,
      name: chat.name || prev?.name
        || sync.contactNames.get(chat.jid) || null,
      avatarUrl: chat.avatarUrl || prev?.avatarUrl || null,
      unreadCount: chat.unreadCount ?? prev?.unreadCount ?? null,
      lastMessageAt: chat.lastMessageAt || prev?.lastMessageAt || null,
    });
  }
  for (const msg of batch.messages ?? []) {
    if (!msg) continue;
    sync.messages.set(msg.externalId || `${msg.jid}:${msg.sentAt}`, msg);
  }
  for (const receipt of batch.receipts ?? []) {
    if (receipt) sync.receipts.push(receipt);
  }
  for (const label of batch.labels ?? []) {
    if (label) sync.labels.set(label.externalId, label);
  }
  for (const assoc of batch.labelAssociations ?? []) {
    if (assoc) sync.labelAssociations.push(assoc);
  }
  void flushSync(shared, bridge, log)
    .catch((e) => log(`Sincronização erro: ${e.message}`));
}


/** Foto de perfil real: busca uma vez por contato individual. */
function queueAvatars(shared, bridge, log, jids) {
  const sync = ensureSync(shared);
  for (const jid of jids ?? []) {
    if (!isPanelJid(jid) || sync.avatarTried.has(jid)) continue;
    sync.avatarTried.add(jid);
    sync.avatarQueue.push(jid);
  }
  if (sync.avatarRunning || !bridge) return;
  sync.avatarRunning = true;
  void (async () => {
    try {
      while (sync.avatarQueue.length) {
        const jid = sync.avatarQueue.shift();
        if (!shared.sock || !shared.connected) {
          sync.avatarTried.delete(jid);
          continue;
        }
        try {
          const avatarUrl = await shared.sock
            .profilePictureUrl(jid, "image").catch(() => null);
          if (avatarUrl) {
            enqueueSync(shared, bridge, log, { chats: [{
              jid, name: sync.contactNames.get(jid) || null,
              unreadCount: null, lastMessageAt: null,
              preview: null, avatarUrl,
            }] });
          }
        } catch { /* sem foto: aba mostra a inicial */ }
        await sleepMs(400);
      }
    } finally { sync.avatarRunning = false; }
  })();
}

function timestampSeconds(value) {
  let seconds = 0;
  if (typeof value === "number") seconds = value;
  else if (typeof value === "string") seconds = Number(value);
  else if (value && typeof value === "object") {
    seconds = Number(value.low ?? value.toNumber?.() ?? 0);
  }
  return Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
}

/** Guarda a mensagem mais antiga conhecida de cada conversa. */
function trackOldest(shared, jid, msg) {
  const sync = ensureSync(shared);
  const seconds = timestampSeconds(msg?.messageTimestamp);
  if (!jid || !msg?.key?.id || !seconds) return;
  const current = sync.oldestByJid.get(jid);
  if (current && current.timestamp <= seconds) return;
  if (!current && sync.oldestByJid.size >= 500) return;
  sync.oldestByJid.set(jid, {
    key: {
      remoteJid: msg.key.remoteJid, id: msg.key.id,
      fromMe: Boolean(msg.key.fromMe),
      ...(msg.key.participant
        ? { participant: msg.key.participant } : {}),
    },
    timestamp: seconds,
  });
}

/**
 * Aprende lid->número e nome de um contato; devolve o JID do
 * painel quando conhecido. Nome fica indexado pelo número e
 * pelo @lid para casar com chat/mensagem em qualquer formato.
 */
function rememberContact(shared, contact) {
  const sync = ensureSync(shared);
  const resolver = sync.lidResolver;
  resolver.learnContact(contact);
  const panelJid = normalizePanelJid(contact?.jid)
    || normalizePanelJid(contact?.id)
    || resolver.resolve(contact?.lid ?? contact?.id);
  const name = contact?.name || contact?.notify
    || contact?.verifiedName;
  if (name) {
    if (panelJid) sync.contactNames.set(panelJid, name);
    if (contact?.id) sync.contactNames.set(contact.id, name);
    if (contact?.lid) sync.contactNames.set(contact.lid, name);
  }
  return panelJid;
}

/**
 * Chats do Baileys -> painel. Individual @lid resolvido entra
 * como número; @lid sem resolução espera na fila pendente;
 * grupo/status/broadcast/newsletter ficam fora sempre.
 * Retorna só contagens (log nunca leva nome/telefone/JID).
 */
function processChats(shared, bridge, log, chats) {
  const sync = ensureSync(shared);
  const resolver = sync.lidResolver;
  const counts = { synced: 0, resolvedLid: 0, pending: 0, excluded: 0 };
  const items = [];
  for (const chat of chats ?? []) {
    if (!chat?.id || isExcludedJid(chat.id)) {
      counts.excluded += 1;
      continue;
    }
    resolver.learnChat(chat);
    const resolved = resolver.resolve(chat.id, [chat.jid, chat.pnJid]);
    const name = (resolved && sync.contactNames.get(resolved))
      || sync.contactNames.get(chat.id) || null;
    const item = syncChatFromBaileys(chat, name, resolver);
    if (item) {
      if (!item.name) item.name = sync.contactNames.get(item.jid) || null;
      items.push(item);
      counts.synced += 1;
      if (isLidJid(chat.id)) counts.resolvedLid += 1;
    } else if (isLidJid(chat.id)) {
      if (resolver.enqueuePending(chat.id, {
        kind: "chat", chat, pendingKey: `chat:${chat.id}`,
      })) counts.pending += 1;
    } else {
      counts.excluded += 1;
    }
  }
  if (items.length) {
    enqueueSync(shared, bridge, log, { chats: items });
    queueAvatars(shared, bridge, log, items.map((i) => i.jid));
  }
  return counts;
}

/**
 * Mídia real (áudio/imagem/vídeo/documento): baixa do WhatsApp e
 * manda para a API guardar no bucket privado. Uma por vez, teto
 * 16 MB. Falha NÃO morre em silêncio (070): tenta de novo com
 * espera crescente até 5 vezes, registra o erro na mensagem e
 * guarda a mensagem para o botão "tentar de novo" da tela.
 * Áudio baixado (recebido, enviado ou sincronizado) é transcrito
 * internamente; sem chave, fica pendente de configuração.
 */
const MEDIA_MAX_ATTEMPTS = 5;
const MEDIA_BACKOFF_MS = [2000, 5000, 15000, 45000, 120000];
function queueMedia(shared, bridge, log, rawMessages, resetAttempts = false) {
  if (!bridge?.postMedia) return;
  const sync = ensureSync(shared);
  sync.mediaQueue = sync.mediaQueue ?? [];
  sync.mediaSeen = sync.mediaSeen ?? new Set();
  sync.mediaFailed = sync.mediaFailed ?? new Map();
  sync.mediaAttempts = sync.mediaAttempts ?? new Map();
  for (const msg of rawMessages ?? []) {
    const id = msg?.key?.id;
    const media = mediaOf(msg?.message);
    if (!id || !media) continue;
    if (resetAttempts) {
      sync.mediaAttempts.delete(id);
      sync.mediaSeen.delete(id);
    }
    if (sync.mediaSeen.has(id)) continue;
    sync.mediaSeen.add(id);
    sync.mediaQueue.push(msg);
  }
  if (sync.mediaRunning) return;
  sync.mediaRunning = true;
  void (async () => {
    const fail = async (msg, erro, retryable = true) => {
      const id = msg.key.id;
      const attempts = (sync.mediaAttempts.get(id) ?? 0) + 1;
      sync.mediaAttempts.set(id, attempts);
      sync.mediaFailed.set(id, msg);
      await bridge.postMediaStatus?.(id,
        { etapa: "erro", erro, tentativas: attempts });
      log(`Mídia não baixou (tentativa ${attempts}): ${erro}`);
      if (retryable && attempts < MEDIA_MAX_ATTEMPTS) {
        const wait = MEDIA_BACKOFF_MS[attempts - 1] ?? 120000;
        setTimeout(() => {
          sync.mediaSeen.delete(id);
          queueMedia(shared, bridge, log, [msg]);
        }, wait).unref?.();
      }
    };
    try {
      while (sync.mediaQueue.length) {
        const msg = sync.mediaQueue.shift();
        if (!shared.sock || !shared.connected) {
          sync.mediaQueue.unshift(msg);
          await sleepMs(10000);
          continue;
        }
        try {
          const { downloadMediaMessage } =
            await import("@whiskeysockets/baileys");
          const quiet = () => undefined;
          // Mídia antiga já saiu do servidor do WhatsApp: pede ao
          // celular para mandar de novo antes de desistir.
          const buffer = await downloadMediaMessage(msg, "buffer", {}, {
            logger: { info: quiet, debug: quiet, warn: quiet,
              error: quiet, trace: quiet },
            reuploadRequest: shared.sock.updateMediaMessage,
          });
          if (!buffer?.length) {
            await fail(msg, "O WhatsApp não entregou o arquivo agora.");
            continue;
          }
          if (buffer.length > 16 * 1024 * 1024) {
            await fail(msg,
              "Arquivo maior que 16 MB; não cabe no sistema.", false);
            continue;
          }
          const media = mediaOf(msg.message) ?? {};
          const mime = String(media.mimetype || "")
            .split(";")[0].trim().toLowerCase();
          const status = await bridge.postMedia(
            msg.key.id, buffer, mime, media.fileName || "");
          if (status === 409) {
            await fail(msg, "Mensagem ainda sincronizando.");
          } else if (status === 400) {
            await fail(msg,
              "Tipo de arquivo não aceito pelo sistema.", false);
          } else if (status === 0 || status >= 500) {
            await fail(msg, "Falha ao guardar a mídia; tentando de novo.");
          } else {
            sync.mediaFailed.delete(msg.key.id);
            sync.mediaAttempts.delete(msg.key.id);
            // Áudio de qualquer direção é transcrito para a IA
            // entender; sem chave, pendente de configuração.
            if (mime.startsWith("audio/")) {
              try {
                const transcription = await transcribeAudio({ buffer });
                await bridge.postMediaStatus?.(msg.key.id, transcription
                  ? { etapa: "transcricao", estado: "transcrita",
                    transcricao: transcription }
                  : { etapa: "transcricao",
                    estado: "pendente_configuracao" });
              } catch (e) {
                await bridge.postMediaStatus?.(msg.key.id,
                  { etapa: "transcricao", estado: "erro" });
                log(`Transcrição falhou: ${e.message}`);
              }
            }
          }
        } catch {
          await fail(msg, "Não deu para baixar do WhatsApp agora.");
        }
        await sleepMs(600);
      }
    } finally { sync.mediaRunning = false; }
  })();
}

/** Botão "tentar de novo" (070): reenfileira o que o worker guarda. */
function retryMedia(shared, bridge, log, externalIds) {
  const sync = ensureSync(shared);
  sync.mediaFailed = sync.mediaFailed ?? new Map();
  for (const id of externalIds ?? []) {
    const msg = sync.mediaFailed.get(id);
    if (msg) {
      queueMedia(shared, bridge, log, [msg], true);
    } else {
      // Worker reiniciou e não guarda mais a mensagem: erro honesto
      // na tela em vez de placeholder eterno; Sincronizar rebusca.
      void bridge.postMediaStatus?.(id, { etapa: "erro",
        erro: "Mídia não está mais no serviço; use Sincronizar.",
        tentativas: 0 });
    }
  }
}

/** Mensagens do Baileys -> painel, mesmo critério dos chats. */
function processMessages(shared, bridge, log, messages, realtime) {
  const sync = ensureSync(shared);
  const resolver = sync.lidResolver;
  const counts = { synced: 0, resolvedLid: 0, pending: 0, excluded: 0 };
  const items = [];
  for (const msg of messages ?? []) {
    const remoteJid = msg?.key?.remoteJid;
    if (!remoteJid || isExcludedJid(remoteJid)) {
      counts.excluded += 1;
      continue;
    }
    const item = syncMessageFromBaileys(msg, realtime, resolver);
    if (item) {
      if (!item.name) item.name = sync.contactNames.get(item.jid) || null;
      items.push(item);
      counts.synced += 1;
      if (isLidJid(remoteJid)) counts.resolvedLid += 1;
      trackOldest(shared, item.jid, msg);
    } else if (isLidJid(remoteJid)) {
      if (resolver.enqueuePending(remoteJid, {
        kind: "message", msg, realtime,
        pendingKey: msg.key.id ? `msg:${msg.key.id}` : null,
      })) counts.pending += 1;
    } else {
      counts.excluded += 1;
    }
  }
  if (items.length) {
    enqueueSync(shared, bridge, log, { messages: items });
    queueAvatars(shared, bridge, log, items.map((i) => i.jid));
    const mediaIds = new Set(items
      .filter((i) => i.kind !== "texto")
      .map((i) => i.externalId));
    queueMedia(shared, bridge, log,
      (messages ?? []).filter((m) => mediaIds.has(m?.key?.id)));
  }
  return counts;
}

/** Reprocessa pendentes @lid cujo número o mapa acabou de aprender. */
function drainPendingLid(shared, bridge, log) {
  const sync = ensureSync(shared);
  const resolver = sync.lidResolver;
  const ready = resolver.drainResolved();
  if (!ready.length) return 0;
  const chats = [];
  const messages = [];
  const labelAssociations = [];
  for (const { item, jid } of ready) {
    if (item.kind === "chat") {
      const chat = syncChatFromBaileys(item.chat,
        sync.contactNames.get(jid)
          || sync.contactNames.get(item.chat.id) || null, resolver);
      if (chat) chats.push(chat);
    } else if (item.kind === "label") {
      const assoc = syncLabelAssociationFromBaileys(
        item.event, resolver);
      if (assoc) labelAssociations.push(assoc);
    } else if (item.kind === "message") {
      const msg = syncMessageFromBaileys(
        item.msg, item.realtime, resolver);
      if (msg) {
        if (!msg.name) msg.name = sync.contactNames.get(msg.jid) || null;
        messages.push(msg);
        trackOldest(shared, msg.jid, item.msg);
      }
    }
  }
  if (chats.length || messages.length || labelAssociations.length) {
    enqueueSync(shared, bridge, log,
      { chats, messages, labelAssociations });
    queueAvatars(shared, bridge, log,
      [...chats, ...messages].map((i) => i.jid));
  }
  log(`Pendentes @lid reprocessados: ${chats.length + messages.length} `
    + `sincronizados, ${resolver.pendingCount} ainda pendentes.`);
  return chats.length + messages.length;
}

const APP_STATE_COLLECTIONS = [
  "critical_block", "critical_unblock_low",
  "regular_high", "regular_low", "regular",
];
const HISTORY_FETCH_MAX_CHATS = 30;
const HISTORY_FETCH_PAUSE_MS = 1500;

/**
 * Histórico mais antigo das conversas individuais conhecidas:
 * 50 mensagens antes da mais antiga conhecida, com pausa entre
 * chamadas e teto por conexão. A resposta chega pelo evento
 * messaging-history.set e entra pelo mesmo caminho (com
 * resolução @lid). Sem chave conhecida, nada é pedido.
 */
async function fetchOlderHistory(shared, sock, log, force = false) {
  const sync = ensureSync(shared);
  const entries = [...sync.oldestByJid.values()]
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, HISTORY_FETCH_MAX_CHATS);
  if (typeof sock?.fetchMessageHistory !== "function") return;
  if (!entries.length && !force) return;
  shared.historyFetchDoneSock = sock;
  let requested = 0;
  let failed = 0;
  for (const entry of entries) {
    if (!shared.connected || shared.sock !== sock) break;
    try {
      await sock.fetchMessageHistory(50, entry.key, entry.timestamp);
      requested += 1;
    } catch {
      failed += 1;
    }
    await sleepMs(HISTORY_FETCH_PAUSE_MS);
  }
  log(`Histórico antigo: ${requested} conversas solicitadas, `
    + `${failed} falhas.`);
}

/** Agenda a busca de histórico antigo uma vez por conexão. */
function scheduleHistoryFetch(shared, sock, log, delayMs = 15000) {
  if (shared.historyFetchDoneSock === sock) return;
  if (shared.historyFetchTimer) clearTimeout(shared.historyFetchTimer);
  shared.historyFetchTimer = setTimeout(() => {
    shared.historyFetchTimer = null;
    if (!shared.connected || shared.sock !== sock) return;
    void fetchOlderHistory(shared, sock, log)
      .catch(() => log("Histórico antigo: falha ao solicitar."));
  }, delayMs);
}

/**
 * Ao conectar: resync do app-state de todas as coleções (traz
 * chats/contatos atuais, incluindo pares lid->número) sem
 * derrubar o worker se falhar, e agenda o histórico antigo.
 * Histórico completo de conta nova continua vindo do
 * syncFullHistory na conexão por QR; aqui é complemento.
 */
async function resyncOnConnect(shared, sock, log) {
  if (shared.resyncSock === sock) return;
  shared.resyncSock = sock;
  try {
    if (typeof sock.resyncAppState === "function") {
      await sock.resyncAppState(APP_STATE_COLLECTIONS, false);
      log(`Resync app-state: ${APP_STATE_COLLECTIONS.length} coleções.`);
    }
  } catch {
    log("Resync app-state falhou; worker segue conectado.");
  }
  scheduleHistoryFetch(shared, sock, log);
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
  awaitingConfirm: new Set(), failedAt: new Map(), sentIds: new Map(),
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
    || join(homedir(), "workspace",
      SLOT === 1 ? "whatsapp-auto-session" : `whatsapp-auto-session-${SLOT}`);
  mkdirSync(sessionDir, { recursive: true });
  const { state, saveCreds } = await baileys.useMultiFileAuthState(sessionDir);
  const { version } = await baileys.fetchLatestBaileysVersion().catch(() => ({}));
  // Proxy/IP próprio desta telinha: cadastrado no sistema (ponte,
  // só dono do slot) ou WHATSAPP_PROXY_SLOT_<n>. Sem proxy, usa o
  // IP do servidor — aviso honesto, nada de proxy público inseguro.
  let proxyUrl = env[`WHATSAPP_PROXY_SLOT_${SLOT}`] || env.HTTPS_PROXY || env.https_proxy;
  if (bridge) {
    const cfg = await bridge.approved().catch(() => null);
    if (cfg?.proxyUrl) proxyUrl = cfg.proxyUrl;
  }
  log(proxyUrl ? `Painel ${SLOT}: proxy próprio configurado (endereço não exibido).`
    : `Painel ${SLOT}: sem proxy próprio, usando IP do servidor.`);
  const agent = proxyUrl
    ? (proxyUrl.startsWith("socks")
      ? new (await import("socks-proxy-agent")).SocksProxyAgent(proxyUrl)
      : new (await import("https-proxy-agent")).HttpsProxyAgent(proxyUrl))
    : undefined;
  const sock = baileys.default({
    auth: state, printQRInTerminal: false, version, agent,
    syncFullHistory: true,
    browser: ["InVertex Solutions", "Chrome", "1.0"],
  });
  sock.ev.on("creds.update", saveCreds);
  shared.sock = sock;
  startPairingPoll(shared, bridge, log,
    () => Boolean(state.creds?.registered));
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
      log(`CONECTADO modo=${bridgeMode ? "ponte" : "local-test sem-envio"}`);
      if (postBridge && phone !== "?") {
        await postBridge({ type: "conectado", phone });
      }
      void resyncOnConnect(shared, sock, log)
        .catch(() => log("Resync ao conectar falhou; worker segue."));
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
  // Painel completo: histórico, conversas, contatos, mensagens
  // (incluindo as do dono pelo celular) e recibos para a aba.
  sock.ev.on("messaging-history.set", (history) => {
    const sync = ensureSync(shared);
    // Contatos primeiro: pares lid->número resolvem o lote inteiro.
    for (const contact of history.contacts ?? []) {
      rememberContact(shared, contact);
    }
    drainPendingLid(shared, bridge, log);
    const chatCounts = processChats(
      shared, bridge, log, history.chats ?? []);
    const msgCounts = processMessages(
      shared, bridge, log, history.messages ?? [], false);
    drainPendingLid(shared, bridge, log);
    log(`Histórico recebido: ${(history.chats ?? []).length} chats, `
      + `${(history.messages ?? []).length} mensagens; `
      + `lid resolvidos ${chatCounts.resolvedLid + msgCounts.resolvedLid}, `
      + `pendentes ${sync.lidResolver.pendingCount}, `
      + `sincronizados ${chatCounts.synced} conversas e `
      + `${msgCounts.synced} mensagens.`);
    scheduleHistoryFetch(shared, sock, log, 8000);
  });
  const onChats = (chats) => {
    processChats(shared, bridge, log, chats ?? []);
    drainPendingLid(shared, bridge, log);
  };
  sock.ev.on("chats.upsert", onChats);
  sock.ev.on("chats.update", onChats);
  // WhatsApp compartilhou o número de um @lid: aprende e reprocessa.
  sock.ev.on("chats.phoneNumberShare", ({ lid, jid } = {}) => {
    ensureSync(shared).lidResolver.learn(lid, jid);
    drainPendingLid(shared, bridge, log);
  });
  const onContacts = (contacts) => {
    // Contato só ensina nome e par @lid->número. Nunca vira
    // conversa: painel mostra só conversa que existe no WhatsApp.
    for (const contact of contacts ?? []) {
      rememberContact(shared, contact);
    }
    drainPendingLid(shared, bridge, log);
  };
  sock.ev.on("contacts.upsert", onContacts);
  sock.ev.on("contacts.update", onContacts);
  sock.ev.on("messages.upsert", ({ messages, type }) => {
    const realtime = type === "notify";
    const ownEchoes = new Set(shared.sentIds.values());
    const counts = processMessages(shared, bridge, log,
      (messages ?? []).filter((m) => !ownEchoes.has(m?.key?.id)), realtime);
    drainPendingLid(shared, bridge, log);
    if (counts.resolvedLid || counts.pending) {
      log(`Mensagens: ${counts.synced} sincronizadas, `
        + `lid resolvidos ${counts.resolvedLid}, `
        + `pendentes ${ensureSync(shared).lidResolver.pendingCount}.`);
    }
  });
  // Etiquetas do WhatsApp Business: definição e associação por
  // conversa para a aba/flutuante (filtro por etiqueta).
  sock.ev.on("labels.edit", (label) => {
    const item = syncLabelFromBaileys(label);
    if (item) enqueueSync(shared, bridge, log, { labels: [item] });
  });
  sock.ev.on("labels.association", (event) => {
    const sync = ensureSync(shared);
    const item = syncLabelAssociationFromBaileys(
      event, sync.lidResolver);
    if (item) {
      enqueueSync(shared, bridge, log, { labelAssociations: [item] });
      return;
    }
    const chatId = event?.association?.chatId;
    if (isLidJid(chatId)) {
      sync.lidResolver.enqueuePending(chatId, {
        kind: "label", event,
        pendingKey: `label:${event.association.labelId}:${chatId}`,
      });
    }
  });
  sock.ev.on("messages.update", (updates) => {
    const receipts = [];
    for (const update of updates ?? []) {
      const status = update.update?.status;
      // Apagada para todos: o Baileys avisa com conteúdo nulo.
      if (update.key?.id && update.update?.message === null) {
        receipts.push({ externalId: update.key.id, status: "apagada",
          at: new Date().toISOString() });
        continue;
      }
      if (!update.key?.id || typeof status !== "number") continue;
      // Baileys: 3 entregue, 4 lida, 5 reproduzida.
      if (status >= 4) {
        receipts.push({ externalId: update.key.id, status: "lida",
          at: new Date().toISOString() });
      } else if (status === 3) {
        receipts.push({ externalId: update.key.id, status: "entregue",
          at: new Date().toISOString() });
      }
    }
    if (receipts.length) {
      enqueueSync(shared, bridge, log, { receipts });
    }
  });
  // Apagada só neste número: também some do painel.
  sock.ev.on("messages.delete", (event) => {
    const receipts = (event?.keys ?? []).filter((key) => key?.id)
      .map((key) => ({ externalId: key.id, status: "apagada",
        at: new Date().toISOString() }));
    if (receipts.length) enqueueSync(shared, bridge, log, { receipts });
  });
  sock.ev.on("message-receipt.update", (updates) => {
    const receipts = [];
    for (const update of updates ?? []) {
      if (!update.key?.id) continue;
      if (update.receipt?.readTimestamp) {
        receipts.push({ externalId: update.key.id, status: "lida",
          at: timestampToIso(update.receipt.readTimestamp) });
      } else if (update.receipt?.receiptTimestamp) {
        receipts.push({ externalId: update.key.id, status: "entregue",
          at: timestampToIso(update.receipt.receiptTimestamp) });
      }
    }
    if (receipts.length) {
      enqueueSync(shared, bridge, log, { receipts });
    }
  });
  // Vigia de 30 min: sinal de vida + estado real para a aba.
  // Sessão que cai sem logout religa sozinha no connection.update;
  // encerrada no aparelho, a aba mostra Reconectar (QR/código).
  if (postBridge && !shared.watchdog) {
    shared.watchdog = setInterval(() => {
      void postBridge({ type: "vigia",
        connected: Boolean(shared.connected) })
        .catch(() => undefined);
    }, 30 * 60 * 1000);
  }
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
    profile_id: ownerId, kind, title, body, link: "/whatsapp-ia",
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
        JSON.stringify({ title, body, url: "/whatsapp-ia" }),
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
  // Individual @lid com número alternativo entra pelo número;
  // grupo/status/broadcast/newsletter seguem fora.
  const jid = normalizePanelJid(msg.key.remoteJid)
    ?? (isLidJid(msg.key.remoteJid)
      ? normalizePanelJid(msg.key.remoteJidAlt) : null);
  if (!jid || !shouldHandleJid(jid) || msg.key.fromMe) return;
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
        expires_at: null,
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
