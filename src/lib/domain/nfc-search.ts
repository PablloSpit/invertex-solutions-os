/**
 * NFC Buscar — estratégia de venda de plaquinhas NFC de avaliação do Google.
 * Busca SOMENTE no Google Maps, mirando comércios com POUCAS avaliações:
 * quem tem pouca avaliação sente a dor e converte mais fácil na plaquinha
 * (cliente encosta o celular e cai direto na avaliação do Google).
 * Reusa a fila da Muse (search_tasks fonte google_maps) e o lote aguardando
 * aprovação manual; nada é enviado automaticamente.
 */

/** Faixas prontas de "poucas avaliações" + personalizado. */
export const NFC_REVIEW_PRESETS = [10, 20, 30, 50] as const;

export type NfcWebsiteFilter = "qualquer" | "sem_site" | "com_site";

export interface NfcSearchInput {
  niche: string;
  country: string;
  state?: string;
  city: string;
  neighborhood?: string;
  /** Máximo 30 leads do Google Maps por busca (regra do sistema). */
  quantity: number;
  /** Teto de avaliações no Google (poucas avaliações = alvo). */
  maxReviews: number;
  minRating?: number | null;
  maxRating?: number | null;
  website: NfcWebsiteFilter;
  /** Só quem tem telefone/WhatsApp visível no Maps (fechar pelo WhatsApp). */
  onlyWhatsapp: boolean;
}

export function validateNfcSearch(input: NfcSearchInput): string | null {
  if (!input.niche.trim()) return "Informe o nicho da busca NFC.";
  if (!input.country.trim()) return "Informe o país da busca NFC.";
  if (!input.city.trim()) return "Informe a cidade da busca NFC.";
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 30) {
    return "Quantidade deve ser de 1 a 30 leads do Google Maps por busca.";
  }
  if (!Number.isInteger(input.maxReviews) || input.maxReviews < 0 || input.maxReviews > 100000) {
    return "Máximo de avaliações deve ser um número inteiro (ex.: até 20 avaliações).";
  }
  const rating = (value: number | null | undefined) =>
    value == null || (Number.isFinite(value) && value >= 0 && value <= 5);
  if (!rating(input.minRating) || !rating(input.maxRating)) {
    return "Nota do Google deve ficar entre 0 e 5.";
  }
  if (input.minRating != null && input.maxRating != null && input.minRating > input.maxRating) {
    return "Nota mínima não pode ser maior que a nota máxima.";
  }
  if (!["qualquer", "sem_site", "com_site"].includes(input.website)) {
    return "Filtro de site inválido.";
  }
  return null;
}

/**
 * Filtros gravados na tarefa da fila (search_tasks.filters). A Muse lê isto
 * e só devolve comércio do Maps dentro da faixa — com telefone/WhatsApp
 * visível quando pedido, para fechar pelo WhatsApp e só entregar a plaquinha.
 */
export function buildNfcTaskFilters(input: NfcSearchInput): Record<string, unknown> {
  return {
    nfc_placa: true,
    objetivo: "Vender plaquinha NFC de avaliação do Google para comércio com poucas avaliações.",
    fonte_unica: "google_maps",
    bairro: input.neighborhood?.trim() || null,
    max_avaliacoes: input.maxReviews,
    min_avaliacoes: 0,
    nota_minima: input.minRating ?? null,
    nota_maxima: input.maxRating ?? null,
    site: input.website,
    somente_com_whatsapp: input.onlyWhatsapp,
    telefone_obrigatorio: input.onlyWhatsapp,
    contato_obrigatorio: true,
    registrar_avaliacoes_e_nota: true,
    marcar_origem_nfc: true,
    atividade_max_dias: 7,
    anti_repeticao: true,
    excluir_ja_existentes: true,
    consultar_chaves_antes_de_devolver: true,
    aprovacao_manual: true,
    alcance: "Brasil inteiro (venda também viajando, sem restrição de cidade)",
    regra:
      `Google Maps: ${input.niche.trim()} em ${input.city.trim()}` +
      `${input.neighborhood?.trim() ? `, bairro ${input.neighborhood.trim()}` : ""}, ` +
      `com no máximo ${input.maxReviews} avaliações no Google` +
      `${input.onlyWhatsapp ? ", somente com telefone/WhatsApp visível" : ""}. ` +
      "Registrar quantidade de avaliações e nota em otherLinks (avaliacoes, nota) e marcar origem NFC.",
  };
}

/** O lead veio da estratégia NFC? (marcador em other_links/notes). */
export function isNfcLead(lead: {
  otherLinks?: Record<string, unknown> | null;
  notes?: string | null;
}): boolean {
  if (lead.otherLinks?.origem_nfc === true || lead.otherLinks?.nfc_placa === true) return true;
  return Boolean(lead.notes && /origem:\s*NFC|plaquinha NFC/i.test(lead.notes));
}

/** Avaliações/nota registradas pela Muse na devolução, quando houver. */
export function nfcReviewInfo(lead: {
  otherLinks?: Record<string, unknown> | null;
}): { reviews: number | null; rating: number | null } {
  const reviews = lead.otherLinks?.avaliacoes;
  const rating = lead.otherLinks?.nota;
  return {
    reviews: typeof reviews === "number" ? reviews : null,
    rating: typeof rating === "number" ? rating : null,
  };
}

/**
 * Mensagem de abordagem da plaquinha NFC. Assinatura somente com o nome de
 * quem chama — nenhum nome de empresa. Envio sempre manual.
 */
export function buildNfcMessage(input: {
  companyName: string;
  city?: string | null;
  reviews?: number | null;
  senderName: string;
}): string {
  const reviewsPart =
    input.reviews != null
      ? `Vi que vocês têm ${input.reviews} ${input.reviews === 1 ? "avaliação" : "avaliações"} no Google — ` +
        "quem procura na região acaba escolhendo quem aparece com mais avaliações."
      : "Vi que vocês têm poucas avaliações no Google — quem procura na região acaba escolhendo quem aparece com mais avaliações.";
  const cityPart = input.city?.trim() ? ` aqui em ${input.city.trim()}` : "";
  return [
    `Olá, ${input.companyName}! ${reviewsPart}`,
    `Eu trabalho com uma plaquinha NFC${cityPart}: o cliente encosta o celular nela e cai direto na página de avaliação de vocês no Google, sem precisar procurar nada. É o jeito mais rápido de aumentar as avaliações e aparecer na frente dos concorrentes.`,
    "Posso te mostrar como funciona e o valor? Entrego pessoalmente e deixo funcionando.",
    input.senderName,
  ].join("\n\n");
}

/** Link wa.me a partir do telefone do lead (só dígitos, com DDI 55 se faltar). */
export function whatsappLink(phone?: string | null): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  if (digits.length < 12 || digits.length > 13) return null;
  return `https://wa.me/${digits}`;
}

/** Filtro de estrelas: clicar em N = nota máxima N; clicar de novo limpa. */
export function starFilterValue(current: number | null | undefined, clicked: number): number | null {
  if (!Number.isInteger(clicked) || clicked < 1 || clicked > 5) return current ?? null;
  return current === clicked ? null : clicked;
}
