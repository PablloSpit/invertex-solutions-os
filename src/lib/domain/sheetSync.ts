/**
 * Mapeamento puro sistema → planilha CRM LEADS PROSPECT.
 * Sem rede, sem credencial: só decide aba, rótulos e células a editar.
 * Regras de Pabllo: nunca apagar lead, um lead em uma aba só,
 * lead aguardando aprovação não entra na CRM.
 */

export const CRM_TABS = ["Leads Frios", "Leads Quentes", "Leads Mornos", "Leads Bloqueados"] as const;
export type CrmTab = (typeof CRM_TABS)[number];

export interface SheetLeadState {
  externalLeadId: string;
  companyName?: string | null;
  niche?: string | null;
  source?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  instagramUrl?: string | null;
  status: string;
  attempts?: number | null;
  lastContactAt?: string | null;
  nextContactAt?: string | null;
  lastActivityAt?: string | null;
  createdAt?: string | null;
  notes?: string | null;
  /** Nome de quem chamou de verdade (contacted_by; coluna "Quem chamou"). */
  calledByName?: string | null;
  prospectedByName?: string | null;
  /** Nota 0-100 da ficha (coluna "Nota"). */
  score?: number | null;
  decisionMakerName?: string | null;
  decisionMakerRole?: string | null;
  listName?: string | null;
  country?: string | null;
  language?: string | null;
  currency?: string | null;
}

/** Aba de destino por status; null = não entra na CRM (aguardando aprovação). */
export function tabForStatus(status: string): CrmTab | null {
  switch (status) {
    case "aguardando_aprovacao":
      return null;
    case "frio":
    case "enviado":
      return "Leads Frios";
    case "quente":
    case "respondeu":
    case "interessado":
    case "em_negociacao":
    case "fechado":
      return "Leads Quentes";
    case "morno":
    case "sem_interesse":
      return "Leads Mornos";
    case "bloqueado":
    case "nunca_abordar":
    case "arquivado":
      return "Leads Bloqueados";
    default:
      return "Leads Frios";
  }
}

/** Rótulo da coluna Status na planilha (vocabulário já usado nas abas). */
export function sheetStatusLabel(status: string): string {
  switch (status) {
    case "frio": return "Não contatado";
    case "enviado": return "Aguardando resposta";
    case "respondeu": return "Respondeu";
    case "interessado": return "Interessado";
    case "em_negociacao": return "Em negociação";
    case "fechado": return "Fechado";
    case "quente": return "Quente";
    case "morno": return "Morno";
    case "sem_interesse": return "Sem interesse";
    case "nunca_abordar": return "Nunca abordar";
    case "bloqueado": return "Bloqueado";
    case "arquivado": return "Arquivado";
    default: return status;
  }
}

/** Coluna "Entrou em contato": Enviado a partir da primeira mensagem. */
export function enteredContactLabel(state: Pick<SheetLeadState, "status" | "attempts">): string {
  const sent =
    (state.attempts ?? 0) > 0 ||
    ["enviado", "respondeu", "interessado", "em_negociacao", "fechado", "quente"].includes(state.status);
  return sent ? "Enviado" : "Não enviado";
}

const SOURCE_LABELS: Record<string, string> = {
  google_maps: "Google Maps",
  instagram: "Instagram",
  threads: "Threads",
  facebook: "Facebook",
  google: "Google",
  manual: "Manual",
  planilha: "Planilha",
};

export function sheetSourceLabel(source: string | null | undefined): string {
  if (!source) return "";
  return SOURCE_LABELS[source] ?? source;
}

/** Data no formato da planilha (DD/MM/AAAA, fuso America/Sao_Paulo). */
export function sheetDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo",
  }).format(date);
}

/** Normaliza cabeçalho para casar colunas sem depender de acento/caixa. */
export function normalizeHeader(header: string): string {
  return header
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Apelidos de cabeçalho aceitos por campo lógico. */
const HEADER_ALIASES: Record<string, string[]> = {
  date: ["data"],
  companyName: ["nome da empresa", "empresa", "nome"],
  address: ["endereco da empresa", "endereco"],
  phone: ["telefone de contato", "telefone", "whatsapp"],
  email: ["e mail", "email"],
  websiteStatus: ["site"],
  externalLeadId: ["id do lead", "id lead"],
  niche: ["segmento", "nicho"],
  lastContactAt: ["ultimo contato"],
  nextContactAt: ["proximo contato"],
  status: ["status"],
  notes: ["observacoes", "observacao"],
  website: ["url do site", "site url", "link do site"],
  googleMaps: ["google maps", "maps"],
  instagramUrl: ["instagram"],
  firstContactAt: ["primeiro contato"],
  lastReplyAt: ["ultima resposta"],
  attempts: ["tentativas de contato", "tentativas"],
  enteredContact: ["entrou em contato"],
  source: ["origem", "fonte"],
  lastActivityAt: ["ultima atividade"],
  calledByName: ["quem chamou"],
  prospectedByName: ["quem prospectou"],
  score: ["nota", "nota do lead", "fit score"],
  decisionMakerName: ["decisor", "nome do decisor"],
  decisionMakerRole: ["cargo do decisor", "cargo"],
  listName: ["lista", "nome da lista"],
  country: ["pais", "country"],
  language: ["idioma", "lingua", "language"],
  currency: ["moeda", "currency"],
};

/** Colunas novas garantidas no fim do cabeçalho, sem apagar/sobrescrever. */
export const CRM_EXTRA_HEADERS = ["Nota", "Decisor", "Cargo do decisor", "Lista", "País", "Idioma", "Moeda"] as const;

/** Títulos pedidos que ainda não estão no cabeçalho, sem repetição. */
export function headersToAdd(current: string[], requested: string[]): string[] {
  const known = new Set(current.map(normalizeHeader));
  return requested.filter((header) => {
    const key = normalizeHeader(header);
    if (!key || known.has(key)) return false;
    known.add(key);
    return true;
  });
}

export function missingExtraHeaders(headers: string[]): string[] {
  const columns = resolveColumns(headers);
  const fields = ["score", "decisionMakerName", "decisionMakerRole", "listName", "country", "language", "currency"];
  return CRM_EXTRA_HEADERS.filter((_, i) => columns[fields[i]] === undefined);
}

/** Divergência site x planilha (conferência automática, sem apagar nada). */
export interface SheetDivergence {
  externalLeadId: string;
  companyName: string;
  kind: "ausente_na_planilha" | "aba_errada" | "status_divergente" |
    "nota_divergente" | "decisor_divergente" | "duplicado_na_planilha";
  detail: string;
}

export function compareLeadWithSheet(
  state: SheetLeadState,
  tabs: Map<string, string[][]>,
): SheetDivergence[] {
  const target = tabForStatus(state.status);
  if (!target) return [];
  const found: { tab: string; row: string[]; headers: string[] }[] = [];
  for (const tab of CRM_TABS) {
    const values = tabs.get(tab) ?? [];
    const hit = findLeadRow(values, state.externalLeadId);
    if (hit) found.push({ tab, headers: hit.headers, row: values[hit.rowIndex] ?? [] });
  }
  const base = { externalLeadId: state.externalLeadId, companyName: state.companyName ?? "" };
  if (found.length === 0) {
    return [{ ...base, kind: "ausente_na_planilha",
      detail: `Não está na planilha; deveria estar em ${target}.` }];
  }
  const divergences: SheetDivergence[] = [];
  if (found.length > 1) {
    divergences.push({ ...base, kind: "duplicado_na_planilha",
      detail: `Está em ${found.map((f) => f.tab).join(", ")}; um lead em uma aba só.` });
  }
  const inTarget = found.find((f) => f.tab === target);
  if (!inTarget) {
    divergences.push({ ...base, kind: "aba_errada",
      detail: `Está em ${found[0].tab}; pelo status deveria estar em ${target}.` });
    return divergences;
  }
  const columns = resolveColumns(inTarget.headers);
  const cell = (field: string) => columns[field] === undefined
    ? null : (inTarget.row[columns[field]] ?? "").trim();
  const sheetStatus = cell("status");
  if (sheetStatus !== null && sheetStatus !== sheetStatusLabel(state.status)) {
    divergences.push({ ...base, kind: "status_divergente",
      detail: `Planilha: "${sheetStatus || "vazio"}"; site: "${sheetStatusLabel(state.status)}".` });
  }
  const sheetScore = cell("score");
  if (state.score !== null && state.score !== undefined && sheetScore !== null &&
      sheetScore !== String(state.score)) {
    divergences.push({ ...base, kind: "nota_divergente",
      detail: `Planilha: nota "${sheetScore || "vazia"}"; site: ${state.score}.` });
  }
  const sheetDecisor = cell("decisionMakerName");
  if (state.decisionMakerName && sheetDecisor !== null &&
      sheetDecisor !== state.decisionMakerName) {
    divergences.push({ ...base, kind: "decisor_divergente",
      detail: `Planilha: decisor "${sheetDecisor || "vazio"}"; site: ${state.decisionMakerName}.` });
  }
  return divergences;
}

/** Índice (0-based) de cada campo lógico a partir da linha de cabeçalho. */
export function resolveColumns(headers: string[]): Record<string, number> {
  const normalized = headers.map(normalizeHeader);
  const columns: Record<string, number> = {};
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    const index = normalized.findIndex((h) => aliases.includes(h));
    if (index >= 0) columns[field] = index;
  }
  return columns;
}

export interface CellUpdate {
  /** Campo lógico (para teste/log), ex.: "status". */
  field: string;
  /** Índice 0-based da coluna na aba. */
  column: number;
  value: string;
}

/**
 * Células a editar numa linha existente. Só campos de sincronização
 * (status, contato, tentativas, datas, quem chamou) — nunca sobrescreve
 * dados cadastrais editados à mão na planilha.
 */
export function buildCellUpdates(state: SheetLeadState, headers: string[]): CellUpdate[] {
  const columns = resolveColumns(headers);
  const values: Record<string, string> = {
    status: sheetStatusLabel(state.status),
    enteredContact: enteredContactLabel(state),
    attempts: String(state.attempts ?? 0),
    lastContactAt: sheetDate(state.lastContactAt),
    nextContactAt: sheetDate(state.nextContactAt),
    lastActivityAt: sheetDate(state.lastActivityAt),
  };
  if (state.score !== null && state.score !== undefined) values.score = String(state.score);
  if (state.decisionMakerName) values.decisionMakerName = state.decisionMakerName;
  if (state.decisionMakerRole) values.decisionMakerRole = state.decisionMakerRole;
  if (state.listName) values.listName = state.listName;
  if (state.country) values.country = state.country;
  if (state.language) values.language = state.language;
  if (state.currency) values.currency = state.currency;
  if (state.calledByName) values.calledByName = state.calledByName;
  if (state.prospectedByName) values.prospectedByName = state.prospectedByName;
  if (["respondeu", "interessado", "em_negociacao", "fechado"].includes(state.status)) {
    values.lastReplyAt = sheetDate(state.lastContactAt) || sheetDate(new Date().toISOString());
  }
  const updates: CellUpdate[] = [];
  for (const [field, value] of Object.entries(values)) {
    const column = columns[field];
    if (column !== undefined) updates.push({ field, column, value });
  }
  return updates;
}

/**
 * Linha completa para lead aprovado que ainda não está na planilha
 * (append na aba de destino, respeitando a ordem real das colunas).
 */
export function buildNewRow(state: SheetLeadState, headers: string[]): string[] {
  const columns = resolveColumns(headers);
  const row = new Array<string>(headers.length).fill("");
  const values: Record<string, string> = {
    date: sheetDate(state.createdAt) || sheetDate(new Date().toISOString()),
    companyName: state.companyName ?? "",
    address: state.address ?? "",
    phone: state.phone ?? "",
    email: state.email ?? "",
    externalLeadId: state.externalLeadId,
    niche: state.niche ?? "",
    status: sheetStatusLabel(state.status),
    notes: state.notes ?? "",
    website: state.website ?? "",
    instagramUrl: state.instagramUrl ?? "",
    attempts: String(state.attempts ?? 0),
    enteredContact: enteredContactLabel(state),
    source: sheetSourceLabel(state.source),
    lastContactAt: sheetDate(state.lastContactAt),
    nextContactAt: sheetDate(state.nextContactAt),
    lastActivityAt: sheetDate(state.lastActivityAt),
    calledByName: state.calledByName ?? "",
    prospectedByName: state.prospectedByName ?? "",
    score: state.score === null || state.score === undefined ? "" : String(state.score),
    decisionMakerName: state.decisionMakerName ?? "",
    decisionMakerRole: state.decisionMakerRole ?? "",
    listName: state.listName ?? "",
    country: state.country ?? "Brasil",
    language: state.language ?? "pt",
    currency: state.currency ?? "BRL",
  };
  for (const [field, value] of Object.entries(values)) {
    const column = columns[field];
    if (column !== undefined) row[column] = value;
  }
  return row;
}

/** Localiza o lead pelo ID do Lead numa aba já lida (valores crus). */
export function findLeadRow(
  values: string[][],
  externalLeadId: string,
): { rowIndex: number; headers: string[] } | null {
  if (values.length === 0) return null;
  const headers = values[0];
  const idColumn = resolveColumns(headers).externalLeadId;
  if (idColumn === undefined) return null;
  for (let i = 1; i < values.length; i++) {
    if ((values[i][idColumn] ?? "").trim() === externalLeadId.trim()) {
      return { rowIndex: i, headers };
    }
  }
  return null;
}

/** Letra da coluna (0 -> A, 26 -> AA) para montar ranges A1. */
export function columnLetter(index: number): string {
  let n = index;
  let letters = "";
  do {
    letters = String.fromCharCode(65 + (n % 26)) + letters;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return letters;
}
