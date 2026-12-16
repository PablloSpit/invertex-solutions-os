import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lead, LeadStatus, SearchBatch, SearchSource } from "@/lib/domain/types";
import type { MuseTask } from "@/lib/domain/search";
import type { SyncJob } from "@/lib/domain/sync";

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
  phone: string | null;
  email: string | null;
  website: string | null;
  instagram_url: string | null;
  last_activity_at: string | null;
  score: number | null;
  status: string;
  assigned_to: string | null;
  claimed_at: string | null;
  attempts: number | null;
  last_contact_at: string | null;
  next_contact_at: string | null;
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
    state: row.state ?? undefined,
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
    claimedAt: row.claimed_at,
    attempts: row.attempts ?? 0,
    lastContactAt: row.last_contact_at,
    nextContactAt: row.next_contact_at,
  };
}

const LEAD_COLUMNS =
  "id,company_name,niche,source,state,city,phone,email,website,instagram_url," +
  "last_activity_at,score,status,assigned_to,claimed_at,attempts,last_contact_at,next_contact_at";

const NOT_CONFIGURED = "Supabase não conectado neste ambiente: nada foi lido nem salvo.";

export function createRepositories(client: SupabaseClient | null) {
  const configured = client !== null;

  async function list<T>(table: string, empty: T, orderColumn = "created_at"): Promise<DataResult<T>> {
    if (!client) return { data: empty, configured: false };
    const { data, error } = await client.from(table).select("*").order(orderColumn, { ascending: false }).limit(500);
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
