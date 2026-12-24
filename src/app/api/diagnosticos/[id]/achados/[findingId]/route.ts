import { NextResponse } from "next/server";
import {
  DIAGNOSTIC_CHANNELS, FINDING_SOURCE_TYPES, FINDING_TYPES, serviceByKey,
} from "@/lib/domain/diagnostico";
import { auditEvent } from "@/lib/server/authAudit";
import {
  UUID_RE, loadDiagnostic, pick, requireDiagnostico, textOrNull,
} from "@/lib/server/diagnostico";
import { jsonError } from "@/lib/server/routeGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string; findingId: string }> };

/** Revisão humana: editar título/descrição/prioridade/visibilidade etc. */
export async function PATCH(request: Request, { params }: Context) {
  const guard = await requireDiagnostico("edit", "revisar achados");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;
  const { id, findingId } = await params;
  if (!UUID_RE.test(id) || !UUID_RE.test(findingId)
    || !await loadDiagnostic(supabase, id)) {
    return NextResponse.json(
      { ok: false, error: "Achado não encontrado." }, { status: 404 });
  }
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json(
      { ok: false, error: "Dados inválidos." }, { status: 400 });
  }
  const fields: Record<string, unknown> = {};
  const has = (...keys: string[]) => keys.some((key) => body[key] !== undefined);
  if (has("channel")) {
    const channel = textOrNull(pick(body, "channel"), 30);
    if (!channel || !(DIAGNOSTIC_CHANNELS as readonly string[]).includes(channel)) {
      return NextResponse.json(
        { ok: false, error: "Canal inválido." }, { status: 400 });
    }
    fields.channel = channel;
  }
  if (has("findingType", "finding_type")) {
    const findingType = textOrNull(pick(body, "findingType", "finding_type"), 30);
    if (!findingType
      || !(FINDING_TYPES as readonly string[]).includes(findingType)) {
      return NextResponse.json(
        { ok: false, error: "Tipo de achado inválido." }, { status: 400 });
    }
    fields.finding_type = findingType;
  }
  if (has("sourceType", "source_type")) {
    const sourceType = textOrNull(pick(body, "sourceType", "source_type"), 30);
    if (!sourceType
      || !(FINDING_SOURCE_TYPES as readonly string[]).includes(sourceType)) {
      return NextResponse.json(
        { ok: false, error: "Tipo de fonte inválido." }, { status: 400 });
    }
    fields.source_type = sourceType;
  }
  const textFields: [string, string[], number][] = [
    ["title", ["title"], 300],
    ["description", ["description"], 5000],
    ["evidence_reference", ["evidenceReference", "evidence_reference"], 2000],
    ["source_url", ["sourceUrl", "source_url"], 1000],
    ["internal_note", ["internalNote", "internal_note"], 5000],
  ];
  for (const [column, keys, max] of textFields) {
    if (has(...keys)) fields[column] = textOrNull(pick(body, ...keys), max);
  }
  if (fields.title === null || fields.description === null) {
    return NextResponse.json(
      { ok: false, error: "Título e descrição são obrigatórios." },
      { status: 400 });
  }
  if (has("priority")) {
    const priority = textOrNull(pick(body, "priority"), 10);
    if (!priority || !["alta", "media", "baixa"].includes(priority)) {
      return NextResponse.json(
        { ok: false, error: "Prioridade inválida." }, { status: 400 });
    }
    fields.priority = priority;
  }
  if (has("confidence")) {
    const confidence = textOrNull(pick(body, "confidence"), 10);
    if (!confidence || !["alta", "media", "baixa"].includes(confidence)) {
      return NextResponse.json(
        { ok: false, error: "Confiança inválida." }, { status: 400 });
    }
    fields.confidence = confidence;
  }
  if (has("serviceKey", "service_key")) {
    const serviceKey = textOrNull(pick(body, "serviceKey", "service_key"), 60);
    if (serviceKey && !serviceByKey(serviceKey)) {
      return NextResponse.json(
        { ok: false, error: "Serviço fora do catálogo InVertex." },
        { status: 400 });
    }
    fields.service_key = serviceKey;
  }
  if (has("clientVisible", "client_visible")) {
    fields.client_visible = pick(body, "clientVisible", "client_visible") === true;
  }
  if (has("needsValidation", "needs_validation")) {
    fields.needs_validation =
      pick(body, "needsValidation", "needs_validation") === true;
  }
  if (has("sortOrder", "sort_order")) {
    const sortOrder = Number(pick(body, "sortOrder", "sort_order"));
    if (Number.isFinite(sortOrder)) fields.sort_order = Math.trunc(sortOrder);
  }
  // Achado revisado por humano não é apagado na próxima análise.
  fields.origin = "manual";

  const { data, error } = await supabase.from("diagnostic_findings")
    .update(fields).eq("id", findingId).eq("diagnostic_id", id)
    .select("*").maybeSingle();
  if (error) return jsonError(error, "Não foi possível revisar o achado.", 500);
  if (!data) {
    return NextResponse.json(
      { ok: false, error: "Achado não encontrado." }, { status: 404 });
  }
  await auditEvent(supabase, profile.id, "diagnostico.achado.revisar",
    "digital_diagnostics", id, { findingId });
  return NextResponse.json({ ok: true, finding: data });
}

/** Remove achado incorreto na revisão. */
export async function DELETE(_request: Request, { params }: Context) {
  const guard = await requireDiagnostico("edit", "revisar achados");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;
  const { id, findingId } = await params;
  if (!UUID_RE.test(id) || !UUID_RE.test(findingId)) {
    return NextResponse.json(
      { ok: false, error: "Achado não encontrado." }, { status: 404 });
  }
  const { data, error } = await supabase.from("diagnostic_findings")
    .delete().eq("id", findingId).eq("diagnostic_id", id)
    .select("id").maybeSingle();
  if (error) return jsonError(error, "Não foi possível remover o achado.", 500);
  if (!data) {
    return NextResponse.json(
      { ok: false, error: "Achado não encontrado." }, { status: 404 });
  }
  await auditEvent(supabase, profile.id, "diagnostico.achado.remover",
    "digital_diagnostics", id, { findingId });
  return NextResponse.json({ ok: true, deleted: true });
}
