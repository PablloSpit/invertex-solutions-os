/**
 * Low Ticket Espião — regras do agente espião (SKILL.md) dentro do sistema.
 * Biblioteca de Anúncios da Meta: produto digital low ticket com anúncio
 * ativo há 15+ dias é oferta validada. Nunca inventar número: o que não
 * foi visto fica vazio (null), preço só o conferido na página/checkout.
 */

export type PriceBand = "ate_97" | "97_197" | "197_497" | "acima_497" | "todas";

export const PRICE_BANDS: { id: PriceBand; label: string; min: number | null; max: number | null }[] = [
  { id: "ate_97", label: "Low ticket — até R$ 97", min: null, max: 97 },
  { id: "97_197", label: "R$ 97 a R$ 197", min: 97, max: 197 },
  { id: "197_497", label: "R$ 197 a R$ 497", min: 197, max: 497 },
  { id: "acima_497", label: "Acima de R$ 497", min: 497, max: null },
  { id: "todas", label: "Todas as faixas", min: null, max: null },
];

export function priceBandRange(band: PriceBand) {
  return PRICE_BANDS.find((b) => b.id === band) ?? PRICE_BANDS[0];
}

/** Preço dentro da faixa (sem preço conferido não entra em faixa fechada). */
export function priceInBand(price: number | null, band: PriceBand): boolean {
  if (band === "todas") return true;
  if (price === null) return false;
  const { min, max } = priceBandRange(band);
  if (min !== null && price < min) return false;
  if (max !== null && price > max) return false;
  return true;
}

export const LOW_TICKET_COUNTRIES: { code: string; label: string }[] = [
  { code: "BR", label: "Brasil" }, { code: "PT", label: "Portugal" },
  { code: "US", label: "Estados Unidos" }, { code: "MX", label: "México" },
  { code: "ES", label: "Espanha" }, { code: "AR", label: "Argentina" },
  { code: "CO", label: "Colômbia" }, { code: "CL", label: "Chile" },
  { code: "PE", label: "Peru" }, { code: "AO", label: "Angola" },
  { code: "MZ", label: "Moçambique" }, { code: "GB", label: "Reino Unido" },
  { code: "CA", label: "Canadá" }, { code: "AU", label: "Austrália" },
];

export interface LowTicketSearchInput {
  niche: string; // opcional; vazio = todos os nichos
  quantity: number; // padrão 15
  country: string; // BR padrão; outros países liberados
  minDaysActive: number; // padrão 15
  priceBand: PriceBand; // padrão ate_97 (low ticket sempre abaixo de R$ 97)
}

export const LOW_TICKET_DEFAULT_QUANTITY = 15;
export const LOW_TICKET_MIN_DAYS = 15;
export const LOW_TICKET_MAX_PRICE = 97;
export const ESCALANDO_MIN_ADS = 5;
export const STALE_DAYS = 30;

export function validateLowTicketSearch(input: LowTicketSearchInput): string | null {
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 30) {
    return "Quantidade entre 1 e 30 ofertas por busca (padrão 15).";
  }
  if (!Number.isInteger(input.minDaysActive) || input.minDaysActive < LOW_TICKET_MIN_DAYS) {
    return "Anúncio precisa estar ativo há pelo menos 15 dias para validar a oferta.";
  }
  if (!/^[A-Za-z]{2}$/.test(input.country.trim())) return "Informe o país da Biblioteca (ex.: BR, PT, US).";
  if (!PRICE_BANDS.some((b) => b.id === input.priceBand)) return "Faixa de preço inválida.";
  return null;
}

/** Filtros gravados na tarefa da fila para a Muse executar a espionagem. */
export function buildLowTicketTaskFilters(input: LowTicketSearchInput): Record<string, unknown> {
  const niche = input.niche.trim();
  return {
    low_ticket_espiao: true,
    fonte: "biblioteca_anuncios_meta",
    url_biblioteca:
      "https://www.facebook.com/ads/library/?active_status=active&ad_type=all" +
      `&country=${encodeURIComponent(input.country.trim().toUpperCase())}` +
      "&media_type=all&search_type=keyword_unordered&q=PALAVRA",
    nicho: niche || null,
    pais: input.country.trim().toUpperCase(),
    quantidade: input.quantity,
    anuncio_ativo_min_dias: input.minDaysActive,
    produto_digital_low_ticket: input.priceBand === "ate_97",
    faixa_preco: input.priceBand,
    preco_minimo: priceBandRange(input.priceBand).min,
    preco_maximo: priceBandRange(input.priceBand).max,
    preco_conferido_na_pagina: true,
    nota_regua_skill: true,
    selo_escalando_min_anuncios: ESCALANDO_MIN_ADS,
    buscas_sugeridas: [
      '"acesso imediato" guia', '"por apenas" protocolo', "desafio 21 dias",
      "apostila pdf", "kit imprimível", "vercel.app", "lovable R$ saiba mais",
    ],
    combinacoes: {
      onde_mora: ["vercel", "netlify", "lovable", "inlead", ".site", ".online", "pages.dev"],
      jeito_de_vender: ["por apenas", "R$ 19", "R$ 27", "acesso imediato", "acesso vitalício", "receba no e-mail"],
      tipo_produto: ["guia", "protocolo", "desafio", "apostila", "kit", "planner", "método", "receitas", "moldes", "atividades"],
      chamada_botao: ["saiba mais", "baixar agora", "quero o meu"],
    },
    entra: "produto digital (e-book, guia, PDF, app, planner, pack, apostila, desafio, curso curto, imprimível) ativo há 15+ dias",
    sai: "achadinho, cupom, promoção de loja, serviço, clínica, consultoria, evento, produto físico, mentoria, anúncio com menos de 15 dias e preço fora da faixa escolhida",
    nunca_inventar_numero: true,
    anti_duplicacao: "mesmo link de página ou mesmo anunciante+nome parecido atualiza, não duplica",
    devolver_em: "POST /api/agent/tasks/:id/offers",
    campos_oferta: [
      "name", "niche", "subniche", "audience", "productFormat", "funnelFormat",
      "price", "promise", "daysActive", "activeAds", "sameCreativeCount",
      "sameOfferAdvertisers", "advertiser", "pageUrl", "libraryUrl",
      "screenshotUrl", "fullScreenshotUrl", "ideas",
    ],
  };
}

export interface OfferScoreInput {
  daysActive: number | null;
  activeAds: number | null;
  sameCreativeCount?: number | null; // "X anúncios usam este criativo"
  sameOfferAdvertisers?: number | null; // anunciantes vendendo a mesma coisa
}

/** Régua do skill, 0–10. Sem dado visto, aquele critério vale 0. */
export function scoreOffer(input: OfferScoreInput): number {
  let score = 0;
  const days = input.daysActive ?? 0;
  if (days >= 60) score += 4;
  else if (days >= 30) score += 3;
  else if (days >= 15) score += 2;
  const ads = input.activeAds ?? 0;
  if (ads >= 10) score += 3;
  else if (ads >= 5) score += 2;
  else if (ads >= 2) score += 1;
  if ((input.sameCreativeCount ?? 0) >= 2) score += 1;
  if ((input.sameOfferAdvertisers ?? 0) >= 2) score += 2;
  return Math.min(10, score);
}

export function isEscalando(activeAds: number | null): boolean {
  return (activeAds ?? 0) >= ESCALANDO_MIN_ADS;
}

function normalize(value: string): string {
  return value
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Chave anti-duplicação: link da página; sem link, anunciante + nome. */
export function offerDedupeKey(input: {
  pageUrl?: string | null; advertiser?: string | null; name?: string | null;
}): string | null {
  const url = (input.pageUrl ?? "").trim().toLowerCase()
    .replace(/^https?:\/\/(www\.)?/, "").replace(/[?#].*$/, "").replace(/\/+$/, "");
  if (url) return `url:${url}`;
  const advertiser = normalize(input.advertiser ?? "");
  const name = normalize(input.name ?? "");
  if (advertiser && name) return `adv:${advertiser}|${name}`;
  return null;
}

/** Oferta sem atualizar há 30+ dias: "conferir se ainda roda". */
export function isStaleOffer(lastSeenAt: string | null, now = new Date()): boolean {
  if (!lastSeenAt) return false;
  const seen = new Date(lastSeenAt).getTime();
  if (Number.isNaN(seen)) return false;
  return now.getTime() - seen > STALE_DAYS * 24 * 60 * 60 * 1000;
}

export interface ProductIdea {
  kind: "trocar_publico" | "trocar_angulo" | "trocar_formato";
  title: string;
  audience: string;
  promise: string;
  suggestedPrice: number;
}

const IDEA_PRICES = [19.9, 27.9, 37, 47];

/**
 * Ideias a partir da oferta (regra do skill: demanda validada, jeito novo).
 * São ideias — separadas dos dados; usam só nome/nicho/público/formato reais
 * da oferta, sem inventar número de mercado.
 */
export function ideasForOffer(offer: {
  name: string; niche?: string | null; audience?: string | null;
  productFormat?: string | null; promise?: string | null; price?: number | null;
}): ProductIdea[] {
  const niche = offer.niche?.trim() || "esse nicho";
  const audience = offer.audience?.trim() || `público de ${niche}`;
  const format = offer.productFormat?.trim() || "guia";
  const base = offer.price && offer.price > 0 ? offer.price : 27.9;
  const price = IDEA_PRICES.reduce((best, p) =>
    Math.abs(p - base) < Math.abs(best - base) ? p : best, IDEA_PRICES[1]);
  return [
    {
      kind: "trocar_publico",
      title: `${offer.name} — versão para outro público de ${niche}`,
      audience: `Outro público dentro de ${niche} (não ${audience})`,
      promise: `Mesma lógica validada de "${offer.name}", adaptada para quem ainda não é atendido.`,
      suggestedPrice: price,
    },
    {
      kind: "trocar_angulo",
      title: `${offer.name} — ângulo de dor específica`,
      audience,
      promise: `Mesmo público, dor mais específica e urgente do que a promessa atual.`,
      suggestedPrice: price,
    },
    {
      kind: "trocar_formato",
      title: `${offer.name} — novo formato`,
      audience,
      promise: `Mesma promessa, entrega mais palpável que ${format} (planner imprimível, app ou desafio de 21 dias).`,
      suggestedPrice: price,
    },
  ];
}

/** Calculadora de viabilidade: quanto pode custar adquirir um cliente. */
export interface ViabilityInput {
  price: number;
  productCost?: number; // custo de entrega por venda
  feesPercent?: number; // taxas do checkout/gateway (%)
  refundPercent?: number; // reembolsos estimados (%)
  targetMarginPercent?: number; // margem desejada sobre o preço (%)
}

export interface ViabilityResult {
  netPerSale: number; // sobra por venda antes do anúncio
  maxCpa: number; // CPA máximo para não perder (margem zero)
  targetCpa: number; // CPA para manter a margem desejada
  breakEvenRoas: number | null; // ROAS mínimo de empate
  viable: boolean;
}

export function viability(input: ViabilityInput): ViabilityResult {
  const price = Math.max(0, input.price || 0);
  const fees = price * ((input.feesPercent ?? 0) / 100);
  const refunds = price * ((input.refundPercent ?? 0) / 100);
  const net = price - (input.productCost ?? 0) - fees - refunds;
  const targetMargin = price * ((input.targetMarginPercent ?? 0) / 100);
  return {
    netPerSale: net,
    maxCpa: net,
    targetCpa: net - targetMargin,
    breakEvenRoas: net > 0 ? price / net : null,
    viable: net > 0,
  };
}

/** Ranking de nichos: quem tem mais ofertas escalando lidera. */
export function rankNiches(offers: {
  niche: string | null; activeAds: number | null; score: number;
}[]): { niche: string; offers: number; escalando: number; avgScore: number }[] {
  const map = new Map<string, { offers: number; escalando: number; scoreSum: number }>();
  for (const offer of offers) {
    const niche = offer.niche?.trim();
    if (!niche) continue;
    const row = map.get(niche) ?? { offers: 0, escalando: 0, scoreSum: 0 };
    row.offers += 1;
    if (isEscalando(offer.activeAds)) row.escalando += 1;
    row.scoreSum += offer.score;
    map.set(niche, row);
  }
  return [...map.entries()]
    .map(([niche, r]) => ({
      niche, offers: r.offers, escalando: r.escalando,
      avgScore: r.offers ? r.scoreSum / r.offers : 0,
    }))
    .sort((a, b) => b.escalando - a.escalando || b.avgScore - a.avgScore || b.offers - a.offers);
}

export const HOOK_TYPES = [
  "dor", "curiosidade", "prova_social", "antes_depois", "lista_numerica",
  "desafio", "autoridade", "urgencia", "preco", "outro",
] as const;
export type HookType = (typeof HOOK_TYPES)[number];

export const HOOK_LABELS: Record<HookType, string> = {
  dor: "Dor", curiosidade: "Curiosidade", prova_social: "Prova social",
  antes_depois: "Antes/depois", lista_numerica: "Lista numérica",
  desafio: "Desafio", autoridade: "Autoridade", urgencia: "Urgência",
  preco: "Preço", outro: "Outro",
};

/** Briefing Markdown para o projeto no Studio ("virar produto"). */
export function productBriefingMarkdown(input: {
  title: string; niche?: string | null; audience?: string | null;
  promise?: string | null; suggestedPrice?: number | null;
  sourceOfferName?: string | null; sourcePromise?: string | null;
  sourcePrice?: number | null; daysActive?: number | null;
  activeAds?: number | null; score?: number | null;
}): string {
  const lines = [
    `# ${input.title}`,
    "",
    "## Produto (a partir de oferta validada no Espião Ticket)",
    input.niche ? `- Nicho: ${input.niche}` : null,
    input.audience ? `- Público: ${input.audience}` : null,
    input.promise ? `- Promessa: ${input.promise}` : null,
    input.suggestedPrice != null
      ? `- Preço sugerido: R$ ${input.suggestedPrice.toFixed(2).replace(".", ",")}` : null,
    "",
    "## Referência validada (dado, não copiar)",
    input.sourceOfferName ? `- Oferta: ${input.sourceOfferName}` : null,
    input.sourcePromise ? `- Promessa dela: ${input.sourcePromise}` : null,
    input.sourcePrice != null
      ? `- Preço dela: R$ ${input.sourcePrice.toFixed(2).replace(".", ",")}` : null,
    input.daysActive != null ? `- Anúncio ativo há ${input.daysActive} dias` : null,
    input.activeAds != null ? `- Anúncios ativos: ${input.activeAds}` : null,
    input.score != null ? `- Nota do espião: ${input.score}/10` : null,
    "",
    "## Próximos passos",
    "- Definir formato e entrega do produto",
    "- Criar página de vendas e checkout",
    "- Produzir criativos (ver swipe file de ganchos)",
    "- Testar com orçamento pequeno e medir CPA contra o CPA máximo",
  ].filter((line): line is string => line !== null);
  return lines.join("\n");
}

/** Checklist de lançamento por ideia/produto. */
export const LAUNCH_CHECKLIST = [
  { key: "produto", label: "Produto pronto (entrega testada)" },
  { key: "pagina", label: "Página de vendas" },
  { key: "checkout", label: "Checkout configurado e testado" },
  { key: "criativo", label: "Criativos prontos" },
  { key: "pixel", label: "Pixel / eventos instalados" },
  { key: "dominio", label: "Domínio conectado" },
  { key: "email", label: "E-mail de entrega / acesso" },
  { key: "suporte", label: "Suporte e garantia definidos" },
  { key: "campanha", label: "Campanha de teste no ar" },
] as const;

export function checklistProgress(doneKeys: string[]): { done: number; total: number; percent: number } {
  const valid = new Set(LAUNCH_CHECKLIST.map((i) => i.key as string));
  const done = [...new Set(doneKeys)].filter((k) => valid.has(k)).length;
  const total = LAUNCH_CHECKLIST.length;
  return { done, total, percent: total ? Math.round((done / total) * 100) : 0 };
}
