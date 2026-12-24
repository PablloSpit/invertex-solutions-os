import { NextResponse } from "next/server";
import { auditEvent } from "@/lib/server/authAudit";
import {
  UUID_RE, loadDiagnostic, loadDiagnosticDetail, requireDiagnostico,
  runDiagnosticAnalysis,
} from "@/lib/server/diagnostico";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/**
 * Executa a análise real: site pelo motor do Check-up quando há URL;
 * Google/Instagram pelos materiais registrados (sem raspagem e sem IA
 * simulada). Achados automáticos são substituídos; manuais preservados.
 */
export async function POST(_request: Request, { params }: Context) {
  const guard = await requireDiagnostico("edit", "analisar diagnóstico");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;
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
  if (diagnostic.status === "arquivado") {
    return NextResponse.json(
      { ok: false, error: "Diagnóstico arquivado não é analisado." },
      { status: 409 });
  }
  await supabase.from("digital_diagnostics")
    .update({ status: "em_analise", analysis_error: null }).eq("id", id);
  try {
    const outcome = await runDiagnosticAnalysis(supabase, diagnostic, profile.id);
    const detail = await loadDiagnosticDetail(supabase, id);
    return NextResponse.json({
      ok: true,
      sources: outcome.sources,
      checkupRunId: outcome.checkupRunId,
      warning: outcome.error,
      ...detail,
    });
  } catch (caught) {
    const message = caught instanceof Error
      ? caught.message : "Falha na análise.";
    await supabase.from("digital_diagnostics")
      .update({ status: "erro", analysis_error: message }).eq("id", id);
    await auditEvent(supabase, profile.id, "diagnostico.analisar.erro",
      "digital_diagnostics", id, { error: message });
    return NextResponse.json(
      { ok: false, error: message }, { status: 500 });
  }
}
