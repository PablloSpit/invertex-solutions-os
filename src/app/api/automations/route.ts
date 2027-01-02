import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { hasModulePermission, loadSessionProfile } from "@/lib/server/permissions";
import { MONITORED_SITE_COLUMNS } from "@/lib/server/siteMonitor";
import { isRuleKey, validateRuleConfig } from "@/lib/domain/automations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Automações A–I + monitoramento (Fase 3).
 * GET: regras, execuções recentes, sites monitorados e verificações
 * recentes — exige automacoes.view, leitura com a sessão (RLS vale).
 * PATCH { key, enabled?, config? }: liga/desliga e configura a regra
 * — exige automacoes.edit e valida a configuração numérica no domínio.
 * Cadastro/edição de site monitorado é pela tela com o cliente do
 * navegador (RLS de monitored_sites); verificar agora é POST
 * /api/automations/run { checkSiteId }.
 */

async function requirePermission(action: "view" | "edit") {
  const supabase = await createClient();
  if (!supabase) {
    return {
      error: NextResponse.json(
        { ok: false, error: "Sistema sem conexão agora. Tente de novo em instantes." }, { status: 503 }),
    };
  }
  const profile = await loadSessionProfile(supabase);
  if (!profile) {
    return {
      error: NextResponse.json(
        { ok: false, error: "Sessão expirada." }, { status: 401 }),
    };
  }
  if (!await hasModulePermission(supabase, profile, "automacoes", action)) {
    return {
      error: NextResponse.json(
        { ok: false, error: "Sem permissão para automações." }, { status: 403 }),
    };
  }
  return { supabase, profile };
}

export async function GET() {
  const auth = await requirePermission("view");
  if (auth.error) return auth.error;
  const { supabase, profile } = auth;

  const [rules, runs, sites, checks, clients, canEdit] = await Promise.all([
    supabase.from("automation_rules")
      .select("key,name,description,enabled,config,updated_at")
      .order("key", { ascending: true }),
    supabase.from("automation_runs")
      .select("id,rule_key,status,entity_type,entity_id,detail,attempts,error_message,created_at,finished_at")
      .order("created_at", { ascending: false }).limit(50),
    supabase.from("monitored_sites")
      .select(`${MONITORED_SITE_COLUMNS},created_at`)
      .is("deleted_at", null)
      .order("created_at", { ascending: true }).limit(100),
    supabase.from("site_checks")
      .select("id,monitored_site_id,checked_at,ok,http_status,final_url,response_ms,ssl_valid,ssl_expires_at,error_message")
      .order("checked_at", { ascending: false }).limit(100),
    supabase.from("clients")
      .select("id,company_name").is("deleted_at", null)
      .order("company_name", { ascending: true }).limit(500),
    hasModulePermission(supabase, profile, "automacoes", "edit"),
  ]);

  const firstError = rules.error ?? runs.error ?? sites.error ?? checks.error;
  if (firstError) {
    return NextResponse.json(
      { ok: false, error: firstError.message }, { status: 500 });
  }
  return NextResponse.json({
    ok: true,
    canEdit,
    rules: rules.data ?? [],
    runs: runs.data ?? [],
    sites: sites.data ?? [],
    checks: checks.data ?? [],
    // Cliente é opcional no cadastro do site; sem permissão de
    // clientes a lista vem vazia e o campo fica só "sem cliente".
    clients: clients.error ? [] : clients.data ?? [],
  });
}

export async function PATCH(request: Request) {
  const auth = await requirePermission("edit");
  if (auth.error) return auth.error;
  const { supabase, profile } = auth;

  let body: { key?: unknown; enabled?: unknown; config?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Corpo inválido." }, { status: 400 });
  }
  if (!isRuleKey(body.key)) {
    return NextResponse.json(
      { ok: false, error: "Regra inválida." }, { status: 400 });
  }
  const patch: Record<string, unknown> = { updated_by: profile.id };
  if (body.enabled !== undefined) {
    if (typeof body.enabled !== "boolean") {
      return NextResponse.json(
        { ok: false, error: "enabled deve ser verdadeiro ou falso." }, { status: 400 });
    }
    patch.enabled = body.enabled;
  }
  if (body.config !== undefined) {
    const validated = validateRuleConfig(body.key, body.config);
    if (!validated.ok) {
      return NextResponse.json(
        { ok: false, error: validated.error }, { status: 400 });
    }
    patch.config = validated.config;
  }
  if (patch.enabled === undefined && patch.config === undefined) {
    return NextResponse.json(
      { ok: false, error: "Nada para alterar: informe enabled e/ou config." },
      { status: 400 });
  }

  const { data, error } = await supabase.from("automation_rules")
    .update(patch).eq("key", body.key)
    .select("key,name,description,enabled,config,updated_at").maybeSingle();
  if (error) {
    return NextResponse.json({ ok: false, error: friendlyError(error.message) }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json(
      { ok: false, error: "Regra não encontrada (migration 035 aplicada?)." },
      { status: 404 });
  }
  return NextResponse.json({ ok: true, rule: data });
}
