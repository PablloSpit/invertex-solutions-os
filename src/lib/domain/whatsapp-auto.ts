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

/** Regras da casa exibidas na aba e aplicadas na configuração. */
export const WHATSAPP_HOUSE_RULES = [
  "Abordagem sem “oi, tudo bem”: nome do comércio, problema real que você viu e print com o erro circulado. Sem preço e sem link na abertura.",
  "Fideliza e placa NFC só em São José dos Campos e Jacareí, por enquanto.",
  "Desconto, prazo especial ou promessa fora da regra só com a sua aprovação.",
  "Nunca inventar preço, prazo ou resultado: só valores oficiais e o que estiver na ficha do cliente.",
  "Cliente que pediu para parar nunca recebe de novo. Grupo não é atendido, só conversa individual.",
] as const;
