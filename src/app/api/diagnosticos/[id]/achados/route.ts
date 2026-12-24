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

type Context = { params: Promise<{ id: string }> };

/** Achado manual da revisão humana (origem manual, preservado na reanálise). */
export async function POST(request: Request, { params }: Context) {
  const guard = await requireDiagnostico("edit", "revisar achados");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;
  const { id } = await params;
  if (!UUID_RE.test(id) || !await loadDiagnostic(supabase, id)) {
    return NextResponse.json(
      { ok: false, error: "Diagnóstico não encontrado." }, { status: 404 });
  }
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json(
      { ok: false, error: "Dados inválidos." }, { status: 400 });
  }
  const channel = textOrNull(pick(body, "channel"), 30) ?? "integrado";
  const findingType = textOrNull(pick(body, "findingType", "finding_type"), 30)
    ?? "oportunidade";
  const sourceType = textOrNull(pick(body, "sourceType", "source_type"), 30)
    ?? "observado";
  const title = textOrNull(pick(body, "title"), 300);
  const description = textOrNull(pick(body, "description"), 5000);
  if (!(DIAGNOSTIC_CHANNELS as readonly string[]).includes(channel)
    || !(FINDING_TYPES as readonly string[]).includes(findingType)
    || !(FINDING_SOURCE_TYPES as readonly string[]).includes(sourceType)
    || !title || !description) {
    return NextResponse.json({
      ok: false,
      error: "Informe canal, tipo, título e descrição do achado.",
    }, { status: 400 });
  }
  const serviceKey = textOrNull(pick(body, "serviceKey", "service_key"), 60);
  if (serviceKey && !serviceByKey(serviceKey)) {
    return NextResponse.json(
      { ok: false, error: "Serviço fora do catálogo InVertex." }, { status: 400 });
  }
  const priority = textOrNull(pick(body, "priority"), 10) ?? "media";
  const confidence = textOrNull(pick(body, "confidence"), 10) ?? "media";
  const { data: last } = await supabase.from("diagnostic_findings")
    .select("sort_order").eq("diagnostic_id", id)
    .order("sort_order", { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await supabase.from("diagnostic_findings").insert({
    diagnostic_id: id,
    channel,
    finding_type: findingType,
    title,
    description,
    evidence_reference: textOrNull(
      pick(body, "evidenceReference", "evidence_reference"), 2000),
    source_type: sourceType,
    source_url: textOrNull(pick(body, "sourceUrl", "source_url"), 1000),
    observed_at: textOrNull(pick(body, "observedAt", "observed_at"), 40)
      ?? new Date().toISOString(),
    priority: ["alta", "media", "baixa"].includes(priority) ? priority : "media",
    confidence: ["alta", "media", "baixa"].includes(confidence)
      ? confidence : "media",
    service_key: serviceKey,
    internal_note: textOrNull(pick(body, "internalNote", "internal_note"), 5000),
    client_visible: pick(body, "clientVisible", "client_visible") !== false,
    needs_validation: pick(body, "needsValidation", "needs_validation") === true,
    sort_order: Number(last?.sort_order ?? 0) + 1,
    origin: "manual",
    created_by: profile.id,
  }).select("*").single();
  if (error || !data) {
    return jsonError(error, "Não foi possível salvar o achado.", 500);
  }
  await auditEvent(supabase, profile.id, "diagnostico.achado.criar",
    "digital_diagnostics", id, { findingId: data.id, channel });
  return NextResponse.json({ ok: true, finding: data }, { status: 201 });
}
