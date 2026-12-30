/**
 * Regras puras do worker WhatsApp Auto (testáveis, sem rede).
 * Espelha src/lib/domain/whatsapp-auto.ts do app.
 */

export const NFC_CITIES = ["São José dos Campos", "Jacareí"];

export function isGroupJid(jid) {
  return typeof jid === "string" && jid.endsWith("@g.us");
}

export function phoneFromJid(jid) {
  if (typeof jid !== "string") return "";
  return jid.split("@")[0].split(":")[0].replace(/\D/g, "");
}

/** Só conversa individual; grupo, status e broadcast nunca entram. */
export function shouldHandleJid(jid) {
  if (typeof jid !== "string") return false;
  if (isGroupJid(jid)) return false;
  if (jid === "status@broadcast" || jid.endsWith("@broadcast")) return false;
  return jid.endsWith("@s.whatsapp.net");
}

const STOP_WORDS = ["para de mandar", "não quero mais", "nao quero mais",
  "me tira da lista", "pare de enviar", "não me mande", "nao me mande"];
const HUMAN_WORDS = ["quero falar com humano", "falar com uma pessoa",
  "atendente humano", "quero um humano"];
const ROBOT_WORDS = ["você é um robô", "voce e um robo", "é um robô",
  "e um robo", "é inteligência artificial", "fala com ia", "é um bot"];
const ANGRY_WORDS = ["absurdo", "vergonha", "processar", "procon",
  "nunca mais", "péssimo", "pessimo"];

export function classifyIncoming(text) {
  const t = (text ?? "").toLowerCase();
  return {
    stop: STOP_WORDS.some((w) => t.includes(w)),
    wantsHuman: HUMAN_WORDS.some((w) => t.includes(w)),
    suspectsRobot: ROBOT_WORDS.some((w) => t.includes(w)),
    angry: ANGRY_WORDS.some((w) => t.includes(w)),
    scam: /(c[oó]digo de verifica|confirme o c[oó]digo|pix urgente|clique no link.*banco)/i.test(t),
  };
}

/**
 * Decide o que fazer com uma mensagem recebida.
 * Retorna: ignorar | parar | transferir_humano | notificar_dono |
 * sugerir (piloto) | responder (automático).
 */
export function decideAction({ settings, conversation, flags }) {
  if (flags.stop) return "parar";
  if (settings.emergency_paused) return "notificar_dono";
  if (conversation.human_takeover || conversation.resolved
    || conversation.stage === "bloqueado"
    || conversation.stage === "recusado") return "notificar_dono";
  if (flags.wantsHuman || flags.angry || flags.scam) return "transferir_humano";
  if (flags.suspectsRobot) return "notificar_dono";
  return settings.pilot_approval ? "sugerir" : "responder";
}

export function canOfferNfcOrFideliza(city) {
  if (!city) return false;
  const n = city.trim().toLowerCase();
  return NFC_CITIES.some((c) => c.toLowerCase() === n);
}

/** Limite por hora: conta envios na janela móvel de 60 minutos. */
export function hourlyLimitReached(sentTimestampsMs, limit, nowMs) {
  const windowStart = nowMs - 60 * 60 * 1000;
  return sentTimestampsMs.filter((t) => t > windowStart).length >= limit;
}

/** Atraso humano: base configurada + variação, pausa maior após sequência. */
export function humanDelayMs({ delaySeconds, consecutiveSent, random = Math.random }) {
  const base = Math.max(0, delaySeconds) * 1000;
  const jitter = Math.floor(random() * 20000);
  const extra = consecutiveSent >= 5 ? 120000 : 0;
  return base + jitter + extra;
}

/** Atraso curto e humano antes de enviar aprovada pela ponte: 3–10s. */
export function bridgeDelayMs(random = Math.random) {
  return 3000 + Math.floor(random() * 7000);
}

export const HOUSE_RULES_PROMPT = [
  "Você atende clientes no WhatsApp como o dono do número, natural, sem cara de IA, mensagens curtas.",
  "Abordagem sem 'oi, tudo bem': nome do comércio, problema real que você viu e print com o erro circulado. Sem preço e sem link na abertura.",
  "Preço e link só depois do interesse, usando somente valores oficiais e o que estiver na ficha do cliente. Nunca invente preço, prazo ou resultado.",
  "Fideliza e placa NFC só em São José dos Campos e Jacareí. Pergunte nicho e cidade antes de ofertar.",
  "Desconto, prazo especial ou promessa fora da regra: não ofereça; diga que vai confirmar e aguarde aprovação do dono.",
  "Se o cliente desconfiar que é robô, não negue nem invente: encerre educado e o dono assume com áudio próprio.",
  "Cliente irritado ou pedindo humano: transfira na hora, sem insistir.",
  "Nunca passe telefone pessoal, endereço ou dado interno. Nunca peça código de verificação.",
  "Estude o cliente antes do link: tamanho do comércio, urgência e orçamento, guiando para a oferta que cabe nele sem parecer desconto desesperado.",
  "Persuasão com urgência e escassez verdadeiras, quebrando objeções e mostrando por que importa para aquele cliente.",
].join("\n");

/** Painel: só conversa individual real; grupo e @lid cru nunca entram. */
export function isPanelJid(jid) {
  return typeof jid === "string"
    && /^[0-9]{8,15}@s\.whatsapp\.net$/.test(jid);
}

/** JID individual com sufixo de aparelho -> JID limpo do painel. */
export function normalizePanelJid(jid) {
  if (typeof jid !== "string") return null;
  const m = /^([0-9]{8,15})(?::[0-9]+)?@s\.whatsapp\.net$/.exec(jid.trim());
  return m ? `${m[1]}@s.whatsapp.net` : null;
}

/** Identidade anônima atual do WhatsApp para conversa individual. */
export function isLidJid(jid) {
  return typeof jid === "string"
    && /^[0-9]{1,20}(?::[0-9]+)?@lid$/.test(jid.trim());
}

export function normalizeLidJid(jid) {
  if (!isLidJid(jid)) return null;
  return `${jid.trim().split("@")[0].split(":")[0]}@lid`;
}

/** Grupo, status, broadcast e newsletter: fora sempre, sem resolução. */
export function isExcludedJid(jid) {
  if (typeof jid !== "string") return true;
  const j = jid.trim().toLowerCase();
  return j.endsWith("@g.us") || j.endsWith("@broadcast")
    || j.endsWith("@newsletter") || j === "status@broadcast";
}

/**
 * Resolução lid -> número (27/12/2026): o WhatsApp atual entrega
 * conversa individual como @lid; sem resolver, o painel zerava.
 * O mapa aprende de contatos (lid + jid), do histórico e dos
 * campos alternativos da mensagem/chat. @lid ainda sem número
 * fica em fila pendente com teto e reprocessa quando o mapa
 * aprende. Grupo/status/broadcast/newsletter nunca resolvem.
 */
export const LID_PENDING_MAX = 2000;

export class LidResolver {
  constructor(maxPending = LID_PENDING_MAX) {
    this.map = new Map();
    this.pending = [];
    this.maxPending = maxPending;
    this.droppedPending = 0;
  }

  get size() { return this.map.size; }
  get pendingCount() { return this.pending.length; }

  /** Aprende um par lid->jid; true só se era novo ou mudou. */
  learn(lid, jid) {
    const l = normalizeLidJid(lid);
    const p = normalizePanelJid(jid);
    if (!l || !p) return false;
    if (this.map.get(l) === p) return false;
    this.map.set(l, p);
    return true;
  }

  learnContact(contact) {
    if (!contact || typeof contact !== "object") return 0;
    let learned = 0;
    if (this.learn(contact.lid, contact.jid)) learned += 1;
    if (this.learn(contact.id, contact.jid)) learned += 1;
    if (this.learn(contact.lid, contact.id)) learned += 1;
    return learned;
  }

  learnChat(chat) {
    if (!chat || typeof chat !== "object") return 0;
    let learned = 0;
    if (this.learn(chat.id, chat.jid)) learned += 1;
    if (this.learn(chat.lid, chat.id)) learned += 1;
    if (this.learn(chat.lid, chat.jid)) learned += 1;
    if (this.learn(chat.lidJid, chat.pnJid)) learned += 1;
    if (this.learn(chat.id, chat.pnJid)) learned += 1;
    if (this.learn(chat.lidJid, chat.id)) learned += 1;
    return learned;
  }

  learnMessageKey(key) {
    if (!key || typeof key !== "object") return 0;
    let learned = 0;
    if (this.learn(key.remoteJid, key.remoteJidAlt)) learned += 1;
    if (this.learn(key.remoteJidAlt, key.remoteJid)) learned += 1;
    if (this.learn(key.participant, key.participantAlt)) learned += 1;
    if (this.learn(key.participantAlt, key.participant)) learned += 1;
    return learned;
  }

  /**
   * JID do painel para um JID qualquer: individual direto, @lid
   * pelo mapa ou por candidato alternativo (que também ensina o
   * mapa). Excluído ou @lid desconhecido -> null.
   */
  resolve(jid, altCandidates = []) {
    if (isExcludedJid(jid)) return null;
    const direct = normalizePanelJid(jid);
    if (direct) return direct;
    const lid = normalizeLidJid(jid);
    if (!lid) return null;
    for (const alt of altCandidates ?? []) {
      const panel = normalizePanelJid(alt);
      if (panel) {
        this.learn(lid, panel);
        return panel;
      }
    }
    return this.map.get(lid) ?? null;
  }

  /**
   * Guarda item @lid sem resolução. Dedupe por chave do item;
   * no teto, o mais antigo sai (contado, sem log de identidade).
   */
  enqueuePending(lid, item) {
    const l = normalizeLidJid(lid);
    if (!l || !item) return false;
    const key = item.pendingKey;
    if (key && this.pending.some((p) => p.item.pendingKey === key)) {
      return false;
    }
    this.pending.push({ lid: l, item });
    while (this.pending.length > this.maxPending) {
      this.pending.shift();
      this.droppedPending += 1;
    }
    return true;
  }

  /** Retira e devolve os pendentes cujo lid já resolve. */
  drainResolved() {
    const ready = [];
    const waiting = [];
    for (const entry of this.pending) {
      const jid = this.map.get(entry.lid);
      if (jid) ready.push({ ...entry, jid });
      else waiting.push(entry);
    }
    this.pending = waiting;
    return ready;
  }
}

export function timestampToIso(value) {
  let seconds = 0;
  if (typeof value === "number") seconds = value;
  else if (typeof value === "string") seconds = Number(value);
  else if (value && typeof value === "object") {
    seconds = Number(value.low ?? value.toNumber?.() ?? 0);
  }
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return new Date().toISOString();
  }
  return new Date(seconds * 1000).toISOString();
}

export function unwrapMessage(message) {
  let m = message ?? {};
  for (let i = 0; i < 4; i += 1) {
    const inner = m.ephemeralMessage?.message
      || m.viewOnceMessage?.message || m.viewOnceMessageV2?.message
      || m.documentWithCaptionMessage?.message;
    if (!inner) break;
    m = inner;
  }
  return m;
}

/** Foto, vídeo, áudio, figurinha ou arquivo que dá para baixar. */
export function mediaOf(message) {
  const m = unwrapMessage(message);
  return m.audioMessage || m.imageMessage || m.videoMessage
    || m.ptvMessage || m.documentMessage || m.stickerMessage || null;
}

/** Endereço no mapa quando o WhatsApp informa a posição. */
function locationText(location) {
  const lat = location?.degreesLatitude;
  const lng = location?.degreesLongitude;
  return typeof lat === "number" && typeof lng === "number"
    ? `https://www.google.com/maps?q=${lat},${lng}` : "[localização]";
}

/** Texto de botão, lista, modelo e enquete. */
function otherText(m) {
  return m.buttonsResponseMessage?.selectedDisplayText
    || m.templateButtonReplyMessage?.selectedDisplayText
    || m.listResponseMessage?.title
    || m.buttonsMessage?.contentText
    || m.templateMessage?.hydratedTemplate?.hydratedContentText
    || m.interactiveMessage?.body?.text
    || m.listMessage?.description
    || (m.pollCreationMessage || m.pollCreationMessageV2
      || m.pollCreationMessageV3)?.name
    || null;
}

/**
 * Mensagem do Baileys -> item de sincronização do painel.
 * Aviso interno (troca de chave, sincronização, ajuste da conversa)
 * retorna null: gravado, fazia cada contato salvo virar conversa.
 * Individual @lid resolvido (mapa ou remoteJidAlt/participantAlt
 * do próprio remetente) vira @s.whatsapp.net; grupo, status,
 * broadcast, newsletter e @lid sem resolução retornam null.
 */
export function syncMessageFromBaileys(msg, realtime = false, resolver = null) {
  const key = msg?.key ?? {};
  if (isExcludedJid(key.remoteJid)) return null;
  resolver?.learnMessageKey(key);
  const alts = [key.remoteJidAlt];
  // participantAlt só vale se o participante é o próprio chat
  // individual; em grupo a mensagem já saiu acima.
  if (!key.participant || key.participant === key.remoteJid) {
    alts.push(key.participantAlt);
  }
  const jid = resolver
    ? resolver.resolve(key.remoteJid, alts)
    : (normalizePanelJid(key.remoteJid)
      ?? (isLidJid(key.remoteJid)
        ? alts.map(normalizePanelJid).find(Boolean) ?? null
        : null));
  if (!jid) return null;
  const m = unwrapMessage(msg.message);
  let kind = "texto";
  let body = m.conversation || m.extendedTextMessage?.text || null;
  if (m.audioMessage) { kind = "audio"; body = null; }
  else if (m.imageMessage) { kind = "imagem"; body = m.imageMessage.caption || null; }
  else if (m.videoMessage || m.ptvMessage) {
    kind = "documento"; body = m.videoMessage?.caption || "[vídeo]";
  }
  else if (m.documentMessage) {
    kind = "documento";
    body = m.documentMessage.caption || m.documentMessage.fileName || null;
  } else if (m.stickerMessage) { kind = "imagem"; body = "[figurinha]"; }
  else if (m.locationMessage || m.liveLocationMessage) {
    body = locationText(m.locationMessage || m.liveLocationMessage);
  }
  else if (m.contactMessage || m.contactsArrayMessage) body = "[contato]";
  else if (m.reactionMessage) return null;
  else if (!body) body = otherText(m);
  if (kind === "texto" && !body?.trim()) return null;
  return {
    jid, name: msg.pushName || null,
    externalId: msg.key.id || null,
    fromMe: Boolean(msg.key.fromMe), realtime,
    kind, body, sentAt: timestampToIso(msg.messageTimestamp),
    participantName: null,
    participantPhone: null,
  };
}

/**
 * Chat do Baileys -> conversa do painel. Individual @lid
 * resolvido (mapa ou chat.jid/pnJid) vira @s.whatsapp.net;
 * excluídos e @lid sem resolução retornam null.
 */
export function syncChatFromBaileys(chat, contactName = null, resolver = null) {
  if (!chat || isExcludedJid(chat.id)) return null;
  resolver?.learnChat(chat);
  const alts = [chat.jid, chat.pnJid];
  const jid = resolver
    ? resolver.resolve(chat.id, alts)
    : (normalizePanelJid(chat.id)
      ?? (isLidJid(chat.id)
        ? alts.map(normalizePanelJid).find(Boolean) ?? null
        : null));
  if (!jid) return null;
  const ts = chat.conversationTimestamp;
  // Só conversa que existe no WhatsApp: chat real tem hora da
  // última mensagem. Contato sem conversa não entra no painel.
  const tsSeconds = typeof ts === "object" && ts !== null
    ? Number(ts.low ?? ts.toNumber?.() ?? 0) : Number(ts);
  if (!Number.isFinite(tsSeconds) || tsSeconds <= 0) return null;
  return {
    jid,
    name: chat.name || chat.subject || contactName || null,
    unreadCount: typeof chat.unreadCount === "number"
      ? Math.max(0, chat.unreadCount) : null,
    lastMessageAt: ts ? timestampToIso(ts) : null,
    preview: null, avatarUrl: null,
  };
}

/**
 * Etiquetas do WhatsApp Business (adendo 27/12/2026). Baileys
 * 6.7.x: eventos 'labels.edit' (definição) e 'labels.association'
 * (etiqueta numa conversa); escrita via addLabel (cria/edita a
 * etiqueta), addChatLabel e removeChatLabel.
 */
export function syncLabelFromBaileys(label) {
  if (!label || typeof label.id !== "string" || !label.id) return null;
  const name = typeof label.name === "string" ? label.name.trim() : "";
  // Etiqueta apagada no aparelho chega sem nome e precisa sair da tela.
  if (!name && label.deleted !== true) return null;
  return {
    externalId: label.id.slice(0, 64),
    name: name.slice(0, 120),
    color: typeof label.color === "number"
      ? Math.min(19, Math.max(0, Math.round(label.color))) : null,
    predefinedId: label.predefinedId != null
      ? String(label.predefinedId).slice(0, 32) : null,
    deleted: label.deleted === true,
  };
}

/**
 * Associação etiqueta->conversa do Baileys -> item da ponte.
 * Só conversa individual resolvida (@s.whatsapp.net direto ou
 * @lid pelo mapa); grupo/status/broadcast/newsletter e associação
 * de mensagem ficam fora. @lid sem resolução retorna null e o
 * chamador guarda pendente.
 */
export function syncLabelAssociationFromBaileys(event, resolver = null) {
  const association = event?.association;
  if (!association || association.type !== "label_jid") return null;
  if (event.type !== "add" && event.type !== "remove") return null;
  if (!association.labelId || !association.chatId) return null;
  if (isExcludedJid(association.chatId)) return null;
  const jid = resolver
    ? resolver.resolve(association.chatId)
    : normalizePanelJid(association.chatId);
  if (!jid) return null;
  return {
    jid,
    labelExternalId: String(association.labelId).slice(0, 64),
    action: event.type,
  };
}

/** Conteúdo do envio: texto, ou arquivo com o tipo certo do WhatsApp. */
export function outgoingContent(corpo, midia) {
  if (!midia) return { text: corpo };
  const file = { url: midia.url };
  // Rótulo interno ("[imagem]") nunca vira legenda para o cliente.
  const caption = /^\[(áudio|imagem|documento|vídeo)\]$/.test(corpo)
    ? undefined : corpo;
  if (midia.tipo === "audio") {
    return { audio: file, ptt: true, mimetype: midia.mime === "audio/ogg"
      ? "audio/ogg; codecs=opus" : midia.mime };
  }
  if (midia.tipo === "imagem") return { image: file, caption };
  // MP4/MOV/3GP até 16 MB toca como vídeo; outro formato ou maior
  // vai como documento com a legenda, sem conversão nenhuma.
  if (["video/mp4", "video/quicktime", "video/3gpp"]
      .includes(midia.mime)
    && !(midia.tamanho > 16 * 1024 * 1024)) {
    return { video: file, mimetype: midia.mime, caption };
  }
  return { document: file, mimetype: midia.mime,
    fileName: midia.nome || "arquivo", caption };
}
