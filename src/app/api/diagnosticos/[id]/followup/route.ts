import { NextResponse } from "next/server";
import { auditEvent } from "@/lib/server/authAudit";
import {
  UUID_RE, loadDiagnostic, pick, requireDiagnostico, textOrNull, uuidOrNull,
} from "@/lib/server/diagnostico";
import { hasModulePermission } from "@/lib/server/permissions";
import { jsonError } from "@/lib/server/routeGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/**
 * Cria tarefa de follow-up vinculada ao diagnóstico (tabela tasks da
 * migration 034). Prazo padrão: 2 dias, editável no payload (`dueAt`).
 */
export async function POST(request: Request, { params }: Context) {
  const guard = await requireDiagnostico("edit", "criar follow-up do diagnóstico");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;
  if (!await hasModulePermission(supabase, profile, "tarefas", "create")) {
    return NextResponse.json(
      { ok: false, error: "Sem permissão para criar tarefas." },
      { status: 403 });
  }
  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json(
      { ok: false, error: "Diagnóstico não encontrado." }, { status: 404 });
  }
  const diagnostic = await loadDiagnostic(supabase, id);
  if (!diagnostic) {
    return NextResponse.json(
      { ok: false, error: "Diagnóstico não encontrado." }, { status: 404 });
  }
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const dueRaw = textOrNull(pick(body, "dueAt", "due_at"), 40);
  const dueAt = dueRaw && !Number.isNaN(Date.parse(dueRaw))
    ? new Date(dueRaw).toISOString()
    : new Date(Date.now() + 2 * 86_400_000).toISOString();
  const priority = textOrNull(pick(body, "priority"), 10) ?? "normal";
  const { data: task, error } = await supabase.from("tasks").insert({
    title: textOrNull(pick(body, "title"), 200)
      ?? `Follow-up diagnóstico — ${diagnostic.company_name}`,
    description: textOrNull(pick(body, "description"), 2000)
      ?? `Retomar o Diagnóstico Digital de ${diagnostic.company_name} `
        + `(status: ${diagnostic.status}). Diagnóstico: ${id}.`,
    status: "pendente",
    priority: ["baixa", "normal", "alta", "critica"].includes(priority)
      ? priority : "normal",
    assignee_person_id: uuidOrNull(
      pick(body, "assigneePersonId", "assignee_person_id")),
    client_id: diagnostic.client_id,
    due_at: dueAt,
    source_key: `diagnostico:${id}:followup:${dueAt.slice(0, 10)}`,
    created_by: profile.id,
  }).select("*").single();
  if (error || !task) {
    if (error?.code === "23505") {
      return NextResponse.json({
        ok: false,
        error: "Já existe follow-up deste diagnóstico para esta data.",
      }, { status: 409 });
    }
    return jsonError(error, "Não foi possível criar a tarefa.", 500);
  }
  await auditEvent(supabase, profile.id, "diagnostico.followup.criar",
    "digital_diagnostics", id, { taskId: task.id, dueAt });
  return NextResponse.json({ ok: true, task }, { status: 201 });
}
