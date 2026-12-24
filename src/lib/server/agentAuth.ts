import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  agentKeyExpired, hasAgentScope, normalizeAgentProvider,
  normalizeAgentScopes, parseBearerKey,
  type AgentProvider, type AgentScope,
} from "@/lib/domain/agentBridge";

/**
 * Autenticação da ponte das Muses (somente servidor).
 * Bearer <chave> -> SHA-256 -> agent_keys (service_role, sem policy para
 * cliente). Chave revogada, dono inativo ou formato inválido = 401.
 * Sem env do servidor, 503 honesto — nunca finge autenticação.
 */

export interface AgentIdentity {
  keyId: string;
  profileId: string;
  profileName: string | null;
  role: string;
  provider: AgentProvider;
  scopes: AgentScope[];
}

export type AgentAuthResult =
  | { ok: true; client: SupabaseClient; agent: AgentIdentity }
  | { ok: false; status: number; error: string };

export function hashAgentKey(key: string): string {
  return createHash("sha256").update(key, "utf8").digest("hex");
}

export function agentServiceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || url.includes("exemplo.supabase.co") || !serviceRoleKey) return null;
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function authenticateAgent(request: Request): Promise<AgentAuthResult> {
  const key = parseBearerKey(request.headers.get("authorization"));
  if (!key) {
    return { ok: false, status: 401, error: "Chave de agente ausente ou inválida." };
  }
  const client = agentServiceClient();
  if (!client) {
    return {
      ok: false, status: 503,
      error: "Ponte não configurada no servidor (SUPABASE_SERVICE_ROLE_KEY).",
    };
  }
  // Provedor/escopos/validade: migration 032. Sem ela, chave antiga
  // continua valendo com o padrão (Muse, ler + trabalhar).
  interface KeyRow {
    id: string; profile_id: string; revoked_at: string | null;
    provider?: string | null; scopes?: string[] | null;
    expires_at?: string | null;
  }
  let row: KeyRow | null = null;
  const extended = await client
    .from("agent_keys")
    .select("id,profile_id,revoked_at,provider,scopes,expires_at")
    .eq("key_hash", hashAgentKey(key))
    .maybeSingle();
  if (!extended.error) {
    row = extended.data as KeyRow | null;
  } else {
    const basic = await client
      .from("agent_keys")
      .select("id,profile_id,revoked_at")
      .eq("key_hash", hashAgentKey(key))
      .maybeSingle();
    if (basic.error) return { ok: false, status: 500, error: basic.error.message };
    row = basic.data as KeyRow | null;
  }
  if (!row || row.revoked_at) {
    return { ok: false, status: 401, error: "Chave de agente inválida ou revogada." };
  }
  if (agentKeyExpired(row.expires_at, new Date().toISOString())) {
    return { ok: false, status: 401, error: "Chave de agente vencida. Gere uma nova em Usuários." };
  }
  const { data: profile, error: profileError } = await client
    .from("profiles")
    .select("id,full_name,role,status")
    .eq("id", row.profile_id)
    .maybeSingle();
  if (profileError) return { ok: false, status: 500, error: profileError.message };
  if (!profile || profile.status !== "active") {
    return { ok: false, status: 403, error: "Dono da chave sem acesso ativo." };
  }
  // Último uso é registro, não pode derrubar a chamada.
  await client.from("agent_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", row.id);
  return {
    ok: true,
    client,
    agent: {
      keyId: row.id,
      profileId: profile.id,
      profileName: profile.full_name,
      role: profile.role,
      provider: normalizeAgentProvider(row.provider),
      scopes: normalizeAgentScopes(row.scopes),
    },
  };
}

export interface AgentTaskRow {
  id: string;
  batch_id: string | null;
  task_type: string;
  source: string | null;
  niche: string | null;
  country: string | null;
  state: string | null;
  city: string | null;
  quantity: number | null;
  filters: Record<string, unknown>;
  status: string;
  requested_by: string | null;
  claimed_by: string | null;
  result_count: number | null;
  created_at: string;
}

export const AGENT_TASK_COLUMNS =
  "id,batch_id,task_type,source,niche,country,state,city,quantity,filters,status,requested_by,claimed_by,result_count,created_at";

export function publicTask(task: AgentTaskRow) {
  return {
    id: task.id,
    batchId: task.batch_id,
    taskType: task.task_type ?? "search",
    source: task.source,
    niche: task.niche,
    country: task.country,
    state: task.state,
    city: task.city,
    quantity: task.quantity,
    filters: task.filters ?? {},
    status: task.status,
    resultCount: task.result_count,
    createdAt: task.created_at,
  };
}

/**
 * Tarefa do dono da chave. Tarefa de outra pessoa responde como
 * inexistente (404) — a chave não descobre nem acessa fila alheia.
 */
export async function fetchOwnedTask(
  client: SupabaseClient, agent: AgentIdentity, taskId: string,
): Promise<{ task?: AgentTaskRow; status?: number; error?: string }> {
  const { data, error } = await client
    .from("search_tasks").select(AGENT_TASK_COLUMNS).eq("id", taskId).maybeSingle();
  if (error) return { status: 500, error: error.message };
  const task = data as unknown as AgentTaskRow | null;
  if (!task || task.requested_by !== agent.profileId) {
    return { status: 404, error: "Tarefa não encontrada na sua fila." };
  }
  return { task };
}

/** Pessoa (public.people) do dono da chave; cria na primeira devolução. */
export async function resolveOwnerPerson(
  client: SupabaseClient, agent: AgentIdentity,
): Promise<{ personId?: string; error?: string }> {
  const { data: existing, error } = await client
    .from("people").select("id").eq("profile_id", agent.profileId).maybeSingle();
  if (error) return { error: error.message };
  if (existing) return { personId: existing.id };
  const { data: created, error: insertError } = await client
    .from("people")
    .insert({ profile_id: agent.profileId, full_name: agent.profileName ?? "Equipe" })
    .select("id").single();
  if (insertError) return { error: insertError.message };
  return { personId: created.id };
}

/**
 * Quando nenhuma tarefa do lote está na fila/executando, o lote sai de
 * em_execucao: aguardando_aprovacao se há lead devolvido, senão erro.
 */
export async function settleBatch(client: SupabaseClient, batchId: string | null) {
  if (!batchId) return;
  const { data: active } = await client
    .from("search_tasks").select("id")
    .eq("batch_id", batchId)
    .in("status", ["queued", "claimed", "running"])
    .limit(1);
  if (active && active.length > 0) return;
  const { count } = await client
    .from("leads").select("id", { count: "exact", head: true })
    .eq("search_batch_id", batchId)
    .eq("status", "aguardando_aprovacao");
  await client.from("search_batches")
    .update({ status: (count ?? 0) > 0 ? "aguardando_aprovacao" : "erro" })
    .eq("id", batchId)
    .eq("status", "em_execucao");
}

/** Escopo da chave: sem ele, 403 — a chave não ganha acesso maior que o gerado. */
export function requireAgentScope(
  agent: AgentIdentity, scope: AgentScope,
): { status: number; error: string } | null {
  if (hasAgentScope(agent.scopes, scope)) return null;
  return { status: 403, error: "Esta chave não tem permissão para esta ação." };
}
