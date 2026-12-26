/**
 * Link inteligente do Studio (25/12/2026): link na bio que converte.
 *
 * Página pública /link/<slug> por comércio/cliente com concierge de
 * qualificação por regras (perguntas curtas configuráveis: momento,
 * desafio, o que busca), captura nome/WhatsApp/e-mail virando lead de
 * verdade no CRM, vitrine de ofertas com página de detalhe,
 * solicitação de agendamento e métricas de clique/conversão.
 *
 * Concierge generativo (IA) só quando houver IA conectada: o modo fica
 * preparado na configuração, mas desligado e rotulado como pendente —
 * nunca simula conversa de IA. O fluxo por regras é o que roda.
 */

export interface ConciergeOption {
  label: string;
  /** Etiquetas que casam com as etiquetas das ofertas. */
  tags: string[];
}

export interface ConciergeQuestion {
  key: string;
  label: string;
  options: ConciergeOption[];
}

export interface ConciergeConfig {
  enabled: boolean;
  /** "regras" roda hoje; "ia" fica preparado p/ quando conectar. */
  mode: "regras" | "ia";
  greeting: string;
  questions: ConciergeQuestion[];
}

export const DEFAULT_CONCIERGE: ConciergeConfig = {
  enabled: true,
  mode: "regras",
  greeting: "Oi! Para te indicar o caminho certo, responde 3 perguntas rápidas.",
  questions: [
    {
      key: "momento",
      label: "Qual é o seu momento hoje?",
      options: [
        { label: "Estou começando", tags: ["inicio", "basico"] },
        { label: "Já vendo e quero crescer", tags: ["crescimento", "escala"] },
        { label: "Só quero resolver rápido", tags: ["rapido", "direto"] },
      ],
    },
    {
      key: "desafio",
      label: "Qual é o seu maior desafio?",
      options: [
        { label: "Poucos clientes chegando", tags: ["clientes", "vendas"] },
        { label: "Falta de tempo / organização", tags: ["organizacao", "tempo"] },
        { label: "Preço e concorrência", tags: ["preco", "valor"] },
      ],
    },
    {
      key: "busca",
      label: "O que você busca agora?",
      options: [
        { label: "Conhecer as opções", tags: ["conhecer"] },
        { label: "Falar com alguém", tags: ["contato", "rapido"] },
        { label: "Fechar o quanto antes", tags: ["direto", "vendas"] },
      ],
    },
  ],
};

/** Normaliza configuração salva; qualquer formato inválido volta ao padrão. */
export function normalizeConcierge(raw: unknown): ConciergeConfig {
  if (!raw || typeof raw !== "object") return structuredClone(DEFAULT_CONCIERGE);
  const value = raw as Record<string, unknown>;
  const questionsRaw = Array.isArray(value.questions) ? value.questions : [];
  const questions: ConciergeQuestion[] = [];
  for (const item of questionsRaw.slice(0, 6)) {
    if (!item || typeof item !== "object") continue;
    const q = item as Record<string, unknown>;
    const label = typeof q.label === "string" ? q.label.trim().slice(0, 160) : "";
    const key = typeof q.key === "string" && /^[a-z0-9_]+$/.test(q.key)
      ? q.key : `pergunta_${questions.length + 1}`;
    const options: ConciergeOption[] = [];
    for (const opt of Array.isArray(q.options) ? q.options.slice(0, 6) : []) {
      if (!opt || typeof opt !== "object") continue;
      const o = opt as Record<string, unknown>;
      const optLabel = typeof o.label === "string" ? o.label.trim().slice(0, 120) : "";
      if (!optLabel) continue;
      const tags = Array.isArray(o.tags)
        ? o.tags.filter((t): t is string => typeof t === "string")
          .map((t) => t.trim().toLowerCase().slice(0, 40)).filter(Boolean).slice(0, 8)
        : [];
      options.push({ label: optLabel, tags });
    }
    if (label && options.length >= 2) questions.push({ key, label, options });
  }
  return {
    enabled: value.enabled !== false,
    mode: value.mode === "ia" ? "ia" : "regras",
    greeting: typeof value.greeting === "string" && value.greeting.trim()
      ? value.greeting.trim().slice(0, 240)
      : DEFAULT_CONCIERGE.greeting,
    questions: questions.length ? questions : structuredClone(DEFAULT_CONCIERGE.questions),
  };
}

export interface SmartLinkOffer {
  id: string;
  title: string;
  description: string | null;
  price: number | null;
  ctaLabel: string;
  ctaUrl: string | null;
  tags: string[];
  active: boolean;
  sortOrder: number;
}

export interface ConciergeAnswer {
  questionKey: string;
  questionLabel: string;
  optionLabel: string;
  tags: string[];
}

/** Valida respostas contra a configuração (opção fora do fluxo recusa). */
export function validateAnswers(
  config: ConciergeConfig, raw: unknown,
): { ok: true; answers: ConciergeAnswer[] } | { ok: false; error: string } {
  if (!config.enabled) return { ok: true, answers: [] };
  if (!Array.isArray(raw)) return { ok: false, error: "Responda as perguntas rápidas." };
  const answers: ConciergeAnswer[] = [];
  for (const question of config.questions) {
    const found = raw.find((item) => item && typeof item === "object"
      && (item as Record<string, unknown>).questionKey === question.key) as
      Record<string, unknown> | undefined;
    const optionLabel = typeof found?.optionLabel === "string"
      ? found.optionLabel : "";
    const option = question.options.find((o) => o.label === optionLabel);
    if (!option) {
      return { ok: false, error: `Responda: ${question.label}` };
    }
    answers.push({
      questionKey: question.key,
      questionLabel: question.label,
      optionLabel: option.label,
      tags: option.tags,
    });
  }
  return { ok: true, answers };
}

/**
 * Recomendação por regras: oferta ativa com mais etiquetas em comum com
 * as respostas; empate resolve pela ordem da vitrine. Sem oferta ativa,
 * nenhuma recomendação inventada.
 */
export function recommendOffer(
  offers: SmartLinkOffer[], answers: ConciergeAnswer[],
): SmartLinkOffer | null {
  const active = offers.filter((o) => o.active)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  if (!active.length) return null;
  const wanted = new Map<string, number>();
  for (const answer of answers) {
    for (const tag of answer.tags) wanted.set(tag, (wanted.get(tag) ?? 0) + 1);
  }
  let best = active[0];
  let bestScore = -1;
  for (const offer of active) {
    const score = offer.tags.reduce(
      (acc, tag) => acc + (wanted.get(tag.toLowerCase()) ?? 0), 0);
    if (score > bestScore) { best = offer; bestScore = score; }
  }
  return best;
}

export interface LeadCaptureInput {
  name?: unknown;
  phone?: unknown;
  email?: unknown;
  consent?: unknown;
}

export type LeadCaptureValidation =
  | { ok: true; name: string; phone: string; email: string | null }
  | { ok: false; error: string };

export function validateLeadCapture(input: LeadCaptureInput): LeadCaptureValidation {
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 120) : "";
  const phoneRaw = typeof input.phone === "string" ? input.phone.trim() : "";
  const digits = phoneRaw.replace(/\D/g, "");
  const emailRaw = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (name.length < 2) return { ok: false, error: "Informe seu nome." };
  if (digits.length < 10 || digits.length > 13) {
    return { ok: false, error: "WhatsApp inválido: informe DDD + número." };
  }
  if (emailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) {
    return { ok: false, error: "E-mail inválido." };
  }
  if (input.consent !== true) {
    return { ok: false, error: "Autorize o contato para continuar." };
  }
  return { ok: true, name, phone: digits, email: emailRaw || null };
}

/** Nota do lead no CRM: origem, respostas e recomendação, sem inventar. */
export function buildLeadNotes(input: {
  businessName: string;
  answers: ConciergeAnswer[];
  recommendedTitle: string | null;
}): string {
  const lines = [`Lead capturado pelo link inteligente de ${input.businessName}.`];
  for (const answer of input.answers) {
    lines.push(`${answer.questionLabel} ${answer.optionLabel}`);
  }
  if (input.recommendedTitle) {
    lines.push(`Oferta recomendada pelo concierge: ${input.recommendedTitle}.`);
  }
  return lines.join("\n");
}

export function smartLinkSlug(businessName: string): string {
  return businessName.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 56) || "comercio";
}

export function smartLinkPath(slug: string): string {
  return `/link/${slug}`;
}

export type SmartLinkEventType = "view" | "click" | "lead" | "agendamento";

export interface SmartLinkMetrics {
  views: number;
  clicks: number;
  leads: number;
  agendamentos: number;
  /** leads / views em % (0 quando não há view registrada). */
  conversionRate: number;
  clicksByOffer: Record<string, number>;
  clicksByButton: Record<string, number>;
}

export function computeMetrics(events: {
  event_type: string; offer_id: string | null; button_key: string | null;
}[]): SmartLinkMetrics {
  const metrics: SmartLinkMetrics = {
    views: 0, clicks: 0, leads: 0, agendamentos: 0,
    conversionRate: 0, clicksByOffer: {}, clicksByButton: {},
  };
  for (const event of events) {
    if (event.event_type === "view") metrics.views += 1;
    else if (event.event_type === "click") {
      metrics.clicks += 1;
      if (event.offer_id) {
        metrics.clicksByOffer[event.offer_id] =
          (metrics.clicksByOffer[event.offer_id] ?? 0) + 1;
      }
      if (event.button_key) {
        metrics.clicksByButton[event.button_key] =
          (metrics.clicksByButton[event.button_key] ?? 0) + 1;
      }
    } else if (event.event_type === "lead") metrics.leads += 1;
    else if (event.event_type === "agendamento") metrics.agendamentos += 1;
  }
  metrics.conversionRate = metrics.views > 0
    ? Math.round((metrics.leads / metrics.views) * 1000) / 10
    : 0;
  return metrics;
}
