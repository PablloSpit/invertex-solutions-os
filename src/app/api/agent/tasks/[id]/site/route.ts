import { NextResponse } from "next/server";
import { canWorkTask } from "@/lib/domain/agentBridge";
import {
  canProviderExecuteGeneration, generationExecutorError,
  taskGenerationExecutor, validateGeneratedSiteHtml,
} from "@/lib/domain/studio-generation";
import {
  authenticateAgent, fetchOwnedTask, requireAgentScope,
} from "@/lib/server/agentAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/agent/tasks/:id/site — o executor devolve o site gerado
 * (HTML autocontido) da tarefa site_generation assumida por esta chave:
 * demonstrativo pela Muse, final de cliente pelo Claude Code (também
 * via MCP submit_site, que chama esta rota).
 * Body: { html, summary? }
 * A geração vai para "aguardando_aprovacao": nada publica sem o dono
 * aprovar o preview no Studio.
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
      { ok: false, error: found.error }, { status: found.status ?? 404 });
  }
  const task = found.task;
  if (task.task_type !== "site_generation") {
    return NextResponse.json(
      { ok: false, error: "Esta tarefa não é de geração de site." }, { status: 400 });
  }
  if (!canProviderExecuteGeneration(
    auth.agent.provider, task.task_type, task.filters)) {
    const executor = taskGenerationExecutor(task.task_type, task.filters);
    return NextResponse.json(
      { ok: false, error: generationExecutorError(executor ?? "muse") },
      { status: 403 });
  }
  if (!canWorkTask(auth.agent.profileId, auth.agent.keyId, {
    requestedBy: task.requested_by, status: task.status,
    claimedBy: task.claimed_by,
  })) {
    return NextResponse.json(
      { ok: false, error: "Tarefa não está assumida por esta chave." },
      { status: 409 });
  }
  const generationId = typeof task.filters?.generation_id === "string"
    ? task.filters.generation_id : null;
  if (!generationId) {
    return NextResponse.json(
      { ok: false, error: "Tarefa sem geração vinculada." }, { status: 400 });
  }
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  const valid = validateGeneratedSiteHtml(body?.html);
  if (!valid.ok) {
    return NextResponse.json(
      { ok: false, error: valid.error, checks: valid.checks }, { status: 400 });
  }
  const { data: generation, error: genError } = await auth.client
    .from("studio_site_generations")
    .select("id,status,current_version,lead_id,mode")
    .eq("id", generationId).maybeSingle();
  if (genError) {
    return NextResponse.json({ ok: false, error: genError.message }, { status: 500 });
  }
  if (!generation) {
    return NextResponse.json(
      { ok: false, error: "Geração não encontrada." }, { status: 404 });
  }
  if (generation.status === "bloqueado_apagado" || generation.status === "cancelado") {
    return NextResponse.json(
      { ok: false, error: "Geração bloqueada/cancelada: site descartado." },
      { status: 409 });
  }
  const version = (generation.current_version ?? 0) + 1;
  const { error: versionError } = await auth.client
    .from("studio_site_versions").insert({
      generation_id: generationId, version,
      html: body?.html as string,
      summary: typeof body?.summary === "string"
        ? body.summary.trim().slice(0, 1000) || null : null,
      checks: valid.checks,
      provider: auth.agent.provider,
      agent_key_id: auth.agent.keyId,
      status: "aguardando_aprovacao",
    });
  if (versionError) {
    return NextResponse.json({ ok: false, error: versionError.message }, { status: 500 });
  }
  const now = new Date().toISOString();
  await auth.client.from("studio_site_generations").update({
    status: "aguardando_aprovacao", current_version: version,
    error_message: null,
  }).eq("id", generationId);
  await auth.client.from("search_tasks").update({
    status: "done", result_count: 1, finished_at: now, error_message: null,
  }).eq("id", id).eq("requested_by", auth.agent.profileId)
    .eq("claimed_by", `agent:${auth.agent.keyId}`);
  return NextResponse.json({
    ok: true, generationId, version, status: "aguardando_aprovacao",
    checks: valid.checks,
  });
}
