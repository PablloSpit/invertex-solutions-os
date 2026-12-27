/**
 * IA de atendimento — camada preparada, provedor por variável de
 * ambiente. Sem AI_API_KEY, nada é simulado: retorna null e a
 * conversa aguarda o dono.
 */
import { HOUSE_RULES_PROMPT } from "./rules.mjs";

export function aiConfigured(env = process.env) {
  return Boolean(env.AI_API_KEY && env.AI_MODEL);
}

/**
 * Scripts guiados por produto (settings.scripts, jsonb da aba):
 * só produtos e etapas conhecidos entram no prompt, texto com
 * teto; campo vazio ou inventado fica fora. Sem script, bloco
 * vazio — a IA segue só as regras da casa, sem simular script.
 */
export const SCRIPT_PRODUCTS = {
  sites: "Sites",
  otimizacao: "Otimização Google",
  nfc_fideliza: "Placa NFC / Fideliza",
  link_inteligente: "Link inteligente / Mini app",
};
export const SCRIPT_FIELDS = {
  abertura: "Abertura",
  qualificacao: "Qualificação",
  apresentacao: "Apresentação",
  oferta: "Oferta",
  objecoes: "Objeções",
  fechamento: "Fechamento",
  followup: "Follow-up",
  recusa: "Recusa",
  humano: "Transferir para humano",
};

export function buildScriptsPrompt(scripts) {
  if (!scripts || typeof scripts !== "object") return "";
  const blocks = [];
  for (const [product, label] of Object.entries(SCRIPT_PRODUCTS)) {
    const script = scripts[product];
    if (!script || typeof script !== "object") continue;
    const lines = [];
    for (const [field, fieldLabel] of Object.entries(SCRIPT_FIELDS)) {
      const value = script[field];
      if (typeof value === "string" && value.trim()) {
        lines.push(`- ${fieldLabel}: ${value.trim().slice(0, 4000)}`);
      }
    }
    if (lines.length) blocks.push(`Produto ${label}:\n${lines.join("\n")}`);
  }
  if (!blocks.length) return "";
  return [
    "Scripts guiados do dono, por produto e etapa da conversa. "
    + "Siga a etapa em que a conversa está, adaptando com naturalidade, "
    + "sem copiar robótico e sem pular etapa.",
    ...blocks,
  ].join("\n");
}

/** Regras que valem mesmo se o script disser outra coisa. */
export const GUIDED_RULES_PROMPT = [
  "Abertura: nome do comércio + dor real vista + print com o erro circulado, sem 'oi, tudo bem', sem preço e sem link.",
  "Placa NFC e Fideliza só em São José dos Campos e Jacareí; fora dessas cidades, não oferte esses produtos.",
  "Nunca invente preço, prazo ou resultado: só o que estiver no script oficial e na ficha do cliente, e preço/link só depois do interesse, na etapa de oferta ou fechamento.",
  "Desconto só com aprovação do dono: não ofereça por conta própria; diga que vai confirmar e aguarde.",
  "Se algum script conflitar com estas regras, as regras vencem.",
  "Link que o cliente mandou como referência (visual/modelo que ele gostou, no contexto do fechamento): use como referência do que ele quer e confirme o entendimento na conversa.",
  "Link de oferta, cadastro, promoção ou spam de terceiro: ignore, não acesse, não repita e não trate como referência.",
].join("\n");

export function buildSystemPrompt({ tone, conversation, scripts } = {}) {
  return [
    HOUSE_RULES_PROMPT,
    GUIDED_RULES_PROMPT,
    buildScriptsPrompt(scripts),
    tone ? `Tom do dono: ${tone}` : "",
    conversation?.company_name ? `Comércio: ${conversation.company_name}` : "",
    conversation?.city ? `Cidade: ${conversation.city}` : "",
    conversation?.summary_pain ? `Dor conhecida: ${conversation.summary_pain}` : "",
    conversation?.summary_budget ? `Orçamento: ${conversation.summary_budget}` : "",
    conversation?.summary_objection ? `Objeção: ${conversation.summary_objection}` : "",
  ].filter(Boolean).join("\n");
}

export async function generateReply({
  env = process.env, tone, conversation, history, scripts, settings,
}) {
  if (!aiConfigured(env)) return null;
  const base = (env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const system = buildSystemPrompt({
    tone, conversation, scripts: scripts ?? settings?.scripts,
  });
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
