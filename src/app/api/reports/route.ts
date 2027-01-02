import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { parseReportFilters } from "@/lib/domain/reports";
import { buildReport } from "@/lib/server/reports";
import {
  hasModulePermission, loadSessionProfile,
} from "@/lib/server/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/reports?from&to&clientId&responsibleId&status
 * Exige relatorios.view; cada seção ainda exige view do módulo fonte
 * (financeiro/marketing/etc. só para quem pode ver a fonte). Consulta
 * com a sessão do usuário — RLS de cada tabela valendo.
 */
export async function GET(request: Request) {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Sistema sem conexão agora. Tente de novo em instantes." },
      { status: 503 });
  }
  const profile = await loadSessionProfile(supabase);
  if (!profile) {
    return NextResponse.json(
      { ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  if (!await hasModulePermission(supabase, profile, "relatorios", "view")) {
    return NextResponse.json(
      { ok: false, error: "Sem permissão para relatórios." }, { status: 403 });
  }
  const { filters, error } = parseReportFilters(
    new URL(request.url).searchParams);
  if (error) {
    return NextResponse.json({ ok: false, error }, { status: 400 });
  }
  const report = await buildReport(supabase, profile, filters);
  return NextResponse.json({ ok: true, ...report });
}
