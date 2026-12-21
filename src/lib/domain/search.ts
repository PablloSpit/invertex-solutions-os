import { daysBetween, err, ok, type Result, type SearchSource, type TaskStatus } from "./types.ts";

export const SEARCH_SOURCES: { id: SearchSource; label: string; rule: string }[] = [
  { id: "google_maps", label: "Google Maps", rule: "Comércios locais com contato confirmado; sem exigência de data de atividade." },
  { id: "instagram", label: "Instagram", rule: "Perfil ativo ≤7 dias, prioridade sem link na bio e com contato." },
  { id: "threads", label: "Threads", rule: "Posts por nicho/cidade; contato pelo Instagram do mesmo usuário." },
  { id: "facebook", label: "Facebook", rule: "Páginas/grupos públicos; post do dono nas últimas 48h; nunca entrar no grupo nem postar oferta." },
  { id: "google", label: "Google", rule: "Busca web por nicho/região com filtros de atividade, contato e duplicidade." },
];

export interface SearchRequest {
  sources: SearchSource[];
  niche: string;
  country: string;
  state?: string;
  city: string;
  quantityPerSource: number;
  scheduledFor?: string;
}

export function validateSearchRequest(req: SearchRequest): Result<SearchRequest> {
  if (req.sources.length === 0) return err("Escolha pelo menos uma fonte.");
  if (!req.niche.trim()) return err("Informe o nicho da busca.");
  if (!req.city.trim()) return err("Informe a cidade/região da busca.");
  if (!Number.isInteger(req.quantityPerSource) || req.quantityPerSource < 1 || req.quantityPerSource > 30) {
    return err("Quantidade por fonte deve ser de 1 a 30, sem somar entre fontes.");
  }
  return ok({ ...req, sources: [...new Set(req.sources)] });
}

/** Facebook: somente postagem do próprio dono nas últimas 48 horas. */
export function facebookPostEligible(postedAtIso: string, nowIso: string, isOwnerPost: boolean): boolean {
  return isOwnerPost && daysBetween(postedAtIso, nowIso) <= 2 && daysBetween(postedAtIso, nowIso) >= 0;
}

export interface MuseTask {
  id: string;
  type: "search" | "sheet_check" | "sheet_sync";
  source?: SearchSource;
  status: TaskStatus;
  idempotencyKey: string;
  claimedBy?: string;
  claimedAt?: string;
  resultCount?: number;
  errorMessage?: string;
  createdAt: string;
}

export function createSearchTasks(req: SearchRequest, batchId: string, nowIso: string): Result<MuseTask[]> {
  const valid = validateSearchRequest(req);
  if (!valid.ok) return valid;
  return ok(
    valid.value.sources.map((source) => ({
      id: `${batchId}-${source}`,
      type: "search" as const,
      source,
      status: "queued" as const,
      idempotencyKey: `search:${batchId}:${source}`,
      createdAt: nowIso,
    })),
  );
}

/** Trava da ponte Muse: tarefa é assumida uma única vez. */
export function claimTask(task: MuseTask, worker: string, nowIso: string): Result<MuseTask> {
  if (task.status !== "queued") return err(`Tarefa em estado "${task.status}" não pode ser assumida de novo.`);
  return ok({ ...task, status: "claimed", claimedBy: worker, claimedAt: nowIso });
}

export function finishTask(task: MuseTask, resultCount: number): Result<MuseTask> {
  if (task.status !== "claimed" && task.status !== "running") {
    return err("Somente tarefa assumida/em execução pode ser concluída.");
  }
  return ok({ ...task, status: resultCount > 0 ? "done" : "partial", resultCount });
}

export function cancelTask(task: MuseTask): Result<MuseTask> {
  if (task.status !== "queued") return err("Somente tarefa ainda na fila pode ser cancelada.");
  return ok({ ...task, status: "cancelled" });
}

/** Regras próprias de cada fonte, resumidas para a aba da fonte no Buscar. */
export const SEARCH_SOURCE_DETAILS: Record<SearchSource, string[]> = {
  google_maps: [
    "Comércios locais da cidade/estado informados, com telefone ou contato confirmado.",
    "Sem exigência de data de atividade no Maps: entra com contato confirmado, mesmo sem data confirmável.",
    "Prioridade para quem não tem site ou tem presença fraca no Maps.",
    "Oferta de otimização do Google Maps e placas NFC somente em São José dos Campos e Jacareí; nas demais cidades, foco em sites.",
  ],
  instagram: [
    "Perfil comercial ativo nos últimos 7 dias (post/reel mais recente); inativo ou sem data é descartado.",
    "Busca por sinônimos do nicho em todas as cidades da região, não só na cidade prioritária; direct/perfil conta como contato.",
    "Excluído quem tem site, link de agendamento ou wa.me na bio. Nada de disparo em massa: contato manual, pelo canal de origem, em horário comercial.",
  ],
  threads: [
    "Posts por sinônimos do nicho em todas as cidades da região, de perfil ativo nos últimos 7 dias (post mais recente).",
    "Contato pelo direct/perfil do Threads ou Instagram do mesmo usuário (telefone/e-mail também valem); sem contato, não entra.",
    "Excluído quem tem site, link de agendamento ou wa.me na bio.",
  ],
  facebook: [
    "Somente páginas e grupos públicos; grupo privado só se já for membro — nunca entrar em grupo nem postar oferta nele.",
    "Somente postagem do próprio dono falando da loja/produto/serviço nas últimas 48 horas, buscando sinônimos do nicho em todas as cidades da região.",
    "Direct/perfil da página conta como contato; excluído quem tem site, link de agendamento ou wa.me na bio; sem DM em massa.",
  ],
  google: [
    "Busca web por sinônimos do nicho em todas as cidades da região, com atividade ≤7 dias (post/reel mais recente), contato e duplicidade.",
    "Direct/perfil da rede encontrada conta como contato; cidade comprovada por bio, endereço, DDD ou localização do post.",
    "Excluído quem tem site, link de agendamento ou wa.me na bio; resultado sem contato confirmado não entra no lote.",
  ],
};

/** Regras comuns a todas as fontes (valem em qualquer aba). */
export const SEARCH_COMMON_RULES: string[] = [
  "Quantidade de 1 a 30 por fonte, sem somar entre fontes.",
  "Anti-repetição total: quem já existe no sistema (telefone, e-mail, Instagram, site ou empresa+cidade, em qualquer status) nunca volta em busca nova.",
  "Nenhum lead entra aprovado automaticamente: o lote volta aguardando aprovação manual e nada é enviado pela busca.",
  "Aprovar/descartar fica bloqueado enquanto houver tarefa do lote na fila ou em execução.",
];

// ------------------------------------------------------------- programar (07h)
/**
 * Agendamento recorrente gravado em public.scheduled_searches (migration 001
 * + 019 rodízio/região): sources[], nicho/região, quantity_per_source 1–30,
 * run_time (padrão 07:00), timezone America/Sao_Paulo, is_active.
 * Rodízio de nichos: lista ordenada, um nicho por dia a partir de
 * rotation_start_date, voltando ao início ao acabar a lista.
 * Região Vale do Paraíba: cobertura regional das 39 cidades na tarefa, com
 * uma cidade prioritária por dia em rodízio (começando por São José dos
 * Campos), para o Vale inteiro ser coberto ao longo dos dias.
 */
export type ScheduleRegion = "cidade" | "vale_do_paraiba";

/** 39 municípios da RM Vale do Paraíba e Litoral Norte (SP). */
export const VALE_DO_PARAIBA_CITIES: string[] = [
  "São José dos Campos", "Jacareí", "Taubaté", "Caçapava", "Pindamonhangaba",
  "Guaratinguetá", "Lorena", "Cruzeiro", "Aparecida", "Campos do Jordão",
  "Caraguatatuba", "São Sebastião", "Ubatuba", "Ilhabela", "Tremembé",
  "Cachoeira Paulista", "Cunha", "Paraibuna", "Santa Branca", "Igaratá",
  "Jambeiro", "Monteiro Lobato", "Santo Antônio do Pinhal", "São Bento do Sapucaí",
  "Potim", "Roseira", "Piquete", "Queluz", "Areias", "Arapeí", "Bananal",
  "Canas", "Lagoinha", "Lavrinhas", "Natividade da Serra", "Redenção da Serra",
  "São José do Barreiro", "São Luiz do Paraitinga", "Silveiras",
];

// ------------------------------------------ estratégia das fontes sociais
/**
 * Diagnóstico (21/12/2026): lote só Maps porque nicho com pouca presença
 * social ativa no Vale (ex.: assistência técnica) era buscado nas fontes
 * sociais com termo único e preso à cidade prioritária. A estratégia abaixo
 * vai em `filters.estrategia_busca` de TODA tarefa manual e programada de
 * instagram/threads/facebook/google (Google Maps fica como está): sinônimos
 * do nicho, varredura de todas as cidades da região, direct/perfil como
 * contato válido, cidade comprovada, atividade pelo post/reel mais recente,
 * exclusões de Pabllo (site, link de agendamento, wa.me na bio) e reposição
 * até completar a quantidade sem duplicar. Atividade NÃO afrouxa: ≤7 dias,
 * Facebook ≤48h.
 */
export const SOCIAL_SEARCH_SOURCES: SearchSource[] = [
  "instagram", "threads", "facebook", "google",
];

export function isSocialSearchSource(source: string): source is SearchSource {
  return (SOCIAL_SEARCH_SOURCES as string[]).includes(source);
}

function normalizeSearchTerm(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Grupos de sinônimos: como o comércio se chama na rede, não só o nicho. */
const NICHE_SYNONYM_GROUPS: { aliases: string[]; terms: string[] }[] = [
  {
    aliases: ["assistencia tecnica", "conserto de celular", "manutencao de celular",
      "troca de tela", "assistencia de celular", "tecnico de celular"],
    terms: ["assistência técnica", "conserto de celular", "troca de tela",
      "manutenção de celular", "manutenção de notebook", "conserto de notebook",
      "troca de bateria", "reparo de celular", "assistência técnica de celular"],
  },
  { aliases: ["barbearia"], terms: ["barbearia", "barbeiro", "barber shop", "corte masculino"] },
  { aliases: ["salao de beleza", "cabeleireiro"], terms: ["salão de beleza", "cabeleireiro", "cabeleireira", "manicure", "esmalteria"] },
  { aliases: ["restaurante"], terms: ["restaurante", "comida caseira", "marmitex", "marmitaria"] },
  { aliases: ["pizzaria"], terms: ["pizzaria", "pizza delivery", "delivery de pizza"] },
  { aliases: ["academia"], terms: ["academia", "musculação", "crossfit", "treinamento funcional", "studio fitness"] },
  { aliases: ["clinica odontologica", "dentista"], terms: ["clínica odontológica", "dentista", "odontologia", "implante dentário", "ortodontia"] },
  { aliases: ["pet shop", "petshop"], terms: ["pet shop", "petshop", "banho e tosa"] },
  { aliases: ["oficina mecanica"], terms: ["oficina mecânica", "mecânica automotiva", "auto center", "troca de óleo"] },
  { aliases: ["loja de roupas"], terms: ["loja de roupas", "moda feminina", "moda masculina", "boutique"] },
  { aliases: ["imobiliaria"], terms: ["imobiliária", "corretor de imóveis", "imóveis à venda", "locação de imóveis"] },
  { aliases: ["clinica de estetica", "estetica"], terms: ["clínica de estética", "esteticista", "harmonização facial", "limpeza de pele"] },
  { aliases: ["hamburgueria"], terms: ["hamburgueria", "hambúrguer artesanal", "smash burger", "burger"] },
  { aliases: ["farmacia"], terms: ["farmácia", "drogaria", "farmácia de manipulação"] },
  { aliases: ["material de construcao"], terms: ["material de construção", "loja de materiais de construção", "depósito de construção", "ferragens"] },
  { aliases: ["escola de idiomas"], terms: ["escola de idiomas", "curso de inglês", "escola de inglês", "aulas de inglês"] },
];

/** Sinônimos do nicho (nicho original primeiro, sem repetir). */
export function nicheSynonyms(niche: string): string[] {
  const original = niche.trim();
  const key = normalizeSearchTerm(original);
  const group = NICHE_SYNONYM_GROUPS
    .map((g) => ({
      g,
      score: Math.max(...g.aliases.map((alias) =>
        alias === key ? 3 : key.includes(alias) || alias.includes(key) ? 2 : 0)),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)[0]?.g;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const term of [original, ...(group?.terms ?? [])]) {
    const termKey = normalizeSearchTerm(term);
    if (!termKey || seen.has(termKey)) continue;
    seen.add(termKey);
    out.push(term);
  }
  return out;
}

export interface SocialSearchStrategyInput {
  source: string;
  niche: string;
  city?: string | null;
  state?: string | null;
  /** Cidades da região (programada Vale); sem isto, detecta pelo nome da cidade. */
  regionCities?: string[] | null;
  /** Cidade prioritária do dia: começa por ela, mas NÃO para nela. */
  priorityCity?: string | null;
  quantity: number;
}

/**
 * Monta `filters.estrategia_busca` da fonte social; null para google_maps
 * e demais fontes (Maps mantém a regra atual, sem estratégia social).
 */
export function buildSocialSearchStrategy(input: SocialSearchStrategyInput) {
  if (!isSocialSearchSource(input.source)) return null;
  const source = input.source;
  const niche = input.niche.trim();
  const terms = nicheSynonyms(niche);
  const city = (input.city ?? "").trim();
  const cityKey = normalizeSearchTerm(city);
  const valeMatch = VALE_DO_PARAIBA_CITIES.find(
    (c) => normalizeSearchTerm(c) === cityKey);
  const regionCities = (input.regionCities ?? []).map((c) => c.trim()).filter(Boolean);
  const isVale = regionCities.length > 1 || Boolean(valeMatch)
    || cityKey.includes("vale do paraiba");
  const allCities = regionCities.length > 1
    ? [...new Set(regionCities)]
    : isVale ? [...VALE_DO_PARAIBA_CITIES] : [city].filter(Boolean);
  const priority = (input.priorityCity ?? "").trim()
    || valeMatch || (isVale ? "São José dos Campos" : city);
  // Ordem de varredura: prioritária primeiro, depois TODAS as outras.
  const sweepOrder = [...new Set([priority, ...allCities].filter(Boolean))];
  const maxDays = source === "facebook" ? 2 : 7;
  return {
    versao: 1,
    fonte: source,
    nicho_original: niche,
    termos_busca: terms,
    sinonimos_nicho: terms.slice(1),
    gerar_sinonimos_equivalentes: true,
    regra_termos:
      "Buscar por TODOS os termos_busca (sinônimos de como o comércio se chama " +
      "na rede), não só pelo nicho_original; pode gerar sinônimos equivalentes " +
      "do mesmo segmento sem mudar de nicho. Combinar cada termo com cada " +
      "cidade da varredura antes de concluir que a fonte não tem lead.",
    abrangencia: {
      tipo: sweepOrder.length > 1 ? "regiao" : "cidade",
      regiao: isVale ? "vale_do_paraiba" : null,
      cidades: sweepOrder,
      cidade_prioritaria: priority || null,
      varrer_todas_as_cidades: true,
      nao_limitar_a_cidade_prioritaria: true,
      regra:
        "Começar pela cidade_prioritaria e varrer TODAS as cidades de " +
        "abrangencia.cidades (região inteira), distribuindo os leads entre " +
        "elas; registrar a cidade real comprovada de cada lead. Cidade " +
        "prioritária é ordem de início, nunca limite da busca.",
    },
    contato_valido: {
      aceita: ["telefone", "e-mail", "direct", "perfil_da_rede"],
      direct_ou_perfil_conta_como_contato: true,
      registrar_em: [
        "otherLinks.perfil_url", "otherLinks.direct_url",
        "otherLinks.contato_rede", "instagramUrl (Instagram/Threads do mesmo usuário)",
      ],
      regra:
        "Direct aberto ou perfil da rede é contato válido: lead sem telefone/" +
        "e-mail NÃO é descartado se tiver direct/perfil contactável " +
        "registrado em otherLinks.perfil_url/direct_url (e instagramUrl " +
        "quando for Instagram ou o Instagram do mesmo usuário do Threads).",
    },
    cidade_comprovacao: {
      obrigatoria: true,
      evidencias_aceitas: ["bio", "endereco", "ddd_telefone", "localizacao_do_post"],
      registrar_em: ["otherLinks.cidade_evidencia", "otherLinks.cidade_evidencia_detalhe"],
      sem_evidencia_descartar: true,
      regra:
        "Cidade só entra comprovada por bio, endereço, DDD do telefone ou " +
        "localização do post, registrando a evidência em " +
        "otherLinks.cidade_evidencia (bio|endereco|ddd|localizacao_post). " +
        "Sem evidência, descarta e repõe. DDD sozinho comprova a região; a " +
        "cidade específica registrada precisa de bio/endereço/localização " +
        "compatível — nunca inventar cidade.",
    },
    atividade: {
      max_dias: maxDays,
      ...(source === "facebook" ? { max_horas: 48 } : {}),
      referencia: "post_ou_reel_mais_recente",
      registrar_em: ["lastActivityAt", "otherLinks.atividade_fonte", "otherLinks.atividade_url"],
      sem_data_descartar: true,
      nao_afrouxar: true,
      regra: source === "facebook"
        ? "Atividade é a postagem do próprio dono nas últimas 48h (sem " +
          "afrouxar): registrar a data dela em lastActivityAt. Post antigo, " +
          "de terceiro ou sem data é descartado e reposto."
        : "Atividade é o post/reel mais recente, há no máximo 7 dias (sem " +
          "afrouxar): registrar a data dele em lastActivityAt. Perfil sem " +
          "post/reel datado dentro do prazo é descartado e reposto.",
    },
    exclusoes_obrigatorias: [
      { tipo: "site", regra: "Excluir quem tem site próprio (website ou link de site na bio/perfil)." },
      { tipo: "link_agendamento", regra: "Excluir quem tem link de agendamento/reserva na bio ou no perfil." },
      { tipo: "wa_me_na_bio", regra: "Excluir wa.me/api.whatsapp.com na bio (inclusive atrás de link agregador); telefone em texto na bio não é wa.me." },
    ],
    reposicao: {
      completar_quantidade: true,
      quantidade_alvo: input.quantity,
      descartado_nao_conta: true,
      motivos_reposicao: [
        "duplicado", "ja_existente_no_sistema", "exclusao_obrigatoria",
        "inativo_ou_sem_data", "sem_contato", "cidade_nao_comprovada",
      ],
      sem_duplicar: true,
      consultar_check_leads_antes_de_devolver: true,
      regra:
        "Repor até completar quantidade_alvo: candidato descartado por " +
        "duplicidade, já existente, exclusão, inatividade, falta de contato " +
        "ou cidade não comprovada não conta — continuar varrendo os outros " +
        "termos e cidades. Consultar POST /api/agent/check-leads antes de " +
        "devolver e nunca devolver repetido (nem dentro da própria lista). " +
        "Só concluir parcial se esgotar termos × cidades sem completar.",
    },
    registrar_origem_em: ["otherLinks.termo_busca", "otherLinks.cidade_busca"],
  };
}

/** Sugestão editável de rodízio (um nicho por dia); Pabllo troca na tela. */
export const DEFAULT_NICHE_ROTATION: string[] = [
  "barbearia", "salão de beleza", "restaurante", "pizzaria", "academia",
  "clínica odontológica", "pet shop", "oficina mecânica", "loja de roupas",
  "imobiliária", "clínica de estética", "hamburgueria", "farmácia",
  "material de construção", "escola de idiomas",
];

export interface ScheduledSearchInput {
  source: SearchSource;
  /** Todas as fontes do agendamento; sem isto, vale só `source`. */
  sources?: SearchSource[];
  niche: string;
  /** Lista de nichos em rodízio diário; sem isto, vale só `niche`. */
  nicheRotation?: string[];
  country: string;
  state?: string;
  city: string;
  /** "vale_do_paraiba" = São José dos Campos + Vale inteiro. */
  region?: ScheduleRegion;
  quantity: number;
  runTime: string; // "HH:MM"
}

export interface ScheduledSearch {
  id: string;
  sources: SearchSource[];
  niche: string | null;
  nicheRotation: string[];
  region: ScheduleRegion;
  regionCities: string[];
  rotationStartDate: string | null;
  country: string | null;
  state: string | null;
  city: string | null;
  quantityPerSource: number;
  runTime: string;
  timezone: string;
  isActive: boolean;
  createdAt: string;
}

const RUN_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Limpa a lista de nichos: apara, tira vazios e repetidos (sem caixa). */
export function normalizeNicheRotation(niches: string[] | undefined | null): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of niches ?? []) {
    const niche = raw.trim();
    const key = niche.toLocaleLowerCase("pt-BR");
    if (!niche || seen.has(key)) continue;
    seen.add(key);
    out.push(niche);
  }
  return out;
}

/** Aceita nichos um por linha ou separados por vírgula/ponto e vírgula. */
export function parseNicheRotation(text: string): string[] {
  return normalizeNicheRotation(text.split(/[\n,;]+/));
}

function dateToDayNumber(dateStr: string): number {
  const [y, m, d] = dateStr.slice(0, 10).split("-").map(Number);
  return Math.floor(Date.UTC(y, (m ?? 1) - 1, d ?? 1) / 86400000);
}

/** Posição do rodízio no dia (0-based), determinística pela data-âncora. */
export function rotationIndexForDate(
  listLength: number,
  dateStr: string,
  anchorDateStr: string | null | undefined,
): number {
  if (listLength <= 0) return 0;
  const anchor = anchorDateStr && /^\d{4}-\d{2}-\d{2}/.test(anchorDateStr)
    ? anchorDateStr : dateStr;
  const diff = dateToDayNumber(dateStr) - dateToDayNumber(anchor);
  return ((diff % listLength) + listLength) % listLength;
}

/** Nicho do dia: um por dia, na ordem da lista, voltando ao início. */
export function nicheForDate(
  rotation: string[] | undefined | null,
  fallbackNiche: string | null | undefined,
  dateStr: string,
  anchorDateStr?: string | null,
): string {
  const list = normalizeNicheRotation(rotation);
  if (!list.length) return (fallbackNiche ?? "").trim();
  return list[rotationIndexForDate(list.length, dateStr, anchorDateStr)];
}

/** Cidade prioritária do dia no Vale (rodízio pelas 39, SJC primeiro). */
export function valeCityForDate(
  cities: string[] | undefined | null,
  dateStr: string,
  anchorDateStr?: string | null,
): string {
  const list = (cities ?? []).map((c) => c.trim()).filter(Boolean);
  const pool = list.length ? list : VALE_DO_PARAIBA_CITIES;
  return pool[rotationIndexForDate(pool.length, dateStr, anchorDateStr)];
}

/** Data de hoje (YYYY-MM-DD) em America/Sao_Paulo. */
export function todayInSaoPaulo(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
}

export function validateScheduledSearch(input: ScheduledSearchInput): string | null {
  const sources = input.sources?.length ? input.sources : [input.source];
  if (!sources.length || sources.some((s) => !SEARCH_SOURCES.some((x) => x.id === s))) {
    return "Escolha pelo menos uma fonte válida.";
  }
  const rotation = normalizeNicheRotation(input.nicheRotation);
  if (!rotation.length && !input.niche.trim()) {
    return "Informe o nicho ou a lista de nichos em rodízio do agendamento.";
  }
  if (rotation.length > 60) return "Rodízio com no máximo 60 nichos.";
  if (!input.country.trim()) return "Informe o país do agendamento.";
  if (input.region !== "vale_do_paraiba" && !input.city.trim()) {
    return "Informe a cidade do agendamento.";
  }
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 30) {
    return "Quantidade deve ser de 1 a 30 por fonte.";
  }
  if (!RUN_TIME_RE.test(input.runTime)) return "Horário deve ser HH:MM (padrão 07:00).";
  return null;
}

/** Linha pronta para insert em scheduled_searches. */
export function buildScheduledSearchRow(input: ScheduledSearchInput, createdBy: string) {
  const sources = [...new Set(input.sources?.length ? input.sources : [input.source])];
  const rotation = normalizeNicheRotation(input.nicheRotation);
  const region: ScheduleRegion = input.region === "vale_do_paraiba" ? "vale_do_paraiba" : "cidade";
  const niche = rotation[0] ?? input.niche.trim();
  const city = region === "vale_do_paraiba" ? "São José dos Campos" : input.city.trim();
  const regionLabel = region === "vale_do_paraiba" ? "São José dos Campos e Vale do Paraíba" : city;
  const nicheLabel = rotation.length > 1 ? `rodízio de ${rotation.length} nichos` : niche;
  return {
    label: `${sources.map((s) => SEARCH_SOURCES.find((x) => x.id === s)?.label ?? s).join(", ")} · ${nicheLabel} · ${regionLabel}`,
    sources,
    niche,
    niche_rotation: rotation,
    region,
    region_cities: region === "vale_do_paraiba" ? [...VALE_DO_PARAIBA_CITIES] : [],
    rotation_start_date: todayInSaoPaulo(),
    country: input.country.trim(),
    state: region === "vale_do_paraiba" ? "SP" : input.state?.trim() || null,
    city,
    quantity_per_source: input.quantity,
    run_time: input.runTime,
    timezone: "America/Sao_Paulo",
    is_active: true,
    created_by: createdBy,
  };
}

export function mapScheduledSearchRow(row: {
  id: string; sources: string[] | null; niche: string | null; country: string | null;
  state: string | null; city: string | null; quantity_per_source: number;
  run_time: string; timezone: string; is_active: boolean; created_at: string;
  niche_rotation?: string[] | null; region?: string | null;
  region_cities?: string[] | null; rotation_start_date?: string | null;
}): ScheduledSearch {
  const valid = new Set(SEARCH_SOURCES.map((s) => s.id));
  const region: ScheduleRegion = row.region === "vale_do_paraiba" ? "vale_do_paraiba" : "cidade";
  return {
    id: row.id,
    sources: (row.sources ?? []).filter((s): s is SearchSource => valid.has(s as SearchSource)),
    niche: row.niche,
    nicheRotation: normalizeNicheRotation(row.niche_rotation),
    region,
    regionCities: region === "vale_do_paraiba"
      ? ((row.region_cities ?? []).filter(Boolean).length
        ? (row.region_cities ?? []).filter(Boolean)
        : [...VALE_DO_PARAIBA_CITIES])
      : [],
    rotationStartDate: row.rotation_start_date ?? null,
    country: row.country,
    state: row.state,
    city: row.city,
    quantityPerSource: row.quantity_per_source,
    runTime: (row.run_time ?? "07:00").slice(0, 5),
    timezone: row.timezone,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

/** Próxima execução de um horário diário em America/Sao_Paulo, como Date (UTC). */
export function nextScheduledRun(runTime: string, now: Date): Date {
  const [hour, minute] = runTime.split(":").map(Number);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  // Parede de São Paulo "agora" expressa como se fosse UTC, para medir o offset.
  const wallNowAsUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  const offsetMs = wallNowAsUtc - Math.floor(now.getTime() / 1000) * 1000;
  let candidateWall = Date.UTC(get("year"), get("month") - 1, get("day"), hour, minute);
  if (candidateWall <= wallNowAsUtc) candidateWall += 24 * 60 * 60 * 1000;
  return new Date(candidateWall - offsetMs);
}

// ------------------------------------------------- lote/fila por fonte (abas)
export interface SourceTabTask { batchId: string | null; source: SearchSource | null; status: TaskStatus }
export interface SourceTabLead { batchId?: string; source: string }
export interface SourceTabBatch { id: string }

export interface BatchForSource {
  batchId: string;
  /** Leads aguardando desta fonte no lote. */
  sourceLeadCount: number;
  /** Leads aguardando de outras fontes no mesmo lote (lote antigo multi-fonte). */
  otherLeadCount: number;
  /** Fontes com tarefa neste lote. */
  taskSources: SearchSource[];
}

/**
 * Lotes que pertencem à aba de uma fonte: têm tarefa da fonte ou lead
 * aguardando da fonte. Aprovar/descartar continua valendo para o lote
 * inteiro (trava existente) — por isso otherLeadCount é exposto para aviso.
 */
export function batchesForSource(
  tasks: SourceTabTask[],
  batches: SourceTabBatch[],
  pendingLeads: SourceTabLead[],
  source: SearchSource,
): BatchForSource[] {
  const byId = new Map<string, BatchForSource>();
  const ensure = (batchId: string) => {
    let entry = byId.get(batchId);
    if (!entry) {
      entry = { batchId, sourceLeadCount: 0, otherLeadCount: 0, taskSources: [] };
      byId.set(batchId, entry);
    }
    return entry;
  };
  for (const task of tasks) {
    if (!task.batchId || !task.source) continue;
    const entry = ensure(task.batchId);
    if (!entry.taskSources.includes(task.source)) entry.taskSources.push(task.source);
  }
  for (const lead of pendingLeads) {
    if (!lead.batchId) continue;
    const entry = ensure(lead.batchId);
    if (lead.source === source) entry.sourceLeadCount += 1;
    else entry.otherLeadCount += 1;
  }
  // Lote vazio/concluído some da aba: só aparece com lead aguardando da fonte.
  const belongs = (entry: BatchForSource) => entry.sourceLeadCount > 0;
  const ordered: BatchForSource[] = [];
  const seen = new Set<string>();
  for (const batch of batches) {
    const entry = byId.get(batch.id);
    if (entry && belongs(entry) && !seen.has(batch.id)) {
      ordered.push(entry);
      seen.add(batch.id);
    }
  }
  for (const entry of byId.values()) {
    if (!seen.has(entry.batchId) && belongs(entry)) ordered.push(entry);
  }
  return ordered;
}

/** Card simples de aprovação no topo do Buscar (Pabllo 2026-12-18). */
export interface PendingBatchCard {
  batchId: string;
  createdAt: string | null;
  niches: string[];
  region: string;
  total: number;
  countsBySource: { source: SearchSource; count: number; running: boolean }[];
  runningSources: SearchSource[];
  /** Aprovar tudo de uma vez só quando nenhuma fonte roda. */
  canApproveAll: boolean;
}

const RUNNING: TaskStatus[] = ["queued", "claimed", "running"];

/**
 * Só lote com lead aguardando aparece — lote vazio, concluído, aprovado ou
 * descartado some da tela (nada de card "Aprovar lote inteiro (0)" no fim).
 */
export function pendingBatchCards(
  tasks: (SourceTabTask & { niche?: string | null; city?: string | null; state?: string | null })[],
  batches: (SourceTabBatch & { createdAt?: string | null; status?: string })[],
  pendingLeads: SourceTabLead[],
): PendingBatchCard[] {
  const cards: PendingBatchCard[] = [];
  for (const batch of batches) {
    if (batch.status && !["em_execucao", "aguardando_aprovacao"].includes(batch.status)) continue;
    const leads = pendingLeads.filter((l) => l.batchId === batch.id);
    if (leads.length === 0) continue;
    const batchTasks = tasks.filter((t) => t.batchId === batch.id);
    const runningSources = [...new Set(batchTasks
      .filter((t) => t.source && RUNNING.includes(t.status))
      .map((t) => t.source as SearchSource))];
    const countsBySource = SEARCH_SOURCES
      .map((s) => ({
        source: s.id,
        count: leads.filter((l) => l.source === s.id).length,
        running: runningSources.includes(s.id),
      }))
      .filter((c) => c.count > 0 || c.running);
    const niches = [...new Set(batchTasks.map((t) => t.niche?.trim()).filter(Boolean) as string[])];
    const places = [...new Set(batchTasks
      .map((t) => [t.city, t.state].filter(Boolean).join("/"))
      .filter(Boolean))];
    cards.push({
      batchId: batch.id,
      createdAt: batch.createdAt ?? null,
      niches,
      region: places.join(" · "),
      total: leads.length,
      countsBySource,
      runningSources,
      canApproveAll: runningSources.length === 0,
    });
  }
  return cards;
}
