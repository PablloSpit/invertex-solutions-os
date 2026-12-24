import { NextResponse } from "next/server";
import { auditEvent } from "@/lib/server/authAudit";
import {
  UUID_RE, generateDiagnosticReport, loadDiagnostic, requireDiagnostico,
  signedDiagnosticUrl,
} from "@/lib/server/diagnostico";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const APPROVED_STATUSES = [
  "aprovado", "pdf_gerado", "apresentado",
  "convertido_proposta", "convertido_cliente",
];

/** Gera nova versão do PDF executivo. Exige aprovado + permissão export. */
export async function POST(_request: Request, { params }: Context) {
  const guard = await requireDiagnostico("export", "gerar PDF do diagnóstico");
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
  if (!APPROVED_STATUSES.includes(diagnostic.status)) {
    return NextResponse.json({
      ok: false,
      error: "Aprove o diagnóstico após a revisão para gerar o PDF.",
    }, { status: 409 });
  }
  try {
    const report = await generateDiagnosticReport(supabase, diagnostic, profile.id);
    const signedUrl = await signedDiagnosticUrl(supabase, report.storagePath);
    return NextResponse.json({
      ok: true, version: report.version,
      storagePath: report.storagePath, signedUrl, signed_url: signedUrl,
    }, { status: 201 });
  } catch (caught) {
    const message = caught instanceof Error
      ? caught.message : "Falha ao gerar o PDF.";
    await auditEvent(supabase, profile.id, "diagnostico.pdf.erro",
      "digital_diagnostics", id, { error: message });
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

/**
 * Baixa a versão mais recente (ou ?version=N) por URL assinada curta.
 * `?download=1` redireciona direto para o arquivo.
 */
export async function GET(request: Request, { params }: Context) {
  const guard = await requireDiagnostico("export", "baixar PDF do diagnóstico");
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
  if (!APPROVED_STATUSES.includes(diagnostic.status)) {
    return NextResponse.json({
      ok: false,
      error: "PDF disponível somente após aprovação do diagnóstico.",
    }, { status: 409 });
  }
  const search = new URL(request.url).searchParams;
  const version = Number(search.get("version"));
  const reportId = search.get("report_id") ?? search.get("reportId");
  let query = supabase.from("diagnostic_reports")
    .select("version,storage_path,created_at")
    .eq("diagnostic_id", id).order("version", { ascending: false }).limit(1);
  if (reportId && UUID_RE.test(reportId)) {
    query = supabase.from("diagnostic_reports")
      .select("version,storage_path,created_at")
      .eq("diagnostic_id", id).eq("id", reportId).limit(1);
  } else if (Number.isInteger(version) && version >= 1) {
    query = supabase.from("diagnostic_reports")
      .select("version,storage_path,created_at")
      .eq("diagnostic_id", id).eq("version", version).limit(1);
  }
  const { data } = await query.maybeSingle();
  if (!data) {
    return NextResponse.json(
      { ok: false, error: "Nenhum PDF gerado para este diagnóstico." },
      { status: 404 });
  }
  const signedUrl = await signedDiagnosticUrl(supabase, data.storage_path);
  if (!signedUrl) {
    return NextResponse.json({
      ok: false,
      error: "Não foi possível gerar o link temporário do PDF.",
    }, { status: 500 });
  }
  await auditEvent(supabase, profile.id, "diagnostico.pdf.baixar",
    "digital_diagnostics", id, { version: data.version });
  if (search.get("download") === "1") {
    return NextResponse.redirect(signedUrl);
  }
  return NextResponse.json({
    ok: true, version: data.version, createdAt: data.created_at,
    signedUrl, signed_url: signedUrl,
  });
}
