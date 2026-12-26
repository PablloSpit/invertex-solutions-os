import { isNfcLead, nfcReviewInfo, whatsappLink } from "./nfc-search.ts";
import { isOtimizacaoLead, otimizacaoProfileInfo } from "./otimizacao-search.ts";
import type { Lead } from "./types.ts";
import { countryByCode, countryByName, messageLanguageFor, type MessageLanguage } from "./countries.ts";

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
  country?: string | null;
  countryCode?: string | null;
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
  const lang = leadMessageLanguage(lead);
  if (lang !== "pt") {
    const intl = INTL_TEMPLATES[lang][pain];
    const idx = variant != null
      ? ((variant % intl.length) + intl.length) % intl.length
      : messageVariantIndex(lead.id ?? lead.companyName, intl.length);
    return {
      text: intl[idx]({
        empresa: lead.companyName,
        cidade: lead.city?.trim() ? ` in ${lead.city.trim()}` : "",
        assinatura: senderName,
      }),
      pain, variant: idx,
    };
  }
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
  const lang = leadMessageLanguage(lead);
  const total = lang === "pt"
    ? TEMPLATES[messagePainFor(lead)].length
    : INTL_TEMPLATES[lang][messagePainFor(lead)].length;
  return Array.from({ length: total }, (_, index) =>
    buildLeadMessage(lead, senderName, index).text);
}

/** Idioma da mensagem pelo país do lead (other_links ou campos); padrão pt. */
export function leadMessageLanguage(lead: LeadMessageData): MessageLanguage {
  const code = lead.countryCode
    ?? (typeof lead.otherLinks?.pais_codigo === "string" ? lead.otherLinks.pais_codigo : null);
  const country = code ? countryByCode(code)
    : countryByName(lead.country
      ?? (typeof lead.otherLinks?.pais === "string" ? lead.otherLinks.pais : null));
  return country ? messageLanguageFor(country) : "pt";
}

type IntlTemplate = (d: { empresa: string; cidade: string; assinatura: string }) => string;
const INTL_TEMPLATES: Record<Exclude<MessageLanguage, "pt">, Record<MessagePain, IntlTemplate[]>> = {
  en: {
    sem_site: [
      (d) => `Hi ${d.empresa}! I noticed you don't have a website yet${d.cidade}. I build professional websites for local businesses, with a WhatsApp button so customers can reach you directly. Want me to show you an example?\n\n${d.assinatura}`,
      (d) => `Hello ${d.empresa}, how are you? I searched for you on Google and saw there's no website yet. I can build one so you show up better and get more messages. Should I send the details?\n\n${d.assinatura}`,
    ],
    instagram_sem_link: [
      (d) => `Hi ${d.empresa}! I saw your Instagram and noticed there's no link in bio. I build a smart link page that qualifies visitors and sends them to your WhatsApp. Want to see how it would look?\n\n${d.assinatura}`,
    ],
    otimizacao_google: [
      (d) => `Hi ${d.empresa}! I saw your Google profile${d.cidade} and it could be much stronger. I optimize local business profiles: better photos, corrected info and local SEO so you show up more in search. Want me to show what can be improved?\n\n${d.assinatura}`,
    ],
    nfc_poucas_avaliacoes: [
      (d) => `Hi ${d.empresa}! I noticed you have few Google reviews. I work with an NFC plate: customers tap their phone and land straight on your review page. Want me to show how it works?\n\n${d.assinatura}`,
    ],
    generica: [
      (d) => `Hi ${d.empresa}! I saw your work${d.cidade} and I help local businesses get more customers through Google and Instagram, with a website and a smart link. Want me to show you how?\n\n${d.assinatura}`,
    ],
  },
  es: {
    sem_site: [
      (d) => `¡Hola, ${d.empresa}! Vi que todavía no tienen sitio web${d.cidade}. Creo sitios profesionales para negocios locales, con botón de WhatsApp para que el cliente escriba directo. ¿Quieres que te muestre un ejemplo?\n\n${d.assinatura}`,
      (d) => `Hola, ${d.empresa}, ¿cómo están? Los busqué en Google y vi que aún no tienen sitio web. Puedo crear uno para que aparezcan mejor y reciban más mensajes. ¿Te paso los detalles?\n\n${d.assinatura}`,
    ],
    instagram_sem_link: [
      (d) => `¡Hola, ${d.empresa}! Vi su Instagram y noté que no tiene enlace en la bio. Creo una página de enlace inteligente que califica al visitante y lo lleva a su WhatsApp. ¿Quieres ver cómo quedaría?\n\n${d.assinatura}`,
    ],
    otimizacao_google: [
      (d) => `¡Hola, ${d.empresa}! Vi su perfil en Google${d.cidade} y puede estar mucho mejor. Optimizo perfiles de negocios locales: mejores fotos, información corregida y SEO local. ¿Quieres que te muestre qué se puede mejorar?\n\n${d.assinatura}`,
    ],
    nfc_poucas_avaliacoes: [
      (d) => `¡Hola, ${d.empresa}! Vi que tienen pocas reseñas en Google. Trabajo con una placa NFC: el cliente acerca el celular y llega directo a su página de reseñas. ¿Quieres que te muestre cómo funciona?\n\n${d.assinatura}`,
    ],
    generica: [
      (d) => `¡Hola, ${d.empresa}! Vi su trabajo${d.cidade} y ayudo a negocios locales a conseguir más clientes por Google e Instagram, con sitio web y enlace inteligente. ¿Quieres que te muestre cómo?\n\n${d.assinatura}`,
    ],
  },
  fr: {
    sem_site: [(d) => `Bonjour ${d.empresa} ! J'ai vu que vous n'avez pas encore de site web${d.cidade}. Je crée des sites professionnels pour les commerces locaux, avec bouton WhatsApp. Voulez-vous que je vous montre un exemple ?\n\n${d.assinatura}`],
    instagram_sem_link: [(d) => `Bonjour ${d.empresa} ! J'ai vu votre Instagram sans lien en bio. Je crée une page de lien intelligent qui qualifie le visiteur et l'envoie vers votre WhatsApp. Voulez-vous voir le résultat ?\n\n${d.assinatura}`],
    otimizacao_google: [(d) => `Bonjour ${d.empresa} ! Votre fiche Google${d.cidade} peut être bien plus forte. J'optimise les fiches de commerces locaux : photos, informations et SEO local. Voulez-vous que je vous montre ce qui peut être amélioré ?\n\n${d.assinatura}`],
    nfc_poucas_avaliacoes: [(d) => `Bonjour ${d.empresa} ! Vous avez peu d'avis Google. Je propose une plaque NFC : le client approche son téléphone et arrive directement sur votre page d'avis. Voulez-vous voir comment ça marche ?\n\n${d.assinatura}`],
    generica: [(d) => `Bonjour ${d.empresa} ! J'aide les commerces locaux à obtenir plus de clients via Google et Instagram, avec site web et lien intelligent. Voulez-vous que je vous montre ?\n\n${d.assinatura}`],
  },
  de: {
    sem_site: [(d) => `Hallo ${d.empresa}! Ich habe gesehen, dass Sie noch keine Website haben${d.cidade}. Ich erstelle professionelle Websites für lokale Unternehmen, mit WhatsApp-Button. Soll ich Ihnen ein Beispiel zeigen?\n\n${d.assinatura}`],
    instagram_sem_link: [(d) => `Hallo ${d.empresa}! Ihr Instagram hat keinen Link in der Bio. Ich erstelle eine intelligente Linkseite, die Besucher qualifiziert und zu Ihrem WhatsApp führt. Soll ich zeigen, wie das aussieht?\n\n${d.assinatura}`],
    otimizacao_google: [(d) => `Hallo ${d.empresa}! Ihr Google-Profil${d.cidade} kann deutlich stärker sein. Ich optimiere lokale Unternehmensprofile: Fotos, Angaben und lokales SEO. Soll ich zeigen, was verbessert werden kann?\n\n${d.assinatura}`],
    nfc_poucas_avaliacoes: [(d) => `Hallo ${d.empresa}! Sie haben wenige Google-Bewertungen. Ich arbeite mit einer NFC-Plakette: Kunden halten das Handy daran und landen direkt auf Ihrer Bewertungsseite. Soll ich zeigen, wie das funktioniert?\n\n${d.assinatura}`],
    generica: [(d) => `Hallo ${d.empresa}! Ich helfe lokalen Unternehmen, über Google und Instagram mehr Kunden zu gewinnen, mit Website und intelligentem Link. Soll ich Ihnen zeigen, wie?\n\n${d.assinatura}`],
  },
  it: {
    sem_site: [(d) => `Ciao ${d.empresa}! Ho visto che non avete ancora un sito web${d.cidade}. Creo siti professionali per attività locali, con pulsante WhatsApp. Vuoi che ti mostri un esempio?\n\n${d.assinatura}`],
    instagram_sem_link: [(d) => `Ciao ${d.empresa}! Il vostro Instagram non ha link in bio. Creo una pagina di link intelligente che qualifica il visitatore e lo porta al vostro WhatsApp. Vuoi vedere come verrebbe?\n\n${d.assinatura}`],
    otimizacao_google: [(d) => `Ciao ${d.empresa}! La vostra scheda Google${d.cidade} può essere molto più forte. Ottimizzo schede di attività locali: foto, informazioni e SEO locale. Vuoi che ti mostri cosa migliorare?\n\n${d.assinatura}`],
    nfc_poucas_avaliacoes: [(d) => `Ciao ${d.empresa}! Avete poche recensioni su Google. Lavoro con una placca NFC: il cliente avvicina il telefono e arriva subito alla vostra pagina recensioni. Vuoi vedere come funziona?\n\n${d.assinatura}`],
    generica: [(d) => `Ciao ${d.empresa}! Aiuto le attività locali a ottenere più clienti da Google e Instagram, con sito web e link intelligente. Vuoi che ti mostri come?\n\n${d.assinatura}`],
  },
};

/** WhatsApp já aberto com a mensagem pronta (envio continua manual). */
export function whatsappMessageLink(phone: string | null | undefined, text: string): string | null {
  const base = whatsappLink(phone);
  return base ? `${base}?text=${encodeURIComponent(text)}` : null;
}

export type { Lead };
