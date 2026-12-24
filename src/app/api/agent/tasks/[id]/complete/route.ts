import { NextResponse } from "next/server";
import { canWorkTask } from "@/lib/domain/agentBridge";
import {
  authenticateAgent, requireAgentScope, fetchOwnedTask, settleBatch,
} from "@/lib/server/agentAuth";
import { notifySearchReady } from "@/lib/server/pushNotifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/agent/tasks/:id/complete — conclui a tarefa assumida por
 * esta chave. result_count = leads devolvidos no lote por esta fonte
 * (contagem real quando o corpo não informa). Lote sem fonte ativa
 * passa a aguardando_aprovacao para o dono aprovar manualmente.
 * Body opcional: { resultCount?: number, note?: string }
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

  // Site gerado só conclui devolvendo o HTML em /site (que já conclui a
  // tarefa e manda a geração para aprovação). Concluir sem site = 409.
  if (task.task_type === "site_generation") {
    return NextResponse.json(
      { ok: false, error: "Devolva o site em POST /api/agent/tasks/:id/site." },
      { status: 409 },
    );
  }

  let resultCount: number | null = null;
  try {
    const body = (await request.json()) as { resultCount?: unknown };
    if (typeof body?.resultCount === "number" && body.resultCount >= 0) {
      resultCount = Math.floor(body.resultCount);
    }
  } catch {
    // Corpo opcional.
  }
  if (resultCount === null && task.batch_id) {
    const { count } = await auth.client
      .from("leads").select("id", { count: "exact", head: true })
      .eq("search_batch_id", task.batch_id)
      .eq("source", task.source ?? "")
      .eq("status", "aguardando_aprovacao");
    resultCount = count ?? 0;
  }

  const partial = task.quantity != null && (resultCount ?? 0) < task.quantity;
  const { error } = await auth.client
    .from("search_tasks")
    .update({
      status: partial ? "partial" : "done",
      result_count: resultCount ?? 0,
      finished_at: new Date().toISOString(),
      error_message: null,
    })
    .eq("id", id)
    .eq("requested_by", auth.agent.profileId)
    .eq("claimed_by", `agent:${auth.agent.keyId}`)
    .in("status", ["claimed", "running"]);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  await settleBatch(auth.client, task.batch_id);
  // Lote pronto para aprovação avisa o dono no celular/computador.
  if (task.batch_id) await notifySearchReady(task.batch_id);
  return NextResponse.json({
    ok: true, status: partial ? "partial" : "done", resultCount: resultCount ?? 0,
  });
}
