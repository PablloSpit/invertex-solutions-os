import { NextResponse } from "next/server";
import {
  AGENT_TASK_COLUMNS, authenticateAgent, requireAgentScope, publicTask, type AgentTaskRow,
} from "@/lib/server/agentAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/agent/tasks — fila da Muse dona da chave.
 * Só tarefas queued pedidas pelo dono (requested_by); tarefa de outra
 * pessoa nunca aparece. Authorization: Bearer <chave de agente>.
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
  const { data, error } = await auth.client
    .from("search_tasks")
    .select(AGENT_TASK_COLUMNS)
    .eq("requested_by", auth.agent.profileId)
    .eq("status", "queued")
    .eq("task_type", "search")
    .order("created_at", { ascending: true })
    .limit(50);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  const tasks = ((data ?? []) as unknown as AgentTaskRow[]).map(publicTask);
  return NextResponse.json({ ok: true, owner: auth.agent.profileName, tasks });
}
