import { isBlockedLead, socialContactUrl } from "./leads.ts";
import { leadFollowers, messagePainFor, type MessagePain } from "./messages.ts";
import { isNfcLead, nfcReviewInfo, whatsappLink } from "./nfc-search.ts";
import { isOtimizacaoLead, otimizacaoProfileInfo } from "./otimizacao-search.ts";
import { daysBetween, type Lead } from "./types.ts";

/**
 * Ficha completa do lead (estilo Atlas, pedido de Pabllo em 22/12/2026):
 * nota 0–100 calculada SOMENTE de dado real registrado no lead, com a
 * conta aberta por componente — nenhum número inventado. Dado que não foi
 * registrado não pontua e aparece como "sem registro", nunca como fato.
 * Perguntas/objeções são roteiro de conversa por dor (messagePainFor),
 * não dado do cliente; melhor momento usa datas reais do pipeline e,
 * sem dado de horário do negócio, diz isso em vez de chutar pico.
 */

export interface ScoreComponent {
  key: string;
  label: string;
  points: number;
  max: number;
  detail: string;
}

export type PresenceState = "encontrado" | "nao_encontrado" | "sem_registro";

export interface PresenceItem {
  key: "site" | "instagram" | "google" | "whatsapp";
  label: string;
  state: PresenceState;
  detail: string;
  url: string | null;
}

export interface DecisionMaker {
  name: string;
  role: string | null;
  source: string | null;
}

export interface LeadProfile {
  /** Decisor só quando há nome real registrado; nunca inventado. */
  decisionMaker: DecisionMaker | null;
  score: number;
  scoreLabel: string;
  components: ScoreComponent[];
  whyProspect: string[];
  presence: PresenceItem[];
  pain: MessagePain;
  productHint: string;
  questions: string[];
  objections: { objection: string; answer: string }[];
  bestMoment: { label: string; detail: string };
  blocked: boolean;
}

const fmt = (n: number) => n.toLocaleString("pt-BR");

function bioLink(lead: Lead): boolean | null {
  const value = lead.otherLinks?.link_na_bio ?? lead.otherLinks?.bio_link;
  return typeof value === "boolean" ? value : null;
}

function googleEvidence(lead: Lead): boolean {
  const { reviews, rating } = nfcReviewInfo(lead);
  const info = otimizacaoProfileInfo(lead);
  return lead.source === "google_maps" || lead.source === "google"
    || reviews != null || rating != null || info.photos != null
    || info.problems.length > 0 || isNfcLead(lead) || isOtimizacaoLead(lead);
}

const DECISOR_NAME_KEYS = [
  "decisor_nome", "nome_decisor", "decisor", "responsavel_nome",
  "nome_responsavel", "contato_nome", "owner_name",
];
const DECISOR_ROLE_KEYS = [
  "decisor_cargo", "cargo_decisor", "responsavel_cargo", "cargo",
];
const DECISOR_SOURCE_KEYS = ["decisor_fonte", "fonte_decisor"];

function cleanText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Decisor identificado somente de dado real registrado em otherLinks
 * (nome do dono/responsável visto no perfil, site ou conversa). Sem nome
 * registrado — ou nome igual ao da empresa — retorna null: a ficha diz
 * "não identificado" e manda perguntar quem decide, sem inventar nome.
 */
export function decisionMakerOf(lead: Lead): DecisionMaker | null {
  const links = lead.otherLinks ?? {};
  let name: string | null = null;
  let role: string | null = null;
  let source: string | null = null;
  for (const key of DECISOR_NAME_KEYS) {
    const value = links[key];
    if (value && typeof value === "object") {
      const record = value as Record<string, unknown>;
      name = cleanText(record.nome) ?? cleanText(record.name);
      role = cleanText(record.cargo) ?? cleanText(record.role);
      source = cleanText(record.fonte) ?? cleanText(record.source);
    } else {
      name = cleanText(value);
    }
    if (name) break;
  }
  if (!name) return null;
  if (name.toLocaleLowerCase("pt-BR")
    === lead.companyName.trim().toLocaleLowerCase("pt-BR")) return null;
  role ??= DECISOR_ROLE_KEYS.map((key) => cleanText(links[key])).find(Boolean) ?? null;
  source ??= DECISOR_SOURCE_KEYS.map((key) => cleanText(links[key])).find(Boolean) ?? null;
  return { name, role, source };
}

function presenceOf(lead: Lead): PresenceItem[] {
  const { reviews, rating } = nfcReviewInfo(lead);
  const info = otimizacaoProfileInfo(lead);
  const followers = leadFollowers(lead);
  const link = bioLink(lead);
  const instagramUrl = lead.instagramUrl?.trim()
    || (socialContactUrl(lead.otherLinks)?.includes("instagram.com")
      ? socialContactUrl(lead.otherLinks) : null);
  const wa = whatsappLink(lead.phone);

  const googleDetail = [
    reviews != null ? `${fmt(reviews)} ${reviews === 1 ? "avaliação" : "avaliações"}` : null,
    rating != null ? `nota ${rating.toLocaleString("pt-BR")}` : null,
    info.photos != null ? `${info.photos} ${info.photos === 1 ? "foto" : "fotos"}` : null,
    info.incomplete ? "perfil incompleto" : null,
    info.outdatedPhotos ? "fotos desatualizadas" : null,
    ...info.problems,
  ].filter(Boolean).join(" · ");

  return [
    {
      key: "site", label: "Site",
      state: lead.website?.trim() ? "encontrado" : "nao_encontrado",
      detail: lead.website?.trim() ?? "Nenhum site registrado na busca",
      url: lead.website?.trim() || null,
    },
    {
      key: "instagram", label: "Instagram",
      state: instagramUrl ? "encontrado" : "sem_registro",
      detail: instagramUrl
        ? [instagramUrl,
          followers != null ? `${fmt(followers)} seguidores` : null,
          link === false ? "sem link na bio" : link === true ? "com link na bio" : null,
        ].filter(Boolean).join(" · ")
        : "Perfil não registrado na busca",
      url: instagramUrl,
    },
    {
      key: "google", label: "Perfil no Google",
      state: googleEvidence(lead) ? "encontrado" : "sem_registro",
      detail: googleEvidence(lead)
        ? googleDetail || "Encontrado na busca (sem avaliações/fotos registradas)"
        : "Perfil não verificado na busca",
      url: null,
    },
    {
      key: "whatsapp", label: "WhatsApp/telefone",
      state: lead.phone?.trim() ? "encontrado" : "sem_registro",
      detail: lead.phone?.trim()
        ?? (lead.email?.trim()
          ? `Sem telefone registrado; contato é o e-mail ${lead.email.trim()}`
          : "Telefone não registrado na busca"),
      url: wa,
    },
  ];
}

function componentsOf(lead: Lead, nowIso: string): ScoreComponent[] {
  const { reviews } = nfcReviewInfo(lead);
  const info = otimizacaoProfileInfo(lead);
  const followers = leadFollowers(lead);
  const link = bioLink(lead);
  const social = lead.instagramUrl?.trim() || socialContactUrl(lead.otherLinks);

  const reviewPoints = reviews == null ? 0
    : reviews <= 10 ? 15 : reviews <= 30 ? 11 : reviews <= 50 ? 7 : reviews <= 100 ? 3 : 0;

  const profileParts: string[] = [];
  let profilePoints = 0;
  if (info.incomplete) { profilePoints += 6; profileParts.push("perfil incompleto"); }
  if (info.photos === 0) { profilePoints += 5; profileParts.push("sem foto no perfil"); }
  else if (info.photos != null && info.photos <= 5) {
    profilePoints += 3; profileParts.push(`só ${info.photos} ${info.photos === 1 ? "foto" : "fotos"}`);
  }
  if (info.outdatedPhotos) { profilePoints += 4; profileParts.push("fotos desatualizadas"); }
  if (info.problems.length > 0) {
    profilePoints += Math.min(5, info.problems.length * 2);
    profileParts.push(info.problems.join(", "));
  }
  if (link === false) { profilePoints += 4; profileParts.push("Instagram sem link na bio"); }
  profilePoints = Math.min(15, profilePoints);

  const activityDays = lead.lastActivityAt
    ? Math.max(0, Math.floor(daysBetween(lead.lastActivityAt, nowIso))) : null;
  const activityPoints = activityDays == null ? 0
    : activityDays <= 2 ? 20 : activityDays <= 7 ? 16
    : activityDays <= 14 ? 10 : activityDays <= 30 ? 5 : 0;

  const contactPoints = (lead.phone?.trim() ? 12 : 0)
    + (lead.email?.trim() ? 4 : 0) + (social ? 4 : 0);
  const contactDetail = [
    lead.phone?.trim() ? "telefone/WhatsApp" : null,
    lead.email?.trim() ? "e-mail" : null,
    social ? "perfil/direct da rede" : null,
  ].filter(Boolean).join(" + ") || "nenhum contato registrado";

  const audiencePoints = Math.min(10,
    (followers == null ? 0 : followers >= 5000 ? 10 : followers >= 1000 ? 7
      : followers >= 300 ? 4 : followers > 0 ? 2 : 0)
    + (lead.instagramUrl?.trim() ? 3 : 0));

  return [
    {
      key: "sem_site", label: "Dor: sem site", max: 20,
      points: lead.website?.trim() ? 0 : 20,
      detail: lead.website?.trim() ? "Já tem site registrado" : "Nenhum site registrado na busca",
    },
    {
      key: "avaliacoes", label: "Dor: poucas avaliações", max: 15,
      points: reviewPoints,
      detail: reviews == null
        ? "Avaliações não registradas (não pontua)"
        : `${fmt(reviews)} ${reviews === 1 ? "avaliação" : "avaliações"} no Google`,
    },
    {
      key: "perfil", label: "Dor: perfil precário", max: 15,
      points: profilePoints,
      detail: profileParts.length > 0
        ? profileParts.join(" · ")
        : "Nenhum problema de perfil registrado (não pontua)",
    },
    {
      key: "atividade", label: "Atividade recente", max: 20,
      points: activityPoints,
      detail: activityDays == null
        ? "Sem data de atividade confirmada (não pontua)"
        : activityDays === 0 ? "Ativo hoje"
        : `Última atividade há ${activityDays} ${activityDays === 1 ? "dia" : "dias"}`,
    },
    {
      key: "contato", label: "Contato direto", max: 20,
      points: contactPoints, detail: contactDetail,
    },
    {
      key: "audiencia", label: "Audiência/presença", max: 10,
      points: audiencePoints,
      detail: followers != null
        ? `${fmt(followers)} seguidores registrados`
        : lead.instagramUrl?.trim()
          ? "Instagram registrado, seguidores não registrados"
          : "Audiência não registrada (não pontua)",
    },
  ];
}

const PRODUCT_HINT: Record<MessagePain, string> = {
  otimizacao_google: "Otimização do Perfil no Google (plaquinha NFC como complemento)",
  nfc_poucas_avaliacoes: "Plaquinha NFC de avaliações",
  sem_site: "Site profissional com botão de WhatsApp",
  instagram_sem_link: "Página/site com link na bio e botão de WhatsApp",
  generica: "Presença no Google + site (confirmar a dor na conversa)",
};

function questionsOf(lead: Lead, pain: MessagePain): string[] {
  const niche = lead.niche?.trim();
  const base: Record<MessagePain, string[]> = {
    otimizacao_google: [
      "Quem cuida do perfil de vocês no Google hoje?",
      "Os clientes chegam mais pelo Google, pelo Instagram ou por indicação?",
      "Horário, fotos e serviços do perfil estão atualizados?",
      "Quantas avaliações novas vocês recebem por mês, mais ou menos?",
    ],
    nfc_poucas_avaliacoes: [
      "Vocês costumam pedir avaliação para o cliente depois do atendimento?",
      "Quem procura vocês no Google encontra fácil?",
      "De cada 10 clientes atendidos, quantos avaliam vocês hoje?",
      "Se o cliente pudesse avaliar encostando o celular, vocês usariam no balcão?",
    ],
    sem_site: [
      "Hoje o cliente novo encontra vocês como: Google, Instagram ou indicação?",
      "Quem procura no Google e não acha site, chama onde?",
      "Vocês recebem pedido/orçamento pelo WhatsApp?",
      "Já perderam cliente por não ter onde mostrar preço, serviço ou endereço?",
    ],
    instagram_sem_link: [
      "O seguidor que quer comprar chama vocês como hoje?",
      "Vocês vendem pelo direct ou direcionam para o WhatsApp?",
      "Já pensaram em colocar um link na bio com catálogo e botão de chamada?",
      "Quem responde as mensagens: você ou alguém da equipe?",
    ],
    generica: [
      "Hoje o cliente novo encontra vocês como: Google, Instagram ou indicação?",
      "O que mais traz cliente para vocês no momento?",
      "Vocês recebem pedido/orçamento pelo WhatsApp?",
      "Quem cuida da parte online da empresa?",
    ],
  };
  const questions = [...base[pain]];
  if (niche) questions.push(`No ramo de ${niche}, o que o cliente mais procura antes de fechar?`);
  return questions;
}

function objectionsOf(pain: MessagePain): { objection: string; answer: string }[] {
  const common = [
    {
      objection: "“Agora não tenho dinheiro / está caro.”",
      answer: "Entendo. Por isso começo pelo essencial que traz cliente, sem pacote gigante — e dá para parcelar. Posso te mostrar o valor exato antes de você decidir qualquer coisa?",
    },
    {
      objection: "“Vou pensar e te retorno.”",
      answer: "Claro. Só me diz o que ficou faltando para decidir: preço, prazo ou confiança? Resolvo esse ponto agora e você decide sem pressão.",
    },
  ];
  const byPain: Record<MessagePain, { objection: string; answer: string }[]> = {
    otimizacao_google: [
      {
        objection: "“Meu perfil já está lá no Google, não preciso mexer.”",
        answer: "Estar lá é o começo; quem aparece com foto boa, informação certa e avaliação recente é quem recebe a ligação. Posso te mostrar o que está faltando no seu perfil?",
      },
      {
        objection: "“Isso garante que vou ficar em primeiro?”",
        answer: "Não garanto posição — ninguém honesto garante. O que faço é deixar o perfil completo e profissional, que é o que o Google usa para mostrar você mais.",
      },
    ],
    nfc_poucas_avaliacoes: [
      {
        objection: "“Cliente não avalia, já pedi várias vezes.”",
        answer: "Pedir de boca falha porque dá trabalho procurar. Com a plaquinha ele encosta o celular e já cai na avaliação — sem procurar nada.",
      },
      {
        objection: "“Avaliação não muda minha venda.”",
        answer: "Quem compara dois comércios no Google escolhe o de mais avaliações quase sempre. É a primeira impressão antes da ligação.",
      },
    ],
    sem_site: [
      {
        objection: "“Já tenho Instagram, não preciso de site.”",
        answer: "Instagram ajuda quem já te conhece. Site é para quem procura no Google sem te conhecer — é esse cliente que hoje cai no concorrente.",
      },
      {
        objection: "“Site demora e dá trabalho.”",
        answer: "Eu monto tudo, você só aprova. Fica pronto rápido, já com botão de WhatsApp para o cliente chamar direto.",
      },
    ],
    instagram_sem_link: [
      {
        objection: "“O cliente chama no direct mesmo.”",
        answer: "Chama quem tem paciência. Com link na bio e botão de WhatsApp, o caminho fica de um toque — menos gente desistindo no meio.",
      },
      {
        objection: "“Não quero gastar com página agora.”",
        answer: "É uma página simples, feita para converter seguidor em chamada. Posso te mostrar como ficaria antes de falar de valor?",
      },
    ],
    generica: [
      {
        objection: "“Já tenho quem cuida disso.”",
        answer: "Ótimo. Posso só te mostrar um ponto que costuma passar despercebido e, se já estiver resolvido, não te tomo mais tempo?",
      },
    ],
  };
  return [...byPain[pain], ...common];
}

function bestMomentOf(lead: Lead, nowIso: string): { label: string; detail: string } {
  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  if (isBlockedLead(lead)) {
    return { label: "Não prospectar", detail: "Lead bloqueado/nunca abordar: nenhuma abordagem." };
  }
  if (lead.status === "enviado" && lead.nextContactAt) {
    const due = new Date(lead.nextContactAt).getTime() <= new Date(nowIso).getTime();
    return due
      ? { label: "Follow-up agora", detail: `Enviado sem retorno; follow-up venceu em ${fmtDate(lead.nextContactAt)}.` }
      : { label: `Follow-up em ${fmtDate(lead.nextContactAt)}`, detail: "Aguardando retorno dentro dos 2 dias do envio." };
  }
  if (lead.nextContactAt && new Date(lead.nextContactAt).getTime() > new Date(nowIso).getTime()) {
    return { label: `A partir de ${fmtDate(lead.nextContactAt)}`, detail: "Data de próximo contato registrada no pipeline." };
  }
  if (lead.lastActivityAt && daysBetween(lead.lastActivityAt, nowIso) <= 7) {
    return {
      label: "Agora, em horário comercial",
      detail: `Perfil ativo em ${fmtDate(lead.lastActivityAt)}: abordar enquanto está movimentado. Sem dado de horário do negócio, evitar o pico de atendimento.`,
    };
  }
  return {
    label: "Horário comercial",
    detail: "Sem data de atividade/horário do negócio registrados: testar em horário comercial e registrar o retorno.",
  };
}

/** Ficha completa do lead, só com dado real registrado. */
export function buildLeadProfile(lead: Lead, nowIso: string = new Date().toISOString()): LeadProfile {
  const blocked = isBlockedLead(lead);
  const components = componentsOf(lead, nowIso);
  const rawScore = components.reduce((sum, c) => sum + c.points, 0);
  const score = blocked ? 0 : Math.min(100, rawScore);
  const pain = messagePainFor(lead);
  const decisionMaker = decisionMakerOf(lead);
  const whyProspect = blocked
    ? ["Lead bloqueado/nunca abordar: não prospectar."]
    : [
      ...(decisionMaker
        ? [`Decisor identificado: ${decisionMaker.name}${decisionMaker.role ? ` (${decisionMaker.role})` : ""}`]
        : []),
      ...components.filter((c) => c.points > 0)
        .sort((a, b) => b.points - a.points)
        .map((c) => `${c.detail} (+${c.points})`),
    ];
  return {
    decisionMaker,
    score,
    scoreLabel: blocked ? "Não prospectar"
      : score >= 70 ? "Prioridade alta"
      : score >= 45 ? "Prioridade média"
      : score >= 25 ? "Prioridade baixa" : "Pouco dado/dor registrada",
    components,
    whyProspect: whyProspect.length > 0
      ? whyProspect
      : ["Nenhum sinal de dor/contato registrado ainda: confirmar presença online antes de abordar."],
    presence: presenceOf(lead),
    pain,
    productHint: PRODUCT_HINT[pain],
    questions: questionsOf(lead, pain),
    objections: objectionsOf(pain),
    bestMoment: bestMomentOf(lead, nowIso),
    blocked,
  };
}
