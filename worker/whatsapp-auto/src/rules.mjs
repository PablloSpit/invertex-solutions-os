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
