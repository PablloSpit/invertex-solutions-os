import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lead, SearchBatch } from "@/lib/domain/types";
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
    listLeads: () => list<Lead[]>("leads", []),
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
