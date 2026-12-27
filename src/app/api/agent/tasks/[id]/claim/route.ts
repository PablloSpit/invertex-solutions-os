import { NextResponse } from "next/server";
import { canClaimTask } from "@/lib/domain/agentBridge";
import {
  canProviderExecuteGeneration, generationExecutorError,
  taskGenerationExecutor,
} from "@/lib/domain/studio-generation";
import {
  AGENT_TASK_COLUMNS, authenticateAgent, requireAgentScope, fetchOwnedTask, publicTask,
  type AgentTaskRow,
} from "@/lib/server/agentAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/agent/tasks/:id/claim — a IA assume tarefa da própria fila.
 * Trava atômica: só sai de queued uma vez; tarefa de outra pessoa = 404.
 * Site do Studio só o executor assume: demonstrativo = Muse, final de
 * cliente = Claude Code; provedor errado recebe 403 em português.
 */
export async function POST(
  request: Request, { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authenticateAgent(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const scopeError = requireAgentScope(auth.agent, "tasks:work");
  if (scopeError) {
    return NextResponse.json(
      { ok: false, error: scopeError.error }, { status: scopeError.status });
  }
  const { id } = await params;
  const found = await fetchOwnedTask(auth.client, auth.agent, id);
  if (!found.task) {
    return NextResponse.json(
      { ok: false, error: found.error }, { status: found.status ?? 404 },
    );
  }
  const executor = taskGenerationExecutor(
    found.task.task_type, found.task.filters);
  if (!canProviderExecuteGeneration(
    auth.agent.provider, found.task.task_type, found.task.filters)) {
    return NextResponse.json(
      { ok: false, error: generationExecutorError(executor ?? "muse") },
      { status: 403 },
    );
  }
  const scope = {
    requestedBy: found.task.requested_by,
    status: found.task.status,
    claimedBy: found.task.claimed_by,
  };
  if (!canClaimTask(auth.agent.profileId, scope)) {
    return NextResponse.json(
      { ok: false, error: `Tarefa não está na fila (status ${found.task.status}).` },
      { status: 409 },
    );
  }
  const now = new Date().toISOString();
  const { data, error } = await auth.client
    .from("search_tasks")
    .update({
      status: "claimed",
      claimed_by: `agent:${auth.agent.keyId}`,
      claimed_at: now,
      started_at: now,
    })
    .eq("id", id)
    .eq("requested_by", auth.agent.profileId)
    .eq("status", "queued")
    .select(AGENT_TASK_COLUMNS)
    .maybeSingle();
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  if (!data) {
    return NextResponse.json(
      { ok: false, error: "Tarefa já foi assumida." }, { status: 409 },
    );
  }
  // Geração de site assumida: Studio mostra "Gerando" na hora.
  const claimed = data as unknown as AgentTaskRow;
  if (claimed.task_type === "site_generation"
    && typeof claimed.filters?.generation_id === "string") {
    await auth.client.from("studio_site_generations")
      .update({ status: "gerando" })
      .eq("id", claimed.filters.generation_id)
      .eq("status", "na_fila");
  }
  return NextResponse.json({ ok: true, task: publicTask(claimed) });
}
