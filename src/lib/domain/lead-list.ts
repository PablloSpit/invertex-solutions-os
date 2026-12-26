import {
  BRAZIL_PLACES, locateCity, normalizeUf, type BrazilPlace,
} from "./brazil-map.ts";
import { buildLeadProfile } from "./lead-profile.ts";
import { SEARCH_SOURCES, VALE_DO_PARAIBA_CITIES } from "./search.ts";
import type { Lead, SearchSource } from "./types.ts";
import { countryByCode, internationalFilters, isBrazil } from "./countries.ts";

/**
 * Criar lista (estilo Atlas, decisão de Pabllo em 22/12/2026): nicho +
 * cidade do Brasil inteiro, filtros de qualidade, nota mínima 20 e lista
 * ordenada pela nota da ficha (0–100, só dado real). Criar dispara a busca
 * existente: o lote volta aguardando aprovação manual, nunca aprovado nem
 * enviado automaticamente. Cidade fora do autocomplete continua aceita
 * (texto livre + UF); o mapa só marca ponto de cidade conhecida, sem
 * inventar coordenada.
 */

export const LEAD_LIST_MIN_SCORE = 20;

export const LEAD_LIST_QUALITY_FILTERS = [
  {
    key: "sem_site",
    label: "Sem site",
    detail: "Prioridade para quem não tem site registrado.",
  },
  {
    key: "poucas_avaliacoes",
    label: "Poucas avaliações",
    detail: "Perfil no Google com até 50 avaliações registradas.",
  },
  {
    key: "perfil_precario",
    label: "Perfil precário",
    detail: "Incompleto, sem foto, foto desatualizada ou sem link na bio.",
  },
  {
    key: "ativo_7_dias",
    label: "Ativo nos últimos 7 dias",
    detail: "Atividade recente comprovada (Facebook: 48h, post do dono).",
  },
  {
    key: "contato_direto",
    label: "Contato direto",
    detail: "Telefone/WhatsApp, e-mail ou direct/perfil da rede.",
  },
] as const;

export type LeadListQualityKey =
  (typeof LEAD_LIST_QUALITY_FILTERS)[number]["key"];

export interface LeadListInput {
  /** Nome da lista; vazio gera "nicho · cidade/UF". */
  name?: string;
  niche: string;
  city: string;
  state: string;
  sources: SearchSource[];
  quantityPerSource: number;
  quality: LeadListQualityKey[];
  /** País da prospecção (ISO); ausente/BR = Brasil, regras atuais. */
  countryCode?: string;
  /** Região/estado do país (texto livre fora dos principais). */
  region?: string;
}

/** Cidades conhecidas além da tabela do mapa (só nome/UF, sem coordenada). */
const EXTRA_BRAZIL_CITIES: { city: string; uf: string }[] = [
  { city: "Guarulhos", uf: "SP" }, { city: "Osasco", uf: "SP" },
  { city: "Santo André", uf: "SP" }, { city: "São Bernardo do Campo", uf: "SP" },
  { city: "São José do Rio Preto", uf: "SP" }, { city: "Mauá", uf: "SP" },
  { city: "Diadema", uf: "SP" }, { city: "Jundiaí", uf: "SP" },
  { city: "Piracicaba", uf: "SP" }, { city: "Bauru", uf: "SP" },
  { city: "Itaquaquecetuba", uf: "SP" }, { city: "São Vicente", uf: "SP" },
  { city: "Franca", uf: "SP" }, { city: "Praia Grande", uf: "SP" },
  { city: "Guarujá", uf: "SP" }, { city: "Mogi das Cruzes", uf: "SP" },
  { city: "Betim", uf: "MG" }, { city: "Montes Claros", uf: "MG" },
  { city: "Ribeirão das Neves", uf: "MG" }, { city: "Uberaba", uf: "MG" },
  { city: "Governador Valadares", uf: "MG" }, { city: "Ipatinga", uf: "MG" },
  { city: "São Gonçalo", uf: "RJ" }, { city: "Belford Roxo", uf: "RJ" },
  { city: "Campos dos Goytacazes", uf: "RJ" }, { city: "São João de Meriti", uf: "RJ" },
  { city: "Petrópolis", uf: "RJ" }, { city: "Volta Redonda", uf: "RJ" },
  { city: "Ponta Grossa", uf: "PR" }, { city: "Cascavel", uf: "PR" },
  { city: "São José dos Pinhais", uf: "PR" }, { city: "Foz do Iguaçu", uf: "PR" },
  { city: "Colombo", uf: "PR" },
  { city: "Itajaí", uf: "SC" }, { city: "Chapecó", uf: "SC" },
  { city: "São José", uf: "SC" }, { city: "Criciúma", uf: "SC" },
  { city: "Canoas", uf: "RS" }, { city: "Gravataí", uf: "RS" },
  { city: "Viamão", uf: "RS" }, { city: "Novo Hamburgo", uf: "RS" },
  { city: "Lauro de Freitas", uf: "BA" }, { city: "Camaçari", uf: "BA" },
  { city: "Juazeiro", uf: "BA" }, { city: "Itabuna", uf: "BA" },
  { city: "Caucaia", uf: "CE" }, { city: "Juazeiro do Norte", uf: "CE" },
  { city: "Maracanaú", uf: "CE" }, { city: "Sobral", uf: "CE" },
  { city: "Olinda", uf: "PE" }, { city: "Paulista", uf: "PE" },
  { city: "Vitória de Santo Antão", uf: "PE" },
  { city: "Ananindeua", uf: "PA" }, { city: "Castanhal", uf: "PA" },
  { city: "Abaetetuba", uf: "PA" },
  { city: "São José de Ribamar", uf: "MA" }, { city: "Timon", uf: "MA" },
  { city: "Caxias", uf: "MA" }, { city: "Codó", uf: "MA" },
  { city: "Parnamirim", uf: "RN" }, { city: "São Gonçalo do Amarante", uf: "RN" },
  { city: "Picos", uf: "PI" }, { city: "Parnaíba", uf: "PI" },
  { city: "Santa Rita", uf: "PB" }, { city: "Patos", uf: "PB" },
  { city: "Bayeux", uf: "PB" },
  { city: "Serra", uf: "ES" }, { city: "Vila Velha", uf: "ES" },
  { city: "Cariacica", uf: "ES" }, { city: "Linhares", uf: "ES" },
  { city: "Águas Lindas de Goiás", uf: "GO" }, { city: "Rio Verde", uf: "GO" },
  { city: "Luziânia", uf: "GO" }, { city: "Valparaíso de Goiás", uf: "GO" },
  { city: "Trindade", uf: "GO" },
  { city: "Várzea Grande", uf: "MT" }, { city: "Cáceres", uf: "MT" },
  { city: "Três Lagoas", uf: "MS" }, { city: "Corumbá", uf: "MS" },
  { city: "Ponta Porã", uf: "MS" },
  { city: "Ariquemes", uf: "RO" }, { city: "Vilhena", uf: "RO" },
  { city: "Cacoal", uf: "RO" },
  { city: "Palmas", uf: "TO" }, { city: "Gurupi", uf: "TO" },
  { city: "Cruzeiro do Sul", uf: "AC" },
  { city: "Parintins", uf: "AM" }, { city: "Itacoatiara", uf: "AM" },
  { city: "Manacapuru", uf: "AM" },
  { city: "Santana", uf: "AP" },
  { city: "Arapiraca", uf: "AL" }, { city: "Rio Largo", uf: "AL" },
  { city: "Nossa Senhora do Socorro", uf: "SE" }, { city: "Lagarto", uf: "SE" },
  { city: "Itabaiana", uf: "SE" },
  ...VALE_DO_PARAIBA_CITIES.map((city) => ({ city, uf: "SP" })),
];

export interface BrazilCityOption { city: string; uf: string }

const normalizeCityText = (value: string): string =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const ALL_CITY_OPTIONS: BrazilCityOption[] = (() => {
  const seen = new Set<string>();
  const out: BrazilCityOption[] = [];
  for (const option of [
    ...BRAZIL_PLACES.map((p) => ({ city: p.city, uf: p.uf })),
    ...EXTRA_BRAZIL_CITIES,
  ]) {
    const key = `${normalizeCityText(option.city)}|${option.uf}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(option);
  }
  return out;
})();

/**
 * Autocomplete de cidade do Brasil inteiro: prefixo primeiro, depois quem
 * contém o termo; sem acento/caixa. Cidade fora da lista continua aceita
 * como texto livre (com UF) — a sugestão nunca limita a busca.
 */
export function searchBrazilCities(
  query: string,
  limit = 8,
): BrazilCityOption[] {
  const term = normalizeCityText(query);
  if (term.length < 2) return [];
  const scored = ALL_CITY_OPTIONS
    .map((option) => {
      const city = normalizeCityText(option.city);
      const score = city === term ? 0
        : city.startsWith(term) ? 1
        : city.split(" ").some((word) => word.startsWith(term)) ? 2
        : city.includes(term) ? 3 : -1;
      return { option, score };
    })
    .filter((x) => x.score >= 0)
    .sort((a, b) => a.score - b.score
      || a.option.city.localeCompare(b.option.city, "pt-BR")
      || a.option.uf.localeCompare(b.option.uf));
  return scored.slice(0, Math.max(1, limit)).map((x) => x.option);
}

/** Ponto do mapa só para cidade conhecida; fora da tabela = null. */
export function leadListMapPlace(
  city: string,
  state: string,
): BrazilPlace | null {
  return locateCity(city, state);
}

export function leadListName(input: LeadListInput): string {
  const custom = input.name?.trim();
  if (custom) return custom;
  const country = countryByCode(input.countryCode);
  if (!isBrazil(country)) {
    return `${input.niche.trim()} · ${input.city.trim()}${input.region?.trim() ? `, ${input.region.trim()}` : ""} · ${country.name}`;
  }
  const uf = normalizeUf(input.state);
  return `${input.niche.trim()} · ${input.city.trim()}${uf ? `/${uf}` : ""}`;
}

export function validateLeadList(input: LeadListInput): string | null {
  if (!input.niche.trim()) return "Informe o nicho da lista.";
  if (!input.city.trim()) return "Informe a cidade da lista.";
  const country = countryByCode(input.countryCode);
  if (isBrazil(country) && !normalizeUf(input.state)) {
    return "Escolha o estado (UF) da cidade — vale qualquer cidade do Brasil.";
  }
  if (!isBrazil(country) && !input.region?.trim()) {
    return `Informe a região/estado em ${country.name} (lista ou texto livre).`;
  }
  const validSources = new Set(SEARCH_SOURCES.map((s) => s.id));
  if (!input.sources.length
    || input.sources.some((s) => !validSources.has(s))) {
    return "Escolha pelo menos uma fonte para a lista.";
  }
  if (!Number.isInteger(input.quantityPerSource)
    || input.quantityPerSource < 1 || input.quantityPerSource > 30) {
    return "Quantidade por fonte deve ser de 1 a 30, sem somar entre fontes.";
  }
  const validQuality = new Set<string>(
    LEAD_LIST_QUALITY_FILTERS.map((f) => f.key));
  if (input.quality.some((key) => !validQuality.has(key))) {
    return "Filtro de qualidade inválido.";
  }
  return null;
}

/**
 * Filtros gravados na tarefa da busca existente: a Muse devolve só lead
 * com nota da ficha >= 20, ordenado da maior nota para a menor, repondo
 * quem cair fora; o lote volta aguardando aprovação manual.
 */
export function buildLeadListFilters(input: LeadListInput) {
  const country = countryByCode(input.countryCode);
  const uf = isBrazil(country)
    ? (normalizeUf(input.state) ?? input.state.trim().toUpperCase())
    : (input.region?.trim() ?? "");
  const quality = Object.fromEntries(
    LEAD_LIST_QUALITY_FILTERS.map((f) => [f.key, input.quality.includes(f.key)]),
  );
  return {
    criar_lista: true,
    lista_nome: leadListName(input),
    abrangencia: isBrazil(country) ? "brasil_inteiro" : "internacional",
    ...internationalFilters(country, isBrazil(country) ? uf : input.region),
    nicho: input.niche.trim(),
    cidade: input.city.trim(),
    uf,
    nota_minima: LEAD_LIST_MIN_SCORE,
    ordenar_por: "nota_desc",
    qualidade: quality,
    regra_nota:
      `Calcular a nota da ficha (0–100, só dado real registrado: sem site, ` +
      `poucas avaliações, perfil precário, atividade recente, contato direto ` +
      `e audiência) e devolver SOMENTE lead com nota >= ${LEAD_LIST_MIN_SCORE}, ` +
      `ordenado da maior nota para a menor. Quem ficar abaixo de ` +
      `${LEAD_LIST_MIN_SCORE} não conta: repor com outro candidato até ` +
      `completar a quantidade ou esgotar a varredura. Nunca inventar dado ` +
      `para subir a nota.`,
    regra_qualidade:
      "Aplicar os filtros de qualidade marcados em `qualidade` como " +
      "prioridade/eliminação conforme cada um: sem_site exclui quem tem " +
      "site; poucas_avaliacoes só perfil com até 50 avaliações registradas; " +
      "perfil_precario só incompleto/sem foto/foto desatualizada/sem link " +
      "na bio; ativo_7_dias mantém a atividade da fonte (≤7 dias, Facebook " +
      "48h post do dono, sem afrouxar); contato_direto exige telefone/" +
      "WhatsApp, e-mail ou direct/perfil registrado.",
    aprovacao_manual: true,
  };
}

export interface RankedLead<T extends Lead = Lead> {
  lead: T;
  score: number;
}

/** Ordena pela nota da ficha (maior primeiro); empate, nome da empresa. */
export function rankLeadsByScore<T extends Lead>(
  leads: T[],
  nowIso: string = new Date().toISOString(),
): RankedLead<T>[] {
  return leads
    .map((lead) => ({ lead, score: buildLeadProfile(lead, nowIso).score }))
    .sort((a, b) => b.score - a.score
      || a.lead.companyName.localeCompare(b.lead.companyName, "pt-BR"));
}

/** Lista final: só nota >= mínimo (20), já ordenada pela nota. */
export function filterRankedByMinScore<T extends Lead>(
  leads: T[],
  minScore: number = LEAD_LIST_MIN_SCORE,
  nowIso: string = new Date().toISOString(),
): { ranked: RankedLead<T>[]; belowMin: RankedLead<T>[] } {
  const all = rankLeadsByScore(leads, nowIso);
  return {
    ranked: all.filter((x) => x.score >= minScore),
    belowMin: all.filter((x) => x.score < minScore),
  };
}

/** Modo foco: próximo índice da fila (um lead por vez); null = acabou. */
export function nextFocusIndex(current: number, total: number): number | null {
  if (total <= 0) return null;
  const next = current + 1;
  return next < total ? next : null;
}

/** Progresso do modo foco (0–100) para a barra da tela limpa. */
export function focusProgress(current: number, total: number): number {
  if (total <= 0) return 100;
  return Math.min(100, Math.round(((current + 1) / total) * 100));
}

const csvCell = (value: string | number | null | undefined): string => {
  const text = value == null ? "" : String(value);
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/**
 * Exporta a lista em CSV (separador ;, abre no Excel/Sheets em pt-BR):
 * empresa, nicho, cidade/UF, fonte, nota da ficha, decisor identificado
 * (só nome real registrado; sem registro vai vazio) e contato. Ordenado
 * da maior nota para a menor; quem chama decide o corte (lista: >= 20).
 */
export function buildLeadListCsv(
  leads: Lead[],
  nowIso: string = new Date().toISOString(),
): string {
  const header = [
    "Empresa", "Nicho", "Cidade", "UF", "Fonte", "Nota",
    "Decisor", "Cargo do decisor", "Telefone", "E-mail",
    "Instagram", "Site", "Status",
  ];
  const rows = rankLeadsByScore(leads, nowIso).map(({ lead, score }) => {
    const profile = buildLeadProfile(lead, nowIso);
    return [
      lead.companyName, lead.niche ?? "", lead.city ?? "", lead.state ?? "",
      lead.source, score,
      profile.decisionMaker?.name ?? "",
      profile.decisionMaker?.role ?? "",
      lead.phone ?? "", lead.email ?? "",
      lead.instagramUrl ?? "", lead.website ?? "", lead.status,
    ].map(csvCell).join(";");
  });
  return `\uFEFF${[header.join(";"), ...rows].join("\r\n")}\r\n`;
}

/** Nome de arquivo seguro para a exportação da lista. */
export function leadListCsvFilename(name: string): string {
  const slug = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `${slug || "lista-de-leads"}.csv`;
}

export interface LeadListHistoryTask {
  batchId: string | null;
  source: string | null;
  niche: string | null;
  city: string | null;
  state: string | null;
  quantity: number | null;
  resultCount: number | null;
  filters: Record<string, unknown>;
}
export interface LeadListHistoryBatch {
  id: string;
  status: string;
  createdAt: string;
}
export interface LeadListHistoryEntry {
  batchId: string;
  name: string;
  niche: string;
  city: string;
  state: string;
  sources: string[];
  /** Leads que voltaram na lista (sem arquivados); sem lead lido, soma do resultado das tarefas. */
  quantity: number;
  /** Nota média da ficha dos leads da lista; null sem lead para calcular. */
  averageScore: number | null;
  status: string;
  createdAt: string;
}

/**
 * Histórico de listas criadas (tarefas com criar_lista): nicho, cidade,
 * quantidade e nota média, da mais recente para a mais antiga. Nota média
 * só de lead real lido; sem lead, null (a tela mostra —, nunca inventa).
 */
export function buildLeadListHistory(
  tasks: LeadListHistoryTask[],
  batches: LeadListHistoryBatch[],
  leads: (Lead & { batchId?: string })[],
  nowIso: string = new Date().toISOString(),
): LeadListHistoryEntry[] {
  const batchById = new Map(batches.map((b) => [b.id, b]));
  const byBatch = new Map<string, LeadListHistoryTask[]>();
  for (const task of tasks) {
    if (!task.batchId || task.filters?.criar_lista !== true) continue;
    const list = byBatch.get(task.batchId) ?? [];
    list.push(task);
    byBatch.set(task.batchId, list);
  }
  const entries: LeadListHistoryEntry[] = [];
  for (const [batchId, batchTasks] of byBatch) {
    const batch = batchById.get(batchId);
    const first = batchTasks[0];
    const batchLeads = leads.filter(
      (lead) => lead.batchId === batchId && lead.status !== "arquivado");
    const quantity = batchLeads.length > 0
      ? batchLeads.length
      : batchTasks.reduce((sum, t) => sum + (t.resultCount ?? 0), 0);
    const averageScore = batchLeads.length > 0
      ? Math.round(batchLeads.reduce(
        (sum, lead) => sum + buildLeadProfile(lead, nowIso).score, 0)
        / batchLeads.length)
      : null;
    entries.push({
      batchId,
      name: typeof first.filters.lista_nome === "string" && first.filters.lista_nome
        ? first.filters.lista_nome
        : `${first.niche ?? "Lista"} · ${first.city ?? ""}`,
      niche: first.niche ?? "",
      city: first.city ?? "",
      state: first.state ?? "",
      sources: [...new Set(batchTasks.map((t) => t.source).filter(Boolean) as string[])],
      quantity,
      averageScore,
      status: batch?.status ?? "em_execucao",
      createdAt: batch?.createdAt ?? "",
    });
  }
  return entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
