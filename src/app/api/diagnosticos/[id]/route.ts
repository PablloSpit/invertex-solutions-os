import { NextResponse } from "next/server";
import { DIAGNOSTIC_STATUSES } from "@/lib/domain/diagnostico";
import { auditEvent } from "@/lib/server/authAudit";
import {
  UUID_RE, diagnosticFieldsFromPayload, loadDiagnostic,
  loadDiagnosticDetail, pick, requireDiagnostico, signedDiagnosticUrl,
  textOrNull,
} from "@/lib/server/diagnostico";
import { jsonError } from "@/lib/server/routeGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Detalhe completo: diagnóstico, anexos, achados, recomendações, PDFs. */
export async function GET(_request: Request, { params }: Context) {
  const guard = await requireDiagnostico("view", "diagnósticos");
  if (!guard.ok) return guard.response;
  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json(
      { ok: false, error: "Diagnóstico não encontrado." }, { status: 404 });
  }
  const detail = await loadDiagnosticDetail(guard.supabase, id);
  if (!detail) {
    return NextResponse.json(
      { ok: false, error: "Diagnóstico não encontrado." }, { status: 404 });
  }
  const checkup = detail.checkup as {
    score: number | string | null; evaluated_weight: number;
    total_weight: number;
  } | null;
  const item = {
    ...detail.diagnostic,
    score: checkup?.score ?? null,
    score_coverage: checkup?.total_weight
      ? Math.round((checkup.evaluated_weight / checkup.total_weight) * 100)
      : null,
    partial: checkup
      ? checkup.evaluated_weight < checkup.total_weight : null,
  };
  const assets = await Promise.all(
    (detail.assets as Record<string, unknown>[]).map(async (asset) => ({
      ...asset,
      file_name: asset.filename,
      signed_url: await signedDiagnosticUrl(
        guard.supabase, String(asset.storage_path)),
    })),
  );
  const reports = (detail.reports as Record<string, unknown>[]).map(
    (report) => ({
      ...report,
      company_name: detail.diagnostic.company_name,
      file_name: String(report.storage_path).split("/").pop(),
    }));
  return NextResponse.json({
    ok: true, ...detail, item, assets, reports,
  });
}

/**
 * Edita campos, muda status, aprova ou registra apresentação.
 * Aprovar exige análise feita (achado existente): relatório sem revisão
 * não vira aprovado por atalho.
 */
export async function PATCH(request: Request, { params }: Context) {
  const guard = await requireDiagnostico("edit", "editar diagnóstico");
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
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json(
      { ok: false, error: "Dados inválidos." }, { status: 400 });
  }
  const { fields, error } = diagnosticFieldsFromPayload(body, { partial: true });
  if (error) {
    return NextResponse.json({ ok: false, error }, { status: 400 });
  }

  const action = textOrNull(pick(body, "action"), 40);
  const rawStatus = textOrNull(pick(body, "status"), 40);
  const status = rawStatus === "pronto_analise"
    ? "pronto_para_analise" : rawStatus;
  if (action === "aprovar" || status === "aprovado") {
    const { count } = await supabase.from("diagnostic_findings")
      .select("id", { count: "exact", head: true })
      .eq("diagnostic_id", id);
    if (!count) {
      return NextResponse.json({
        ok: false,
        error: "Execute a análise e revise os achados antes de aprovar.",
      }, { status: 409 });
    }
    fields.status = "aprovado";
    fields.approved_at = new Date().toISOString();
    fields.approved_by = profile.id;
  } else if (action === "apresentado" || status === "apresentado") {
    fields.status = "apresentado";
    fields.presented_at = textOrNull(pick(body, "presentedAt", "presented_at"), 40)
      ?? new Date().toISOString();
    const result = textOrNull(
      pick(body, "presentationResult", "presentation_result"), 40);
    if (result) fields.presentation_result = result;
  } else if (status) {
    if (!(DIAGNOSTIC_STATUSES as readonly string[]).includes(status)) {
      return NextResponse.json(
        { ok: false, error: "Status inválido." }, { status: 400 });
    }
    // Status de fluxo interno não é forçado pela tela: em_analise nasce
    // da análise, pdf_gerado da geração, convertido_* das ações próprias.
    if (["em_analise", "pdf_gerado", "convertido_proposta",
      "convertido_cliente"].includes(status)) {
      return NextResponse.json({
        ok: false,
        error: "Este status é resultado de uma ação do sistema, não de edição manual.",
      }, { status: 409 });
    }
    fields.status = status;
  }
  const result = textOrNull(
    pick(body, "presentationResult", "presentation_result"), 40);
  if (result && fields.presentation_result === undefined) {
    fields.presentation_result = result;
  }

  const { data, error: updateError } = await supabase
    .from("digital_diagnostics").update(fields).eq("id", id)
    .select("*").single();
  if (updateError || !data) {
    return jsonError(updateError, "Não foi possível atualizar o diagnóstico.", 500);
  }
  await auditEvent(supabase, profile.id,
    fields.status === "aprovado" ? "diagnostico.aprovar"
      : fields.status === "apresentado" ? "diagnostico.apresentado"
      : "diagnostico.editar",
    "digital_diagnostics", id, { status: data.status });
  return NextResponse.json({ ok: true, diagnostic: data, item: data });
}

/**
 * Exclui de vez (achados/anexos/PDFs vinculados saem junto) ou arquiva
 * com `?arquivar=1`. Exige permissão delete do módulo.
 */
export async function DELETE(request: Request, { params }: Context) {
  const guard = await requireDiagnostico("delete", "excluir diagnóstico");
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
  const paramsUrl = new URL(request.url).searchParams;
  const hardDelete = paramsUrl.get("arquivar") !== "1";
  if (!hardDelete) {
    const { error } = await supabase.from("digital_diagnostics")
      .update({ status: "arquivado" }).eq("id", id);
    if (error) return jsonError(error, "Não foi possível arquivar.", 500);
    await auditEvent(supabase, profile.id, "diagnostico.arquivar",
      "digital_diagnostics", id, {});
    return NextResponse.json({ ok: true, archived: true });
  }
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const confirmName = textOrNull(
    pick(body, "confirmCompanyName", "confirm_company_name"), 200);
  if (confirmName && confirmName !== diagnostic.company_name) {
    return NextResponse.json({
      ok: false,
      error: "Confirmação reforçada: informe o nome exato da empresa para excluir.",
    }, { status: 400 });
  }
  // Arquivos primeiro: evidência e PDFs do bucket privado.
  const [{ data: assets }, { data: reports }] = await Promise.all([
    supabase.from("diagnostic_assets").select("storage_path")
      .eq("diagnostic_id", id),
    supabase.from("diagnostic_reports").select("storage_path")
      .eq("diagnostic_id", id),
  ]);
  const paths = [...(assets ?? []), ...(reports ?? [])]
    .map((row: { storage_path: string }) => row.storage_path);
  if (paths.length) {
    await supabase.storage.from("diagnostico").remove(paths);
  }
  const { error } = await supabase.from("digital_diagnostics")
    .delete().eq("id", id);
  if (error) return jsonError(error, "Não foi possível excluir.", 500);
  await auditEvent(supabase, profile.id, "diagnostico.excluir",
    "digital_diagnostics", id, { files: paths.length });
  return NextResponse.json({ ok: true, deleted: true });
}
