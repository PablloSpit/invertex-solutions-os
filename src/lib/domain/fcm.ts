/**
 * Firebase Cloud Messaging — domínio puro.
 * Credencial privada nunca passa por aqui nem pelo frontend/APK:
 * o servidor lê as variáveis da Vercel e só expõe estado.
 */

export type FcmStatus = "ativo" | "desativado" | "pendente de configuração" | "incompleto";

export function fcmStatus(input: {
  enabled: boolean;
  hasProjectId: boolean;
  hasServiceAccount: boolean;
}): FcmStatus {
  if (!input.hasProjectId && !input.hasServiceAccount) return "pendente de configuração";
  if (!input.hasProjectId || !input.hasServiceAccount) return "incompleto";
  return input.enabled ? "ativo" : "desativado";
}

const FCM_TOKEN = /^[A-Za-z0-9_:.\-]{20,512}$/;

export function validateFcmToken(raw: unknown):
  | { ok: true; value: { token: string; deviceId: string | null; deviceLabel: string } }
  | { ok: false; error: string } {
  const body = (raw ?? {}) as Record<string, unknown>;
  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!FCM_TOKEN.test(token)) {
    return { ok: false, error: "Token do aparelho inválido." };
  }
  const deviceId = typeof body.deviceId === "string"
    ? body.deviceId.trim().slice(0, 80) || null : null;
  const deviceLabel = typeof body.deviceLabel === "string"
    ? body.deviceLabel.trim().slice(0, 80) || "Celular Android (app)"
    : "Celular Android (app)";
  return { ok: true, value: { token, deviceId, deviceLabel } };
}

export type BroadcastAudience = "todos" | "socios" | "usuarios";

/** Tipo escolhido na Central → tipo interno do evento (ícone/som). */
export const BROADCAST_TYPES = {
  venda: "venda", contrato: "contrato", whatsapp_ia: "whatsapp_ia",
  lead_interessado: "lead_interessado", lead_respondeu: "lead_respondeu",
  cobranca: "cobranca_mensalidade", tarefa: "tarefa", aviso: "aviso",
} as const;
export type BroadcastType = keyof typeof BROADCAST_TYPES;

export interface BroadcastInput {
  title: string;
  body: string;
  link: string;
  audience: BroadcastAudience;
  profileIds: string[];
  type: (typeof BROADCAST_TYPES)[BroadcastType];
}

export function validateBroadcast(raw: unknown):
  | { ok: true; value: BroadcastInput }
  | { ok: false; error: string } {
  const body = (raw ?? {}) as Record<string, unknown>;
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 80) : "";
  const text = typeof body.body === "string" ? body.body.trim().slice(0, 240) : "";
  if (!title || !text) return { ok: false, error: "Preencha título e mensagem." };
  const linkRaw = typeof body.link === "string" ? body.link.trim() : "";
  const link = linkRaw.startsWith("/") && !linkRaw.startsWith("//")
    ? linkRaw.slice(0, 200) : "/dashboard";
  const audience = body.audience === "socios" || body.audience === "usuarios"
    ? body.audience : "todos";
  const profileIds = Array.isArray(body.profileIds)
    ? body.profileIds.filter((id): id is string => typeof id === "string").slice(0, 100)
    : [];
  if (audience === "usuarios" && !profileIds.length) {
    return { ok: false, error: "Escolha pelo menos um usuário." };
  }
  const type = typeof body.type === "string" && body.type in BROADCAST_TYPES
    ? BROADCAST_TYPES[body.type as BroadcastType] : "aviso";
  return { ok: true, value: { title, body: text, link, audience, profileIds, type } };
}

/** Erro do Firebase em português curto, sem vazar credencial/token. */
export function fcmErrorMessage(status: number, errorCode: string | null | undefined): string {
  if (errorCode === "UNREGISTERED" || errorCode === "INVALID_ARGUMENT" || status === 404) {
    return "O token deste aparelho não vale mais. Desative e ative as notificações no aplicativo.";
  }
  if (errorCode === "SENDER_ID_MISMATCH" || errorCode === "PERMISSION_DENIED" || status === 403) {
    return "O Firebase recusou: a credencial do servidor não confere com o projeto do aplicativo.";
  }
  if (errorCode === "UNAVAILABLE" || errorCode === "INTERNAL" || status >= 500) {
    return "O Firebase está indisponível agora. Tente de novo em alguns minutos.";
  }
  if (status === 401) {
    return "O Firebase recusou a credencial do servidor. Confira a conta de serviço na Vercel.";
  }
  return `O Firebase recusou o envio (${errorCode ?? status}).`;
}

/** Erro do FCM que significa token morto: remover do banco. */
export function fcmTokenGone(status: number, errorCode: string | null | undefined): boolean {
  return status === 404
    || errorCode === "UNREGISTERED"
    || errorCode === "INVALID_ARGUMENT";
}
