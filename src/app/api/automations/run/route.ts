import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { hasModulePermission, loadSessionProfile } from "@/lib/server/permissions";
import { agentServiceClient } from "@/lib/server/agentAuth";
import { runAutomations } from "@/lib/server/automations";
import { runSiteChecks } from "@/lib/server/siteMonitor";
import { isRuleKey } from "@/lib/domain/automations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Execução manual das automações A–I.
 * POST { dryRun: true, ruleKey? }  -> simulação: exige automacoes.view,
 *   avalia mesmo regra desligada, grava só o registro de simulação e
 *   nenhuma ação é executada.
 * POST { dryRun: false, ruleKey? } -> execução real das regras
 *   ligadas: exige automacoes.edit.
 * POST { checkSiteId }             -> verifica um site monitorado
 *   agora (grava site_checks): exige automacoes.edit.
 *
 * A permissão é conferida com a sessão; a execução usa service role
 * quando configurado, porque notificar outro sócio e criar tarefa de
 * outro módulo não passam na RLS da sessão de quem clicou. Sem
 * service role, executa com a sessão e o erro de RLS aparece por item.
 * Nenhuma ação externa automática em nenhum caminho.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Sistema sem conexão agora. Tente de novo em instantes." }, { status: 503 });
  }
  const profile = await loadSessionProfile(supabase);
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
  }

  let body: { dryRun?: unknown; ruleKey?: unknown; checkSiteId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Corpo inválido." }, { status: 400 });
  }
  const dryRun = body.dryRun === true;
  const checkSiteId = typeof body.checkSiteId === "string" && body.checkSiteId
    ? body.checkSiteId : null;
  if (body.ruleKey !== undefined && body.ruleKey !== null && !isRuleKey(body.ruleKey)) {
    return NextResponse.json({ ok: false, error: "Regra inválida." }, { status: 400 });
  }
  const ruleKey = isRuleKey(body.ruleKey) ? body.ruleKey : undefined;

  const required = dryRun && !checkSiteId ? "view" : "edit";
  // Verificar site mora na tela InVertex Monitor (26/12/2026):
  // quem edita o Monitor também pode verificar, sem precisar de
  // permissão de Automações.
  const allowed = await hasModulePermission(
    supabase, profile, "automacoes", required)
    || (checkSiteId !== null && await hasModulePermission(
      supabase, profile, "monitor", "edit"));
  if (!allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: required === "view"
          ? "Sem permissão para simular automações."
          : "Sem permissão para executar automações.",
      },
      { status: 403 });
  }

  const service = agentServiceClient();
  const executor = service ?? supabase;

  try {
    if (checkSiteId) {
      const checks = await runSiteChecks(executor, { siteId: checkSiteId, force: true });
      if (!checks.checked && !checks.errors.length) {
        return NextResponse.json(
          { ok: false, error: "Site monitorado não encontrado." }, { status: 404 });
      }
      return NextResponse.json({
        ok: checks.errors.length === 0,
        executor: service ? "service_role" : "sessao",
        checks,
      });
    }
    const result = await runAutomations(executor, {
      dryRun,
      ruleKey,
      actorProfileId: profile.id,
    });
    return NextResponse.json({
      ok: true,
      executor: service ? "service_role" : "sessao",
      result,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? friendlyError(err.message) : "Falha na execução." },
      { status: 500 });
  }
}
