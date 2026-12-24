import { NextResponse } from "next/server";
import { DIAGNOSTIC_STATUSES } from "@/lib/domain/diagnostico";
import { auditEvent } from "@/lib/server/authAudit";
import {
  diagnosticFieldsFromPayload, loadDiagnosticSettings, pick,
  requireDiagnostico, textOrNull, uuidOrNull,
} from "@/lib/server/diagnostico";
import { jsonError } from "@/lib/server/routeGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LIST_COLUMNS =
  "id,lead_id,client_id,company_name,trade_name,segment,city,state,"
  + "website_url,google_url,instagram_handle,instagram_url,contact_name,"
  + "assigned_to,owner_id,scope,status,show_score,checkup_run_id,"
  + "proposal_id,created_by,analyzed_at,approved_at,presented_at,"
  + "presentation_result,created_at,updated_at";

/** Enriquece com score/cobertura do Check-up vinculado (sem inventar). */
async function withScores(
  supabase: import("@supabase/supabase-js").SupabaseClient,
  rows: Record<string, unknown>[],
) {
  const runIds = rows.map((row) => row.checkup_run_id)
    .filter((value): value is string => typeof value === "string");
  if (!runIds.length) return rows;
  const { data } = await supabase.from("checkup_runs")
    .select("id,score,evaluated_weight,total_weight").in("id", runIds);
  const byId = new Map(((data ?? []) as unknown as Record<string, unknown>[])
    .map((run) => [run.id, run]));
  return rows.map((row) => {
    const run = byId.get(row.checkup_run_id as string);
    if (!run) return row;
    const evaluated = Number(run.evaluated_weight ?? 0);
    const total = Number(run.total_weight ?? 0);
    return {
      ...row,
      score: run.score ?? null,
      score_coverage: total ? Math.round((evaluated / total) * 100) : null,
      partial: evaluated < total,
    };
  });
}

/** Lista com filtros (status/canal/responsável/período/busca) + contadores. */
export async function GET(request: Request) {
  const guard = await requireDiagnostico("view", "diagnósticos");
  if (!guard.ok) return guard.response;
  const { supabase } = guard;
  const params = new URL(request.url).searchParams;
  const limit = Math.min(200, Math.max(1, Number(params.get("limit")) || 100));

  let query = supabase.from("digital_diagnostics").select(LIST_COLUMNS)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false }).limit(limit);
  const rawStatus = params.get("status")?.trim();
  const status = rawStatus === "pronto_analise" ? "pronto_para_analise" : rawStatus;
  if (status && (DIAGNOSTIC_STATUSES as readonly string[]).includes(status)) {
    query = query.eq("status", status);
  }
  const rawChannel = params.get("channel")?.trim() ?? params.get("scope")?.trim();
  const channel = rawChannel === "integrado" ? "completo" : rawChannel;
  if (channel && ["google", "site", "instagram", "completo"].includes(channel)) {
    query = query.eq("scope", channel);
  }
  const assignedTo = uuidOrNull(params.get("assignedTo") ?? params.get("assigned_to"));
  if (assignedTo) query = query.eq("assigned_to", assignedTo);
  const search = params.get("search")?.trim().replace(/[%_,()]/g, " ");
  if (search) query = query.ilike("company_name", `%${search}%`);
  const from = params.get("from");
  if (from && !Number.isNaN(Date.parse(from))) query = query.gte("created_at", from);
  const to = params.get("to");
  if (to && !Number.isNaN(Date.parse(to))) query = query.lte("created_at", to);

  const [{ data, error }, counters] = await Promise.all([
    query,
    supabase.from("digital_diagnostics").select("status")
      .is("deleted_at", null).limit(5000),
  ]);
  if (error) {
    return NextResponse.json(
      { ok: false, error: "Não foi possível carregar os diagnósticos." },
      { status: 500 });
  }
  const counts: Record<string, number> = Object.fromEntries(
    DIAGNOSTIC_STATUSES.map((item) => [item, 0]));
  for (const row of (counters.data ?? []) as { status: string }[]) {
    if (row.status in counts) counts[row.status] += 1;
  }
  counts.pronto_analise = counts.pronto_para_analise;
  const items = await withScores(supabase, (data ?? []) as unknown as Record<string, unknown>[]);
  return NextResponse.json({
    ok: true, diagnostics: items, items, counts,
    total: (counters.data ?? []).length,
  });
}

/**
 * Cria rascunho. Vincula lead/cliente existente ou cadastra lead novo
 * SOMENTE com confirmação explícita (`confirmCreateLead: true`) —
 * nunca duplica cadastro por conta própria.
 */
export async function POST(request: Request) {
  const guard = await requireDiagnostico("create", "criar diagnóstico");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json(
      { ok: false, error: "Dados inválidos." }, { status: 400 });
  }
  const { fields, error } = diagnosticFieldsFromPayload(body, { partial: false });
  if (error) {
    return NextResponse.json({ ok: false, error }, { status: 400 });
  }

  // Vínculo existente precisa existir de verdade.
  if (fields.lead_id) {
    const { data } = await supabase.from("leads").select("id")
      .eq("id", fields.lead_id).maybeSingle();
    if (!data) {
      return NextResponse.json(
        { ok: false, error: "Lead informado não encontrado." }, { status: 404 });
    }
  }
  if (fields.client_id) {
    const { data } = await supabase.from("clients").select("id")
      .eq("id", fields.client_id).maybeSingle();
    if (!data) {
      return NextResponse.json(
        { ok: false, error: "Cliente informado não encontrado." }, { status: 404 });
    }
  }

  const createLead = pick(body, "create_lead", "createLead") as
    Record<string, unknown> | undefined;
  const confirmCreateLead =
    pick(body, "confirmCreateLead", "confirm_create_lead") === true
    || createLead?.confirm === true;
  if (!fields.lead_id && !fields.client_id && confirmCreateLead) {
    const { data: lead, error: leadError } = await supabase.from("leads")
      .insert({
        company_name: fields.company_name,
        niche: fields.segment ?? null,
        source: "manual",
        city: fields.city ?? null,
        state: fields.state ?? null,
        phone: fields.contact_phone ?? null,
        email: fields.contact_email ?? null,
        website: fields.website_url ?? null,
        instagram_url: fields.instagram_url ?? null,
        status: "frio",
        notes: "Lead criado a partir do Diagnóstico Digital, com confirmação explícita.",
      })
      .select("id").single();
    if (leadError || !lead) {
      return jsonError(leadError, "Não foi possível cadastrar o lead.", 500);
    }
    fields.lead_id = lead.id;
  }

  if (pick(body, "showScore", "show_score") === undefined) {
    const settings = await loadDiagnosticSettings(supabase);
    fields.show_score = settings.showScoreDefault;
  }
  const status = textOrNull(pick(body, "status"), 40);
  const { data, error: insertError } = await supabase
    .from("digital_diagnostics")
    .insert({
      ...fields,
      status: status === "aguardando_materiais" ? status
        : status === "pronto_para_analise" || status === "pronto_analise"
          ? "pronto_para_analise" : "rascunho",
      owner_id: fields.owner_id ?? profile.id,
      assigned_to: fields.assigned_to ?? profile.id,
      created_by: profile.id,
    })
    .select("*").single();
  if (insertError || !data) {
    return jsonError(insertError, "Não foi possível criar o diagnóstico.", 500);
  }
  await auditEvent(supabase, profile.id, "diagnostico.criar",
    "digital_diagnostics", data.id,
    { scope: data.scope, leadId: data.lead_id, clientId: data.client_id });
  return NextResponse.json(
    { ok: true, diagnostic: data, item: data }, { status: 201 });
}
