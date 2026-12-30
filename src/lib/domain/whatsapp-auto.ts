/**
 * Aba WhatsApp Auto — regras puras (Fase 1, 27/12/2026).
 * Especificação aprovada por Pabllo: funcionário 24h no número do
 * próprio sócio, sessão separada por dono, piloto aprovando cada
 * resposta antes de liberar automático. Nada aqui simula conexão:
 * o QR real depende do worker (fase posterior).
 */

export const WHATSAPP_DEFAULT_DELAY_SECONDS = 60;
export const WHATSAPP_DEFAULT_HOURLY_LIMIT = 30;

/** Cidades onde Fideliza e placa NFC podem ser ofertados por enquanto. */
export const WHATSAPP_NFC_CITIES = ["São José dos Campos", "Jacareí"] as const;

export type WhatsappSessionStatus =
  | "aguardando_conexao" | "conectado" | "desconectado" | "expirado";
export type WhatsappStage =
  | "novo" | "qualificando" | "interessado" | "aguardando_pagamento"
  | "fechado" | "suporte" | "recusado" | "bloqueado";
export type WhatsappTag =
  | "quente" | "aguardando_pagamento" | "suporte" | "fechado"
  | "interessado" | "comprou";
export type WhatsappMessageDirection = "recebida" | "enviada";
export type WhatsappMessageKind = "texto" | "audio" | "imagem" | "documento";
/** Arquivos que a conversa envia; o bucket aceita a mesma lista. */
const WHATSAPP_FILE_TYPES: Record<string, string> = {
  "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/mp4": "m4a",
  "audio/x-m4a": "m4a", "audio/aac": "aac", "audio/wav": "wav",
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
  "image/gif": "gif", "video/mp4": "mp4", "video/quicktime": "mov",
  "video/webm": "webm", "application/pdf": "pdf", "text/plain": "txt",
  "text/csv": "csv", "application/zip": "zip",
  "application/x-zip-compressed": "zip", "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
};
export const WHATSAPP_FILE_MAX_BYTES = 16 * 1024 * 1024;

export function whatsappFileExtension(mime: string): string | null {
  return WHATSAPP_FILE_TYPES[mime] ?? null;
}
/** Vídeo segue como documento, igual ao que chega do WhatsApp. */
export function whatsappFileKind(mime: string): Exclude<WhatsappMessageKind, "texto"> {
  if (mime.startsWith("audio/")) return "audio";
  return ["image/jpeg", "image/png", "image/webp"].includes(mime)
    ? "imagem" : "documento";
}
export function whatsappFileError(
  file: { size: number; type: string },
): string | null {
  if (!file.size) return "O arquivo está vazio.";
  if (file.size > WHATSAPP_FILE_MAX_BYTES) return "O arquivo passa de 16 MB.";
  return whatsappFileExtension(file.type)
    ? null : "Este tipo de arquivo não pode ser enviado.";
}
export type WhatsappSender = "ia" | "humano" | "cliente";
export type WhatsappMessageStatus =
  | "sugerida" | "aprovada" | "recusada" | "enviada" | "recebida" | "falhou";

export const WHATSAPP_STAGE_LABELS: Record<WhatsappStage, string> = {
  novo: "Novo", qualificando: "Qualificando", interessado: "Interessado",
  aguardando_pagamento: "Aguardando pagamento", fechado: "Fechado",
  suporte: "Suporte", recusado: "Recusado", bloqueado: "Bloqueado",
};
export const WHATSAPP_TAG_LABELS: Record<WhatsappTag, string> = {
  quente: "Quente", aguardando_pagamento: "Aguardando pagamento",
  suporte: "Suporte", fechado: "Fechado",
  interessado: "Interessado", comprou: "Comprou",
};
/** Cor (0-19 do WhatsApp) de cada etiqueta oficial do sistema. */
export const WHATSAPP_TAG_COLORS: Record<WhatsappTag, number> = {
  quente: 3, aguardando_pagamento: 5, suporte: 8, fechado: 2,
  interessado: 6, comprou: 1,
};
export const WHATSAPP_SESSION_LABELS: Record<WhatsappSessionStatus, string> = {
  aguardando_conexao: "Aguardando conexão", conectado: "Conectado",
  desconectado: "Desconectado", expirado: "Conexão vencida",
};

export interface WhatsappSettings {
  pilotApproval: boolean;
  emergencyPaused: boolean;
  delaySeconds: number;
  hourlyLimit: number;
  monthlyAiCapCents: number | null;
  tone: string;
  scripts?: WhatsappScripts;
}
export const DEFAULT_WHATSAPP_SETTINGS: WhatsappSettings = {
  pilotApproval: true, emergencyPaused: false,
  delaySeconds: WHATSAPP_DEFAULT_DELAY_SECONDS,
  hourlyLimit: WHATSAPP_DEFAULT_HOURLY_LIMIT,
  monthlyAiCapCents: null, tone: "",
};

/** Temperatura do lead sempre entre 0 e 10, inteiro. */
export function clampTemperature(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(10, Math.max(0, Math.round(n)));
}

export function temperatureLabel(value: number): string {
  const t = clampTemperature(value);
  if (t >= 8) return "Quente";
  if (t >= 5) return "Morno";
  return "Frio";
}

/** Etiquetas válidas, sem repetição, na ordem da lista oficial. */
export function normalizeTags(values: unknown): WhatsappTag[] {
  if (!Array.isArray(values)) return [];
  const allowed = Object.keys(WHATSAPP_TAG_LABELS) as WhatsappTag[];
  return allowed.filter((tag) => values.includes(tag));
}

/** Fideliza e placa NFC só nas duas cidades, por enquanto. */
export function canOfferNfcOrFideliza(city: string | null | undefined): boolean {
  if (!city) return false;
  const normalized = city.trim().toLowerCase();
  return WHATSAPP_NFC_CITIES.some((c) => c.toLowerCase() === normalized);
}

export interface WhatsappConversationSummary {
  stage: WhatsappStage;
  temperature: number;
  tags: WhatsappTag[];
  humanTakeover: boolean;
  resolved: boolean;
  waitingOwner: boolean;
  waitingClient: boolean;
  closedToday: boolean;
}

export interface WhatsappPanelCounts {
  active: number; waitingOwner: number;
  waitingClient: number; salesToday: number;
}

/** Números do painel a partir das conversas reais (zero sem dado). */
export function whatsappPanelCounts(
  conversations: WhatsappConversationSummary[],
): WhatsappPanelCounts {
  const open = conversations.filter((c) => !c.resolved
    && c.stage !== "recusado" && c.stage !== "bloqueado");
  return {
    active: open.length,
    waitingOwner: open.filter((c) => c.waitingOwner).length,
    waitingClient: open.filter((c) => c.waitingClient && !c.waitingOwner).length,
    salesToday: conversations.filter((c) => c.closedToday).length,
  };
}

/**
 * A IA pode responder agora? Emergência, conversa assumida, resolvida
 * ou bloqueada param tudo; no piloto, a resposta nasce sugerida e só
 * sai após aprovação do dono.
 */
export function whatsappReplyMode(input: {
  settings: WhatsappSettings;
  humanTakeover: boolean; resolved: boolean; stage: WhatsappStage;
}): "pausado" | "sugerir" | "automatico" {
  if (input.settings.emergencyPaused || input.humanTakeover
    || input.resolved || input.stage === "bloqueado"
    || input.stage === "recusado") return "pausado";
  return input.settings.pilotApproval ? "sugerir" : "automatico";
}

/**
 * Evento que o worker posta na API ponte (27/12/2026): QR atual,
 * conectado, desconectado ou mensagem recebida. Validação pura —
 * telefone só dígitos, textos com teto, tipo conhecido. Nada aqui
 * envia mensagem: resposta continua piloto sugerida na aba.
 */
export function cleanWhatsappSlot(v: unknown): number { const n = typeof v === "number" ? Math.round(v) : 1; return n >= 1 && n <= 10 ? n : 1; }
export type WhatsappWorkerEvent =
  | { type: "qr"; slot: number; qrCode: string; qrExpiresAt: string }
  | { type: "pairing_code"; slot: number; pairingCode: string; pairingExpiresAt: string }
  | { type: "conectado"; slot: number; phone: string }
  | { type: "desconectado"; slot: number }
  | {
      type: "mensagem"; slot: number; phone: string; name: string | null;
      kind: WhatsappMessageKind; body: string | null;
      transcription: string | null; externalId: string | null;
    };

const WORKER_KINDS: WhatsappMessageKind[] =
  ["texto", "audio", "imagem", "documento"];

function cleanPhone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const digits = value.replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}
function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text ? text.slice(0, max) : null;
}

export function parseWhatsappWorkerEvent(
  input: unknown, nowIso: string,
): { event?: WhatsappWorkerEvent; error?: string } {
  if (!input || typeof input !== "object") {
    return { error: "Evento inválido." };
  }
  const raw = input as Record<string, unknown>;
  const slot = cleanWhatsappSlot(raw.slot);
  if (raw.type === "qr") {
    const qrCode = typeof raw.qrCode === "string" ? raw.qrCode.trim() : "";
    if (!qrCode || qrCode.length > 2048) return { error: "QR inválido." };
    const seconds = typeof raw.qrTtlSeconds === "number"
      && Number.isFinite(raw.qrTtlSeconds)
      ? Math.min(300, Math.max(5, Math.round(raw.qrTtlSeconds))) : 60;
    return {
      event: {
        type: "qr", slot, qrCode,
        qrExpiresAt: new Date(
          new Date(nowIso).getTime() + seconds * 1000).toISOString(),
      },
    };
  }
  if (raw.type === "pairing_code") {
    const code = typeof raw.pairingCode === "string"
      ? raw.pairingCode.replace(/[^A-Za-z0-9]/g, "").toUpperCase() : "";
    if (code.length < 6 || code.length > 12) {
      return { error: "Código de pareamento inválido." };
    }
    return { event: { type: "pairing_code", slot, pairingCode: code,
      pairingExpiresAt: new Date(
        new Date(nowIso).getTime() + 180_000).toISOString() } };
  }
  if (raw.type === "conectado") {
    const phone = cleanPhone(raw.phone);
    if (!phone) return { error: "Telefone inválido." };
    return { event: { type: "conectado", slot, phone } };
  }
  if (raw.type === "desconectado") return { event: { type: "desconectado", slot } };
  if (raw.type === "mensagem") {
    const phone = cleanPhone(raw.phone);
    if (!phone) return { error: "Telefone inválido." };
    const kind = WORKER_KINDS.includes(raw.kind as WhatsappMessageKind)
      ? raw.kind as WhatsappMessageKind : "texto";
    return {
      event: {
        type: "mensagem", slot, phone,
        name: cleanText(raw.name, 120), kind,
        body: cleanText(raw.body, 10000),
        transcription: cleanText(raw.transcription, 10000),
        externalId: cleanText(raw.externalId, 200),
      },
    };
  }
  return { error: "Tipo de evento desconhecido." };
}

/** QR ainda vale para escanear? Sem validade gravada, não mostra. */
export function whatsappQrValido(
  qrCode: string | null, qrExpiresAt: string | null, nowIso: string,
): boolean {
  if (!qrCode || !qrExpiresAt) return false;
  return new Date(qrExpiresAt).getTime() > new Date(nowIso).getTime();
}

/**
 * Sincronização do painel (27/12/2026): worker posta em lote só
 * conversas individuais reais (@s.whatsapp.net), mensagens do
 * histórico e em tempo real (incluindo as que o dono mandou pelo
 * celular) e recibos. Grupo, @lid, status, broadcast e newsletter
 * nunca entram — pedido de Pabllo após a foto do painel com grupos
 * e duplicadas. A IA só atende quem chamou primeiro/lead aprovado.
 */
export interface WhatsappSyncChat {
  jid: string; phone: string; name: string | null; isGroup: boolean;
  unreadCount: number | null; lastMessageAt: string | null;
  preview: string | null; avatarUrl: string | null;
}
export interface WhatsappSyncMessage {
  jid: string; phone: string; name: string | null; isGroup: boolean;
  externalId: string | null; fromMe: boolean; realtime: boolean;
  kind: WhatsappMessageKind; body: string | null; sentAt: string;
  participantName: string | null; participantPhone: string | null;
}
export interface WhatsappSyncReceipt {
  externalId: string; status: "entregue" | "lida" | "apagada"; at: string;
}
/** Etiqueta do WhatsApp Business (labels.edit do Baileys). */
export interface WhatsappSyncLabel {
  externalId: string; name: string; color: number | null;
  predefinedId: string | null; deleted: boolean;
}
/** Etiqueta numa conversa (labels.association, tipo label_jid). */
export interface WhatsappSyncLabelAssociation {
  jid: string; phone: string; labelExternalId: string;
  action: "add" | "remove";
}
export interface WhatsappSyncBatch {
  chats: WhatsappSyncChat[]; messages: WhatsappSyncMessage[];
  receipts: WhatsappSyncReceipt[];
  labels: WhatsappSyncLabel[];
  labelAssociations: WhatsappSyncLabelAssociation[];
}
export const WHATSAPP_SYNC_MAX_CHATS = 200;
export const WHATSAPP_SYNC_MAX_MESSAGES = 200;
export const WHATSAPP_SYNC_MAX_RECEIPTS = 200;
export const WHATSAPP_SYNC_MAX_LABELS = 100;
export const WHATSAPP_SYNC_MAX_LABEL_ASSOCIATIONS = 200;

const JID_RE = /^[0-9]{8,15}@s\.whatsapp\.net$/;

export function parseWhatsappJid(value: unknown):
  { jid: string; phone: string; isGroup: boolean } | null {
  if (typeof value !== "string") return null;
  const jid = value.trim().toLowerCase();
  if (!JID_RE.test(jid)) return null;
  const user = jid.split("@")[0].split(":")[0];
  return { jid, phone: user, isGroup: false };
}

function cleanIso(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return fallback;
  // Relógio torto não joga conversa para o futuro distante.
  const cap = new Date(fallback).getTime() + 24 * 60 * 60 * 1000;
  return new Date(Math.min(time, cap)).toISOString();
}
function cleanCount(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.min(99999, Math.max(0, Math.round(value)));
}

export function parseWhatsappSyncBatch(
  input: unknown, nowIso: string,
): { batch?: WhatsappSyncBatch; error?: string } {
  if (!input || typeof input !== "object") {
    return { error: "Lote inválido." };
  }
  const raw = input as Record<string, unknown>;
  if (raw.type !== "sincronizar") return { error: "Tipo desconhecido." };
  const rawChats = Array.isArray(raw.chats) ? raw.chats : [];
  const rawMessages = Array.isArray(raw.messages) ? raw.messages : [];
  const rawReceipts = Array.isArray(raw.receipts) ? raw.receipts : [];
  const rawLabels = Array.isArray(raw.labels) ? raw.labels : [];
  const rawAssociations = Array.isArray(raw.labelAssociations)
    ? raw.labelAssociations : [];
  if (rawChats.length > WHATSAPP_SYNC_MAX_CHATS
    || rawMessages.length > WHATSAPP_SYNC_MAX_MESSAGES
    || rawReceipts.length > WHATSAPP_SYNC_MAX_RECEIPTS
    || rawLabels.length > WHATSAPP_SYNC_MAX_LABELS
    || rawAssociations.length > WHATSAPP_SYNC_MAX_LABEL_ASSOCIATIONS) {
    return { error: "Lote grande demais." };
  }
  const chats: WhatsappSyncChat[] = [];
  for (const item of rawChats) {
    if (!item || typeof item !== "object") continue;
    const c = item as Record<string, unknown>;
    const parsed = parseWhatsappJid(c.jid);
    if (!parsed) continue;
    chats.push({
      ...parsed,
      name: cleanText(c.name, 160),
      unreadCount: cleanCount(c.unreadCount),
      lastMessageAt: typeof c.lastMessageAt === "string"
        ? cleanIso(c.lastMessageAt, nowIso) : null,
      preview: cleanText(c.preview, 300),
      avatarUrl: typeof c.avatarUrl === "string"
        && /^https:\/\//.test(c.avatarUrl) && c.avatarUrl.length <= 1000
        ? c.avatarUrl : null,
    });
  }
  let notices = 0;
  const messages: WhatsappSyncMessage[] = [];
  for (const item of rawMessages) {
    if (!item || typeof item !== "object") continue;
    const m = item as Record<string, unknown>;
    const parsed = parseWhatsappJid(m.jid);
    if (!parsed) continue;
    const kind = WORKER_KINDS.includes(m.kind as WhatsappMessageKind)
      ? m.kind as WhatsappMessageKind : "texto";
    if (isWhatsappNotice(kind, cleanText(m.body, 10000))) {
      notices += 1;
      continue;
    }
    messages.push({
      ...parsed,
      name: cleanText(m.name, 160),
      externalId: cleanText(m.externalId, 200),
      fromMe: m.fromMe === true,
      realtime: m.realtime === true,
      kind, body: cleanText(m.body, 10000),
      sentAt: cleanIso(m.sentAt, nowIso),
      participantName: cleanText(m.participantName, 160),
      participantPhone: cleanPhone(m.participantPhone),
    });
  }
  const receipts: WhatsappSyncReceipt[] = [];
  for (const item of rawReceipts) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const externalId = cleanText(r.externalId, 200);
    if (!externalId) continue;
    if (r.status !== "entregue" && r.status !== "lida"
      && r.status !== "apagada") continue;
    receipts.push({
      externalId, status: r.status, at: cleanIso(r.at, nowIso),
    });
  }
  const labels: WhatsappSyncLabel[] = [];
  for (const item of rawLabels) {
    if (!item || typeof item !== "object") continue;
    const l = item as Record<string, unknown>;
    const externalId = cleanText(l.externalId, 64);
    // Etiqueta apagada no aparelho chega sem nome.
    const name = cleanText(l.name, 120)
      ?? (l.deleted === true ? "Etiqueta" : null);
    if (!externalId || !name) continue;
    labels.push({
      externalId, name,
      color: typeof l.color === "number" && Number.isFinite(l.color)
        ? Math.min(19, Math.max(0, Math.round(l.color))) : null,
      predefinedId: cleanText(l.predefinedId, 32),
      deleted: l.deleted === true,
    });
  }
  const labelAssociations: WhatsappSyncLabelAssociation[] = [];
  for (const item of rawAssociations) {
    if (!item || typeof item !== "object") continue;
    const a = item as Record<string, unknown>;
    const parsed = parseWhatsappJid(a.jid);
    const labelExternalId = cleanText(a.labelExternalId, 64);
    if (!parsed || !labelExternalId) continue;
    if (a.action !== "add" && a.action !== "remove") continue;
    labelAssociations.push({
      jid: parsed.jid, phone: parsed.phone, labelExternalId,
      action: a.action,
    });
  }
  // Lote só com avisos internos é aceito vazio: recusar faria o serviço
  // reenviar o mesmo lote para sempre.
  if (!notices && !chats.length && !messages.length && !receipts.length
    && !labels.length && !labelAssociations.length) {
    return { error: "Lote vazio." };
  }
  return { batch: { chats, messages, receipts, labels,
    labelAssociations } };
}

/** Rótulo interno gravado no lugar do texto -> nome mostrado na tela. */
const WHATSAPP_MEDIA_NAMES: Record<string, string> = {
  "[áudio]": "Áudio", "[imagem]": "Foto", "[vídeo]": "Vídeo",
  "[documento]": "Documento", "[figurinha]": "Figurinha",
  "[localização]": "Localização", "[contato]": "Contato",
};

/**
 * Aviso interno do WhatsApp (chave trocada, contato sincronizado): não é
 * mensagem. Antes era gravado como "[mensagem]" e fazia cada contato
 * salvo aparecer como conversa.
 */
export const WHATSAPP_NOTICE_BODY = "[mensagem]";
export function isWhatsappNotice(
  kind: WhatsappMessageKind, body: string | null | undefined,
): boolean {
  const text = body?.trim();
  return kind === "texto" && (!text || text === WHATSAPP_NOTICE_BODY);
}

/** O serviço do WhatsApp dá sinal a cada minuto; 5 sem sinal é parado. */
export function whatsappServiceStopped(
  lastSeenAt: string | null | undefined, nowMs: number,
): boolean {
  return !lastSeenAt || nowMs - new Date(lastSeenAt).getTime() > 5 * 60_000;
}

/** O aparelho guarda o número da etiqueta em um inteiro pequeno. */
export function isWhatsappLabelId(value: string): boolean {
  return /^\d{1,6}$/.test(value);
}
/** Começa em 101 para nunca renomear uma etiqueta que já é do dono. */
export function nextWhatsappLabelId(used: string[]): string {
  return String(Math.max(100, ...used.filter(isWhatsappLabelId)
    .map(Number)) + 1);
}

/** Prévia da lista a partir da mensagem (mídia vira rótulo curto). */
export function whatsappPreview(
  kind: WhatsappMessageKind, body: string | null,
): string {
  const media = body ? WHATSAPP_MEDIA_NAMES[body.trim()] : undefined;
  if (media) return media;
  if (body?.trim()) return body.trim().slice(0, 300);
  if (kind === "audio") return "Áudio";
  if (kind === "imagem") return "Foto";
  if (kind === "documento") return "Documento";
  return "Mensagem";
}

/** Regras da casa exibidas na aba e aplicadas na configuração. */
export const WHATSAPP_HOUSE_RULES = [
  "Abordagem sem “oi, tudo bem”: nome do comércio, problema real que você viu e print com o erro circulado. Sem preço e sem link na abertura.",
  "Fideliza e placa NFC só em São José dos Campos e Jacareí, por enquanto.",
  "Desconto, prazo especial ou promessa fora da regra só com a sua aprovação.",
  "Nunca inventar preço, prazo ou resultado: só valores oficiais e o que estiver na ficha do cliente.",
  "Cliente que pediu para parar nunca recebe de novo. Grupo não é atendido, só conversa individual.",
] as const;

/** Guia da IA: script é instrução de condução, nunca texto fixo. */
export const WHATSAPP_AI_GUIDE_RULES = [
  "O script é guia de condução: adapte palavras, ordem e tamanho ao que o cliente escreveu; nunca copie o script como resposta pronta.",
  "Responda primeiro o que o cliente perguntou, depois avance uma etapa por vez: abertura, qualificação, apresentação, oferta, objeção, fechamento.",
  "Preço, desconto, promessa, prazo especial e contrato só com aprovação do dono; sem dado oficial, pergunte ou chame o dono.",
  "Áudio do banco só quando o contexto encaixa: envie como gravado na hora, com presença de gravação e espera proporcional à duração, sem anunciar que é áudio pronto.",
] as const;
/** Espera natural antes do áudio sair (gravação simulada pelo tempo real). */
export function whatsappAudioNaturalDelaySeconds(
  durationSeconds: number | null | undefined,
): number {
  const d = Number(durationSeconds);
  if (!Number.isFinite(d) || d <= 0) return 8;
  return Math.min(90, Math.max(4, Math.round(d) + 2));
}
/** Áudio de demonstração/teste: sai do banco; áudio real do dono fica. */
export function isWhatsappDemoAudio(
  title: string | null | undefined, context?: string | null,
): boolean {
  return /demonstra|fict[ií]cio|exemplo de teste/i
    .test(`${title ?? ""} ${context ?? ""}`);
}

/** Scripts guiados por produto (27/12/2026, pedido de Pabllo). */
export type WhatsappProduct =
  | "sites" | "otimizacao" | "placa_nfc" | "fideliza"
  | "link_inteligente" | "mini_apps";
export interface WhatsappProductScript {
  abertura: string; qualificacao: string; apresentacao: string;
  oferta: string; objecoes: string; fechamento: string;
  followup: string; recusa: string; humano: string;
}
export type WhatsappScripts =
  Record<WhatsappProduct, WhatsappProductScript>;
export const WHATSAPP_PRODUCT_LABELS: Record<WhatsappProduct, string> = {
  sites: "Sites", otimizacao: "Otimização Google",
  placa_nfc: "Placa NFC", fideliza: "Comércio Fideliza",
  link_inteligente: "Link inteligente", mini_apps: "Mini apps",
};
export const WHATSAPP_SCRIPT_MAX = 4000;
export const WHATSAPP_SCRIPT_FIELDS: {
  id: keyof WhatsappProductScript; label: string;
}[] = [
  { id: "abertura", label: "Abertura (nome do comércio + dor real + print, sem “oi, tudo bem”, sem preço e sem link)" },
  { id: "qualificacao", label: "Perguntas de qualificação" },
  { id: "apresentacao", label: "Apresentação / PDF antes do preço" },
  { id: "oferta", label: "Oferta e preços oficiais" },
  { id: "objecoes", label: "Quebra de objeções" },
  { id: "fechamento", label: "Fechamento e link de pagamento" },
  { id: "followup", label: "Follow-up em 2 dias" },
  { id: "recusa", label: "Recusa e reativação em 60 dias" },
  { id: "humano", label: "Transferir para humano / desconfiança de robô" },
];
const BASE = {
  abertura: "Abrir pelo nome do comércio, mostrar o problema real que viu e mandar print com o erro circulado. Sem “oi, tudo bem”, sem preço e sem link na abertura.",
  apresentacao: "Antes do preço, enviar a apresentação em PDF e mostrar o que o comércio ganha. Só falar de valor depois do interesse.",
  followup: "Sem retorno em 2 dias, mandar mensagem nova ligada à conversa, sem repetir a abertura.",
  recusa: "Recusou: agradecer, registrar o motivo e reativar em 60 dias. Terceira recusa bloqueia. Pediu para parar: nunca mais abordar.",
  humano: "Cliente irritado, pedindo humano ou desconfiando de robô: não negar nem inventar, pausar e avisar o dono para mandar áudio próprio.",
};
export const DEFAULT_WHATSAPP_SCRIPTS: WhatsappScripts = {
  sites: { ...BASE,
    qualificacao: "Perguntar nicho, cidade, se já tem site, de onde vêm os clientes e o que mais trava a venda hoje.",
    oferta: "Site profissional a partir dos valores oficiais da área de Links (R$ 997 cheio; ofertas menores só conforme o tamanho do comércio e a conversa, sem parecer desconto desesperado). Nunca inventar preço, prazo ou resultado.",
    objecoes: "Caro: mostrar o custo de não ser encontrado e a opção que cabe. Sem tempo: o material é coletado com ele, sem travar a rotina. Já tem Instagram: Instagram não substitui site no Google.",
    fechamento: "Estudar conversa, tamanho do comércio, urgência e orçamento antes do link. Enviar o link de pagamento oficial da área de Links, confirmar só após pagamento confirmado e perguntar se o cliente tem referência de site ou explicar o que gostaria (link, print, cores, estilo, animações); site responsivo celular/tablet/computador." },
  otimizacao: { ...BASE,
    qualificacao: "Perguntar cidade, como está o perfil no Google Maps, avaliações, fotos, horário e se aparece nas buscas do bairro.",
    oferta: "Otimização Google: entrada R$ 297 + R$ 117/mês. Nunca garantir posição, venda ou avaliação.",
    objecoes: "Já aparece no Maps: aparecer não é estar bem posicionado nem completo. Sem avaliações: mostrar como pedir do jeito certo, sem avaliação falsa.",
    fechamento: "Enviar link oficial da entrada, explicar a mensalidade de 30 dias e pedir acesso só pelo gerenciador, nunca a senha do cliente." },
  placa_nfc: { ...BASE,
    qualificacao: "Confirmar a cidade antes de ofertar: placa NFC e Fideliza só em São José dos Campos e Jacareí, por enquanto. Perguntar fluxo de clientes e se já tem programa de fidelidade.",
    oferta: "Fideliza: instalação com plaquinha R$ 297 + R$ 97/mês. Placa NFC avulsa R$ 85, duas por R$ 150. Só nas duas cidades.",
    objecoes: "Cliente não volta: cartão no celular do cliente lembra do comércio. Papelzinho some: o digital fica na carteira do Google.",
    fechamento: "Agendar visita presencial nas duas cidades ou enviar link oficial. Confirmar só após pagamento confirmado." },
  link_inteligente: { ...BASE,
    qualificacao: "Perguntar o que vende, como recebe pedidos hoje, cidade e se precisa de agendamento, vitrine ou catálogo.",
    oferta: "Link inteligente / mini app conforme a necessidade do comércio. Sem valor fechado na conversa: confirmar a oferta oficial com o dono antes de passar preço.",
    objecoes: "Já tem link na bio: o link inteligente qualifica, captura o lead e organiza o pedido, não é só uma lista de botões.",
    fechamento: "Mostrar a prévia aprovada pelo dono antes de enviar. Link de pagamento só o oficial da área de Links." },
  fideliza: { ...BASE,
    qualificacao: "Confirmar cidade (São José dos Campos ou Jacareí), fluxo de retorno e se usa cartão de papel hoje.",
    oferta: "Comércio Fideliza: instalação R$ 297 + R$ 97/mês, cartão na carteira do Google do cliente. Só nas duas cidades.",
    objecoes: "Papel some e cliente esquece: o cartão digital fica no celular e lembra do comércio.",
    fechamento: "Agendar instalação ou enviar link oficial. Confirmar só após pagamento confirmado." },
  mini_apps: { ...BASE,
    qualificacao: "Perguntar o que vende, pedidos/agendamento hoje, cidade e o que o cliente precisa fazer no mini app.",
    oferta: "Mini app conforme a necessidade do comércio. Sem valor fechado na conversa: confirmar oferta oficial com o dono antes de preço.",
    objecoes: "Já tem Instagram: mini app organiza pedido, vitrine e captura, não é só perfil.",
    fechamento: "Mostrar prévia aprovada pelo dono antes de enviar. Pagamento só pelo link oficial." },
};

/** Roteiros falados para gravar no banco de áudios (teleprompter).
 * Texto para ler em voz alta, por serviço e etapa, sem promessa
 * inventada. O guia da IA continua sendo DEFAULT_WHATSAPP_SCRIPTS;
 * aqui é o que o dono fala no áudio. */
export const WHATSAPP_AUDIO_ROTEIROS: WhatsappScripts = {
  sites: {
    abertura: "Oi, tudo bem? Aqui é o Pablo, da InVertex. Eu dei uma olhada no seu comércio e percebi um ponto que pode estar fazendo você perder cliente no Google. Posso te mostrar rapidinho o que eu vi?",
    qualificacao: "Pra eu entender melhor: hoje os seus clientes chegam mais pelo Instagram, pelo Google ou por indicação? E o que mais trava a sua venda hoje?",
    apresentacao: "Eu te mandei uma apresentação curtinha pra você ver como ficaria um site profissional do seu comércio, com botão de WhatsApp, serviços e localização. Dá uma olhada e me fala o que achou.",
    oferta: "O site completo fica em novecentos e noventa e sete reais, e dependendo do tamanho do comércio a gente consegue uma condição menor. Inclui domínio por um ano e você acompanha tudo antes de ir ao ar.",
    objecoes: "Eu entendo a preocupação com o valor. Pensa assim: se o site trouxer um cliente a mais por mês, ele já se paga. E você não precisa mexer em nada, a gente monta tudo pra você.",
    fechamento: "Se fizer sentido pra você, eu te mando o link oficial de pagamento e já começo a montar. Você tem alguma referência de site que gosta, ou prefere que eu monte no estilo do seu comércio?",
    followup: "Oi, passando pra saber se você conseguiu ver a apresentação que te mandei. Se quiser, eu te explico em dois minutos como ficaria pro seu comércio, sem compromisso.",
    recusa: "Sem problema, obrigado pelo seu tempo. Se um dia quiser melhorar a presença do comércio no Google, é só me chamar por aqui.",
    humano: "Sou eu mesmo falando com você, o Pablo. Se preferir, a gente continua por áudio ou eu te ligo rapidinho, como ficar melhor pra você.",
  },
  otimizacao: {
    abertura: "Oi, tudo bem? Aqui é o Pablo, da InVertex. Vi o perfil do seu comércio no Google Maps e tem alguns pontos incompletos que podem estar escondendo você de quem procura na região. Posso te mostrar?",
    qualificacao: "Hoje o seu perfil no Google tem fotos atualizadas, horário certinho e avaliações? Você aparece quando alguém busca o seu serviço aqui no bairro?",
    apresentacao: "Te mandei um material mostrando como fica um perfil otimizado: fotos, serviços, horário, rota e botão de contato. É isso que o cliente vê antes de decidir onde ir.",
    oferta: "A otimização do perfil fica em duzentos e noventa e sete reais de entrada, mais cento e dezessete por mês de acompanhamento. Eu não prometo posição no Google, prometo o perfil completo e cuidado todo mês.",
    objecoes: "Aparecer no Maps não é o mesmo que estar bem posicionado e completo. Perfil sem foto, sem serviço e sem avaliação perde pro concorrente do lado, mesmo você sendo melhor.",
    fechamento: "Pra começar, eu te mando o link oficial da entrada e depois você me coloca só como gerenciador do perfil. Nunca preciso da sua senha, tá bom?",
    followup: "Oi, conseguiu ver o material do perfil no Google? Se quiser, eu te mostro em dois minutos o que está faltando no seu perfil hoje.",
    recusa: "Tudo bem, obrigado pela atenção. Quando quiser cuidar do perfil no Google, me chama aqui que a gente retoma.",
    humano: "Sou eu mesmo, o Pablo, falando com você. Se preferir continuar por áudio, sem problema nenhum.",
  },
  placa_nfc: {
    abertura: "Oi, tudo bem? Aqui é o Pablo, da InVertex. Trabalho com placa NFC e cartão de fidelidade digital aqui em São José dos Campos e Jacareí. Posso te mostrar como funciona pro seu comércio?",
    qualificacao: "Hoje os seus clientes voltam com que frequência? Você usa cartãozinho de papel ou algum programa de fidelidade?",
    apresentacao: "Te mandei uma apresentação mostrando a plaquinha no balcão: o cliente aproxima o celular e cai direto na avaliação, no WhatsApp ou no cartão de fidelidade dele.",
    oferta: "A placa NFC avulsa fica em oitenta e cinco reais, duas por cento e cinquenta. E o Fideliza completo, com instalação, fica em duzentos e noventa e sete mais noventa e sete por mês.",
    objecoes: "O cartão de papel some na carteira. O digital fica no celular do cliente, na carteira do Google, e lembra ele de voltar. É isso que faz diferença.",
    fechamento: "Se quiser, eu agendo uma visita rápida aí no comércio pra instalar e deixar tudo funcionando, ou te mando o link oficial. O que prefere?",
    followup: "Oi, passando pra saber se viu a apresentação da plaquinha. Posso passar aí rapidinho e te mostrar funcionando, sem compromisso.",
    recusa: "Sem problema, obrigado pelo tempo. Se mudar de ideia, é só me chamar por aqui.",
    humano: "Sou eu mesmo falando, o Pablo. A gente pode continuar por áudio tranquilamente.",
  },
  fideliza: {
    abertura: "Oi, tudo bem? Aqui é o Pablo, da InVertex. Trabalho com cartão de fidelidade digital aqui em São José dos Campos e Jacareí. Posso te mostrar como seus clientes podem voltar mais?",
    qualificacao: "Seus clientes costumam voltar toda semana? Hoje você usa cartão de papel, carimbo ou nada ainda?",
    apresentacao: "Te mandei o material mostrando o cartão no celular do cliente, com os carimbos e a recompensa. Ele não perde, não esquece e você acompanha tudo.",
    oferta: "O Comércio Fideliza fica em duzentos e noventa e sete reais de instalação, mais noventa e sete por mês. Inclui a plaquinha e a configuração completa do seu comércio.",
    objecoes: "Cliente esquece do papelzinho, mas o celular está sempre com ele. O cartão digital fica na carteira do Google e lembra ele do seu comércio.",
    fechamento: "Quer que eu agende a instalação aí no comércio? Deixo tudo funcionando e te ensino a carimbar em segundos.",
    followup: "Oi, conseguiu ver como funciona o cartão de fidelidade digital? Se quiser, te mostro funcionando em dois minutos.",
    recusa: "Tudo bem, obrigado pela atenção. Quando quiser fidelizar seus clientes, me chama aqui.",
    humano: "Sou eu mesmo, o Pablo. Podemos continuar por áudio sem problema.",
  },
  link_inteligente: {
    abertura: "Oi, tudo bem? Aqui é o Pablo, da InVertex. Vi que você divulga seu comércio nas redes e percebi que dá pra organizar muito melhor quem chega pelo link. Posso te mostrar?",
    qualificacao: "Hoje, quando o cliente clica no seu link, o que acontece? Você recebe pedidos, agendamentos ou só conversa no WhatsApp?",
    apresentacao: "Te mandei uma prévia do link inteligente: ele recebe o cliente, entende o que ele procura e já deixa tudo organizado pra você atender.",
    oferta: "O valor depende do que o seu comércio precisa: vitrine, pedidos ou agendamento. Eu monto a proposta certinha pra você, sem surpresa depois.",
    objecoes: "Link na bio comum é só uma lista de botões. O link inteligente qualifica o cliente, captura o contato e organiza o pedido antes de chegar em você.",
    fechamento: "Se gostou da prévia, eu te mando o link oficial e já deixo o seu no ar. Quer ajustar alguma cor ou texto antes?",
    followup: "Oi, conseguiu abrir a prévia do link inteligente? Me fala o que achou que eu ajusto do seu jeito.",
    recusa: "Sem problema, obrigado pelo tempo. Se um dia quiser organizar melhor os pedidos, me chama.",
    humano: "Sou eu mesmo falando com você, o Pablo. Continuamos por áudio, tranquilo.",
  },
  mini_apps: {
    abertura: "Oi, tudo bem? Aqui é o Pablo, da InVertex. Trabalho com mini apps pra comércios locais organizarem pedidos e agendamentos pelo celular do cliente. Posso te mostrar?",
    qualificacao: "Hoje como chegam os seus pedidos? É tudo no WhatsApp, um por um? E agendamento, você controla como?",
    apresentacao: "Te mandei uma prévia do mini app do seu comércio: vitrine, pedidos e agendamento num lugar só, sem o cliente precisar baixar nada.",
    oferta: "O valor depende das funções que você precisa. Eu monto a proposta completa pra você avaliar, sem compromisso e sem surpresa.",
    objecoes: "Instagram mostra seu trabalho, mas não organiza pedido nem agendamento. O mini app faz essa parte chata por você.",
    fechamento: "Se aprovou a prévia, eu te mando o link oficial e começo a deixar o seu mini app pronto. Quer mudar alguma coisa antes?",
    followup: "Oi, conseguiu testar a prévia do mini app? Me conta o que achou que eu deixo do seu jeito.",
    recusa: "Tudo bem, obrigado pela atenção. Quando quiser organizar os pedidos, é só me chamar.",
    humano: "Sou eu mesmo, o Pablo, falando com você. Podemos seguir por áudio.",
  },
};

export function normalizeWhatsappScripts(
  value: unknown,
): WhatsappScripts {
  const raw = (value && typeof value === "object")
    ? value as Record<string, unknown> : {};
  const out = {} as WhatsappScripts;
  const legacy: Record<string, string> = {
    placa_nfc: "nfc_fideliza", fideliza: "nfc_fideliza",
    mini_apps: "link_inteligente",
  };
  for (const product of Object.keys(
    DEFAULT_WHATSAPP_SCRIPTS) as WhatsappProduct[]) {
    const source = raw[product] ?? raw[legacy[product] ?? ""];
    const item = (source && typeof source === "object")
      ? source as Record<string, unknown> : {};
    const script = { ...DEFAULT_WHATSAPP_SCRIPTS[product] };
    for (const field of WHATSAPP_SCRIPT_FIELDS) {
      const v = item[field.id];
      if (typeof v === "string" && v.trim()) {
        script[field.id] = v.slice(0, WHATSAPP_SCRIPT_MAX);
      }
    }
    out[product] = script;
  }
  return out;
}

/** Teste simulado estilo WhatsApp (27/12/2026): regras locais dos
 * scripts configurados, sem IA e sem enviar nada. Preço/link só
 * depois da apresentação e do interesse. */
export interface WhatsappSimProfile {
  product: WhatsappProduct; niche: string; city: string;
  pain: string; objection: string;
}
export interface WhatsappSimState {
  stage: WhatsappStage; temperature: number; nextAction: string;
  presented: boolean; priced: boolean;
}
export const WHATSAPP_SIM_SCENARIOS = [
  { id: "preco", label: "Cliente pede preço", text: "Quanto custa?" },
  { id: "caro", label: "Acha caro", text: "Achei caro, não cabe agora." },
  { id: "some", label: "Some (follow-up)", text: "[cliente sumiu por 2 dias]" },
  { id: "robo", label: "Desconfia de robô", text: "Isso é robô falando?" },
  { id: "humano", label: "Pede humano", text: "Quero falar com uma pessoa." },
  { id: "fechar", label: "Quer fechar", text: "Quero fechar, como pago?" },
] as const;
export function whatsappSimReply(
  profile: WhatsappSimProfile, scripts: WhatsappScripts,
  state: WhatsappSimState, clientText: string,
): { reply: string; state: WhatsappSimState } {
  const s = scripts[profile.product];
  const t = clientText.toLowerCase();
  const name = profile.niche || "seu comércio";
  if (/robô|robo|humano|pessoa|atendente/.test(t)) {
    return { reply: s.humano, state: { ...state,
      stage: "qualificando", nextAction: "Avisar o dono para mandar áudio próprio" } };
  }
  if (t.includes("sumiu")) {
    return { reply: s.followup, state: { ...state,
      nextAction: "Follow-up em 2 dias com mensagem nova" } };
  }
  if (/caro|não cabe|nao cabe|sem dinheiro/.test(t)) {
    return { reply: s.objecoes, state: { ...state,
      temperature: Math.max(3, state.temperature - 1),
      nextAction: "Quebrar objeção e oferecer a opção que cabe" } };
  }
  if (/fechar|pago|pagar|quero/.test(t) && state.presented) {
    return { reply: s.fechamento, state: { ...state,
      stage: "aguardando_pagamento", temperature: 9, priced: true,
      nextAction: "Enviar link oficial e aguardar pagamento confirmado" } };
  }
  if (/quanto|custa|preço|preco|valor/.test(t)) {
    if (!state.presented) {
      return { reply: `${s.apresentacao} (${name}${profile.city
        ? `, ${profile.city}` : ""}: ${profile.pain || "dor registrada"})`,
        state: { ...state, presented: true, stage: "interessado",
          temperature: Math.min(10, state.temperature + 2),
          nextAction: "Apresentar antes do preço" } };
    }
    return { reply: s.oferta, state: { ...state, priced: true,
      temperature: Math.min(10, state.temperature + 1),
      nextAction: "Oferta oficial apresentada; conduzir ao fechamento" } };
  }
  if (!state.presented) {
    return { reply: `${s.abertura} ${s.qualificacao}`,
      state: { ...state, stage: "qualificando",
        nextAction: "Qualificar nicho, cidade e dor" } };
  }
  return { reply: s.qualificacao, state: { ...state,
    nextAction: "Continuar qualificação" } };
}

/**
 * Etiquetas, sincronização e agendamento (adendo 27/12/2026).
 * Reanálise por regras locais rotuladas — sem chave de IA, nada
 * generativo simulado. Cada sinal tem nome e entra no resumo para
 * o dono conferir de onde veio a etapa/etiqueta.
 */
export type WhatsappLabelSyncState =
  | "sincronizada" | "pendente_envio" | "pendente_remocao" | "falhou";
export const WHATSAPP_LABEL_SYNC_LABELS: Record<
  WhatsappLabelSyncState, string> = {
  sincronizada: "no WhatsApp",
  pendente_envio: "aguardando enviar ao WhatsApp",
  pendente_remocao: "aguardando remover do WhatsApp",
  falhou: "falhou ao sincronizar com o WhatsApp",
};
export type WhatsappSyncRequestStatus =
  | "pendente" | "em_execucao" | "concluida" | "falhou";
export const WHATSAPP_SYNC_REQUEST_LABELS: Record<
  WhatsappSyncRequestStatus, string> = {
  pendente: "Sincronização pedida — aguardando o worker conectar",
  em_execucao: "Sincronizando conversas e histórico…",
  concluida: "Sincronizado e reanalisado por regras locais",
  falhou: "Sincronização falhou",
};
export type WhatsappScheduleStatus =
  | "agendado" | "aguardando_aprovacao" | "aprovado" | "enviado"
  | "cancelado" | "falhou" | "notificado";
export const WHATSAPP_SCHEDULE_LABELS: Record<
  WhatsappScheduleStatus, string> = {
  agendado: "Agendado",
  aguardando_aprovacao: "Mensagem pronta, aguardando sua aprovação",
  aprovado: "Aprovado, na fila de envio",
  enviado: "Enviado",
  cancelado: "Cancelado",
  falhou: "Falhou",
  notificado: "Horário chegou; sem autorização do cliente, só você foi avisado",
};

/**
 * No horário do agendamento: piloto ligado vira mensagem sugerida
 * para aprovação; fora do piloto só dispara com autorização
 * registrada do cliente; sem autorização, só notifica o dono.
 * Emergência pausa tudo (só notifica).
 */
export function whatsappScheduleDueAction(input: {
  pilotApproval: boolean; emergencyPaused: boolean;
  clientAuthorized: boolean;
}): "sugerir" | "enviar" | "notificar" {
  if (input.emergencyPaused) return "notificar";
  if (input.pilotApproval) return "sugerir";
  return input.clientAuthorized ? "enviar" : "notificar";
}

/** Telefone comparável: só dígitos, sem DDI 55 quando presente. */
export function whatsappPhoneKey(value: string | null | undefined):
  string | null {
  if (!value) return null;
  const digits = value.replace(/\D/g, "");
  if (digits.length < 8) return null;
  const local = digits.startsWith("55") && digits.length >= 12
    ? digits.slice(2) : digits;
  return local.slice(-11);
}
/** Mesmo telefone tolerando o nono dígito (10 vs 11 dígitos). */
export function whatsappSamePhone(
  a: string | null | undefined, b: string | null | undefined,
): boolean {
  const ka = whatsappPhoneKey(a);
  const kb = whatsappPhoneKey(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  const strip9 = (k: string) => k.length === 11 && k[2] === "9"
    ? k.slice(0, 2) + k.slice(3) : k;
  return strip9(ka) === strip9(kb);
}

const fold = (text: string) => text.toLowerCase()
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export interface WhatsappAnalysisMessage {
  direction: "recebida" | "enviada";
  body: string | null;
}
export interface WhatsappAnalysisContext {
  /** Contrato fechado vinculado (lead/cliente) existe. */
  contractClosed?: boolean;
  /** Pagamento confirmado (Cakto/financeiro) vinculado. */
  paymentConfirmed?: boolean;
  /** Cobrança/pagamento pendente ou vencido vinculado. */
  paymentPending?: boolean;
  isClient?: boolean;
  isLead?: boolean;
}
export interface WhatsappAnalysis {
  stage: WhatsappStage | null;
  tags: WhatsappTag[];
  temperature: number;
  objection: string | null;
  nextStep: string;
  signals: string[];
}

const SIGNALS: {
  id: string; label: string; re: RegExp; from: "cliente" | "ambos";
}[] = [
  { id: "parar", label: "pediu para parar", from: "cliente",
    re: /para de mandar|nao quero mais|me tira da lista|pare de enviar|nao me mande/ },
  { id: "recusa", label: "recusou a oferta", from: "cliente",
    re: /nao tenho interesse|nao quero|sem interesse|nao precisa|fica pra depois|outra hora/ },
  { id: "compra", label: "disse que comprou/fechou", from: "cliente",
    re: /fechei|comprei|ja paguei|paguei|pagamento feito|transferi|fiz o pix|comprovante/ },
  { id: "pagamento_pendente", label: "pagamento a caminho/pendente",
    from: "ambos",
    re: /vou pagar|manda o link|link de pagamento|chave pix|aguardando pagamento|boleto|pago amanha|pago hoje/ },
  { id: "suporte", label: "pediu suporte/relatou problema",
    from: "cliente",
    re: /nao funciona|nao esta funcionando|deu erro|parou de|preciso de ajuda|suporte|quebrou|caiu o site|nao abre/ },
  { id: "objecao_preco", label: "objeção de preço", from: "cliente",
    re: /achei caro|muito caro|ta caro|sem dinheiro|nao cabe|apertado|desconto/ },
  { id: "objecao_tempo", label: "objeção de tempo", from: "cliente",
    re: /sem tempo|muito ocupado|agora nao da|mais pra frente|mes que vem/ },
  { id: "objecao_ja_tem", label: "já tem solução", from: "cliente",
    re: /ja tenho site|ja tenho instagram|ja tenho quem|meu sobrinho|ja fiz/ },
  { id: "interesse", label: "demonstrou interesse", from: "cliente",
    re: /quanto custa|qual o valor|preco|como funciona|quero saber|tenho interesse|me interessa|quero fechar|como pago|manda proposta|orcamento/ },
  { id: "quente", label: "urgência para fechar", from: "cliente",
    re: /preciso urgente|o quanto antes|hoje ainda|fecha hoje|quero comecar|pode comecar/ },
];

/**
 * Reanálise local de uma conversa: últimas mensagens do cliente
 * (regras pt-BR) cruzadas com contrato/pagamento já gravados.
 * Conversa sem vínculo e sem sinal comercial não ganha etapa nova
 * (stage null) — pessoal não vira lead por regra.
 */
export function analyzeWhatsappConversation(
  messages: WhatsappAnalysisMessage[],
  context: WhatsappAnalysisContext = {},
): WhatsappAnalysis {
  const clientText = messages
    .filter((m) => m.direction === "recebida" && m.body)
    .slice(-30).map((m) => fold(m.body as string)).join("\n");
  const allText = messages.filter((m) => m.body)
    .slice(-30).map((m) => fold(m.body as string)).join("\n");
  const found = SIGNALS.filter((s) =>
    s.re.test(s.from === "cliente" ? clientText : allText));
  const has = (id: string) => found.some((s) => s.id === id);
  const signals = found.map((s) => s.label);
  if (context.contractClosed) signals.push("contrato fechado no sistema");
  if (context.paymentConfirmed) {
    signals.push("pagamento confirmado no sistema/Cakto");
  }
  if (context.paymentPending) {
    signals.push("cobrança/pagamento pendente no sistema");
  }
  const tags = new Set<WhatsappTag>();
  let stage: WhatsappStage | null = null;
  let temperature = 0;
  let objection: string | null = null;
  let nextStep = "Aguardar retorno do cliente";

  if (has("parar")) {
    stage = "bloqueado";
    nextStep = "Cliente pediu para parar: nunca abordar de novo";
  } else if (context.paymentConfirmed || has("compra")) {
    stage = "fechado";
    tags.add("comprou"); tags.add("fechado");
    temperature = 10;
    nextStep = "Confirmar entrega/início e pedir avaliação";
  } else if (context.contractClosed) {
    stage = context.paymentPending ? "aguardando_pagamento" : "fechado";
    tags.add("fechado");
    if (context.paymentPending) tags.add("aguardando_pagamento");
    temperature = 9;
    nextStep = context.paymentPending
      ? "Cobrar pagamento pendente do contrato"
      : "Acompanhar entrega do contrato fechado";
  } else if (context.paymentPending || has("pagamento_pendente")) {
    stage = "aguardando_pagamento";
    tags.add("aguardando_pagamento"); tags.add("quente");
    temperature = 9;
    nextStep = "Aguardar/confirmar pagamento; follow-up se não cair";
  } else if (has("suporte")) {
    stage = "suporte";
    tags.add("suporte");
    temperature = 5;
    nextStep = "Resolver o suporte e confirmar com o cliente";
  } else if (has("recusa")) {
    stage = "recusado";
    temperature = 1;
    nextStep = "Registrar recusa; reativar em 60 dias";
  } else if (has("interesse") || has("quente")) {
    stage = "interessado";
    tags.add("interessado");
    temperature = has("quente") ? 9 : 7;
    if (has("quente")) tags.add("quente");
    nextStep = "Apresentar, passar oferta oficial e conduzir ao fechamento";
  } else if (context.isLead || context.isClient) {
    stage = "qualificando";
    temperature = 4;
    nextStep = "Qualificar nicho, cidade e dor";
  }
  if (has("objecao_preco")) objection = "Preço";
  else if (has("objecao_tempo")) objection = "Tempo";
  else if (has("objecao_ja_tem")) objection = "Já tem solução";
  if (objection && stage === "interessado") {
    temperature = Math.max(5, temperature - 2);
    nextStep = `Quebrar objeção (${objection.toLowerCase()}) e oferecer a opção que cabe`;
  }
  return {
    stage, tags: normalizeTags([...tags]), temperature,
    objection, nextStep, signals,
  };
}

/** Fuso de referência dos agendamentos pedidos na conversa. */
export const WHATSAPP_SCHEDULE_TIMEZONE = "America/Sao_Paulo";

/** Offset (ms) do fuso numa data, via Intl (sem lib externa). */
function timezoneOffsetMs(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit",
    day: "2-digit", hour: "2-digit", minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"),
    get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}
/** Data/hora de parede no fuso -> instante UTC (ISO). */
export function zonedTimeToIso(
  year: number, month: number, day: number,
  hour: number, minute: number,
  timeZone = WHATSAPP_SCHEDULE_TIMEZONE,
): string {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const offset = timezoneOffsetMs(new Date(guess), timeZone);
  return new Date(guess - offset).toISOString();
}
/** Partes de parede (ano/mês/dia/dia-da-semana) no fuso. */
function zonedParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, weekday: "short", year: "numeric", month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "";
  const weekdays: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };
  return {
    year: Number(get("year")), month: Number(get("month")),
    day: Number(get("day")), weekday: weekdays[get("weekday")] ?? 0,
  };
}

export interface WhatsappScheduleRequest {
  scheduledFor: string;
  /** Trecho da mensagem do cliente que pediu (autorização). */
  excerpt: string;
  /** Mensagem combinada sugerida para o horário. */
  messageBody: string;
}

const WEEKDAYS: Record<string, number> = {
  domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4,
  sexta: 5, sabado: 6,
};

/**
 * Detecta pedido de contato com data/horário na mensagem do
 * cliente (regras pt-BR): "me chama amanhã às 9h", "fala comigo
 * sexta 14h", "me manda mensagem dia 5", "lembra de mim hoje à
 * noite". Sem verbo de contato ou sem data/hora, não agenda.
 * Horário no fuso America/Sao_Paulo; data passada rola para a
 * próxima ocorrência. Só retorna horário futuro.
 */
export function detectWhatsappScheduleRequest(
  text: string | null | undefined, nowIso: string,
  contactName?: string | null,
): WhatsappScheduleRequest | null {
  if (!text) return null;
  const t = fold(text);
  const trigger = /\b(me chama|chama eu|me liga|liga pra mim|me manda mensagem|manda mensagem|me lembra|lembra de mim|fala comigo|me procura|retorna pra mim|me retorna|conversa comigo|me chama de novo|pode chamar|pode me chamar)\b/
    .test(t);
  if (!trigger) return null;

  // Hora: 9h, 9h30, 9:30, 14 horas, meio-dia, períodos do dia.
  let hour: number | null = null;
  let minute = 0;
  const timeMatch = /(?:as\s*)?(\d{1,2})(?:h(\d{2})?|:(\d{2})|\s*horas?\b)/
    .exec(t);
  if (timeMatch) {
    hour = Number(timeMatch[1]);
    minute = Number(timeMatch[2] ?? timeMatch[3] ?? 0);
    if (hour > 23 || minute > 59) return null;
  } else if (/meio[- ]dia/.test(t)) hour = 12;
  else if (/de manha|pela manha|cedinho|bem cedo/.test(t)) hour = 9;
  else if (/a tarde|de tarde|pela tarde/.test(t)) hour = 14;
  else if (/a noite|de noite|pela noite/.test(t)) hour = 19;
  const hasTime = hour !== null;
  if (hour === null) hour = 9; // data sem hora: 9h, editável na aprovação

  const now = new Date(nowIso);
  if (Number.isNaN(now.getTime())) return null;
  const base = zonedParts(now, WHATSAPP_SCHEDULE_TIMEZONE);
  const addDays = (days: number) => {
    const d = new Date(Date.UTC(base.year, base.month - 1,
      base.day + days));
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1,
      day: d.getUTCDate() };
  };

  let date: { year: number; month: number; day: number } | null = null;
  let roll: "day" | "week" | "month" | null = null;
  const explicit = /\bdia\s+(\d{1,2})(?:\s*\/\s*(\d{1,2}))?(?:\s*\/\s*(\d{2,4}))?\b/
    .exec(t) ?? /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(t);
  if (/depois de amanha/.test(t)) { date = addDays(2); roll = "day"; }
  else if (/\bamanha\b/.test(t)) { date = addDays(1); roll = "day"; }
  else if (/\bhoje\b/.test(t)) { date = addDays(0); roll = "day"; }
  else if (explicit) {
    const day = Number(explicit[1]);
    const month = explicit[2] ? Number(explicit[2]) : base.month;
    let year = explicit[3] ? Number(explicit[3]) : base.year;
    if (year < 100) year += 2000;
    if (day < 1 || day > 31 || month < 1 || month > 12) return null;
    date = { year, month, day };
    roll = explicit[3] ? null : "month";
  } else {
    const weekdayMatch = /\b(domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:-feira)?\b/
      .exec(t);
    if (weekdayMatch) {
      const target = WEEKDAYS[weekdayMatch[1]];
      let delta = (target - base.weekday + 7) % 7;
      if (delta === 0) delta = 7;
      date = addDays(delta);
      roll = "week";
    }
  }
  if (!date) {
    if (!hasTime) return null;
    date = addDays(0); // só hora: hoje, ou amanhã se já passou
    roll = "day";
  }
  let scheduledFor = zonedTimeToIso(
    date.year, date.month, date.day, hour, minute);
  if (new Date(scheduledFor).getTime() <= now.getTime()) {
    if (!roll) return null;
    const next = roll === "month"
      ? { year: date.month === 12 ? date.year + 1 : date.year,
          month: date.month === 12 ? 1 : date.month + 1, day: date.day }
      : (() => {
          const d = new Date(Date.UTC(date.year, date.month - 1,
            date.day + (roll === "week" ? 7 : 1)));
          return { year: d.getUTCFullYear(),
            month: d.getUTCMonth() + 1, day: d.getUTCDate() };
        })();
    scheduledFor = zonedTimeToIso(
      next.year, next.month, next.day, hour, minute);
    if (new Date(scheduledFor).getTime() <= now.getTime()) return null;
  }
  const firstName = contactName?.trim().split(/\s+/)[0];
  return {
    scheduledFor,
    excerpt: text.trim().slice(0, 300),
    messageBody: `${firstName ? `Oi, ${firstName}! ` : "Oi! "}`
      + "Como combinamos, estou te chamando agora. "
      + "Podemos continuar nossa conversa?",
  };
}

/**
 * Link na conversa: referência do cliente (visual/modelo que ele
 * gostou) entra no contexto do fechamento; oferta/cadastro/spam
 * de terceiro é ignorado e nunca acessado.
 */
export function whatsappLinkKind(
  text: string | null | undefined,
): "referencia" | "ignorar" | null {
  if (!text || !/https?:\/\//.test(text)) return null;
  const t = text.toLowerCase();
  if (/(cadastre|promoção|promocao|oferta imperd|ganhe|prêmio|premio|clique e ganhe|vaga de emprego|trabalhe de casa)/.test(t)) {
    return "ignorar";
  }
  if (/(gostei|referência|referencia|modelo|visual|assim|desse jeito|parecido|exemplo|inspiração|inspiracao)/.test(t)) {
    return "referencia";
  }
  return "ignorar";
}
