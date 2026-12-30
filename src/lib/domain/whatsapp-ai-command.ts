/**
 * Quem comanda o WhatsApp Auto e quando mandar mídia (30/12/2026).
 * Configuração POR SÓCIO, salva no banco (whatsapp_settings.
 * ai_command, RLS do dono) — nada em localStorage nem arquivo local:
 * recarregar a página mantém, e o arsenal de um sócio (imagens,
 * vídeos, áudios e esta config) nunca aparece para o outro.
 *
 * Nasce seguro: comandante MANUAL, regras de mídia desligadas e
 * vazias, aprovação obrigatória. Escolher uma IA aqui NÃO conecta
 * nada: Muse/Claude Code/Codex são os agentes já existentes e
 * AI Hub/provedores só funcionam se já estiverem conectados no
 * InVertex AI Hub. Nenhuma regra religa automação sozinha: mídia
 * sugerida pela IA sempre cai em aprovação do dono nesta versão, e
 * preço/desconto/promessa nunca sai sem aprovação.
 */
import { AI_HUB_AGENTS, AI_HUB_PROVIDERS } from "./aiHub.ts";
import type { WhatsappStage } from "./whatsapp-auto.ts";

export const WHATSAPP_COMMANDERS = [
  { id: "manual", label: "Manual (só você)",
    note: "Nenhuma IA comanda; você escolhe e envia cada mídia." },
  ...AI_HUB_AGENTS.map((agent) => ({
    id: agent.id, label: agent.name,
    note: "Agente já existente no sistema; escolher aqui não "
      + "conecta nada novo.",
  })),
  { id: "ai_hub", label: "AI Hub (modelos da finalidade WhatsApp)",
    note: "Usa os modelos grátis já configurados no InVertex AI "
      + "Hub. Sem modelo conectado lá, nada é gerado." },
  ...AI_HUB_PROVIDERS.map((provider) => ({
    id: `hub:${provider.id}`, label: `AI Hub · ${provider.name}`,
    note: "Só funciona se este provedor já estiver conectado no "
      + "InVertex AI Hub; escolher aqui não conecta nem cadastra chave.",
  })),
] as const;
export type WhatsappCommanderId =
  typeof WHATSAPP_COMMANDERS[number]["id"];

export type WhatsappMediaKind = "imagem" | "audio" | "video";
export const WHATSAPP_MEDIA_KIND_LABELS: Record<WhatsappMediaKind, string> = {
  imagem: "Imagens", audio: "Áudios", video: "Vídeos",
};

export interface WhatsappMediaRule {
  /** Regra ligada pelo dono. Nasce desligada. */
  enabled: boolean;
  /** Etapa da conversa em que a mídia encaixa ("qualquer" = todas). */
  stage: WhatsappStage | "qualquer";
  /** Gatilho/contexto em texto livre (ex.: cliente pediu exemplo). */
  trigger: string;
  /** Categoria do banco de onde escolher ("" = qualquer). */
  category: string;
  /** Instrução livre de quando mandar (nasce vazia, sem roteiro). */
  instruction: string;
  /** Aprovação do dono antes de enviar. Nasce ligada. */
  approvalRequired: boolean;
  /** Uma mídia certa por momento: teto por vez (padrão 1). */
  maxPerMoment: number;
  /** Espera mínima entre mídias na mesma conversa (minutos). */
  cooldownMinutes: number;
  /** Esperar o cliente responder antes de outra mídia. */
  waitForReply: boolean;
  /** Nunca repetir a mesma mídia na mesma conversa. */
  noRepeat: boolean;
}

export interface WhatsappAiCommandConfig {
  commander: WhatsappCommanderId;
  mediaRules: Record<WhatsappMediaKind, WhatsappMediaRule>;
}

const EMPTY_RULE: WhatsappMediaRule = {
  enabled: false, stage: "qualquer", trigger: "", category: "",
  instruction: "", approvalRequired: true, maxPerMoment: 1,
  cooldownMinutes: 60, waitForReply: true, noRepeat: true,
};

export const DEFAULT_WHATSAPP_AI_COMMAND: WhatsappAiCommandConfig = {
  commander: "manual",
  mediaRules: {
    imagem: { ...EMPTY_RULE }, audio: { ...EMPTY_RULE },
    video: { ...EMPTY_RULE },
  },
};

const STAGES = ["novo", "qualificando", "interessado",
  "aguardando_pagamento", "fechado", "suporte", "recusado",
  "bloqueado", "qualquer"];

const clampInt = (value: unknown, min: number, max: number,
  fallback: number) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

function normalizeRule(value: unknown): WhatsappMediaRule {
  const raw = (value && typeof value === "object")
    ? value as Record<string, unknown> : {};
  const text = (v: unknown, max: number) =>
    typeof v === "string" ? v.slice(0, max) : "";
  return {
    enabled: raw.enabled === true,
    stage: STAGES.includes(raw.stage as string)
      ? raw.stage as WhatsappMediaRule["stage"] : "qualquer",
    trigger: text(raw.trigger, 500),
    category: text(raw.category, 80),
    instruction: text(raw.instruction, 2000),
    // Só desliga se o dono desligou explicitamente; preço, desconto
    // e promessa continuam exigindo aprovação na decisão abaixo.
    approvalRequired: raw.approvalRequired !== false,
    maxPerMoment: clampInt(raw.maxPerMoment, 1, 3, 1),
    cooldownMinutes: clampInt(raw.cooldownMinutes, 0, 10080, 60),
    waitForReply: raw.waitForReply !== false,
    noRepeat: raw.noRepeat !== false,
  };
}

/** Config salva no banco, saneada: desconhecido volta ao seguro. */
export function normalizeWhatsappAiCommand(
  value: unknown,
): WhatsappAiCommandConfig {
  const raw = (value && typeof value === "object")
    ? value as Record<string, unknown> : {};
  const commander = WHATSAPP_COMMANDERS
    .some((c) => c.id === raw.commander)
    ? raw.commander as WhatsappCommanderId : "manual";
  const rules = (raw.mediaRules && typeof raw.mediaRules === "object")
    ? raw.mediaRules as Record<string, unknown> : {};
  return {
    commander,
    mediaRules: {
      imagem: normalizeRule(rules.imagem),
      audio: normalizeRule(rules.audio),
      video: normalizeRule(rules.video),
    },
  };
}

export function whatsappCommanderLabel(id: string): string {
  return WHATSAPP_COMMANDERS.find((c) => c.id === id)?.label ?? "Manual";
}

/** Preço, desconto ou promessa no texto: aprovação sempre. */
export function whatsappTextNeedsApproval(text: string): boolean {
  return /r\$|pre[çc]o|desconto|promo[çc][ãa]o|gr[áa]tis|garantia|promet|% ?(off|de desconto)|parcela|pagamento|pix/i
    .test(text);
}

export interface WhatsappMediaUsageEntry {
  media_kind: string; media_id: string | null;
  conversation_id: string | null; created_at: string;
}

export type WhatsappMediaDecision =
  | { action: "manual"; reason: string }
  | { action: "bloqueado"; reason: string }
  | { action: "sugerir"; reason: string };

/**
 * A IA pode sugerir esta mídia agora? Nunca "enviar direto": no
 * máximo "sugerir" para aprovação do dono. Uma mídia certa por
 * momento/etapa, sem rajada: respeita teto por vez, cooldown,
 * espera de resposta e não repete a mesma mídia na conversa.
 */
export function whatsappMediaRuleDecision(
  config: WhatsappAiCommandConfig, kind: WhatsappMediaKind,
  context: {
    stage?: string; caption?: string; mediaId?: string | null;
    conversationId?: string | null;
    /** Mídias já usadas nesta conversa (registro de uso do banco). */
    usage?: WhatsappMediaUsageEntry[];
    /** Cliente ainda não respondeu depois da última mídia. */
    awaitingReply?: boolean;
    /** Quantas mídias já saíram neste momento/turno. */
    sentThisMoment?: number;
    now?: number;
  } = {},
): WhatsappMediaDecision {
  if (config.commander === "manual") {
    return { action: "manual",
      reason: "Comandante manual: só o dono escolhe e envia mídia." };
  }
  const rule = config.mediaRules[kind];
  if (!rule.enabled) {
    return { action: "bloqueado",
      reason: `Regra de ${WHATSAPP_MEDIA_KIND_LABELS[kind].toLowerCase()} `
        + "desligada pelo dono." };
  }
  if (rule.stage !== "qualquer" && context.stage
    && context.stage !== rule.stage) {
    return { action: "bloqueado",
      reason: "Fora da etapa configurada para esta mídia." };
  }
  if ((context.sentThisMoment ?? 0) >= rule.maxPerMoment) {
    return { action: "bloqueado",
      reason: "Uma mídia certa por momento: teto deste turno atingido." };
  }
  const usage = (context.usage ?? []).filter((u) =>
    !context.conversationId
    || u.conversation_id === context.conversationId);
  if (rule.noRepeat && context.mediaId
    && usage.some((u) => u.media_id === context.mediaId)) {
    return { action: "bloqueado",
      reason: "Esta mídia já foi usada nesta conversa; não repetir." };
  }
  const last = usage
    .map((u) => new Date(u.created_at).getTime())
    .filter(Number.isFinite).sort((a, b) => b - a)[0];
  const now = context.now ?? Date.now();
  if (last && rule.cooldownMinutes > 0
    && now - last < rule.cooldownMinutes * 60_000) {
    return { action: "bloqueado",
      reason: `Cooldown de ${rule.cooldownMinutes} min entre mídias `
        + "ainda não passou." };
  }
  if (rule.waitForReply && context.awaitingReply) {
    return { action: "bloqueado",
      reason: "Esperando o cliente responder antes de outra mídia." };
  }
  if (whatsappTextNeedsApproval(context.caption ?? "")) {
    return { action: "sugerir",
      reason: "Preço, desconto ou promessa: aprovação do dono "
        + "obrigatória, sempre." };
  }
  return { action: "sugerir",
    reason: rule.approvalRequired
      ? "Regra encaixou; aguarda aprovação do dono antes de enviar."
      : "Regra encaixou; mídia da IA cai em aprovação nesta versão." };
}
