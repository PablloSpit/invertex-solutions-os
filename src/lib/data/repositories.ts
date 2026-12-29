import { withAccountNames } from "./personNames.ts";
import { isGenericPersonName, personDisplayName } from "../domain/partner.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lead, LeadStatus, SearchBatch, SearchSource } from "@/lib/domain/types";
import type { MuseTask } from "@/lib/domain/search";
import type { SyncJob } from "@/lib/domain/sync";
import { leadActionPatch, type LeadAction } from "../domain/leads.ts";
import { fireNotificationEvent } from "../client/pushClient.ts";
import { isOtimizacaoLead } from "../domain/otimizacao-search.ts";
import { ensureOtimizacaoFromLead } from "./otimizacaoGoogle.ts";

/**
 * Camada de dados preparada para o Supabase real.
 * Sem cliente configurado, toda leitura devolve estado vazio honesto e toda
 * escrita devolve erro claro — nunca finge que salvou.
 */
export interface DataResult<T> {
  data: T;
  configured: boolean;
  error?: string;
}


/** Linha da tabela public.leads (snake_case), conforme migration 202612160001. */
export interface LeadRow {
  id: string;
  company_name: string;
  niche: string | null;
  source: string | null;
  state: string | null;
  city: string | null;
  address?: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  instagram_url: string | null;
  last_activity_at: string | null;
  score: number | null;
  status: string;
  assigned_to: string | null;
  prospected_by?: string | null;
  contacted_by?: string | null;
  sold_by?: string | null;
  claimed_at: string | null;
  external_lead_id: string | null;
  version: number | null;
  attempts: number | null;
  last_contact_at: string | null;
  next_contact_at: string | null;
  refusal_count: number | null;
  last_refusal_at: string | null;
  created_at?: string | null;
  notes?: string | null;
  other_links?: Record<string, unknown> | null;
}

const LEAD_SOURCES = ["google_maps", "instagram", "threads", "facebook", "google", "manual", "planilha"] as const;
const LEAD_STATUSES = [
  "aguardando_aprovacao", "frio", "morno", "quente", "enviado", "respondeu", "interessado",
  "em_negociacao", "fechado", "sem_interesse", "bloqueado", "nunca_abordar", "arquivado",
] as const;

/** Converte a linha do Supabase para o tipo Lead do domínio, sem inventar valores. */
export function mapLeadRow(row: LeadRow): Lead {
  return {
    id: row.id,
    companyName: row.company_name,
    niche: row.niche ?? undefined,
    source: (LEAD_SOURCES as readonly string[]).includes(row.source ?? "")
      ? (row.source as SearchSource | "manual" | "planilha")
      : "planilha",
    city: row.city ?? undefined,
    country: typeof row.other_links?.pais === "string" ? row.other_links.pais : undefined,
    countryCode: typeof row.other_links?.pais_codigo === "string" ? row.other_links.pais_codigo : undefined,
    state: row.state ?? undefined,
    address: row.address ?? undefined,
    phone: row.phone ?? undefined,
    email: row.email ?? undefined,
    instagramUrl: row.instagram_url ?? undefined,
    website: row.website ?? undefined,
    lastActivityAt: row.last_activity_at,
    score: row.score ?? undefined,
    status: (LEAD_STATUSES as readonly string[]).includes(row.status)
      ? (row.status as LeadStatus)
      : "frio",
    assignedTo: row.assigned_to,
    prospectedBy: row.prospected_by ?? null,
    contactedBy: row.contacted_by ?? null,
    soldBy: row.sold_by ?? null,
    claimedAt: row.claimed_at,
    externalLeadId: row.external_lead_id,
    version: row.version ?? undefined,
    attempts: row.attempts ?? 0,
    lastContactAt: row.last_contact_at,
    nextContactAt: row.next_contact_at,
    refusalCount: row.refusal_count ?? 0,
    lastRefusalAt: row.last_refusal_at,
    createdAt: row.created_at ?? null,
    notes: row.notes ?? null,
    otherLinks: row.other_links ?? null,
  };
}

const LEAD_COLUMNS =
  "id,company_name,niche,source,state,city,address,phone,email,website,instagram_url," +
  "last_activity_at,score,status,assigned_to,prospected_by,contacted_by,sold_by,claimed_at,attempts,last_contact_at,next_contact_at,external_lead_id,version,refusal_count,last_refusal_at,created_at,notes,other_links";


export interface Person { id: string; fullName: string; profileId: string | null }
export interface LeadActionResult {
  lead?: Lead;
  configured: boolean;
  error?: string;
  /** Lead gravado, mas evento/fila falhou: a tela mostra sem fingir sucesso total. */
  warning?: string;
}

const NOT_CONFIGURED = "Supabase não conectado neste ambiente: nada foi lido nem salvo.";

export function createRepositories(client: SupabaseClient | null) {
  const configured = client !== null;

  async function list<T>(table: string, empty: T, orderColumn = "created_at"): Promise<DataResult<T>> {
    if (!client) return { data: empty, configured: false };
    const { data, error } = await client.from(table).select("*")
      .order(orderColumn, { ascending: false }).order("id").limit(500);
    if (error) return { data: empty, configured: true, error: error.message };
    return { data: (data ?? empty) as T, configured: true };
  }

  async function insert(table: string, row: Record<string, unknown>): Promise<DataResult<null>> {
    if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
    const { error } = await client.from(table).insert(row);
    return error
      ? { data: null, configured: true, error: error.message }
      : { data: null, configured: true };
  }


  /** Pessoa (public.people) do usuário logado; cria na primeira ação, sem inventar sócio. */
  async function ensureCurrentPerson(): Promise<{ person?: Person; profileId?: string; error?: string }> {
    if (!client) return { error: NOT_CONFIGURED };
    const { data: auth } = await client.auth.getUser();
    const user = auth.user;
    if (!user) return { error: "Sessão expirada. Entre de novo para registrar a ação." };
    const { data: existing, error: readError } = await client
      .from("people").select("id,full_name,profile_id").eq("profile_id", user.id).maybeSingle();
    if (readError) return { error: readError.message };
    if (existing) {
      let fullName: string = existing.full_name;
      if (isGenericPersonName(fullName)) {
        // Pessoa gravada sem nome próprio: recebe o nome da conta dona dela.
        const named = personDisplayName(null, user.user_metadata?.full_name, user.email);
        const { error: nameError } = await client.from("people")
          .update({ full_name: named }).eq("id", existing.id);
        if (!nameError) fullName = named;
      }
      return { person: { id: existing.id, fullName, profileId: existing.profile_id }, profileId: user.id };
    }
    const { data: profile } = await client.from("profiles").select("full_name,email").eq("id", user.id).maybeSingle();
    const fullName = profile?.full_name || user.user_metadata?.full_name || profile?.email || user.email || "Equipe";
    const { data: created, error: insertError } = await client
      .from("people").insert({ profile_id: user.id, full_name: fullName }).select("id,full_name,profile_id").single();
    if (insertError) return { error: insertError.message };
    return { person: { id: created.id, fullName: created.full_name, profileId: created.profile_id }, profileId: user.id };
  }

  /** Enfileira a sincronização para a planilha CRM (worker é etapa seguinte). */
  async function enqueueLeadSync(lead: Lead, eventType: string): Promise<string | undefined> {
    if (!client) return NOT_CONFIGURED;
    const { error } = await client.rpc("enqueue_sheet_sync", {
      p_entity: "lead",
      p_entity_id: lead.externalLeadId ?? lead.id,
      p_destination: "crm",
      p_payload: {
        external_lead_id: lead.externalLeadId ?? null,
        lead_id: lead.id,
        company_name: lead.companyName,
        status: lead.status,
        attempts: lead.attempts,
        assigned_to: lead.assignedTo ?? null,
        claimed_at: lead.claimedAt ?? null,
        last_contact_at: lead.lastContactAt ?? null,
        next_contact_at: lead.nextContactAt ?? null,
        refusal_count: lead.refusalCount ?? 0,
        last_refusal_at: lead.lastRefusalAt ?? null,
        event_type: eventType,
        version: lead.version ?? null,
      },
      p_idempotency_key: `lead:${lead.id}:${eventType}:v${lead.version ?? 0}`,
    });
    if (error) return `Lead gravado, mas a fila de sincronização da planilha falhou: ${error.message}`;
    // Disparo imediato do worker (fire-and-forget, sem segredo no cliente):
    // a rota /api/sync/kick autentica pela sessão e processa no servidor.
    // Se o ambiente ainda não tem a ponte configurada, o job fica na fila
    // para o cron de 2h — a ação do lead não é bloqueada por isso.
    if (typeof window !== "undefined") {
      void fetch("/api/sync/kick", { method: "POST", keepalive: true }).catch(() => undefined);
    }
    return undefined;
  }

  async function claimLeadReal(lead: Lead): Promise<LeadActionResult> {
    if (!client) return { configured: false, error: NOT_CONFIGURED };
    const { person, error } = await ensureCurrentPerson();
    if (!person) return { configured: true, error };
    const { data, error: rpcError } = await client.rpc("claim_lead", {
      p_lead_id: lead.id, p_person_id: person.id,
    });
    if (rpcError) return { configured: true, error: rpcError.message };
    const updated = mapLeadRow(data as LeadRow);
    const warning = await enqueueLeadSync(updated, "claimed");
    return { lead: updated, configured: true, warning };
  }

  async function applyLeadAction(lead: Lead, action: LeadAction): Promise<LeadActionResult> {
    if (!client) return { configured: false, error: NOT_CONFIGURED };
    const nowIso = new Date().toISOString();
    const patchResult = leadActionPatch(lead, action, nowIso);
    if (!patchResult.ok) return { configured: true, error: patchResult.error };
    const patch = patchResult.value;
    const { person, profileId, error: personError } = await ensureCurrentPerson();
    if (!person) return { configured: true, error: personError };

    let query = client.from("leads").update({
      status: patch.status,
      attempts: patch.attempts,
      last_contact_at: patch.lastContactAt,
      next_contact_at: patch.nextContactAt,
      assigned_to: patch.assignedTo,
      claimed_at: patch.claimedAt,
      refusal_count: patch.refusalCount,
      last_refusal_at: patch.lastRefusalAt,
      ...(action === "marcar_enviado" ? { contacted_by: person.id } : {}),
      version: (lead.version ?? 1) + 1,
    }).eq("id", lead.id);
    // Trava otimista: se outra pessoa alterou no meio, não sobrescreve.
    if (lead.version != null) query = query.eq("version", lead.version);
    const { data, error } = await query.select(LEAD_COLUMNS).maybeSingle();
    if (error) return { configured: true, error: error.message };
    if (!data) return { configured: true, error: "Este lead foi alterado por outra pessoa agora. Recarregue a lista e tente de novo." };
    const updated = mapLeadRow(data as unknown as LeadRow);

    const warnings: string[] = [];
    const { error: eventError } = await client.from("lead_events").insert({
      lead_id: lead.id,
      event_type: patch.eventType,
      actor_profile: profileId ?? null,
      actor_person: person.id,
      detail: { from_status: lead.status, to_status: updated.status, attempts: updated.attempts, refusal_count: updated.refusalCount ?? 0 },
    });
    if (eventError) warnings.push(`Lead gravado, mas o evento no histórico falhou: ${eventError.message}`);
    const syncWarning = await enqueueLeadSync(updated, patch.eventType);
    if (syncWarning) warnings.push(syncWarning);
    if (updated.status === "respondeu" || updated.status === "interessado") {
      fireNotificationEvent({ type: "lead", leadId: updated.id, status: updated.status });
    }
    // Interligação Otimização Buscar → Otimização Google: lead de
    // otimização interessado cai automaticamente na operação, com nome,
    // estabelecimento, cidade, avaliações e problemas do perfil.
    if (updated.status === "interessado" && isOtimizacaoLead(updated)) {
      const ficha = await ensureOtimizacaoFromLead(client, {
        lead: updated, stage: "interessado",
      });
      if (ficha.error) {
        warnings.push(`Interesse gravado, mas criar a ficha na Otimização Google falhou: ${ficha.error}`);
      } else if (ficha.warning) {
        warnings.push(ficha.warning);
      }
    }
    return { lead: updated, configured: true, warning: warnings.join(" ") || undefined };
  }

  return {
    configured,
    listLeads: async (): Promise<DataResult<Lead[]>> => {
      if (!client) return { data: [], configured: false };
      const pageSize = 1000;
      const leads: Lead[] = [];
      for (let from = 0; ; from += pageSize) {
        const { data, error } = await client
          .from("leads")
          .select(LEAD_COLUMNS)
          .order("company_name", { ascending: true })
          .range(from, from + pageSize - 1);
        if (error) return { data: [], configured: true, error: error.message };
        const rows = (data ?? []) as unknown as LeadRow[];
        leads.push(...rows.map(mapLeadRow));
        if (rows.length < pageSize) break;
      }
      return { data: leads, configured: true };
    },
    listPeople: async (): Promise<DataResult<Person[]>> => {
      if (!client) return { data: [], configured: false };
      const { data, error } = await client.from("people").select("id,full_name,profile_id").order("full_name");
      if (error) return { data: [], configured: true, error: error.message };
      return { data: (await withAccountNames(client, (data ?? []) as {
        id: string; full_name: string; profile_id: string | null;
      }[])).map((r) => ({ id: r.id, fullName: r.full_name, profileId: r.profile_id })), configured: true };
    },
    claimLead: claimLeadReal,
    /** Papel do usuário logado (para mostrar ações só de ADM Master). */
    currentRole: async (): Promise<string | null> => {
      if (!client) return null;
      const { data: auth } = await client.auth.getUser();
      if (!auth.user) return null;
      const { data } = await client.from("profiles").select("role,status").eq("id", auth.user.id).maybeSingle();
      return data?.status === "active" ? (data.role as string) : null;
    },
    /** Apaga em massa os frios não chamados (RPC só ADM Master). */
    deleteColdLeads: async (): Promise<{ deleted: number; configured: boolean; error?: string }> => {
      if (!client) return { deleted: 0, configured: false, error: NOT_CONFIGURED };
      const { data, error } = await client.rpc("delete_cold_leads");
      if (error) return { deleted: 0, configured: true, error: error.message };
      if (typeof window !== "undefined") {
        void fetch("/api/sync/kick", { method: "POST", keepalive: true }).catch(() => undefined);
      }
      return { deleted: typeof data === "number" ? data : 0, configured: true };
    },
    /** Limpa TODOS os leads (RPC só ADM Master), inclusive enviados. */
    deleteAllLeads: async (): Promise<{ deleted: number; configured: boolean; error?: string }> => {
      if (!client) return { deleted: 0, configured: false, error: NOT_CONFIGURED };
      const { data, error } = await client.rpc("delete_all_leads");
      if (error) return { deleted: 0, configured: true, error: error.message };
      if (typeof window !== "undefined") {
        void fetch("/api/sync/kick", { method: "POST", keepalive: true }).catch(() => undefined);
      }
      return { deleted: typeof data === "number" ? data : 0, configured: true };
    },
    applyLeadAction,
    listBatches: () => list<SearchBatch[]>("search_batches", []),
    listSearchTasks: () => list<MuseTask[]>("search_tasks", []),
    listSyncQueue: () => list<SyncJob[]>("sheet_sync_queue", []),
    listProjects: () => list<Record<string, unknown>[]>("projects", []),
    listClients: () => list<Record<string, unknown>[]>("clients", []),
    listNotifications: () => list<Record<string, unknown>[]>("notifications", []),
    listAudit: () => list<Record<string, unknown>[]>("audit_log", []),
    enqueueSearchTask: (task: MuseTask, batchId: string) =>
      insert("search_tasks", {
        batch_id: batchId,
        task_type: task.type,
        source: task.source ?? null,
        status: "queued",
        idempotency_key: task.idempotencyKey,
      }),
    enqueueSheetSync: (job: SyncJob, destination: "crm" | "financeiro" = "crm") =>
      insert("sheet_sync_queue", {
        entity: job.eventType,
        entity_id: job.entityId,
        operation: "upsert",
        destination,
        idempotency_key: job.idempotencyKey,
        payload: job.payload,
        status: "pending",
      }),
    saveProjectMarkdown: (projectId: string, title: string, content: string, version: number) =>
      insert("project_markdowns", { project_id: projectId, kind: "projeto", title, content, version }),
    inviteUser: (email: string, role: string) => insert("user_invites", { email, role, status: "pending" }),
  };
}

export type Repositories = ReturnType<typeof createRepositories>;
