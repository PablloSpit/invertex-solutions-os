/**
 * Links de pagamento Cakto dentro do sistema (pedido de Pabllo,
 * 26/12/2026): fechar com o cliente sem abrir a Cakto — aba Links com
 * filtro por categoria, valor de cada oferta e botão Copiar.
 *
 * O catálogo nasce da tabela oficial (pricing.ts). URL de checkout só
 * entra se for conhecida de verdade ou colada em Configurações
 * (settings.payment_links): nenhuma URL é inventada. Oferta sem link
 * aparece como pendente, com o caminho para colar.
 */
import {
  DEFAULT_PRICING, formatPriceCents, officialProduct,
  type PricingSettings,
} from "./pricing.ts";
import { MAKERS_PACKAGES } from "./makers.ts";

export const PAYMENT_LINK_CATEGORIES = [
  { id: "todos", label: "Todos" },
  { id: "sites-brl", label: "Sites em real" },
  { id: "sites-usd", label: "Sites internacionais" },
  { id: "otimizacao", label: "Otimização Google" },
  { id: "fideliza", label: "Fideliza" },
  { id: "placas", label: "Placas NFC" },
  { id: "makers", label: "Social Media / Makers" },
  { id: "entradas", label: "Entradas" },
  { id: "assinaturas", label: "Assinaturas" },
] as const;

export type PaymentLinkCategory =
  (typeof PAYMENT_LINK_CATEGORIES)[number]["id"];

/**
 * Links reais já conhecidos DA CONTA DO PABLLO; o resto é colado em
 * Configurações. Nunca aparecem para o outro sócio: a aba Links é por
 * pessoa e cada Cakto tem os próprios checkouts.
 */
export const KNOWN_PAYMENT_LINKS: Record<string, string> = {
  "otimizacao-assinatura": "https://pay.cakto.com.br/arhixa5_1556037",
  // Makers (30/12/2026): lançamento + 3 ofertas por pacote, conta do
  // Pabllo. Chaves iguais às do catálogo abaixo.
  ...Object.fromEntries(MAKERS_PACKAGES.flatMap((pkg) =>
    pkg.checkoutOffers.map((offer, i) => [
      i === 0 ? `${pkg.id}-assinatura` : `${pkg.id}-oferta-${offer.priceCents / 100}`,
      `https://pay.cakto.com.br/${offer.checkoutSlug}`,
    ]))),
};
export const KNOWN_PAYMENT_LINKS_OWNER = "pabllo";

export interface PaymentLinkItem {
  key: string;
  /** Produto/oferta como aparece para quem vai mandar ao cliente. */
  label: string;
  detail: string;
  priceCents: number;
  currency: "BRL" | "USD";
  /** "R$ 297" / "R$ 117/mês" / "US$ 597". */
  priceLabel: string;
  categories: Exclude<PaymentLinkCategory, "todos">[];
  /** URL de checkout real; null = ainda não colada em Configurações. */
  url: string | null;
}

/** Checkout válido: https em domínio da Cakto. Nada além disso é aceito. */
export function normalizeCheckoutUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:") return null;
    if (url.hostname !== "cakto.com.br" && !url.hostname.endsWith(".cakto.com.br")) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

/** Lê um mapa de links; só chaves do catálogo e URLs válidas. */
export function parsePaymentLinks(value: unknown): Record<string, string> {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const links: Record<string, string> = {};
  for (const key of PAYMENT_LINK_KEYS) {
    const url = normalizeCheckoutUrl(raw[key]);
    if (url) links[key] = url;
  }
  return links;
}

/**
 * Links são por pessoa (decisão de Pabllo, 26/12/2026): cada sócio tem
 * a própria Cakto, então settings.payment_links guarda
 * { byUser: { [profileId]: { chave: url } } } e cada um só vê os
 * seus. Formato antigo (mapa plano compartilhado) NÃO é exibido para
 * ninguém — a migration 049 move o mapa plano para o dono original;
 * sem ela, nada vaza de um sócio para o outro.
 */
export function parsePaymentLinksForUser(
  value: unknown, userId: string | null | undefined,
): Record<string, string> {
  if (!userId) return {};
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const byUser = (raw.byUser && typeof raw.byUser === "object"
    ? raw.byUser : {}) as Record<string, unknown>;
  return parsePaymentLinks(byUser[userId]);
}

/**
 * Grava os links do usuário preservando os dos outros sócios. Mapa
 * plano legado é preservado em byUser.legacy (nunca exibido) para não
 * apagar nada antes da migration 049 rodar.
 */
export function mergePaymentLinksForUser(
  existing: unknown, userId: string, links: Record<string, string>,
): { byUser: Record<string, Record<string, string>> } {
  const raw = (existing && typeof existing === "object"
    ? existing : {}) as Record<string, unknown>;
  const byUserRaw = (raw.byUser && typeof raw.byUser === "object"
    ? raw.byUser : {}) as Record<string, unknown>;
  const byUser: Record<string, Record<string, string>> = {};
  for (const [owner, map] of Object.entries(byUserRaw)) {
    byUser[owner] = parsePaymentLinks(map);
  }
  const legacy = parsePaymentLinks(raw);
  if (Object.keys(legacy).length > 0 && !byUser.legacy) {
    byUser.legacy = legacy;
  }
  byUser[userId] = parsePaymentLinks(links);
  return { byUser };
}

/**
 * Valida o formulário de Configurações: campo vazio = sem link (ok);
 * campo preenchido precisa ser checkout https da Cakto.
 * Devolve o mapa limpo para gravar e os erros por chave.
 */
export function validatePaymentLinks(
  draft: Record<string, string>,
): { links: Record<string, string>; errors: Record<string, string> } {
  const links: Record<string, string> = {};
  const errors: Record<string, string> = {};
  for (const key of PAYMENT_LINK_KEYS) {
    const value = (draft[key] ?? "").trim();
    if (!value) continue;
    const url = normalizeCheckoutUrl(value);
    if (!url) {
      errors[key] = "Cole o link de checkout da Cakto (https://pay.cakto.com.br/…).";
    } else {
      links[key] = url;
    }
  }
  return { links, errors };
}

function siteItems(
  productId: "site_brl" | "site_usd",
): Omit<PaymentLinkItem, "url">[] {
  const product = officialProduct(productId);
  const prefix = productId === "site_brl" ? "site-brl" : "site-usd";
  return product.offersCents.map((cents) => ({
    key: `${prefix}-${cents / 100}`,
    label: product.name,
    detail: productId === "site_brl"
      ? "Site profissional — oferta em real"
      : "Site profissional — oferta internacional em dólar",
    priceCents: cents,
    currency: product.currency,
    priceLabel: formatPriceCents(cents, product.currency),
    categories: [productId === "site_brl" ? "sites-brl" : "sites-usd"],
  }));
}

function catalog(
  pricing: PricingSettings,
): Omit<PaymentLinkItem, "url">[] {
  return [
    ...siteItems("site_brl"),
    ...siteItems("site_usd"),
    {
      key: "otimizacao-entrada",
      label: "Otimização Google — entrada",
      detail: "Arrumação completa do perfil; cobrado na hora",
      priceCents: pricing.otimizacaoSetupCents, currency: "BRL",
      priceLabel: formatPriceCents(pricing.otimizacaoSetupCents),
      categories: ["otimizacao", "entradas"],
    },
    {
      key: "otimizacao-assinatura",
      label: "Otimização Google — assinatura",
      detail: "Mensalidade no cartão, primeira cobrança após 30 dias",
      priceCents: pricing.otimizacaoMonthlyCents, currency: "BRL",
      priceLabel: `${formatPriceCents(pricing.otimizacaoMonthlyCents)}/mês`,
      categories: ["otimizacao", "assinaturas"],
    },
    {
      key: "fideliza-entrada",
      label: "Fideliza — entrada/instalação",
      detail: "Instalação com plaquinha NFC; cobrado na hora",
      priceCents: pricing.fidelizaSetupCents, currency: "BRL",
      priceLabel: formatPriceCents(pricing.fidelizaSetupCents),
      categories: ["fideliza", "entradas"],
    },
    {
      key: "fideliza-assinatura",
      label: "Fideliza — assinatura",
      detail: "Mensalidade no cartão, primeira cobrança após 30 dias",
      priceCents: pricing.fidelizaMonthlyCents, currency: "BRL",
      priceLabel: `${formatPriceCents(pricing.fidelizaMonthlyCents)}/mês`,
      categories: ["fideliza", "assinaturas"],
    },
    ...MAKERS_PACKAGES.flatMap((pkg) => [
      pkg.monthlyPriceCents, ...pkg.offerPricesCents,
    ].map((priceCents, i) => ({
      key: i === 0 ? `${pkg.id}-assinatura` : `${pkg.id}-oferta-${priceCents / 100}`,
      label: i === 0 ? pkg.contractName : `${pkg.contractName} — oferta ${formatPriceCents(priceCents)}/mês`,
      detail: i === 0
        ? "Assinatura mensal; lançamento até 31/01/2027 ou 5 clientes/sócio, preço mantido por 3 mensalidades, mínimo de 3 meses, anúncio à parte"
        : "Oferta adicional no mesmo produto Cakto, link próprio; mínimo de 3 meses, anúncio à parte",
      priceCents, currency: "BRL" as const,
      priceLabel: `${formatPriceCents(priceCents)}/mês`,
      categories: ["makers", "assinaturas"] as Exclude<PaymentLinkCategory, "todos">[],
    }))),
    {
      key: "placa-nfc-1",
      label: "Placa NFC — 1 unidade",
      detail: "Plaquinha avulsa de avaliação/fidelidade",
      priceCents: pricing.placaNfcCents, currency: "BRL",
      priceLabel: formatPriceCents(pricing.placaNfcCents),
      categories: ["placas"],
    },
    {
      key: "placa-nfc-2",
      label: "Placa NFC — 2 unidades",
      detail: "Duas plaquinhas com preço fechado",
      priceCents: pricing.placaNfcPairCents, currency: "BRL",
      priceLabel: formatPriceCents(pricing.placaNfcPairCents),
      categories: ["placas"],
    },
  ];
}

/** Chaves estáveis do catálogo (settings.payment_links usa estas). */
export const PAYMENT_LINK_KEYS: string[] =
  catalog(DEFAULT_PRICING).map((item) => item.key);

/**
 * Catálogo completo com o link vigente de cada oferta: o colado em
 * Configurações vence; sem ele, vale o link conhecido; sem nenhum,
 * url null (pendente — nunca inventado).
 */
export function buildPaymentLinks(
  pricing: PricingSettings = DEFAULT_PRICING,
  saved: Record<string, string> = {},
  ownerKey: string | null = null,
): PaymentLinkItem[] {
  return catalog(pricing).map((item) => ({
    ...item,
    url: normalizeCheckoutUrl(saved[item.key])
      ?? (ownerKey === KNOWN_PAYMENT_LINKS_OWNER
        ? KNOWN_PAYMENT_LINKS[item.key] ?? null : null),
  }));
}

export function filterPaymentLinks(
  items: PaymentLinkItem[], category: PaymentLinkCategory,
): PaymentLinkItem[] {
  if (category === "todos") return items;
  return items.filter((item) => item.categories.includes(category));
}

/**
 * Grupos da visão "Todos": cada oferta aparece uma vez, no grupo
 * principal (primeira categoria) — Sites em real e Sites
 * internacionais separados, sem duplicar entrada/assinatura.
 */
export function groupPaymentLinks(
  items: PaymentLinkItem[],
): { id: string; label: string; items: PaymentLinkItem[] }[] {
  return PAYMENT_LINK_CATEGORIES
    .filter((cat) => !["todos", "entradas", "assinaturas"].includes(cat.id))
    .map((cat) => ({
      id: cat.id, label: cat.label,
      items: items.filter((item) => item.categories[0] === cat.id),
    }))
    .filter((group) => group.items.length > 0);
}
