/**
 * Aba WhatsApp Auto — regras puras (Fase 1, 27/12/2026).
 * Especificação aprovada por Pabllo: funcionário 24h no número do
 * próprio sócio, sessão separada por dono, piloto aprovando cada
 * resposta antes de liberar automático. Nada aqui simula conexão:
 * o QR real depende do worker (fase posterior).
 */

export const WHATSAPP_SESSION_DAYS = 90;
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
  | "quente" | "aguardando_pagamento" | "suporte" | "fechado";
export type WhatsappMessageDirection = "recebida" | "enviada";
export type WhatsappMessageKind = "texto" | "audio" | "imagem" | "documento";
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

/** Vencimento da sessão: 90 dias corridos após conectar. */
export function whatsappSessionExpiresAt(connectedAtIso: string): string {
  const start = new Date(connectedAtIso);
  if (Number.isNaN(start.getTime())) return connectedAtIso;
  return new Date(
    start.getTime() + WHATSAPP_SESSION_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();
}

export function whatsappSessionExpired(
  expiresAtIso: string | null, nowIso: string,
): boolean {
  if (!expiresAtIso) return false;
  return new Date(expiresAtIso).getTime() <= new Date(nowIso).getTime();
}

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
export type WhatsappWorkerEvent =
  | { type: "qr"; qrCode: string; qrExpiresAt: string }
  | { type: "conectado"; phone: string }
  | { type: "desconectado" }
  | {
      type: "mensagem"; phone: string; name: string | null;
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
  if (raw.type === "qr") {
    const qrCode = typeof raw.qrCode === "string" ? raw.qrCode.trim() : "";
    if (!qrCode || qrCode.length > 2048) return { error: "QR inválido." };
    const seconds = typeof raw.qrTtlSeconds === "number"
      && Number.isFinite(raw.qrTtlSeconds)
      ? Math.min(300, Math.max(5, Math.round(raw.qrTtlSeconds))) : 60;
    return {
      event: {
        type: "qr", qrCode,
        qrExpiresAt: new Date(
          new Date(nowIso).getTime() + seconds * 1000).toISOString(),
      },
    };
  }
  if (raw.type === "conectado") {
    const phone = cleanPhone(raw.phone);
    if (!phone) return { error: "Telefone inválido." };
    return { event: { type: "conectado", phone } };
  }
  if (raw.type === "desconectado") return { event: { type: "desconectado" } };
  if (raw.type === "mensagem") {
    const phone = cleanPhone(raw.phone);
    if (!phone) return { error: "Telefone inválido." };
    const kind = WORKER_KINDS.includes(raw.kind as WhatsappMessageKind)
      ? raw.kind as WhatsappMessageKind : "texto";
    return {
      event: {
        type: "mensagem", phone,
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
  externalId: string; status: "entregue" | "lida"; at: string;
}
export interface WhatsappSyncBatch {
  chats: WhatsappSyncChat[]; messages: WhatsappSyncMessage[];
  receipts: WhatsappSyncReceipt[];
}
export const WHATSAPP_SYNC_MAX_CHATS = 200;
export const WHATSAPP_SYNC_MAX_MESSAGES = 200;
export const WHATSAPP_SYNC_MAX_RECEIPTS = 200;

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
  if (rawChats.length > WHATSAPP_SYNC_MAX_CHATS
    || rawMessages.length > WHATSAPP_SYNC_MAX_MESSAGES
    || rawReceipts.length > WHATSAPP_SYNC_MAX_RECEIPTS) {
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
  const messages: WhatsappSyncMessage[] = [];
  for (const item of rawMessages) {
    if (!item || typeof item !== "object") continue;
    const m = item as Record<string, unknown>;
    const parsed = parseWhatsappJid(m.jid);
    if (!parsed) continue;
    messages.push({
      ...parsed,
      name: cleanText(m.name, 160),
      externalId: cleanText(m.externalId, 200),
      fromMe: m.fromMe === true,
      realtime: m.realtime === true,
      kind: WORKER_KINDS.includes(m.kind as WhatsappMessageKind)
        ? m.kind as WhatsappMessageKind : "texto",
      body: cleanText(m.body, 10000),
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
    if (r.status !== "entregue" && r.status !== "lida") continue;
    receipts.push({
      externalId, status: r.status, at: cleanIso(r.at, nowIso),
    });
  }
  if (!chats.length && !messages.length && !receipts.length) {
    return { error: "Lote vazio." };
  }
  return { batch: { chats, messages, receipts } };
}

/** Prévia da lista a partir da mensagem (mídia vira rótulo curto). */
export function whatsappPreview(
  kind: WhatsappMessageKind, body: string | null,
): string {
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

/** Scripts guiados por produto (27/12/2026, pedido de Pabllo). */
export type WhatsappProduct =
  | "sites" | "otimizacao" | "nfc_fideliza" | "link_inteligente";
export interface WhatsappProductScript {
  abertura: string; qualificacao: string; apresentacao: string;
  oferta: string; objecoes: string; fechamento: string;
  followup: string; recusa: string; humano: string;
}
export type WhatsappScripts =
  Record<WhatsappProduct, WhatsappProductScript>;
export const WHATSAPP_PRODUCT_LABELS: Record<WhatsappProduct, string> = {
  sites: "Sites", otimizacao: "Otimização Google",
  nfc_fideliza: "Placa NFC / Fideliza",
  link_inteligente: "Link inteligente / Mini app",
};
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
    fechamento: "Estudar conversa, tamanho do comércio, urgência e orçamento antes do link. Enviar o link de pagamento oficial da área de Links e confirmar só após pagamento confirmado." },
  otimizacao: { ...BASE,
    qualificacao: "Perguntar cidade, como está o perfil no Google Maps, avaliações, fotos, horário e se aparece nas buscas do bairro.",
    oferta: "Otimização Google: entrada R$ 297 + R$ 117/mês. Nunca garantir posição, venda ou avaliação.",
    objecoes: "Já aparece no Maps: aparecer não é estar bem posicionado nem completo. Sem avaliações: mostrar como pedir do jeito certo, sem avaliação falsa.",
    fechamento: "Enviar link oficial da entrada, explicar a mensalidade de 30 dias e pedir acesso só pelo gerenciador, nunca a senha do cliente." },
  nfc_fideliza: { ...BASE,
    qualificacao: "Confirmar a cidade antes de ofertar: placa NFC e Fideliza só em São José dos Campos e Jacareí, por enquanto. Perguntar fluxo de clientes e se já tem programa de fidelidade.",
    oferta: "Fideliza: instalação com plaquinha R$ 297 + R$ 97/mês. Placa NFC avulsa R$ 85, duas por R$ 150. Só nas duas cidades.",
    objecoes: "Cliente não volta: cartão no celular do cliente lembra do comércio. Papelzinho some: o digital fica na carteira do Google.",
    fechamento: "Agendar visita presencial nas duas cidades ou enviar link oficial. Confirmar só após pagamento confirmado." },
  link_inteligente: { ...BASE,
    qualificacao: "Perguntar o que vende, como recebe pedidos hoje, cidade e se precisa de agendamento, vitrine ou catálogo.",
    oferta: "Link inteligente / mini app conforme a necessidade do comércio. Sem valor fechado na conversa: confirmar a oferta oficial com o dono antes de passar preço.",
    objecoes: "Já tem link na bio: o link inteligente qualifica, captura o lead e organiza o pedido, não é só uma lista de botões.",
    fechamento: "Mostrar a prévia aprovada pelo dono antes de enviar. Link de pagamento só o oficial da área de Links." },
};
export function normalizeWhatsappScripts(
  value: unknown,
): WhatsappScripts {
  const raw = (value && typeof value === "object")
    ? value as Record<string, unknown> : {};
  const out = {} as WhatsappScripts;
  for (const product of Object.keys(
    DEFAULT_WHATSAPP_SCRIPTS) as WhatsappProduct[]) {
    const item = (raw[product] && typeof raw[product] === "object")
      ? raw[product] as Record<string, unknown> : {};
    const script = { ...DEFAULT_WHATSAPP_SCRIPTS[product] };
    for (const field of WHATSAPP_SCRIPT_FIELDS) {
      const v = item[field.id];
      if (typeof v === "string" && v.trim()) {
        script[field.id] = v.slice(0, 4000);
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
