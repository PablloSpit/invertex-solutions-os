/**
 * Geração de sites em massa dentro do Studio (decisões de Pabllo, 24/12/2026).
 *
 * Dois modos: demonstrativo (prospecção, comércio sem site) e final
 * (cliente fechado). A IA conectada cria livre a cada site pela ponte de
 * agentes; Pabllo aprova o preview antes de qualquer mensagem; rejeitado
 * regenera dentro da aba. Preview aprovado é servido pelo próprio sistema
 * (um endereço só, nome do comércio no link: /preview/<nome>). Mensagem
 * personalizada sai pronta com o link, mas o envio continua 100% manual
 * pelo canal de origem. "Não quis" segue o ciclo de 3 tentativas; ao
 * bloquear, o preview é apagado (trigger na migration 041).
 */

import { countryByCode, countryByName, LANGUAGE_NAMES, messageLanguageFor } from "./countries.ts";

export const MAX_GENERATION_BATCH = 10;

export type GenerationMode = "demonstrativo" | "final";
export type GenerationOrigin =
  | "lote_aprovado" | "frios" | "busca_studio" | "cliente_fechado";
export type GenerationStatus =
  | "na_fila" | "gerando" | "aguardando_aprovacao" | "aprovado_publicado"
  | "rejeitado" | "bloqueado_apagado" | "falhou" | "cancelado";

export const GENERATION_STATUS_LABELS: Record<GenerationStatus, string> = {
  na_fila: "Na fila",
  gerando: "Gerando",
  aguardando_aprovacao: "Aguardando aprovação",
  aprovado_publicado: "Aprovado e publicado",
  rejeitado: "Rejeitado — regenerar",
  bloqueado_apagado: "Bloqueado — preview apagado",
  falhou: "Falhou",
  cancelado: "Cancelado",
};

export const GENERATION_MODE_LABELS: Record<GenerationMode, string> = {
  demonstrativo: "Demonstrativo (prospecção)",
  final: "Final (cliente fechado)",
};

/** Slug do preview: nome do comércio, sem acento, seguro para URL. */
export function previewSlug(businessName: string): string {
  const slug = businessName
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/g, "");
  return slug || "comercio";
}

/** Caminho público do preview aprovado (um endereço só do sistema). */
export function previewPath(slug: string): string {
  return `/preview/${slug}`;
}

export interface GenerationCandidate {
  leadId?: string | null;
  clientId?: string | null;
  companyName: string;
  niche?: string | null;
  city?: string | null;
  state?: string | null;
  status?: string | null;
  website?: string | null;
  phone?: string | null;
  email?: string | null;
  instagramUrl?: string | null;
  source?: string | null;
  refusalCount?: number | null;
  country?: string | null;
  countryCode?: string | null;
}

const DEMO_ALLOWED_STATUSES = [
  "frio", "morno", "quente", "enviado", "respondeu",
  "interessado", "em_negociacao",
];

/**
 * Elegibilidade por modo. Demonstrativo: só lead de lote aprovado/Frios
 * (nunca aguardando aprovação, recusado ou bloqueado), sem site e com
 * contato real. Final: cliente cadastrado ou lead fechado.
 */
export function generationEligibility(
  candidate: GenerationCandidate, mode: GenerationMode,
): { ok: boolean; error?: string } {
  if (!candidate.companyName?.trim()) {
    return { ok: false, error: "Nome do comércio obrigatório." };
  }
  if (mode === "final") {
    if (candidate.clientId || candidate.status === "fechado") return { ok: true };
    return {
      ok: false,
      error: "Modo final é só para cliente fechado (cliente cadastrado ou lead fechado).",
    };
  }
  if (!candidate.leadId) {
    return { ok: false, error: "Demonstrativo precisa de um lead do lote aprovado/Frios." };
  }
  if (candidate.status === "bloqueado" || candidate.status === "nunca_abordar"
    || (candidate.refusalCount ?? 0) >= 3) {
    return { ok: false, error: "Lead bloqueado/nunca abordar: nenhum site demonstrativo." };
  }
  if (!DEMO_ALLOWED_STATUSES.includes(candidate.status ?? "")) {
    return {
      ok: false,
      error: "Lead fora do lote aprovado/Frios (aguardando aprovação, recusado ou arquivado não entra).",
    };
  }
  if (candidate.website?.trim()) {
    return { ok: false, error: "Este comércio já tem site registrado; demonstrativo é para quem não tem." };
  }
  if (!candidate.phone?.trim() && !candidate.email?.trim()
    && !candidate.instagramUrl?.trim()) {
    return { ok: false, error: "Lead sem contato real (telefone, e-mail ou Instagram)." };
  }
  return { ok: true };
}

/** Valida a seleção: 1 a 10 comércios, sem repetir o mesmo lead/cliente. */
export function validateGenerationSelection(
  candidates: GenerationCandidate[], mode: GenerationMode,
): { ok: boolean; error?: string } {
  if (candidates.length === 0) return { ok: false, error: "Selecione ao menos um comércio." };
  if (candidates.length > MAX_GENERATION_BATCH) {
    return { ok: false, error: `Máximo de ${MAX_GENERATION_BATCH} comércios por vez.` };
  }
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const key = candidate.leadId ?? candidate.clientId ?? candidate.companyName;
    if (seen.has(key)) return { ok: false, error: "Comércio repetido na seleção." };
    seen.add(key);
    const eligible = generationEligibility(candidate, mode);
    if (!eligible.ok) return eligible;
  }
  return { ok: true };
}

/** Os 9 detalhes profissionais obrigatórios em todo site gerado. */
export const SITE_NINE_DETAILS = [
  "navbar retrátil inteligente (esconde ao rolar para baixo, reaparece ao subir, blur + hairline, foco por teclado)",
  "scroll personalizado fino nas cores da marca (desktop, sem esconder a barra)",
  "scroll suave com âncoras compensando a navbar e prefers-reduced-motion respeitado",
  "logo clicável voltando ao topo suavemente, com aria-label e foco visível",
  "favicon completo embutido (SVG/ICO/PNG coerente com a marca do comércio)",
  "imagem do link Open Graph 1200x630 + metas og/twitter completas",
  "animações fluidas com easing consistente e reduced-motion respeitado",
  "hover profissional em todos os botões/links/cards, com foco visível e estado active",
  "footer criativo completo: logo clicável, navegação, contato real, assinatura, copyright e voltar ao topo",
] as const;

export interface GenerationBrief {
  mode: GenerationMode;
  business: {
    name: string; niche: string | null; city: string | null;
    state: string | null; country: string | null; language: string;
    phone: string | null; email: string | null;
    instagramUrl: string | null; address?: string | null; pain?: string | null;
    notes?: string | null;
  };
  instructions: string[];
  feedback: string | null;
  previousVersion: number;
}

/**
 * Briefing da tarefa da ponte: só dado real do lead/cliente. A IA cria o
 * visual livremente, mas nunca inventa serviço, preço, depoimento, cliente
 * ou avaliação que não esteja no cadastro.
 */
export function buildGenerationBrief(input: {
  mode: GenerationMode;
  candidate: GenerationCandidate & { address?: string | null; pain?: string | null; notes?: string | null };
  feedback?: string | null;
  previousVersion?: number;
}): GenerationBrief {
  const c = input.candidate;
  const country = c.countryCode ? countryByCode(c.countryCode)
    : countryByName(c.country) ?? countryByCode("BR");
  const language = messageLanguageFor(country);
  return {
    mode: input.mode,
    business: {
      name: c.companyName.trim(),
      niche: c.niche?.trim() || null,
      city: c.city?.trim() || null,
      state: c.state?.trim() || null,
      country: country.name,
      language,
      phone: c.phone?.trim() || null,
      email: c.email?.trim() || null,
      instagramUrl: c.instagramUrl?.trim() || null,
      address: c.address?.trim() || null,
      pain: c.pain?.trim() || null,
      notes: c.notes?.trim() || null,
    },
    instructions: [
      input.mode === "demonstrativo"
        ? "Site demonstrativo premium para prospecção: o comércio ainda não é cliente. Sem preço, sem promessa de resultado, sem depoimento inventado."
        : "Site final de cliente fechado: entrega profissional completa, pronta para o domínio do cliente.",
      "Qualidade extrema, cara de expert: nada de cara de IA, caixas quadradas genéricas ou ícones genéricos. Composição própria para este comércio e nicho.",
      "Paleta InVertex quando houver marca do sistema (azul-marinho #0A1628, azul vivo #0057FF, cinza-azulado #5B6B82, branco); a identidade visual do comércio manda no site dele.",
      `Aplicar e conferir os 9 detalhes profissionais: ${SITE_NINE_DETAILS.join("; ")}.`,
      "Usar somente os dados reais deste briefing. Serviço, preço, avaliação, depoimento ou foto que não esteja aqui não existe: não inventar.",
      "Botão de WhatsApp somente se houver telefone real no briefing, com o número exato. Contato exibido é só o real.",
      `Devolver um único HTML autocontido (CSS/JS embutidos, sem dependência externa obrigatória), responsivo mobile e desktop, no idioma do país do comércio (${LANGUAGE_NAMES[language] ?? language}, lang="${language}"), moeda ${country.currency} se houver preço real.`,
      "Antes de devolver, conferir: sem overflow, âncoras abaixo da navbar, foco visível, contraste, reduced-motion.",
    ],
    feedback: input.feedback?.trim() || null,
    previousVersion: input.previousVersion ?? 0,
  };
}

const MAX_SITE_HTML_BYTES = 1_500_000;

/**
 * Valida o HTML devolvido pela IA: documento completo, autocontido e com
 * os marcadores mínimos dos 9 detalhes verificáveis por código (favicon,
 * OG, viewport, footer, âncoras). O restante é conferência humana na
 * aprovação do preview — nada aqui finge qualidade visual.
 */
export function validateGeneratedSiteHtml(html: unknown): {
  ok: boolean; error?: string; checks: Record<string, boolean>;
} {
  const checks: Record<string, boolean> = {
    documento: false, viewport: false, titulo: false, favicon: false,
    openGraph: false, footer: false, scrollSuave: false, reducedMotion: false,
  };
  if (typeof html !== "string" || !html.trim()) {
    return { ok: false, error: "HTML do site vazio.", checks };
  }
  if (new TextEncoder().encode(html).length > MAX_SITE_HTML_BYTES) {
    return { ok: false, error: "HTML acima do limite de 1,5 MB.", checks };
  }
  const lower = html.toLowerCase();
  checks.documento = lower.includes("<!doctype html") && lower.includes("</html>");
  checks.viewport = /name=["']viewport["']/.test(lower);
  checks.titulo = /<title>[^<]+<\/title>/.test(lower);
  checks.favicon = /rel=["'][^"']*icon[^"']*["']/.test(lower);
  checks.openGraph = lower.includes('property="og:title"')
    || lower.includes("property='og:title'");
  checks.footer = lower.includes("<footer");
  checks.scrollSuave = lower.includes("scroll-behavior") || lower.includes("lenis");
  checks.reducedMotion = lower.includes("prefers-reduced-motion");
  const missing = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length > 0) {
    return {
      ok: false,
      error: `Site incompleto, faltando: ${missing.join(", ")}.`,
      checks,
    };
  }
  return { ok: true, checks };
}

/**
 * Mensagem personalizada com o link do preview publicado. Só dado real;
 * assinatura só com o primeiro nome de quem chama. Envio manual, sempre.
 */
export function buildPreviewMessage(input: {
  companyName: string;
  city?: string | null;
  niche?: string | null;
  mode: GenerationMode;
  previewUrl: string;
  senderName: string;
  country?: string | null;
  countryCode?: string | null;
}): string {
  const sender = input.senderName.trim().split(/\s+/)[0] || "Pablo";
  const country = input.countryCode ? countryByCode(input.countryCode)
    : countryByName(input.country);
  const lang = country ? messageLanguageFor(country) : "pt";
  if (lang === "en") {
    return input.mode === "final"
      ? `Hi ${input.companyName}! Your website is ready: ${input.previewUrl}\n\nTake a look and tell me what you'd like adjusted.\n\n${sender}`
      : `Hi ${input.companyName}! I noticed you don't have a website yet and built a preview of how yours could look: ${input.previewUrl}\n\nIt's just a demo, no commitment. If you like it, I can put it live with your domain. Want the details?\n\n${sender}`;
  }
  if (lang === "es") {
    return input.mode === "final"
      ? `¡Hola, ${input.companyName}! Su sitio web está listo: ${input.previewUrl}\n\nÉchenle un vistazo y díganme qué quieren ajustar.\n\n${sender}`
      : `¡Hola, ${input.companyName}! Vi que todavía no tienen sitio web y preparé una vista previa de cómo quedaría el suyo: ${input.previewUrl}\n\nEs solo una demostración, sin compromiso. Si les gusta, lo dejo en línea con su dominio. ¿Quieren los detalles?\n\n${sender}`;
  }
  if (lang !== "pt") {
    return input.mode === "final"
      ? `Hi ${input.companyName}! Your website is ready: ${input.previewUrl}\n\n${sender}`
      : `Hi ${input.companyName}! I built a preview of your future website: ${input.previewUrl}\n\nIt's just a demo, no commitment. Want the details?\n\n${sender}`;
  }
  const city = input.city?.trim() ? ` aqui em ${input.city.trim()}` : "";
  if (input.mode === "final") {
    return `Olá, ${input.companyName}! O site de vocês ficou pronto: ${input.previewUrl}\n\n`
      + `Dá uma olhada com calma e me fala o que quer ajustar.\n\n${sender}`;
  }
  return `Olá, ${input.companyName}! Vi que vocês ainda não têm site${city} `
    + `e montei uma prévia de como ficaria o de vocês: ${input.previewUrl}\n\n`
    + `É só uma demonstração, sem compromisso. Se gostar, eu deixo ele no ar `
    + `com o domínio de vocês. Quer que eu te passe os detalhes?\n\n${sender}`;
}

/** Próximo estado ao aprovar/rejeitar; transição inválida retorna null. */
export function nextGenerationStatus(
  current: GenerationStatus,
  action: "aprovar" | "rejeitar" | "regenerar" | "cancelar",
): GenerationStatus | null {
  if (action === "aprovar") {
    return current === "aguardando_aprovacao" ? "aprovado_publicado" : null;
  }
  if (action === "rejeitar") {
    return current === "aguardando_aprovacao" ? "rejeitado" : null;
  }
  if (action === "regenerar") {
    return ["rejeitado", "falhou", "aprovado_publicado"].includes(current)
      ? "na_fila" : null;
  }
  return ["na_fila", "gerando", "rejeitado", "falhou"].includes(current)
    ? "cancelado" : null;
}
