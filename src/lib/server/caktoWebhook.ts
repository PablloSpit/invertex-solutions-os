import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Verificação de origem do webhook Cakto (docs 24/12/2026), separada
 * para teste direto. Secret só em variável de ambiente da Vercel.
 */

/**
 * Valida a origem do webhook Cakto: HMAC-SHA256 de
 * "{timestamp}.{corpo cru}" com o secret como chave, header
 * X-Cakto-Signature: v1=<hex>, tolerância de 5 minutos; e o campo
 * secret do corpo em tempo constante. Sem secret configurado, rejeita.
 */
export function verifyCaktoWebhook(input: {
  rawBody: string;
  timestamp: string | null;
  signature: string | null;
  bodySecret: string | null;
  configuredSecret: string | null;
  nowSeconds?: number;
}): { ok: boolean; reason: string } {
  const secret = input.configuredSecret?.trim();
  if (!secret) {
    return { ok: false, reason: "Aguardando configuração: secret do webhook Cakto não configurado (DP-14)." };
  }
  if (input.signature && input.timestamp) {
    const ts = Number(input.timestamp);
    const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
    if (!Number.isFinite(ts) || Math.abs(now - ts) > 5 * 60) {
      return { ok: false, reason: "Timestamp do webhook fora da tolerância." };
    }
    const expected = createHmac("sha256", secret)
      .update(`${input.timestamp}.`).update(input.rawBody).digest("hex");
    const provided = input.signature.split(",")
      .map((part) => part.trim()).find((part) => part.startsWith("v1="));
    if (!provided) return { ok: false, reason: "Assinatura v1 ausente." };
    const a = Buffer.from(provided);
    const b = Buffer.from(`v1=${expected}`);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return { ok: false, reason: "Assinatura do webhook inválida." };
    }
    return { ok: true, reason: "Assinatura HMAC válida." };
  }
  if (input.bodySecret) {
    const a = Buffer.from(input.bodySecret);
    const b = Buffer.from(secret);
    if (a.length === b.length && timingSafeEqual(a, b)) {
      return { ok: true, reason: "Secret do corpo válido." };
    }
    return { ok: false, reason: "Secret do webhook inválido." };
  }
  return { ok: false, reason: "Webhook sem assinatura nem secret." };
}

/**
 * Cada sócio tem a própria conta Cakto e o próprio secret de webhook
 * (26/12/2026). Tenta cada secret configurado e devolve QUAL conta
 * validou — é assim que a venda nasce identificada por dono. Secret
 * ausente de um sócio simplesmente não entra na tentativa.
 */
export function verifyCaktoWebhookMulti<S extends string>(input: {
  rawBody: string;
  timestamp: string | null;
  signature: string | null;
  bodySecret: string | null;
  secrets: { seller: S; secret: string | null | undefined }[];
  nowSeconds?: number;
}): { ok: boolean; reason: string; seller: S | null } {
  const configured = input.secrets.filter(
    (entry) => entry.secret && entry.secret.trim());
  if (configured.length === 0) {
    return {
      ok: false, seller: null,
      reason: "Aguardando configuração: secret do webhook Cakto não configurado (DP-14).",
    };
  }
  let lastReason = "Assinatura do webhook inválida.";
  for (const entry of configured) {
    const result = verifyCaktoWebhook({
      rawBody: input.rawBody, timestamp: input.timestamp,
      signature: input.signature, bodySecret: input.bodySecret,
      configuredSecret: entry.secret ?? null,
      nowSeconds: input.nowSeconds,
    });
    if (result.ok) return { ...result, seller: entry.seller };
    lastReason = result.reason;
  }
  return { ok: false, reason: lastReason, seller: null };
}

