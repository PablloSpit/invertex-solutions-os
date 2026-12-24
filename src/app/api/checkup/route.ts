import { NextResponse } from "next/server";
import { normalizeCheckupUrl } from "@/lib/domain/checkup";
import { runCheckup } from "@/lib/server/checkup";
import { hasModulePermission, loadSessionProfile } from "@/lib/server/permissions";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLUMNS =
  "id,url,final_url,domain,company_name,client_id,lead_id,status,score,"
  + "score_method_version,evaluated_weight,total_weight,checks,strengths,"
  + "problems,recommendations,error_message,created_by,created_at";

async function guard(action: "view" | "create") {
  const supabase = await createClient();
  if (!supabase) {
    return { error: NextResponse.json(
      { ok: false, error: "Supabase não conectado neste ambiente." }, { status: 503 }) };
  }
  const profile = await loadSessionProfile(supabase);
  if (!profile) {
    return { error: NextResponse.json(
      { ok: false, error: "Sessão expirada." }, { status: 401 }) };
  }
  if (!await hasModulePermission(supabase, profile, "checkup", action)) {
    return { error: NextResponse.json(
      { ok: false, error: "Sem permissão para o Check-up." }, { status: 403 }) };
  }
  return { supabase, profile };
}

/** Histórico de snapshots para comparação (filtro domain/clientId). */
export async function GET(request: Request) {
  const { supabase, error } = await guard("view");
  if (error || !supabase) return error;
  const params = new URL(request.url).searchParams;
  const limit = Math.min(100, Math.max(1, Number(params.get("limit")) || 30));
  let query = supabase.from("checkup_runs").select(COLUMNS)
    .order("created_at", { ascending: false }).limit(limit);
  const domain = params.get("domain")?.trim().toLowerCase();
  if (domain) query = query.eq("domain", domain);
  const clientId = params.get("clientId");
  if (clientId && UUID.test(clientId)) query = query.eq("client_id", clientId);
  const { data, error: queryError } = await query;
  if (queryError) {
    return NextResponse.json(
      { ok: false, error: "Não foi possível carregar o histórico do Check-up." },
      { status: 500 });
  }
  return NextResponse.json({ ok: true, runs: data ?? [] });
}

/** Executa diagnóstico real, salva snapshot e audita (sem dado sensível). */
export async function POST(request: Request) {
  const { supabase, profile, error } = await guard("create");
  if (error || !supabase || !profile) return error;
  const body = await request.json().catch(() => null) as {
    url?: unknown; companyName?: unknown; clientId?: unknown; leadId?: unknown;
  } | null;
  const url = typeof body?.url === "string" ? body.url : "";
  const normalized = normalizeCheckupUrl(url);
  if (!normalized.ok) {
    return NextResponse.json({ ok: false, error: normalized.error }, { status: 400 });
  }
  const companyName = typeof body?.companyName === "string"
    ? body.companyName.trim().slice(0, 200) || null : null;
  const clientId = typeof body?.clientId === "string" && UUID.test(body.clientId)
    ? body.clientId : null;
  const leadId = typeof body?.leadId === "string" && UUID.test(body.leadId)
    ? body.leadId : null;

  const result = await runCheckup(normalized.url);
  const { data, error: insertError } = await supabase.from("checkup_runs").insert({
    url: result.url,
    final_url: result.finalUrl,
    domain: result.domain,
    company_name: companyName,
    client_id: clientId,
    lead_id: leadId,
    status: result.status,
    score: result.score,
    score_method_version: result.scoreMethodVersion,
    evaluated_weight: result.evaluatedWeight,
    total_weight: result.totalWeight,
    checks: result.checks,
    strengths: result.strengths,
    problems: result.problems,
    recommendations: result.recommendations,
    error_message: result.errorMessage,
    created_by: profile.id,
  }).select(COLUMNS).single<{ id: string } & Record<string, unknown>>();
  if (insertError || !data) {
    return NextResponse.json(
      { ok: false, error: "Diagnóstico feito, mas não foi possível salvar o snapshot." },
      { status: 500 });
  }
  await supabase.from("audit_log").insert({
    actor_profile: profile.id,
    action: "checkup.run",
    entity: "checkup_runs",
    entity_id: data.id,
    detail: { domain: result.domain, status: result.status, score: result.score },
  });
  return NextResponse.json({ ok: true, run: data });
}
