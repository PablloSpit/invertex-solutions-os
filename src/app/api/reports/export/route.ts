import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  buildConsolidatedCsv, buildSimplePdf, parseReportFilters,
  reportPdfLines,
} from "@/lib/domain/reports";
import { auditReportExport, buildReport } from "@/lib/server/reports";
import {
  hasModulePermission, loadSessionProfile,
} from "@/lib/server/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/reports/export?format=csv|pdf&from&to&clientId&responsibleId&status
 * Exige relatorios.export e exporta só as seções que o papel pode ver
 * na fonte (mesma regra da tela). Registra reports.export em audit_log
 * sem dado sensível.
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
  if (!await hasModulePermission(supabase, profile, "relatorios", "export")) {
    return NextResponse.json(
      { ok: false, error: "Sem permissão para exportar relatórios." },
      { status: 403 });
  }
  const params = new URL(request.url).searchParams;
  const format = params.get("format") ?? "csv";
  if (format !== "csv" && format !== "pdf") {
    return NextResponse.json(
      { ok: false, error: "Formato inválido: use csv ou pdf." },
      { status: 400 });
  }
  const { filters, error } = parseReportFilters(params);
  if (error) {
    return NextResponse.json({ ok: false, error }, { status: 400 });
  }

  const report = await buildReport(supabase, profile, filters);
  await auditReportExport(supabase, profile, {
    format,
    from: filters.from,
    to: filters.to,
    sections: report.sections.map((section) => section.key),
  });

  const filename = `relatorio-${filters.from}-a-${filters.to}.${format}`;
  if (format === "csv") {
    return new NextResponse(buildConsolidatedCsv(report), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }
  const pdf = buildSimplePdf(
    "Relatório InVertex Solutions", reportPdfLines(report));
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
