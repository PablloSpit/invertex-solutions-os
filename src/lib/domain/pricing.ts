/**
 * Tabela oficial de produtos e preços InVertex (decisão de Pabllo,
 * 26/12/2026) — fonte única que interliga Cakto, sistema, Scripts,
 * calculadora, Financeiro/Dashboard e planilhas.
 *
 * Produtos na Cakto (nome no padrão "INVERTEX SOLUTIONS | <produto>"):
 * site em real, site em dólar (ofertas US$ 197–1.997), Otimização Google
 * (entrada R$ 297 + R$ 117/mês), Fideliza (entrada/instalação com
 * plaquinha NFC R$ 297 + R$ 97/mês) e placa NFC avulsa (R$ 85, duas por
 * R$ 150). Link inteligente e placas em quantidade têm preço variável:
 * fora da tabela fixa, nunca inventado.
 *
 * Os valores são o PADRÃO editável: os sócios podem ajustar em
 * Configurações (settings.pricing) e na calculadora (service_catalog /
 * service_prices, migration 047). Reconhecimento de venda Cakto: ID do
 * produto configurado (variável de ambiente) ou nome do produto.
 */
import { normalizeFullName } from "./cakto.ts";
import { MAKERS_PACKAGES, makersPackageForName } from "./makers.ts";

export type OfficialProductId =
  | "site_brl" | "site_usd" | "otimizacao_google" | "fideliza" | "placa_nfc"
  | "makers_captacao" | "makers_conteudo" | "makers_completo";

export interface OfficialProduct {
  id: OfficialProductId;
  /** Nome exibido no sistema. */
  name: string;
  /** Nome do produto na Cakto. */
  caktoName: string;
  currency: "BRL" | "USD";
  kind: "unico" | "assinatura" | "quantidade";
  /** Entrada/instalação em centavos (assinatura); null = sem entrada. */
  setupCents: number | null;
  /** Mensalidade em centavos (assinatura). */
  monthlyCents: number | null;
  /** Ofertas avulsas em centavos (site/placa), da menor para a maior. */
  offersCents: number[];
  /** Variável de ambiente (Vercel) com o ID do produto na Cakto. */
  envIdKey: string;
}

export const OFFICIAL_PRODUCTS: OfficialProduct[] = [
  {
    id: "site_brl",
    name: "Site profissional",
    caktoName: "INVERTEX SOLUTIONS | Seu Site Profissional em Poucas Horas.",
    currency: "BRL", kind: "unico",
    setupCents: null, monthlyCents: null,
    offersCents: [99700, 59700, 49700, 39700, 29700, 25700, 19700, 11700, 9700],
    envIdKey: "CAKTO_PRODUCT_SITE_BRL_ID",
  },
  {
    id: "site_usd",
    name: "Site profissional (internacional)",
    caktoName: "INVERTEX SOLUTIONS | Seu Site Profissional em Poucas Horas.",
    currency: "USD", kind: "unico",
    setupCents: null, monthlyCents: null,
    offersCents: [19700, 29700, 39700, 49700, 59700, 89700, 99700, 109700, 159700, 199700],
    envIdKey: "CAKTO_PRODUCT_SITE_USD_ID",
  },
  {
    id: "otimizacao_google",
    name: "Otimização Google",
    caktoName: "INVERTEX SOLUTIONS | Otimização Google",
    currency: "BRL", kind: "assinatura",
    setupCents: 29700, monthlyCents: 11700,
    offersCents: [],
    envIdKey: "CAKTO_PRODUCT_OTIMIZACAO_ID",
  },
  {
    id: "fideliza",
    name: "Fideliza (carteira digital)",
    caktoName: "INVERTEX SOLUTIONS | Fideliza",
    currency: "BRL", kind: "assinatura",
    setupCents: 29700, monthlyCents: 9700,
    offersCents: [],
    envIdKey: "CAKTO_PRODUCT_FIDELIZA_ID",
  },
  {
    id: "placa_nfc",
    name: "Placa NFC",
    caktoName: "INVERTEX SOLUTIONS | Placa NFC",
    currency: "BRL", kind: "quantidade",
    setupCents: null, monthlyCents: null,
    offersCents: [8500, 15000],
    envIdKey: "CAKTO_PRODUCT_PLACA_NFC_ID",
  },
  // Social Media / Makers (30/12/2026): assinatura mensal sem entrada.
  ...MAKERS_PACKAGES.map((pkg): OfficialProduct => ({
    id: pkg.serviceId,
    name: pkg.contractName,
    caktoName: pkg.caktoName,
    currency: "BRL", kind: "assinatura",
    setupCents: null, monthlyCents: pkg.monthlyPriceCents,
    offersCents: [],
    envIdKey: pkg.envIdKey,
  })),
];

export const officialProduct = (id: OfficialProductId): OfficialProduct =>
  OFFICIAL_PRODUCTS.find((p) => p.id === id)!;

/** IDs conhecidos (site BRL/USD já criados; demais chegam por variável). */
export const KNOWN_CAKTO_PRODUCT_IDS: Partial<Record<OfficialProductId, string>> = {
  site_brl: "d851d61c-c55f-4d7f-97d7-ab2d05712f14",
  site_usd: "3354c7c5-1c53-493b-86af-f41da6c37c1c",
  // Makers criados na Cakto do Pabllo em 30/12/2026 (makers.ts).
  ...Object.fromEntries(
    MAKERS_PACKAGES.map((pkg) => [pkg.serviceId, pkg.caktoProductId])),
};

/**
 * Qual produto oficial uma venda Cakto é: ID configurado/conhecido
 * primeiro; senão o nome do produto (os dois sites têm o mesmo nome —
 * a moeda do evento desempata). Sem match, null: nada é presumido.
 */
export function officialProductForCakto(input: {
  productExternalId: string | null;
  productName: string | null;
  currency?: string | null;
  /** Valor do evento: desempata Makers sem nível no nome (nome+valor). */
  grossCents?: number | null;
  configured?: Partial<Record<OfficialProductId, string | null | undefined>>;
}): OfficialProduct | null {
  if (input.productExternalId) {
    for (const product of OFFICIAL_PRODUCTS) {
      const configured = input.configured?.[product.id]
        ?? KNOWN_CAKTO_PRODUCT_IDS[product.id];
      if (configured && configured === input.productExternalId) return product;
    }
  }
  const name = normalizeFullName(input.productName);
  if (!name) return null;
  const makers = makersPackageForName(input.productName, input.grossCents);
  if (makers) return officialProduct(makers.serviceId);
  if (/otimiza/.test(name)) return officialProduct("otimizacao_google");
  if (/fideliza|wallet/.test(name)) return officialProduct("fideliza");
  if (/placa|nfc/.test(name)) return officialProduct("placa_nfc");
  if (/site/.test(name)) {
    return officialProduct(
      (input.currency ?? "BRL").toUpperCase() === "USD" ? "site_usd" : "site_brl");
  }
  return null;
}

/** Rótulo curto para Financeiro/Dashboard/planilha. */
export function officialProductLabel(
  product: OfficialProduct | null, fallbackName?: string | null,
): string {
  return product?.name ?? (fallbackName?.trim() || "Produto Cakto");
}

/* ------------------------- padrão editável (Configurações) */

export interface PricingSettings {
  otimizacaoSetupCents: number;
  otimizacaoMonthlyCents: number;
  fidelizaSetupCents: number;
  fidelizaMonthlyCents: number;
  placaNfcCents: number;
  placaNfcPairCents: number;
  makersCaptacaoMonthlyCents: number;
  makersConteudoMonthlyCents: number;
  makersCompletoMonthlyCents: number;
}

export const DEFAULT_PRICING: PricingSettings = {
  otimizacaoSetupCents: 29700,
  otimizacaoMonthlyCents: 11700,
  fidelizaSetupCents: 29700,
  fidelizaMonthlyCents: 9700,
  placaNfcCents: 8500,
  placaNfcPairCents: 15000,
  makersCaptacaoMonthlyCents: 15700,
  makersConteudoMonthlyCents: 25700,
  makersCompletoMonthlyCents: 35700,
};

const centsOr = (v: unknown, fallback: number): number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0
    ? Math.round(v) : fallback;

/** Lê settings.pricing; campo ausente/inválido cai no padrão oficial. */
export function parsePricingSettings(value: unknown): PricingSettings {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return {
    otimizacaoSetupCents: centsOr(raw.otimizacaoSetupCents, DEFAULT_PRICING.otimizacaoSetupCents),
    otimizacaoMonthlyCents: centsOr(raw.otimizacaoMonthlyCents, DEFAULT_PRICING.otimizacaoMonthlyCents),
    fidelizaSetupCents: centsOr(raw.fidelizaSetupCents, DEFAULT_PRICING.fidelizaSetupCents),
    fidelizaMonthlyCents: centsOr(raw.fidelizaMonthlyCents, DEFAULT_PRICING.fidelizaMonthlyCents),
    placaNfcCents: centsOr(raw.placaNfcCents, DEFAULT_PRICING.placaNfcCents),
    placaNfcPairCents: centsOr(raw.placaNfcPairCents, DEFAULT_PRICING.placaNfcPairCents),
    makersCaptacaoMonthlyCents: centsOr(raw.makersCaptacaoMonthlyCents, DEFAULT_PRICING.makersCaptacaoMonthlyCents),
    makersConteudoMonthlyCents: centsOr(raw.makersConteudoMonthlyCents, DEFAULT_PRICING.makersConteudoMonthlyCents),
    makersCompletoMonthlyCents: centsOr(raw.makersCompletoMonthlyCents, DEFAULT_PRICING.makersCompletoMonthlyCents),
  };
}

/** "R$ 297" / "R$ 117,50" a partir de centavos, para script/tela. */
export function formatPriceCents(cents: number, currency = "BRL"): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency", currency,
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  });
}

/** Frase de preço pronta para script, a partir do padrão vigente. */
export function pricingScriptLines(pricing: PricingSettings = DEFAULT_PRICING) {
  return {
    otimizacao: `Otimização Google: entrada de ${formatPriceCents(pricing.otimizacaoSetupCents)} para arrumar o perfil e ${formatPriceCents(pricing.otimizacaoMonthlyCents)}/mês para manter.`,
    fideliza: `Fideliza: instalação com a plaquinha NFC por ${formatPriceCents(pricing.fidelizaSetupCents)} e ${formatPriceCents(pricing.fidelizaMonthlyCents)}/mês.`,
    placaNfc: `Placa NFC avulsa: ${formatPriceCents(pricing.placaNfcCents)} uma, ${formatPriceCents(pricing.placaNfcPairCents)} duas.`,
    makers: `Social Media / Makers: Captação ${formatPriceCents(pricing.makersCaptacaoMonthlyCents)}/mês, Conteúdo ${formatPriceCents(pricing.makersConteudoMonthlyCents)}/mês e Completo ${formatPriceCents(pricing.makersCompletoMonthlyCents)}/mês, mínimo de 3 meses, anúncio à parte, pagamento mensal pela Cakto. Lançamento: primeiros 5 clientes de cada sócio ou até 31/01/2027, preço mantido nas 3 primeiras mensalidades, quantidades fechadas, 2 revisões por peça e extras à parte.`,
  };
}
