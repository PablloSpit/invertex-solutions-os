import { NextResponse } from "next/server";
import { canWorkTask } from "@/lib/domain/agentBridge";
import {
  authenticateAgent, requireAgentScope, fetchOwnedTask, settleBatch,
} from "@/lib/server/agentAuth";
import { notifySearchReady } from "@/lib/server/pushNotifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/agent/tasks/:id/fail — marca erro na tarefa assumida por
 * esta chave, com o motivo visível na tela Buscar do dono.
 * Body: { error: string }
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
  const task = found.task;
  const scope = {
    requestedBy: task.requested_by, status: task.status, claimedBy: task.claimed_by,
  };
  if (!canWorkTask(auth.agent.profileId, auth.agent.keyId, scope)) {
    return NextResponse.json(
      { ok: false, error: "Tarefa não está assumida por esta chave." },
      { status: 409 },
    );
  }

  let message = "Erro na execução da busca.";
  try {
    const body = (await request.json()) as { error?: unknown };
    if (typeof body?.error === "string" && body.error.trim()) {
      message = body.error.trim().slice(0, 500);
    }
  } catch {
    // Mantém mensagem padrão.
  }

  const { error } = await auth.client
    .from("search_tasks")
    .update({
      status: "error",
      error_message: message,
      finished_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("requested_by", auth.agent.profileId)
    .eq("claimed_by", `agent:${auth.agent.keyId}`)
    .in("status", ["claimed", "running"]);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  if (task.task_type === "site_generation"
    && typeof task.filters?.generation_id === "string") {
    await auth.client.from("studio_site_generations")
      .update({ status: "falhou", error_message: message })
      .eq("id", task.filters.generation_id)
      .in("status", ["na_fila", "gerando"]);
  }
  await settleBatch(auth.client, task.batch_id);
  // Lote pronto para aprovação avisa o dono no celular/computador.
  if (task.batch_id) await notifySearchReady(task.batch_id);
  return NextResponse.json({ ok: true, status: "error" });
}
