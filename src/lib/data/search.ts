import type { SupabaseClient } from "@supabase/supabase-js";
import { SEARCH_SOURCES, buildSocialSearchStrategy } from "../domain/search.ts";
import type { BatchStatus, Lead, SearchSource, TaskStatus } from "../domain/types.ts";
import { mapLeadRow, type LeadRow } from "./repositories.ts";
import { filterNewLeads, type LeadIdentity } from "../domain/leads.ts";
import {
  buildNfcTaskFilters, validateNfcSearch, type NfcSearchInput,
} from "../domain/nfc-search.ts";
import {
  buildOtimizacaoTaskFilters, validateOtimizacaoSearch, type OtimizacaoSearchInput,
} from "../domain/otimizacao-search.ts";
import {
  buildProximoLeadTaskFilters, validateProximoLead, type ProximoLeadInput,
} from "../domain/proximo-lead.ts";

/**
 * Fila real de buscas (ponte Muse) no Supabase.
 * Criar busca grava search_batches (em_execucao) + uma search_tasks por fonte;
 * a Muse assume a tarefa, executa e devolve leads aguardando_aprovacao no lote.
 * Aprovação usa a RPC approve_batch (trava com fonte rodando + elegibilidade)
 * e enfileira a sincronização de cada lead aprovado para a planilha CRM.
 * RLS: leitura usuário ativo; escrita papéis operacionais (admin_master/admin/
 * comercial/criador_sites/atendimento). Sem cliente, erro claro — nunca finge.
 */

export interface SearchTask {
  id: string;
  batchId: string | null;
  source: SearchSource | null;
  niche: string | null;
  country: string | null;
  state: string | null;
  city: string | null;
  quantity: number | null;
  status: TaskStatus;
  resultCount: number | null;
  errorMessage: string | null;
  filters: Record<string, unknown>;
  createdAt: string;
  finishedAt: string | null;
}

export interface SearchBatchInfo {
  id: string;
  origin: string;
  status: BatchStatus;
  createdAt: string;
  approvedAt: string | null;
}

export interface PendingLead extends Lead {
  batchId?: string;
}

export interface SearchState {
  tasks: SearchTask[];
  batches: SearchBatchInfo[];
  pendingLeads: PendingLead[];
  /** Leads de lotes (sem arquivados) para histórico de listas/nota média. */
  batchLeads?: PendingLead[];
  configured: boolean;
  error?: string;
}

export interface SourceQuantity {
  source: SearchSource;
  quantity: number;
}

export interface CreateSearchInput {
  sources: SourceQuantity[];
  niche: string;
  country: string;
  state?: string;
  city: string;
  /** Região inteira (ex.: rodar agendamento do Vale agora): fontes sociais
   *  varrem todas estas cidades, não só a prioritária. */
  regionCities?: string[];
  priorityCity?: string;
  /** Filtros extras da tarefa (ex.: criar lista: nota mínima/qualidade). */
  extraFilters?: Record<string, unknown>;
}

const NOT_CONFIGURED = "Supabase não conectado neste ambiente: nenhuma busca foi criada nem lida.";
export const RUNNING_TASK_STATUSES: TaskStatus[] = ["queued", "claimed", "running"];

interface TaskRow {
  id: string;
  batch_id: string | null;
  source: string | null;
  niche: string | null;
  country: string | null;
  state: string | null;
  city: string | null;
  quantity: number | null;
  status: string;
  result_count: number | null;
  error_message: string | null;
  filters?: Record<string, unknown> | null;
  created_at: string;
  finished_at: string | null;
}

const TASK_COLUMNS =
  "id,batch_id,source,niche,country,state,city,quantity,status,result_count,error_message,created_at,finished_at,filters";
const BATCH_COLUMNS = "id,origin,status,created_at,approved_at";
const PENDING_LEAD_COLUMNS =
  "id,company_name,niche,source,state,city,address,phone,email,website,instagram_url," +
  "last_activity_at,score,status,assigned_to,prospected_by,contacted_by,sold_by,claimed_at,attempts,last_contact_at," +
  "next_contact_at,external_lead_id,version,refusal_count,last_refusal_at,search_batch_id,notes,other_links";

const TASK_STATUSES = ["queued", "claimed", "running", "done", "partial", "error", "cancelled"] as const;
const BATCH_STATUSES = ["em_execucao", "aguardando_aprovacao", "aprovado", "descartado", "erro"] as const;
const SOURCES = SEARCH_SOURCES.map((s) => s.id) as readonly string[];

export function mapTaskRow(row: TaskRow): SearchTask {
  return {
    id: row.id,
    batchId: row.batch_id,
    source: row.source && SOURCES.includes(row.source) ? (row.source as SearchSource) : null,
    niche: row.niche,
    country: row.country,
    state: row.state,
    city: row.city,
    quantity: row.quantity,
    status: (TASK_STATUSES as readonly string[]).includes(row.status)
      ? (row.status as TaskStatus)
      : "error",
    resultCount: row.result_count,
    errorMessage: row.error_message,
    filters: row.filters ?? {},
    createdAt: row.created_at,
    finishedAt: row.finished_at,
  };
}

export function mapBatchRow(row: {
  id: string; origin: string; status: string; created_at: string; approved_at: string | null;
}): SearchBatchInfo {
  return {
    id: row.id,
    origin: row.origin,
    status: (BATCH_STATUSES as readonly string[]).includes(row.status)
      ? (row.status as BatchStatus)
      : "erro",
    createdAt: row.created_at,
    approvedAt: row.approved_at,
  };
}

/** Valida o formulário: fonte repetida soma não; cada fonte 1–30. */
export function validateCreateSearch(input: CreateSearchInput): string | null {
  const unique = new Map<SearchSource, number>();
  for (const item of input.sources) unique.set(item.source, item.quantity);
  if (unique.size === 0) return "Escolha pelo menos uma fonte.";
  for (const [source, quantity] of unique) {
    if (!SOURCES.includes(source)) return "Fonte inválida.";
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 30) {
      const label = SEARCH_SOURCES.find((s) => s.id === source)?.label ?? source;
      return `Quantidade de ${label} deve ser de 1 a 30, sem somar entre fontes.`;
    }
  }
  if (!input.niche.trim()) return "Informe o nicho da busca.";
  if (!input.country.trim()) return "Informe o país da busca.";
  if (!input.city.trim()) return "Informe a cidade da busca.";
  return null;
}

/** Trava de aprovação: alguma tarefa do lote ainda na fila/executando. */
export function batchHasRunningTask(tasks: SearchTask[], batchId: string): boolean {
  return tasks.some((t) => t.batchId === batchId && RUNNING_TASK_STATUSES.includes(t.status));
}

/** Agrupa leads aguardando aprovação por lote (sem lote vai para a chave ""). */
export function groupPendingByBatch(leads: PendingLead[]): Map<string, PendingLead[]> {
  const groups = new Map<string, PendingLead[]>();
  for (const lead of leads) {
    const key = lead.batchId ?? "";
    const list = groups.get(key) ?? [];
    list.push(lead);
    groups.set(key, list);
  }
  return groups;
}

export async function fetchSearchState(client: SupabaseClient | null): Promise<SearchState> {
  if (!client) return { tasks: [], batches: [], pendingLeads: [], configured: false };
  const [tasksRes, batchesRes, leadsRes, batchLeadsRes] = await Promise.all([
    client.from("search_tasks").select(TASK_COLUMNS).eq("task_type", "search")
      .order("created_at", { ascending: false }).limit(120),
    client.from("search_batches").select(BATCH_COLUMNS)
      .order("created_at", { ascending: false }).limit(40),
    client.from("leads").select(PENDING_LEAD_COLUMNS)
      .eq("status", "aguardando_aprovacao")
      .order("company_name", { ascending: true }).limit(500),
    client.from("leads").select(PENDING_LEAD_COLUMNS)
      .not("search_batch_id", "is", null).neq("status", "arquivado")
      .order("company_name", { ascending: true }).limit(1000),
  ]);
  const error = tasksRes.error ?? batchesRes.error ?? leadsRes.error
    ?? batchLeadsRes.error;
  if (error) return { tasks: [], batches: [], pendingLeads: [], configured: true, error: error.message };
  return {
    tasks: ((tasksRes.data ?? []) as unknown as TaskRow[]).map(mapTaskRow),
    batches: ((batchesRes.data ?? []) as never[]).map(mapBatchRow),
    pendingLeads: ((leadsRes.data ?? []) as unknown as (LeadRow & { search_batch_id: string | null })[])
      .map((row) => ({ ...mapLeadRow(row), batchId: row.search_batch_id ?? undefined })),
    batchLeads: ((batchLeadsRes.data ?? []) as unknown as (LeadRow & { search_batch_id: string | null })[])
      .map((row) => ({ ...mapLeadRow(row), batchId: row.search_batch_id ?? undefined })),
    configured: true,
  };
}

export interface CreateSearchResult {
  batchId?: string;
  taskCount?: number;
  error?: string;
}

/** Cria o lote em execução e uma tarefa por fonte na fila da Muse. */
export async function createSearch(
  client: SupabaseClient | null,
  input: CreateSearchInput,
): Promise<CreateSearchResult> {
  if (!client) return { error: NOT_CONFIGURED };
  const invalid = validateCreateSearch(input);
  if (invalid) return { error: invalid };
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) return { error: "Sessão expirada. Entre de novo para criar a busca." };

  const { data: batch, error: batchError } = await client
    .from("search_batches")
    .insert({ origin: "manual", status: "em_execucao", created_by: auth.user.id })
    .select("id")
    .single();
  if (batchError) return { error: batchError.message };

  const unique = [...new Map(input.sources.map((s) => [s.source, s.quantity])).entries()];
  const rows = unique.map(([source, quantity]) => {
    // Fontes sociais: sinônimos do nicho, todas as cidades da região,
    // direct/perfil como contato, cidade comprovada, atividade pelo
    // post/reel mais recente, exclusões e reposição (≤7 dias; FB 48h).
    const estrategiaBusca = buildSocialSearchStrategy({
      source, niche: input.niche, city: input.city, state: input.state,
      regionCities: input.regionCities, priorityCity: input.priorityCity,
      quantity,
    });
    return {
      batch_id: batch.id,
      task_type: "search",
      source,
      niche: input.niche.trim(),
      country: input.country.trim(),
      state: input.state?.trim() || null,
      city: input.city.trim(),
      quantity,
      filters: {
        regra: SEARCH_SOURCES.find((s) => s.id === source)?.rule ?? "",
        atividade_max_dias: source === "google_maps" ? null : source === "facebook" ? 2 : 7,
        contato_obrigatorio: true,
        sem_site_ou_sem_link_prioridade: true,
        deduplicar: true,
        // Anti-repetição: quem já existe no sistema nunca volta em busca nova,
        // inclusive bloqueado/nunca abordar/arquivado. A Muse consulta
        // POST /api/agent/check-leads antes de devolver qualquer lead.
        anti_repeticao: true,
        excluir_ja_existentes: true,
        consultar_chaves_antes_de_devolver: true,
        aprovacao_manual: true,
        oferta_maps_nfc_somente: ["São José dos Campos", "Jacareí"],
        ...(input.extraFilters ?? {}),
        ...(estrategiaBusca ? { estrategia_busca: estrategiaBusca } : {}),
      },
      status: "queued",
      requested_by: auth.user.id,
      idempotency_key: `search:${batch.id}:${source}`,
    };
  });
  const { error: tasksError } = await client.from("search_tasks").insert(rows);
  if (tasksError) {
    await client.from("search_batches").update({ status: "erro" }).eq("id", batch.id);
    return { error: `Lote criado, mas as tarefas não entraram na fila: ${tasksError.message}` };
  }
  return { batchId: batch.id, taskCount: rows.length };
}

/**
 * NFC Buscar: lote origin=nfc_buscar + UMA tarefa google_maps na fila da
 * Muse, com filtros de poucas avaliações/WhatsApp. Leads voltam aguardando
 * aprovação manual, marcados origem NFC; anti-repetição igual ao Buscar.
 */
export async function createNfcSearch(
  client: SupabaseClient | null,
  input: NfcSearchInput,
): Promise<CreateSearchResult> {
  if (!client) return { error: NOT_CONFIGURED };
  const invalid = validateNfcSearch(input);
  if (invalid) return { error: invalid };
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) return { error: "Sessão expirada. Entre de novo para criar a busca NFC." };

  const { data: batch, error: batchError } = await client
    .from("search_batches")
    .insert({ origin: "nfc_buscar", status: "em_execucao", created_by: auth.user.id })
    .select("id")
    .single();
  if (batchError) return { error: batchError.message };

  const { error: taskError } = await client.from("search_tasks").insert({
    batch_id: batch.id,
    task_type: "search",
    source: "google_maps",
    niche: input.niche.trim(),
    country: input.country.trim(),
    state: input.state?.trim() || null,
    city: input.city.trim(),
    quantity: input.quantity,
    filters: buildNfcTaskFilters(input),
    status: "queued",
    requested_by: auth.user.id,
    idempotency_key: `search:${batch.id}:google_maps:nfc`,
  });
  if (taskError) {
    await client.from("search_batches").update({ status: "erro" }).eq("id", batch.id);
    return { error: `Lote NFC criado, mas a tarefa não entrou na fila: ${taskError.message}` };
  }
  return { batchId: batch.id, taskCount: 1 };
}

/**
 * Otimização Buscar: lote origin=otimizacao_buscar + UMA tarefa google_maps
 * mirando perfil mal cuidado. Aprovação manual e anti-repetição iguais.
 */
export async function createOtimizacaoSearch(
  client: SupabaseClient | null,
  input: OtimizacaoSearchInput,
): Promise<CreateSearchResult> {
  if (!client) return { error: NOT_CONFIGURED };
  const invalid = validateOtimizacaoSearch(input);
  if (invalid) return { error: invalid };
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) return { error: "Sessão expirada. Entre de novo para criar a busca de otimização." };

  const { data: batch, error: batchError } = await client
    .from("search_batches")
    .insert({ origin: "otimizacao_buscar", status: "em_execucao", created_by: auth.user.id })
    .select("id")
    .single();
  if (batchError) return { error: batchError.message };

  const { error: taskError } = await client.from("search_tasks").insert({
    batch_id: batch.id,
    task_type: "search",
    source: "google_maps",
    niche: input.niche.trim(),
    country: input.country.trim(),
    state: input.state?.trim() || null,
    city: input.city.trim(),
    quantity: input.quantity,
    filters: buildOtimizacaoTaskFilters(input),
    status: "queued",
    requested_by: auth.user.id,
    idempotency_key: `search:${batch.id}:google_maps:otimizacao`,
  });
  if (taskError) {
    await client.from("search_batches").update({ status: "erro" }).eq("id", batch.id);
    return { error: `Lote de otimização criado, mas a tarefa não entrou na fila: ${taskError.message}` };
  }
  return { batchId: batch.id, taskCount: 1 };
}

/**
 * Próximo Lead: lote origin=proximo_lead + UMA tarefa google_maps na fila
 * da Muse, com localização atual e raio de 1 a 14 km. Leads voltam
 * aguardando aprovação manual, com coordenadas para a rota presencial.
 */
export async function createProximoLeadSearch(
  client: SupabaseClient | null,
  input: ProximoLeadInput,
): Promise<CreateSearchResult> {
  if (!client) return { error: NOT_CONFIGURED };
  const invalid = validateProximoLead(input);
  if (invalid) return { error: invalid };
  const { data: auth } = await client.auth.getUser();
  if (!auth.user) return { error: "Sessão expirada. Entre de novo para buscar o próximo lead." };

  const { data: batch, error: batchError } = await client
    .from("search_batches")
    .insert({ origin: "proximo_lead", status: "em_execucao", created_by: auth.user.id })
    .select("id")
    .single();
  if (batchError) return { error: batchError.message };

  const { error: taskError } = await client.from("search_tasks").insert({
    batch_id: batch.id,
    task_type: "search",
    source: "google_maps",
    niche: input.niche.trim(),
    country: "Brasil",
    state: null,
    city: "Localização atual",
    quantity: input.quantity,
    filters: buildProximoLeadTaskFilters(input),
    status: "queued",
    requested_by: auth.user.id,
    idempotency_key: `search:${batch.id}:google_maps:proximo_lead`,
  });
  if (taskError) {
    await client.from("search_batches").update({ status: "erro" }).eq("id", batch.id);
    return { error: `Lote criado, mas a tarefa não entrou na fila: ${taskError.message}` };
  }
  return { batchId: batch.id, taskCount: 1 };
}

/** Cancela somente tarefa ainda na fila (trava no próprio update). */
export async function cancelSearchTask(
  client: SupabaseClient | null,
  taskId: string,
): Promise<{ error?: string }> {
  if (!client) return { error: NOT_CONFIGURED };
  const { data, error } = await client
    .from("search_tasks")
    .update({ status: "cancelled", finished_at: new Date().toISOString() })
    .eq("id", taskId)
    .eq("status", "queued")
    .select("id")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "Esta tarefa já saiu da fila e não pode mais ser cancelada." };
  return {};
}

export interface BatchActionResult {
  approved?: number;
  discarded?: number;
  /** Candidatos descartados por já existirem no sistema (anti-repetição). */
  duplicates?: number;
  warning?: string;
  error?: string;
}

async function enqueueApprovedLeadSync(
  client: SupabaseClient,
  batchId: string,
  source?: SearchSource,
): Promise<string | undefined> {
  let query = client
    .from("leads")
    .select(PENDING_LEAD_COLUMNS)
    .eq("search_batch_id", batchId)
    .eq("status", "frio");
  if (source) query = query.eq("source", source);
  const { data, error } = await query.limit(500);
  if (error) return `Lote aprovado, mas não deu para ler os leads para a fila da planilha: ${error.message}`;
  const rows = (data ?? []) as unknown as (LeadRow & { search_batch_id: string | null })[];
  let failures = 0;
  for (const row of rows) {
    const { error: rpcError } = await client.rpc("enqueue_sheet_sync", {
      p_entity: "lead",
      p_entity_id: row.external_lead_id ?? row.id,
      p_destination: "crm",
      p_payload: {
        external_lead_id: row.external_lead_id,
        lead_id: row.id,
        company_name: row.company_name,
        niche: row.niche,
        source: row.source,
        state: row.state,
        city: row.city,
        phone: row.phone,
        email: row.email,
        website: row.website,
        instagram_url: row.instagram_url,
        status: row.status,
        attempts: row.attempts ?? 0,
        search_batch_id: batchId,
        event_type: "batch_approved",
        version: row.version,
      },
      p_idempotency_key: `lead:${row.id}:batch_approved:v${row.version ?? 0}`,
    });
    if (rpcError) failures += 1;
  }
  if (typeof window !== "undefined") {
    void fetch("/api/sync/kick", { method: "POST", keepalive: true }).catch(() => undefined);
  }
  return failures > 0
    ? `Lote aprovado, mas ${failures} lead(s) não entraram na fila de sincronização da planilha.`
    : undefined;
}


export interface ExistingLeadIdentity extends LeadIdentity {
  status: string;
  searchBatchId: string | null;
}

const IDENTITY_COLUMNS =
  "company_name,city,phone,email,instagram_url,website,external_lead_id,status,search_batch_id,other_links";

/**
 * Identidades de TODOS os leads existentes, qualquer status (inclusive
 * bloqueado, nunca abordar e arquivado) — base da anti-repetição.
 */
export async function fetchExistingLeadIdentities(
  client: SupabaseClient,
): Promise<{ identities: ExistingLeadIdentity[]; error?: string }> {
  const identities: ExistingLeadIdentity[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await client
      .from("leads").select(IDENTITY_COLUMNS)
      .order("created_at", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) return { identities: [], error: error.message };
    const rows = (data ?? []) as unknown as (Record<string, string | null> & {
      other_links?: Record<string, unknown> | null;
    })[];
    for (const row of rows) {
      identities.push({
        companyName: row.company_name, city: row.city, phone: row.phone,
        email: row.email, instagramUrl: row.instagram_url, website: row.website,
        externalLeadId: row.external_lead_id, status: row.status ?? "",
        searchBatchId: row.search_batch_id, otherLinks: row.other_links ?? null,
      });
    }
    if (rows.length < pageSize) break;
  }
  return { identities };
}

/**
 * Anti-repetição na aprovação: candidato que já existe fora do lote (ou
 * repete outro candidato) é arquivado como duplicado e nunca entra no CRM.
 * A RPC approve_batch repete a mesma checagem no banco (defesa em
 * profundidade); se esta leitura falhar, a RPC ainda barra.
 */
async function archiveDuplicateCandidates(
  client: SupabaseClient,
  batchId: string,
  source?: SearchSource,
): Promise<{ duplicates: number; warning?: string }> {
  let pendingQuery = client.from("leads").select(PENDING_LEAD_COLUMNS)
    .eq("search_batch_id", batchId).eq("status", "aguardando_aprovacao");
  if (source) pendingQuery = pendingQuery.eq("source", source);
  const [{ data: pendingRows, error: pendingError }, existing] = await Promise.all([
    pendingQuery.limit(500),
    fetchExistingLeadIdentities(client),
  ]);
  if (pendingError || existing.error) {
    return { duplicates: 0, warning: `Checagem de duplicados na tela falhou (${pendingError?.message ?? existing.error}); a trava do banco continua valendo.` };
  }
  const pending = ((pendingRows ?? []) as unknown as (LeadRow & { search_batch_id: string | null })[])
    .map(mapLeadRow);
  const outsideBatch = source ? existing.identities.filter((lead) => lead.status !== "aguardando_aprovacao" || lead.searchBatchId !== batchId) : existing.identities.filter((lead) => lead.searchBatchId !== batchId);
  const { duplicates } = filterNewLeads(pending, outsideBatch);
  if (duplicates.length === 0) return { duplicates: 0 };

  const { error: archiveError } = await client
    .from("leads").update({ status: "arquivado" })
    .in("id", duplicates.map((d) => d.lead.id))
    .eq("status", "aguardando_aprovacao");
  if (archiveError) {
    return { duplicates: 0, warning: `Duplicados não foram arquivados antes da aprovação: ${archiveError.message}` };
  }
  const { data: auth } = await client.auth.getUser();
  await client.from("lead_events").insert(duplicates.map((d) => ({
    lead_id: d.lead.id,
    event_type: "duplicate_discarded",
    actor_profile: auth.user?.id ?? null,
    detail: { matched_key_types: d.matchedKeyTypes, search_batch_id: batchId },
  })));
  return { duplicates: duplicates.length };
}

/**
 * Aprova o lote inteiro pela RPC (trava com fonte rodando + elegibilidade).
 * Inelegível que sobra aguardando é arquivado (descartado) e nunca entra na CRM.
 */
export async function approveSearchBatch(
  client: SupabaseClient | null,
  batchId: string,
  tasks: SearchTask[],
): Promise<BatchActionResult> {
  if (!client) return { error: NOT_CONFIGURED };
  if (batchHasRunningTask(tasks, batchId)) {
    return { error: "Aprovação bloqueada: ainda há fonte na fila ou em execução neste lote." };
  }
  const dedupe = await archiveDuplicateCandidates(client, batchId);
  // Sem fonte rodando, lote em_execucao (ex.: tarefas canceladas) passa a
  // aguardando_aprovacao, estado que a RPC exige para aprovar.
  await client.from("search_batches")
    .update({ status: "aguardando_aprovacao" })
    .eq("id", batchId)
    .eq("status", "em_execucao");
  const { data, error } = await client.rpc("approve_batch", { p_batch_id: batchId });
  if (error) return { error: error.message };
  const approved = typeof data === "number" ? data : 0;

  const { data: discardedRows, error: discardError } = await client
    .from("leads")
    .update({ status: "arquivado" })
    .eq("search_batch_id", batchId)
    .eq("status", "aguardando_aprovacao")
    .select("id");
  const warnings: string[] = [];
  if (dedupe.warning) warnings.push(dedupe.warning);
  if (discardError) warnings.push(`Inelegíveis não foram arquivados: ${discardError.message}`);
  const syncWarning = await enqueueApprovedLeadSync(client, batchId);
  if (syncWarning) warnings.push(syncWarning);
  return {
    approved,
    discarded: discardedRows?.length ?? 0,
    duplicates: dedupe.duplicates,
    warning: warnings.join(" ") || undefined,
  };
}

/** Descarta o lote inteiro: leads aguardando viram arquivado, nada vai à CRM. */
export async function discardSearchBatch(
  client: SupabaseClient | null,
  batchId: string,
  tasks: SearchTask[],
): Promise<BatchActionResult> {
  if (!client) return { error: NOT_CONFIGURED };
  if (batchHasRunningTask(tasks, batchId)) {
    return { error: "Descarte bloqueado: ainda há fonte na fila ou em execução neste lote. Cancele a tarefa antes." };
  }
  const { data: discardedRows, error: leadsError } = await client
    .from("leads")
    .update({ status: "arquivado" })
    .eq("search_batch_id", batchId)
    .eq("status", "aguardando_aprovacao")
    .select("id");
  if (leadsError) return { error: leadsError.message };
  const { error: batchError } = await client
    .from("search_batches")
    .update({ status: "descartado" })
    .eq("id", batchId)
    .in("status", ["em_execucao", "aguardando_aprovacao"]);
  if (batchError) return { error: batchError.message };
  return { discarded: discardedRows?.length ?? 0 };
}

/** Fonte ainda na fila/executando dentro do lote. */
export function batchSourceRunning(tasks: SearchTask[], batchId: string, source: SearchSource): boolean {
  return tasks.some((t) => t.batchId === batchId && t.source === source && RUNNING_TASK_STATUSES.includes(t.status));
}

/**
 * Aprova só uma fonte do lote (aba da fonte): os leads dela viram frios e
 * vão para Leads/Puxar leads; as outras fontes seguem aguardando no card.
 * Fonte já terminada pode aprovar mesmo com outra ainda rodando.
 */
export async function approveSearchBatchSource(
  client: SupabaseClient | null,
  batchId: string,
  source: SearchSource,
  tasks: SearchTask[],
): Promise<BatchActionResult> {
  if (!client) return { error: NOT_CONFIGURED };
  if (batchSourceRunning(tasks, batchId, source)) {
    return { error: "Esta fonte ainda está rodando; aprove quando ela terminar." };
  }
  const dedupe = await archiveDuplicateCandidates(client, batchId, source);
  await client.from("search_batches")
    .update({ status: "aguardando_aprovacao" })
    .eq("id", batchId).eq("status", "em_execucao");
  const { data, error } = await client.rpc("approve_batch_source", {
    p_batch_id: batchId, p_source: source,
  });
  if (error) return { error: error.message };
  const approved = typeof data === "number" ? data : 0;
  const { data: discardedRows, error: discardError } = await client
    .from("leads").update({ status: "arquivado" })
    .eq("search_batch_id", batchId).eq("source", source)
    .eq("status", "aguardando_aprovacao").select("id");
  const warnings: string[] = [];
  if (dedupe.warning) warnings.push(dedupe.warning);
  if (discardError) warnings.push(`Inelegíveis não foram arquivados: ${discardError.message}`);
  const syncWarning = await enqueueApprovedLeadSync(client, batchId, source);
  if (syncWarning) warnings.push(syncWarning);
  return { approved, discarded: discardedRows?.length ?? 0, duplicates: dedupe.duplicates, warning: warnings.join(" ") || undefined };
}

/** Descarta só uma fonte do lote; as outras seguem aguardando. */
export async function discardSearchBatchSource(
  client: SupabaseClient | null,
  batchId: string,
  source: SearchSource,
  tasks: SearchTask[],
): Promise<BatchActionResult> {
  if (!client) return { error: NOT_CONFIGURED };
  if (batchSourceRunning(tasks, batchId, source)) {
    return { error: "Esta fonte ainda está rodando; descarte quando ela terminar ou cancele a tarefa." };
  }
  const { data: discardedRows, error: leadsError } = await client
    .from("leads").update({ status: "arquivado" })
    .eq("search_batch_id", batchId).eq("source", source)
    .eq("status", "aguardando_aprovacao").select("id");
  if (leadsError) return { error: leadsError.message };
  // Sem nenhum aguardando, o lote fecha: aprovado se algo entrou, senão descartado.
  const { count } = await client.from("leads")
    .select("id", { count: "exact", head: true })
    .eq("search_batch_id", batchId).eq("status", "aguardando_aprovacao");
  if ((count ?? 0) === 0 && !batchHasRunningTask(tasks, batchId)) {
    const { count: approvedCount } = await client.from("leads")
      .select("id", { count: "exact", head: true })
      .eq("search_batch_id", batchId).eq("status", "frio");
    await client.from("search_batches")
      .update({ status: (approvedCount ?? 0) > 0 ? "aprovado" : "descartado" })
      .eq("id", batchId).in("status", ["em_execucao", "aguardando_aprovacao"]);
  }
  return { discarded: discardedRows?.length ?? 0 };
}
