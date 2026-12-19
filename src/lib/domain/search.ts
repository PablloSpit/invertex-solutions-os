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
    "Perfil comercial ativo nos últimos 7 dias; inativo ou sem data é descartado.",
    "Prioridade para perfil sem link na bio (sem site) e com contato: telefone, e-mail ou direct aberto.",
    "Nada de disparo em massa: o contato é manual, pelo canal de origem, em horário comercial.",
  ],
  threads: [
    "Posts por nicho e cidade, de perfil ativo nos últimos 7 dias.",
    "Contato pelo Instagram do mesmo usuário (telefone, e-mail ou direct); sem contato, não entra.",
    "Prioridade para quem não tem site/link na bio.",
  ],
  facebook: [
    "Somente páginas e grupos públicos; grupo privado só se já for membro — nunca entrar em grupo nem postar oferta nele.",
    "Somente postagem do próprio dono falando da loja/produto/serviço nas últimas 48 horas.",
    "Sem site/link e com contato confirmado; sem DM em massa.",
  ],
  google: [
    "Busca web por nicho e região, com filtros de atividade (≤7 dias), contato e duplicidade.",
    "Prioridade para negócio sem site ou com site fraco/incompleto.",
    "Resultado sem contato confirmado não entra no lote.",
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
