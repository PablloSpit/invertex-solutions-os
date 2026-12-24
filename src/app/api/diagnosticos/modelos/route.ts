import { NextResponse } from "next/server";
import { DIAGNOSTIC_SCOPES } from "@/lib/domain/diagnostico";
import { auditEvent } from "@/lib/server/authAudit";
import {
  UUID_RE, pick, requireDiagnostico, textOrNull,
} from "@/lib/server/diagnostico";
import { jsonError } from "@/lib/server/routeGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Modelos de análise (Google, Site, Instagram, Completo). */
export async function GET() {
  const guard = await requireDiagnostico("view", "modelos de análise");
  if (!guard.ok) return guard.response;
  const { data, error } = await guard.supabase
    .from("diagnostic_templates").select("*").order("name");
  if (error) {
    return NextResponse.json(
      { ok: false, error: "Não foi possível carregar os modelos." },
      { status: 500 });
  }
  const templates = ((data ?? []) as Record<string, unknown>[]).map(
    (template) => ({
      ...template,
      channel: template.scope === "completo" ? "integrado" : template.scope,
    }));
  return NextResponse.json({ ok: true, templates, items: templates });
}

/** Cria ou edita modelo (id no payload = edição). */
export async function PATCH(request: Request) {
  const guard = await requireDiagnostico("edit", "editar modelos de análise");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json(
      { ok: false, error: "Dados inválidos." }, { status: 400 });
  }
  const fields: Record<string, unknown> = {};
  const name = textOrNull(pick(body, "name"), 160);
  if (name) fields.name = name;
  const rawScope = textOrNull(pick(body, "scope", "channel"), 30);
  const scope = rawScope === "integrado" ? "completo" : rawScope;
  if (scope) {
    if (!(DIAGNOSTIC_SCOPES as readonly string[]).includes(scope)) {
      return NextResponse.json(
        { ok: false, error: "Escopo inválido." }, { status: 400 });
    }
    fields.scope = scope;
  }
  if (body.description !== undefined) {
    fields.description = textOrNull(body.description, 2000);
  }
  if (body.checklist !== undefined) {
    if (!Array.isArray(body.checklist)
      || body.checklist.some((item) => typeof item !== "string")) {
      return NextResponse.json(
        { ok: false, error: "Checklist deve ser uma lista de textos." },
        { status: 400 });
    }
    fields.checklist = body.checklist
      .map((item) => (item as string).trim().slice(0, 300))
      .filter(Boolean).slice(0, 50);
  }
  if (body.active !== undefined) fields.active = body.active === true;

  const id = textOrNull(pick(body, "id"), 60);
  if (id) {
    if (!UUID_RE.test(id)) {
      return NextResponse.json(
        { ok: false, error: "Modelo não encontrado." }, { status: 404 });
    }
    const { data, error } = await supabase.from("diagnostic_templates")
      .update(fields).eq("id", id).select("*").maybeSingle();
    if (error) return jsonError(error, "Não foi possível salvar o modelo.", 500);
    if (!data) {
      return NextResponse.json(
        { ok: false, error: "Modelo não encontrado." }, { status: 404 });
    }
    await auditEvent(supabase, profile.id, "diagnostico.modelo.editar",
      "diagnostic_templates", id, {});
    return NextResponse.json({ ok: true, template: data });
  }
  if (!fields.name || !fields.scope) {
    return NextResponse.json(
      { ok: false, error: "Informe nome e escopo do modelo." },
      { status: 400 });
  }
  const { data, error } = await supabase.from("diagnostic_templates")
    .insert({ checklist: [], ...fields }).select("*").single();
  if (error || !data) {
    return jsonError(error, "Não foi possível criar o modelo.", 500);
  }
  await auditEvent(supabase, profile.id, "diagnostico.modelo.criar",
    "diagnostic_templates", data.id, {});
  return NextResponse.json({ ok: true, template: data }, { status: 201 });
}
