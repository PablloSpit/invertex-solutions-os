import { isNfcLead, nfcReviewInfo, whatsappLink } from "./nfc-search.ts";
import { isOtimizacaoLead, otimizacaoProfileInfo } from "./otimizacao-search.ts";
import type { Lead } from "./types.ts";

/**
 * Mensagens pré-prontas de primeiro impacto — curtas, educadas, no jeito
 * direto de falar de Pabllo, personalizadas SOMENTE com dado real do lead
 * (avaliações do Google, ausência de site, seguidores/sem link na bio).
 * Sem o dado, cai na versão genérica curta — número nunca é inventado.
 * Assinatura somente com o nome de quem chama; nunca fala o nome da empresa
 * dele. Envio sempre manual (copiar ou abrir o WhatsApp já com o texto).
 *
 * Persuasão aplicada: observação específica (prova de que olhou o negócio),
 * dor em uma frase, solução em uma frase, pergunta fácil de responder.
 * 3 variações por dor, escolhidas de forma estável pelo lead, para a
 * abordagem não parecer robô/disparo em massa.
 */

export type MessagePain =
  | "otimizacao_google"
  | "nfc_poucas_avaliacoes"
  | "sem_site"
  | "instagram_sem_link"
  | "generica";

export interface LeadMessageData {
  companyName: string;
  city?: string | null;
  niche?: string | null;
  source: string;
  website?: string | null;
  instagramUrl?: string | null;
  phone?: string | null;
  notes?: string | null;
  otherLinks?: Record<string, unknown> | null;
}

/** Seguidores registrados pela Muse na devolução, quando existirem. */
export function leadFollowers(lead: LeadMessageData): number | null {
  const value = lead.otherLinks?.seguidores ?? lead.otherLinks?.followers;
  return typeof value === "number" && value >= 0 ? value : null;
}

function hasBioLink(lead: LeadMessageData): boolean | null {
  const value = lead.otherLinks?.link_na_bio ?? lead.otherLinks?.bio_link;
  return typeof value === "boolean" ? value : null;
}

/** Qual dor a mensagem ataca, a partir do dado real disponível. */
export function messagePainFor(lead: LeadMessageData): MessagePain {
  if (isOtimizacaoLead(lead)) return "otimizacao_google";
  if (isNfcLead(lead)) return "nfc_poucas_avaliacoes";
  const social = ["instagram", "threads", "facebook"].includes(lead.source);
  if (social && (hasBioLink(lead) === false || (!lead.website && lead.instagramUrl))) {
    return "instagram_sem_link";
  }
  if (!lead.website) return "sem_site";
  return "generica";
}

const fmt = (n: number) => n.toLocaleString("pt-BR");

type Template = (d: {
  empresa: string; cidade: string; avaliacoes: string; seguidores: string;
  perfil: string; assinatura: string;
}) => string;

const TEMPLATES: Record<MessagePain, Template[]> = {
  otimizacao_google: [
    (d) => `Olá, ${d.empresa}! Vi o perfil de vocês no Google${d.cidade} e reparei que ${d.perfil}. Eu faço a otimização do perfil: fotos melhores da fachada e dos produtos, informações corrigidas e SEO local para aparecerem mais na busca. Quer que eu te mostre o que dá para melhorar?\n\n${d.assinatura}`,
    (d) => `Oi, ${d.empresa}, tudo bem? Procurei vocês no Google e vi que ${d.perfil} — isso faz muita gente escolher o concorrente. Trabalho otimizando perfil de comércio local e consigo deixar o de vocês profissional. Posso te passar os detalhes?\n\n${d.assinatura}`,
    (d) => `Olá! Sou o ${d.assinatura}. Vi a ${d.empresa} no Google${d.cidade} e ${d.perfil}. Posso otimizar o perfil de vocês (fotos, informações e busca local) e ainda deixar uma plaquinha NFC para o cliente avaliar na hora. Quer ver como ficaria?`,
  ],
  nfc_poucas_avaliacoes: [
    (d) => `Olá, ${d.empresa}! Vi que vocês têm só ${d.avaliacoes} no Google. Trabalho com uma plaquinha NFC: o cliente encosta o celular e já cai na avaliação de vocês. Quer que eu te mostre como funciona?\n\n${d.assinatura}`,
    (d) => `Oi, ${d.empresa}, tudo bem? Reparei que vocês estão com ${d.avaliacoes} no Google${d.cidade}. Tenho uma plaquinha NFC que o cliente encosta o celular e avalia na hora, sem procurar nada. Posso te passar os detalhes?\n\n${d.assinatura}`,
    (d) => `Olá! Sou o ${d.assinatura}. Vi o perfil da ${d.empresa} no Google com ${d.avaliacoes} e lembrei de uma plaquinha NFC que facilita demais o cliente avaliar vocês. Quer ver como ela funciona?`,
  ],
  sem_site: [
    (d) => `Olá, ${d.empresa}! Vi que vocês ainda não têm site${d.cidade}. Eu monto site profissional para comércio local, já com botão de WhatsApp para o cliente chamar direto. Quer que eu te mostre um exemplo?\n\n${d.assinatura}`,
    (d) => `Oi, ${d.empresa}, tudo bem? Procurei vocês no Google e vi que ainda não têm site. Posso montar um para vocês aparecerem melhor e receberem pedido pelo WhatsApp. Te mando os detalhes?\n\n${d.assinatura}`,
    (d) => `Olá! Sou o ${d.assinatura}. Vi a ${d.empresa}${d.cidade} e reparei que vocês ainda não têm site — hoje muita gente só compra de quem acha no Google. Quer que eu te mostre como ficaria o de vocês?`,
  ],
  instagram_sem_link: [
    (d) => `Olá, ${d.empresa}! Vi o Instagram de vocês${d.seguidores} e reparei que não tem link na bio. Eu monto uma página com botão de WhatsApp para transformar seguidor em cliente. Quer que eu te mostre?\n\n${d.assinatura}`,
    (d) => `Oi, ${d.empresa}, tudo bem? Vocês têm um Instagram bem movimentado${d.seguidores}, mas sem link na bio o cliente fica sem caminho para chamar. Posso resolver isso com uma página simples e profissional. Te passo os detalhes?\n\n${d.assinatura}`,
    (d) => `Olá! Sou o ${d.assinatura}. Acompanho o trabalho da ${d.empresa} aqui no Instagram${d.seguidores} e vi que falta um link na bio para o cliente chamar no WhatsApp. Quer ver como ficaria?`,
  ],
  generica: [
    (d) => `Olá, ${d.empresa}! Vi o trabalho de vocês${d.cidade} e posso ajudar a captar mais clientes pelo Google e pelo Instagram. Quer que eu te mostre como?\n\n${d.assinatura}`,
    (d) => `Oi, ${d.empresa}, tudo bem? Trabalho ajudando comércio local a aparecer melhor no Google e receber mais chamada no WhatsApp. Posso te passar os detalhes?\n\n${d.assinatura}`,
    (d) => `Olá! Sou o ${d.assinatura}. Vi a ${d.empresa}${d.cidade} e tenho uma forma simples de vocês receberem mais clientes pelo celular. Quer que eu te mostre?`,
  ],
};

/**
 * Observação específica do perfil mal cuidado, só com dado real registrado;
 * sem dado, frase genérica honesta — problema nunca é inventado.
 */
export function perfilPhrase(lead: LeadMessageData, reviews: number | null): string {
  const info = otimizacaoProfileInfo(lead);
  const parts: string[] = [];
  if (info.photos === 0) parts.push("o perfil está sem foto");
  else if (info.photos != null && info.photos <= 5) {
    parts.push(`o perfil tem só ${info.photos} ${info.photos === 1 ? "foto" : "fotos"}`);
  } else if (info.outdatedPhotos) parts.push("as fotos do perfil estão desatualizadas");
  if (info.incomplete) parts.push("faltam informações importantes no perfil");
  if (reviews != null && reviews <= 50) {
    parts.push(`vocês têm só ${fmt(reviews)} ${reviews === 1 ? "avaliação" : "avaliações"}`);
  }
  if (parts.length === 0) return "o perfil de vocês no Google está precisando de uma otimização";
  return parts.slice(0, 2).join(" e ");
}

/** Variação estável por lead (mesmo lead = mesma variação; leads diferentes variam). */
export function messageVariantIndex(seed: string, total: number): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return total > 0 ? hash % total : 0;
}

export function buildLeadMessage(
  lead: LeadMessageData & { id?: string },
  senderName: string,
  variant?: number,
): { text: string; pain: MessagePain; variant: number } {
  const pain = messagePainFor(lead);
  const templates = TEMPLATES[pain];
  const index = variant != null
    ? ((variant % templates.length) + templates.length) % templates.length
    : messageVariantIndex(lead.id ?? lead.companyName, templates.length);
  const { reviews } = nfcReviewInfo(lead);
  const followers = leadFollowers(lead);
  const text = templates[index]({
    empresa: lead.companyName,
    cidade: lead.city?.trim() ? ` aqui em ${lead.city.trim()}` : "",
    // Sem o dado real, frase genérica — número nunca inventado.
    avaliacoes: reviews != null
      ? `${fmt(reviews)} ${reviews === 1 ? "avaliação" : "avaliações"}`
      : "poucas avaliações",
    seguidores: followers != null ? `, com ${fmt(followers)} seguidores` : "",
    perfil: perfilPhrase(lead, reviews),
    assinatura: senderName,
  });
  return { text, pain, variant: index };
}

/** Todas as variações da dor do lead (para trocar na tela). */
export function leadMessageVariants(
  lead: LeadMessageData & { id?: string },
  senderName: string,
): string[] {
  return TEMPLATES[messagePainFor(lead)].map(
    (_, index) => buildLeadMessage(lead, senderName, index).text,
  );
}

/** WhatsApp já aberto com a mensagem pronta (envio continua manual). */
export function whatsappMessageLink(phone: string | null | undefined, text: string): string | null {
  const base = whatsappLink(phone);
  return base ? `${base}?text=${encodeURIComponent(text)}` : null;
}

export type { Lead };
