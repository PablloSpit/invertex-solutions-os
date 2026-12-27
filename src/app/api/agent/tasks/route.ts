import { NextResponse } from "next/server";
import { canProviderExecuteGeneration } from "@/lib/domain/studio-generation";
import {
  AGENT_TASK_COLUMNS, authenticateAgent, requireAgentScope, publicTask, type AgentTaskRow,
} from "@/lib/server/agentAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/agent/tasks — fila da Muse dona da chave.
 * Só tarefas queued pedidas pelo dono (requested_by); tarefa de outra
 * pessoa nunca aparece. Authorization: Bearer <chave de agente>.
 * Padrão: tarefas de busca (vigias atuais intactos). Geração de sites do
 * Studio: ?type=site_generation. ?type=all lista os dois tipos. Site só
 * aparece para o executor dele: demonstrativo na chave da Muse, final de
 * cliente na chave do Claude Code (decisão de Pabllo, 26/12/2026).
 */
export async function GET(request: Request) {
  const auth = await authenticateAgent(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const scopeError = requireAgentScope(auth.agent, "tasks:read");
  if (scopeError) {
    return NextResponse.json(
      { ok: false, error: scopeError.error }, { status: scopeError.status });
  }
  const type = new URL(request.url).searchParams.get("type");
  let query = auth.client
    .from("search_tasks")
    .select(AGENT_TASK_COLUMNS)
    .eq("requested_by", auth.agent.profileId)
    .eq("status", "queued");
  if (type === "site_generation") query = query.eq("task_type", "site_generation");
  else if (type !== "all") query = query.eq("task_type", "search");
  const { data, error } = await query
    .order("created_at", { ascending: true })
    .limit(50);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  const tasks = ((data ?? []) as unknown as AgentTaskRow[])
    .filter((task) => canProviderExecuteGeneration(
      auth.agent.provider, task.task_type, task.filters))
    .map(publicTask);
  return NextResponse.json({ ok: true, owner: auth.agent.profileName, tasks });
}
