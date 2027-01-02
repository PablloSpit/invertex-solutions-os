import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/server/accessGuard";
import { loadSessionProfile, hasModulePermission } from "@/lib/server/permissions";
import { sha256Hex } from "@/lib/server/products";
import {
  DOCUMENT_BUCKET, fileSignatureMatches, validateDocumentFile,
} from "@/lib/domain/products";
import { scanFileBytes } from "@/lib/domain/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Fecha o upload: confere objeto real no bucket privado (tamanho,
 * assinatura do formato e SHA-256) antes de marcar a versão como pronta.
 * Arquivo inválido é removido e a versão fica rejeitada. Varredura
 * local gratuita (EICAR, executável disfarçado, macro) roda aqui;
 * antivírus de provedor continua opcional, sem simulação.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Sistema sem conexão agora. Tente de novo em instantes." },
      { status: 503 });
  }
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json(
      { ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  const admin = adminClient();
  if (!admin) {
    return NextResponse.json({
      ok: false,
      error: "Pendente de configuração: conferência do upload exige SUPABASE_SERVICE_ROLE_KEY no servidor.",
    }, { status: 503 });
  }
  const body = await request.json().catch(() => ({})) as { versionId?: string };
  const versionId = String(body.versionId ?? "");
  const { data: version } = await admin.from("document_versions")
    .select("*").eq("id", versionId).maybeSingle();
  if (!version) {
    return NextResponse.json(
      { ok: false, error: "Versão não encontrada." }, { status: 404 });
  }
  const profile = await loadSessionProfile(supabase);
  const internalAllowed = profile
    ? await hasModulePermission(supabase, profile, "documentos", "create")
      || await hasModulePermission(supabase, profile, "documentos", "edit")
    : false;
  const { data: portalUserId } = await supabase.rpc("current_portal_user_id");
  const portalAllowed = Boolean(portalUserId)
    && version.uploaded_by_portal_user_id === portalUserId;
  if (!internalAllowed && !portalAllowed) {
    return NextResponse.json(
      { ok: false, error: "Sem permissão para fechar este upload." },
      { status: 403 });
  }
  if (version.status === "pronto") {
    return NextResponse.json({ ok: true, version, alreadyReady: true });
  }

  const { data: blob, error: downloadError } = await admin.storage
    .from(DOCUMENT_BUCKET).download(version.storage_path);
  if (downloadError || !blob) {
    return NextResponse.json(
      { ok: false, error: "Arquivo não chegou ao storage. Envie de novo." },
      { status: 400 });
  }
  const bytes = Buffer.from(await blob.arrayBuffer());
  const validation = validateDocumentFile({
    name: version.original_name, mimeType: version.mime_type,
    sizeBytes: bytes.length,
  });
  const signatureOk = fileSignatureMatches(
    validation.extension ?? "", [...bytes.subarray(0, 16)]);
  const scan = scanFileBytes(String(version.original_name ?? ""), bytes);
  if (!validation.ok || !signatureOk || !scan.ok
    || bytes.length !== Number(version.size_bytes)) {
    await admin.storage.from(DOCUMENT_BUCKET).remove([version.storage_path]);
    await admin.from("document_versions")
      .update({ status: "rejeitado" }).eq("id", version.id);
    return NextResponse.json({
      ok: false,
      error: scan.reason ?? validation.error
        ?? "Arquivo recusado: conteúdo não confere com o tipo declarado ou tamanho divergiu.",
    }, { status: 400 });
  }

  const sha256 = sha256Hex(bytes);
  const { data: updated, error: updateError } = await admin
    .from("document_versions")
    .update({ status: "pronto", sha256 }).eq("id", version.id)
    .select("*").single();
  if (updateError) {
    return NextResponse.json(
      { ok: false, error: "Não foi possível marcar a versão como pronta." },
      { status: 500 });
  }
  await admin.from("documents")
    .update({ current_version: version.version })
    .eq("id", version.document_id)
    .lt("current_version", version.version);
  await admin.from("document_access_logs").insert({
    document_id: version.document_id, version_id: version.id,
    actor_profile: profile?.id ?? null,
    portal_user_id: portalAllowed ? portalUserId : null,
    action: "upload",
    detail: { version: version.version, sha256 },
  });
  return NextResponse.json({ ok: true, version: updated });
}
