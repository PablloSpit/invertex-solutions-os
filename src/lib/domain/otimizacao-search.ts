/**
 * Otimização Buscar — irmã do NFC Buscar, foco em perfil do Google mal
 * cuidado: fotos desatualizadas/feias/poucas fotos, informações erradas ou
 * incompletas (horário, categoria, descrição) e poucas avaliações.
 * Busca SOMENTE no Google Maps, Brasil inteiro; oferta é otimização do
 * perfil (fotos melhores da fachada/produtos, corrigir informações, SEO
 * local), com a plaquinha NFC como complemento possível na conversa.
 * Reusa a fila da Muse e o lote aguardando aprovação manual.
 */
import type { NfcWebsiteFilter } from "./nfc-search.ts";
import { countryByName, internationalFilters } from "./countries.ts";

export const OTIMIZACAO_REVIEW_PRESETS = [10, 20, 30, 50, 100] as const;

export type OtimizacaoPhotoFilter = "qualquer" | "sem_foto" | "poucas_fotos";

export interface OtimizacaoSearchInput {
  niche: string;
  country: string;
  state?: string;
  city: string;
  neighborhood?: string;
  /** Máximo 30 leads do Google Maps por busca (regra do sistema). */
  quantity: number;
  /** Teto de avaliações; null = sem limite (perfil ruim com muita avaliação também vale). */
  maxReviews: number | null;
  minRating?: number | null;
  maxRating?: number | null;
  website: NfcWebsiteFilter;
  /** Somente com telefone/WhatsApp visível no Maps. */
  onlyWhatsapp: boolean;
  /** Sem foto ou poucas fotos no perfil. */
  photoFilter: OtimizacaoPhotoFilter;
  /** Teto de fotos quando photoFilter = poucas_fotos. */
  maxPhotos: number;
  /** Só perfil incompleto/errado (horário, categoria, descrição faltando). */
  onlyIncompleteProfile: boolean;
  /** Só fotos desatualizadas/feias (avaliação visual da Muse na busca). */
  onlyOutdatedPhotos: boolean;
}

export function validateOtimizacaoSearch(input: OtimizacaoSearchInput): string | null {
  if (!input.niche.trim()) return "Informe o nicho da busca de otimização.";
  if (!input.country.trim()) return "Informe o país da busca de otimização.";
  if (!input.city.trim()) return "Informe a cidade da busca de otimização.";
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 30) {
    return "Quantidade deve ser de 1 a 30 leads do Google Maps por busca.";
  }
  if (input.maxReviews != null &&
      (!Number.isInteger(input.maxReviews) || input.maxReviews < 0 || input.maxReviews > 100000)) {
    return "Máximo de avaliações deve ser um número inteiro ou sem limite.";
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
  if (!["qualquer", "sem_foto", "poucas_fotos"].includes(input.photoFilter)) {
    return "Filtro de fotos inválido.";
  }
  if (input.photoFilter === "poucas_fotos" &&
      (!Number.isInteger(input.maxPhotos) || input.maxPhotos < 1 || input.maxPhotos > 100)) {
    return "Máximo de fotos deve ser de 1 a 100.";
  }
  return null;
}

/** Filtros gravados na tarefa da fila (search_tasks.filters). */
export function buildOtimizacaoTaskFilters(
  input: OtimizacaoSearchInput,
): Record<string, unknown> {
  const photoRule =
    input.photoFilter === "sem_foto"
      ? "sem nenhuma foto no perfil"
      : input.photoFilter === "poucas_fotos"
        ? `com no máximo ${input.maxPhotos} fotos no perfil`
        : "fotos fracas/desatualizadas contam a favor";
  return {
    otimizacao_google: true,
    objetivo:
      "Vender otimização do perfil do Google (fotos da fachada/produtos, corrigir informações, SEO local) para comércio com perfil mal cuidado; plaquinha NFC pode ser complemento.",
    fonte_unica: "google_maps",
    bairro: input.neighborhood?.trim() || null,
    max_avaliacoes: input.maxReviews,
    min_avaliacoes: 0,
    nota_minima: input.minRating ?? null,
    nota_maxima: input.maxRating ?? null,
    site: input.website,
    somente_com_whatsapp: input.onlyWhatsapp,
    telefone_obrigatorio: input.onlyWhatsapp,
    fotos: input.photoFilter,
    max_fotos: input.photoFilter === "poucas_fotos" ? input.maxPhotos : null,
    somente_perfil_incompleto: input.onlyIncompleteProfile,
    somente_fotos_desatualizadas: input.onlyOutdatedPhotos,
    contato_obrigatorio: true,
    registrar_avaliacoes_e_nota: true,
    registrar_perfil: true,
    marcar_origem_otimizacao: true,
    atividade_max_dias: 7,
    anti_repeticao: true,
    excluir_ja_existentes: true,
    consultar_chaves_antes_de_devolver: true,
    aprovacao_manual: true,
    alcance: input.country.trim() === "Brasil"
      ? "Brasil inteiro (venda também viajando, sem restrição de cidade)"
      : `${input.country.trim()}${input.state?.trim() ? `, ${input.state.trim()}` : ""} (internacional)`,
    ...(countryByName(input.country)
      ? internationalFilters(countryByName(input.country)!, input.state) : {}),
    regra:
      `Google Maps: ${input.niche.trim()} em ${input.city.trim()}` +
      `${input.neighborhood?.trim() ? `, bairro ${input.neighborhood.trim()}` : ""}, ` +
      `perfil mal cuidado (${photoRule}` +
      `${input.onlyIncompleteProfile ? ", informações incompletas/erradas" : ""}` +
      `${input.onlyOutdatedPhotos ? ", fotos desatualizadas/feias" : ""})` +
      `${input.maxReviews != null ? `, com no máximo ${input.maxReviews} avaliações` : ""}` +
      `${input.onlyWhatsapp ? ", somente com telefone/WhatsApp visível" : ""}. ` +
      "Registrar em otherLinks: avaliacoes, nota, fotos (quantidade), perfil_incompleto (bool), " +
      "fotos_desatualizadas (bool) e problemas (lista curta do que está errado) e marcar origem Otimização.",
  };
}

/** O lead veio da estratégia Otimização? */
export function isOtimizacaoLead(lead: {
  otherLinks?: Record<string, unknown> | null;
  notes?: string | null;
}): boolean {
  if (lead.otherLinks?.origem_otimizacao === true ||
      lead.otherLinks?.otimizacao_google === true) return true;
  return Boolean(lead.notes && /origem:\s*Otimiza/i.test(lead.notes));
}

/** Dados do perfil registrados pela Muse na devolução, quando houver. */
export function otimizacaoProfileInfo(lead: {
  otherLinks?: Record<string, unknown> | null;
}): {
  photos: number | null;
  incomplete: boolean | null;
  outdatedPhotos: boolean | null;
  problems: string[];
} {
  const links = lead.otherLinks ?? {};
  const photos = links.fotos ?? links.photos;
  const problems = links.problemas ?? links.problems;
  return {
    photos: typeof photos === "number" ? photos : null,
    incomplete: typeof links.perfil_incompleto === "boolean" ? links.perfil_incompleto : null,
    outdatedPhotos:
      typeof links.fotos_desatualizadas === "boolean" ? links.fotos_desatualizadas : null,
    problems: Array.isArray(problems)
      ? problems.filter((p): p is string => typeof p === "string" && p.trim() !== "")
      : [],
  };
}
