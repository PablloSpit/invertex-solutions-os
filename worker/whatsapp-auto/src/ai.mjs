/**
 * IA de atendimento — camada preparada, provedor por variável de
 * ambiente. Sem AI_API_KEY, nada é simulado: retorna null e a
 * conversa aguarda o dono.
 */
import { HOUSE_RULES_PROMPT } from "./rules.mjs";

export function aiConfigured(env = process.env) {
  return Boolean(env.AI_API_KEY && env.AI_MODEL);
}

export async function generateReply({ env = process.env, tone, conversation, history }) {
  if (!aiConfigured(env)) return null;
  const base = (env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const system = [
    HOUSE_RULES_PROMPT,
    tone ? `Tom do dono: ${tone}` : "",
    conversation?.company_name ? `Comércio: ${conversation.company_name}` : "",
    conversation?.city ? `Cidade: ${conversation.city}` : "",
    conversation?.summary_pain ? `Dor conhecida: ${conversation.summary_pain}` : "",
    conversation?.summary_budget ? `Orçamento: ${conversation.summary_budget}` : "",
    conversation?.summary_objection ? `Objeção: ${conversation.summary_objection}` : "",
  ].filter(Boolean).join("\n");
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.AI_API_KEY}`,
    },
    body: JSON.stringify({
      model: env.AI_MODEL,
      messages: [{ role: "system", content: system }, ...history],
      temperature: 0.7,
      max_tokens: 400,
    }),
  });
  if (!res.ok) throw new Error(`IA respondeu ${res.status}`);
  const data = await res.json();
  return data?.choices?.[0]?.message?.content?.trim() || null;
}

/** Transcrição de áudio preparada; sem chave, retorna null. */
export async function transcribeAudio({ env = process.env, buffer, filename = "audio.ogg" }) {
  const key = env.TRANSCRIPTION_API_KEY || env.AI_API_KEY;
  if (!key || !buffer?.length) return null;
  const base = (env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const form = new FormData();
  form.append("file", new Blob([buffer]), filename);
  form.append("model", env.TRANSCRIPTION_MODEL || "whisper-1");
  const res = await fetch(`${base}/audio/transcriptions`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}` },
    body: form,
  });
  if (!res.ok) throw new Error(`Transcrição respondeu ${res.status}`);
  const data = await res.json();
  return data?.text?.trim() || null;
}

/**
 * Diagnóstico Google Maps + Instagram e PDF de apresentação:
 * funções preparadas, pendentes de credencial (GOOGLE_PLACES_API_KEY
 * e acesso ao Instagram). Retornam null sem credencial — nunca
 * inventam dado do comércio.
 */
export async function diagnoseBusiness({ env = process.env }) {
  if (!env.GOOGLE_PLACES_API_KEY) return null;
  return null; // Implementar com a chave e o comércio reais.
}

export async function buildPresentationPdf() {
  return null; // Pendente: modelo de PDF aprovado por Pabllo.
}
