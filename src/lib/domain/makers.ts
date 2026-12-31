/**
 * Social Media / Makers — pacotes e valores aprovados por Pabllo em
 * 30/12/2026 (preço de começo, praticamente quase completo):
 * Captação R$ 157/mês, Conteúdo R$ 257/mês, Completo R$ 357/mês.
 * Permanência mínima de 3 meses; anúncio/verba sempre à parte.
 * Fonte única para Hub, catálogo, contrato, Cakto e links de pagamento.
 */

export type MakersPackageId =
  | "makers-captacao" | "makers-conteudo" | "makers-completo";
export type MakersServiceId =
  | "makers_captacao" | "makers_conteudo" | "makers_completo";

export const MAKERS_MIN_MONTHS = 3;

/**
 * Trava de lançamento aprovada por Pabllo em 30/12/2026: primeiros
 * 5 clientes de cada sócio ou contratos fechados até 31/01/2027.
 */
export const MAKERS_LAUNCH = {
  maxClientsPerPartner: 5,
  endsOn: "2027-01-31",
  endsOnLabel: "31/01/2027",
  priceLockedMonths: 3,
  revisionsPerPiece: 2,
  visitHours: 2,
  visitArea: "São José dos Campos/Jacareí",
} as const;

export const MAKERS_LAUNCH_TEXT =
  "Condição de lançamento: primeiros 5 clientes de cada sócio ou contratos "
  + "fechados até 31/01/2027, o que ocorrer primeiro; preço mantido nas "
  + "3 primeiras mensalidades, quantidades mensais fechadas, 2 revisões "
  + "por peça e extras orçados à parte.";

export interface MakersPackageDef {
  id: MakersPackageId;
  /** Código no service_catalog (migration 086). */
  catalogCode: string;
  /** ID do produto oficial/assinatura Cakto. */
  serviceId: MakersServiceId;
  name: string;
  /** Nome como entra no contrato e na Cakto. */
  contractName: string;
  caktoName: string;
  monthlyPriceCents: number;
  /** Ofertas adicionais no mesmo produto Cakto (links próprios). */
  offerPricesCents: number[];
  /** ID real do produto na Cakto do Pabllo (criado em 30/12/2026). */
  caktoProductId: string;
  /**
   * Checkouts reais da Cakto do Pabllo, por valor mensal: preço de
   * lançamento primeiro, depois as ofertas adicionais. URL é
   * https://pay.cakto.com.br/<slug>. Só aparecem para o Pabllo.
   */
  checkoutOffers: { priceCents: number; checkoutSlug: string }[];
  carouselsPerMonth: number;
  videosPerMonth: number;
  storiesPerMonth: number;
  captureIncluded: boolean;
  calendarIncluded: boolean;
  reportIncluded: true;
  /** Resumo editável que nasce no Hub. */
  deliverables: string;
  included: string[];
  excluded: string[];
  /** Variável de ambiente com o ID do produto na Cakto do Pabllo. */
  envIdKey: string;
}

const COMMON_EXCLUDED = [
  "Anúncios pagos e verba de anúncio, cobrados à parte quando o CONTRATANTE quiser anunciar.",
  "Conteúdo além das quantidades mensais, revisões além de 2 por peça, visitas extras e deslocamentos fora da área, orçados à parte.",
  "Garantia de alcance, seguidores ou vendas, que dependem das plataformas e do mercado.",
];

export const MAKERS_PACKAGES: MakersPackageDef[] = [
  {
    id: "makers-captacao",
    catalogCode: "social-media-makers-captacao",
    serviceId: "makers_captacao",
    name: "Makers Captação",
    contractName: "Social Media / Makers — Captação",
    caktoName: "INVERTEX SOLUTIONS | Social Media Makers Captação",
    monthlyPriceCents: 15700,
    offerPricesCents: [69700, 89700, 119700],
    caktoProductId: "e91ec73f-21e9-41df-b0fc-f9e64f9b992a",
    checkoutOffers: [
      { priceCents: 15700, checkoutSlug: "qzq7u5a" },
      { priceCents: 69700, checkoutSlug: "gk7ch59" },
      { priceCents: 89700, checkoutSlug: "u3o3w9b" },
      { priceCents: 119700, checkoutSlug: "ku7s6md" },
    ],
    carouselsPerMonth: 4, videosPerMonth: 0, storiesPerMonth: 8,
    captureIncluded: true, calendarIncluded: true, reportIncluded: true,
    deliverables:
      "Diagnóstico do perfil, bio e destaques orientados, oferta e palavra-chave de captação, "
      + "4 carrosséis/mês, 8 stories/mês, roteiros de conteúdo e abordagem, calendário mensal "
      + "e relatório. Sem edição de vídeo e sem captação presencial. Mínimo de 3 meses; "
      + "anúncio à parte. Pagamento mensal pela Cakto. " + MAKERS_LAUNCH_TEXT,
    included: [
      "Diagnóstico do perfil e orientação de bio e destaques.",
      "Definição da oferta e da palavra-chave de captação, com direcionamento para o WhatsApp.",
      "4 carrosséis por mês, com legendas.",
      "8 stories por mês.",
      "Roteiros de conteúdo e de abordagem para captação.",
      "Calendário mensal de conteúdo e relatório mensal com números reais.",
    ],
    excluded: [
      "Edição de vídeo e captação presencial (foto/vídeo no local).",
      ...COMMON_EXCLUDED,
    ],
    envIdKey: "CAKTO_PRODUCT_MAKERS_CAPTACAO_ID",
  },
  {
    id: "makers-conteudo",
    catalogCode: "social-media-makers-conteudo",
    serviceId: "makers_conteudo",
    name: "Makers Conteúdo",
    contractName: "Social Media / Makers — Conteúdo",
    caktoName: "INVERTEX SOLUTIONS | Social Media Makers Conteúdo",
    monthlyPriceCents: 25700,
    offerPricesCents: [149700, 179700, 209700],
    caktoProductId: "333db317-d9d4-4be6-b243-23c603a65ad5",
    checkoutOffers: [
      { priceCents: 25700, checkoutSlug: "idjewjp" },
      { priceCents: 149700, checkoutSlug: "qdd96ca" },
      { priceCents: 179700, checkoutSlug: "xxiwsm8" },
      { priceCents: 209700, checkoutSlug: "3872k55" },
    ],
    carouselsPerMonth: 8, videosPerMonth: 8, storiesPerMonth: 12,
    captureIncluded: false, calendarIncluded: true, reportIncluded: true,
    deliverables:
      "8 carrosséis/mês (Codex), 8 vídeos/mês editados a partir do material enviado pelo "
      + "cliente (Claude), 12 stories/mês, legendas e hashtags, calendário mensal, publicação "
      + "somente após aprovação da versão exata e relatório mensal. Mínimo de 3 meses; "
      + "anúncio à parte. Pagamento mensal pela Cakto. " + MAKERS_LAUNCH_TEXT,
    included: [
      "8 carrosséis por mês.",
      "8 vídeos por mês editados a partir do material enviado pelo CONTRATANTE.",
      "12 stories por mês.",
      "Legendas e hashtags de cada conteúdo.",
      "Calendário mensal de conteúdo.",
      "Publicação somente após aprovação da versão exata pelo CONTRATANTE.",
      "Relatório mensal com números reais.",
    ],
    excluded: [
      "Captação presencial de foto/vídeo no local e produção do material bruto.",
      ...COMMON_EXCLUDED,
    ],
    envIdKey: "CAKTO_PRODUCT_MAKERS_CONTEUDO_ID",
  },
  {
    id: "makers-completo",
    catalogCode: "social-media-makers-completo",
    serviceId: "makers_completo",
    name: "Makers Completo",
    contractName: "Social Media / Makers — Completo",
    caktoName: "INVERTEX SOLUTIONS | Social Media Makers Completo",
    monthlyPriceCents: 35700,
    offerPricesCents: [249700, 299700, 349700],
    caktoProductId: "5b5335e8-2252-40e6-bc33-b8fe1870322e",
    checkoutOffers: [
      { priceCents: 35700, checkoutSlug: "35oisyj" },
      { priceCents: 249700, checkoutSlug: "58o7zdr" },
      { priceCents: 299700, checkoutSlug: "o5wmiuj" },
      { priceCents: 349700, checkoutSlug: "6zic3ss" },
    ],
    carouselsPerMonth: 8, videosPerMonth: 8, storiesPerMonth: 16,
    captureIncluded: true, calendarIncluded: true, reportIncluded: true,
    deliverables:
      "Tudo do Makers Conteúdo (8 carrosséis/mês, legendas, calendário, publicação aprovada), "
      + "com captação presencial mensal de até 2h em São José dos Campos/Jacareí gerando "
      + "8 Reels/mês e 20 fotos/mês para o banco de conteúdo do cliente, 16 stories/mês, "
      + "reunião mensal e relatório mensal. Mínimo de 3 meses; anúncio à parte. "
      + "Pagamento mensal pela Cakto. " + MAKERS_LAUNCH_TEXT,
    included: [
      "Tudo o que está no pacote Makers Conteúdo: 8 carrosséis por mês, legendas e hashtags, calendário mensal e publicação somente após aprovação da versão exata.",
      "Captação presencial mensal de até 2 horas em São José dos Campos ou Jacareí.",
      "8 Reels por mês a partir da captação presencial.",
      "20 fotos por mês, guardadas no banco de conteúdo do cliente.",
      "16 stories por mês.",
      "Reunião mensal de alinhamento e relatório mensal com números reais.",
    ],
    excluded: [
      "Captação fora de São José dos Campos/Jacareí ou além de 2 horas no mês, orçada à parte.",
      ...COMMON_EXCLUDED,
    ],
    envIdKey: "CAKTO_PRODUCT_MAKERS_COMPLETO_ID",
  },
];

export const makersPackage = (id: MakersPackageId): MakersPackageDef =>
  MAKERS_PACKAGES.find((p) => p.id === id)!;

export const makersByServiceId = (
  serviceId: string | null | undefined,
): MakersPackageDef | null =>
  MAKERS_PACKAGES.find((p) => p.serviceId === serviceId) ?? null;

const plain = (value: string | null | undefined): string =>
  (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** O nome fala do serviço Makers/Social Media? (valor sozinho nunca basta) */
export const isMakersName = (name: string | null | undefined): boolean =>
  /makers|social ?media/.test(plain(name));

/**
 * Pacote pelo nome do serviço/produto. Exige Makers/Social Media no nome
 * e o nível (captação/conteúdo/completo); sem nível, o valor mensal
 * exato aprovado desempata — mas só junto do nome, porque R$ 257 também
 * é oferta do site. Sem match seguro, null.
 */
export function makersPackageForName(
  name: string | null | undefined,
  monthlyCents?: number | null,
): MakersPackageDef | null {
  if (!isMakersName(name)) return null;
  const text = plain(name);
  if (/captac/.test(text)) return makersPackage("makers-captacao");
  if (/completo/.test(text)) return makersPackage("makers-completo");
  if (/conteudo/.test(text)) return makersPackage("makers-conteudo");
  if (monthlyCents != null) {
    return MAKERS_PACKAGES.find((p) =>
      p.monthlyPriceCents === monthlyCents
      || p.offerPricesCents.includes(monthlyCents)) ?? null;
  }
  return null;
}

/** Cláusulas detalhadas do pacote para o contrato (texto pronto). */
export function makersContractRules(pkg: MakersPackageDef, monthlyCents = pkg.monthlyPriceCents): string[] {
  const price = (monthlyCents / 100).toLocaleString("pt-BR", {
    style: "currency", currency: "BRL",
  });
  return [
    `Pacote contratado: ${pkg.contractName}, por ${price} por mês, com permanência mínima de ${MAKERS_MIN_MONTHS} meses contados da primeira mensalidade.`,
    `Quantidades mensais do pacote: ${pkg.carouselsPerMonth} carrosséis, ${pkg.videosPerMonth} vídeos/Reels e ${pkg.storiesPerMonth} stories por mês`
      + (pkg.id === "makers-completo"
        ? ", além da captação presencial mensal de até 2 horas em São José dos Campos/Jacareí, 20 fotos por mês para o banco do cliente e reunião mensal."
        : pkg.id === "makers-captacao"
          ? ", com diagnóstico, bio/destaques, oferta e palavra-chave de captação e roteiros; sem edição de vídeo e sem captação presencial."
          : ", editados a partir do material enviado pelo CONTRATANTE."),
    "As quantidades são mensais, fechadas e não acumulam para o mês seguinte; conteúdo além do pacote é orçado à parte, com aprovação prévia do CONTRATANTE.",
    `Condição de lançamento: este preço vale para os primeiros ${MAKERS_LAUNCH.maxClientsPerPartner} clientes de cada sócio ou para contratos fechados até ${MAKERS_LAUNCH.endsOnLabel}, o que ocorrer primeiro, e fica mantido nas ${MAKERS_LAUNCH.priceLockedMonths} primeiras mensalidades. Depois desse período, qualquer reajuste só vale com aviso prévio por escrito e aceite do CONTRATANTE na renovação.`,
    `Estão inclusas ${MAKERS_LAUNCH.revisionsPerPiece} revisões por peça (carrossel, vídeo/Reel ou story) antes da aprovação final; revisão além disso, peça extra e urgência fora do calendário são orçadas à parte, com aprovação prévia.`,
    ...(pkg.id === "makers-completo" ? [
      `Está inclusa 1 visita mensal de captação de até ${MAKERS_LAUNCH.visitHours} horas em ${MAKERS_LAUNCH.visitArea}; visita extra, tempo além de ${MAKERS_LAUNCH.visitHours} horas ou deslocamento fora dessa área são orçados à parte.`,
    ] : [
      "Este pacote não inclui visita/captação presencial; se o CONTRATANTE quiser, é orçada à parte ou entra com a troca para o pacote Completo.",
    ]),
    "Nada é publicado sem aprovação da versão exata pelo CONTRATANTE. Conteúdo aguardando aprovação por mais de 7 dias pode ser reagendado no calendário, sem gerar crédito de quantidade.",
    "O CONTRATANTE envia o material necessário (fotos, vídeos, logo, informações e acessos de publicação sem senha pessoal) no prazo combinado; atraso no material adia a produção e a publicação pelo mesmo tempo.",
    "O CONTRATANTE declara ter direito de uso e de imagem sobre todo o material que enviar e sobre as pessoas que aparecerem nele, e autoriza a CONTRATADA a usar esse material somente para produzir e publicar o conteúdo deste contrato.",
    ...(pkg.id === "makers-completo" ? [
      "Na captação presencial, o CONTRATANTE garante o local, as pessoas e as autorizações de imagem de quem for filmado/fotografado; reagendamento da visita deve ser avisado com pelo menos 24 horas de antecedência.",
    ] : []),
    "Anúncios pagos, impulsionamento e verba de anúncio não estão inclusos e são cobrados à parte, somente com aprovação prévia do CONTRATANTE.",
    "A mensalidade é paga mensalmente pela Cakto, no ciclo da assinatura. Atraso no pagamento pode pausar produção e publicação, com aviso prévio por escrito, até a regularização.",
    `Cancelamento: depois dos ${MAKERS_MIN_MONTHS} meses mínimos, qualquer parte pode encerrar avisando por escrito antes do próximo vencimento, sem multa; meses já prestados continuam devidos. Encerramento pelo CONTRATANTE antes do fim do período mínimo mantém devidas as mensalidades restantes desse período.`,
    "Não há garantia de alcance, seguidores ou vendas: o relatório mensal mostra os números reais do período para decisão conjunta dos próximos passos.",
  ];
}
