import { NextResponse } from "next/server";
import {
  DIAGNOSTIC_BUCKET, diagnosticAssetSignatureMatches, safeAssetFileName,
  validateDiagnosticAsset,
} from "@/lib/domain/diagnostico";
import { auditEvent } from "@/lib/server/authAudit";
import {
  UUID_RE, loadDiagnostic, requireDiagnostico, signedDiagnosticUrl,
  textOrNull,
} from "@/lib/server/diagnostico";
import { jsonError } from "@/lib/server/routeGuard";
import { parseUploadRequest } from "@/lib/domain/upload-direct";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const ASSET_CHANNELS = ["google", "site", "instagram", "geral"];

/** Lista anexos com URL assinada temporária (10 min). */
export async function GET(_request: Request, { params }: Context) {
  const guard = await requireDiagnostico("view", "diagnósticos");
  if (!guard.ok) return guard.response;
  const { supabase } = guard;
  const { id } = await params;
  if (!UUID_RE.test(id) || !await loadDiagnostic(supabase, id)) {
    return NextResponse.json(
      { ok: false, error: "Diagnóstico não encontrado." }, { status: 404 });
  }
  const { data, error } = await supabase.from("diagnostic_assets")
    .select("*").eq("diagnostic_id", id).order("created_at");
  if (error) {
    return NextResponse.json(
      { ok: false, error: "Não foi possível carregar os anexos." },
      { status: 500 });
  }
  const assets = await Promise.all(
    ((data ?? []) as Record<string, unknown>[]).map(async (asset) => {
      const signedUrl = await signedDiagnosticUrl(
        supabase, String(asset.storage_path));
      return {
        ...asset, file_name: asset.filename,
        signedUrl, signed_url: signedUrl,
      };
    }),
  );
  return NextResponse.json({ ok: true, assets });
}

/**
 * Evidência em dois passos: "preparar" confere extensão/tipo/tamanho e
 * devolve o endereço de envio; "registrar" relê o arquivo guardado,
 * confere tamanho e assinatura e grava. Executável é bloqueado. Bucket
 * privado, nunca público.
 */
export async function POST(request: Request, { params }: Context) {
  const guard = await requireDiagnostico("edit", "enviar evidência");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;
  const { id } = await params;
  if (!UUID_RE.test(id) || !await loadDiagnostic(supabase, id)) {
    return NextResponse.json(
      { ok: false, error: "Diagnóstico não encontrado." }, { status: 404 });
  }
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const file = parseUploadRequest(body);
  const channel = textOrNull(body.channel, 20) ?? "geral";
  if (!ASSET_CHANNELS.includes(channel)) {
    return NextResponse.json(
      { ok: false, error: "Canal do anexo inválido." }, { status: 400 });
  }
  const validation = validateDiagnosticAsset({
    name: file.name, mimeType: file.mime, sizeBytes: file.size,
  });
  if (!validation.ok) {
    return NextResponse.json(
      { ok: false, error: validation.error }, { status: 400 });
  }
  const bucket = supabase.storage.from(DIAGNOSTIC_BUCKET);
  if (body.action === "preparar") {
    const path = `${id}/${channel}/${Date.now()}-${safeAssetFileName(file.name)}`;
    const { data, error } = await bucket.createSignedUploadUrl(path);
    if (error || !data) {
      return NextResponse.json(
        { ok: false, error: "Não foi possível preparar o envio do anexo." },
        { status: 500 });
    }
    return NextResponse.json({ ok: true, upload: { path, token: data.token } });
  }
  const storagePath = String(body.path ?? "");
  if (!storagePath.startsWith(`${id}/${channel}/`) || storagePath.includes("..")) {
    return NextResponse.json(
      { ok: false, error: "Anexo não encontrado." }, { status: 400 });
  }
  const { data: known } = await supabase.from("diagnostic_assets")
    .select("id").eq("storage_path", storagePath).limit(1);
  if (known?.length) {
    return NextResponse.json(
      { ok: false, error: "Este anexo já foi registrado." }, { status: 409 });
  }
  const { data: stored } = await bucket.download(storagePath);
  if (!stored) {
    return NextResponse.json(
      { ok: false, error: "O arquivo não chegou ao armazenamento. Envie de novo." },
      { status: 400 });
  }
  const bytes = new Uint8Array(await stored.arrayBuffer());
  const storedValidation = validateDiagnosticAsset({
    name: file.name, mimeType: file.mime, sizeBytes: bytes.length,
  });
  if (!storedValidation.ok || !diagnosticAssetSignatureMatches(
    validation.extension, [...bytes.slice(0, 16)])) {
    await bucket.remove([storagePath]);
    return NextResponse.json({
      ok: false,
      error: storedValidation.ok
        ? "O conteúdo do arquivo não combina com a extensão informada."
        : storedValidation.error,
    }, { status: 400 });
  }
  const { data, error } = await supabase.from("diagnostic_assets").insert({
    diagnostic_id: id,
    channel,
    storage_path: storagePath,
    filename: file.name.slice(0, 180),
    mime_type: file.mime || "application/octet-stream",
    size_bytes: bytes.length,
    description: textOrNull(body.description, 1000),
    uploaded_by: profile.id,
  }).select("*").single();
  if (error || !data) {
    await supabase.storage.from(DIAGNOSTIC_BUCKET).remove([storagePath]);
    return jsonError(error, "Não foi possível registrar o anexo.", 500);
  }
  await auditEvent(supabase, profile.id, "diagnostico.anexo.enviar",
    "digital_diagnostics", id, { channel, filename: data.filename });
  return NextResponse.json({ ok: true, asset: data }, { status: 201 });
}

/** Remove anexo (arquivo + registro). Body ou query: assetId. */
export async function DELETE(request: Request, { params }: Context) {
  const guard = await requireDiagnostico("edit", "remover evidência");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;
  const { id } = await params;
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const assetId = textOrNull(
    body.assetId ?? body.asset_id
      ?? new URL(request.url).searchParams.get("assetId")
      ?? new URL(request.url).searchParams.get("asset_id"), 60);
  if (!UUID_RE.test(id) || !assetId || !UUID_RE.test(assetId)) {
    return NextResponse.json(
      { ok: false, error: "Anexo não encontrado." }, { status: 404 });
  }
  const { data: asset } = await supabase.from("diagnostic_assets")
    .select("id,storage_path,filename")
    .eq("id", assetId).eq("diagnostic_id", id).maybeSingle();
  if (!asset) {
    return NextResponse.json(
      { ok: false, error: "Anexo não encontrado." }, { status: 404 });
  }
  await supabase.storage.from(DIAGNOSTIC_BUCKET).remove([asset.storage_path]);
  const { error } = await supabase.from("diagnostic_assets")
    .delete().eq("id", assetId).eq("diagnostic_id", id);
  if (error) return jsonError(error, "Não foi possível remover o anexo.", 500);
  await auditEvent(supabase, profile.id, "diagnostico.anexo.remover",
    "digital_diagnostics", id, { filename: asset.filename });
  return NextResponse.json({ ok: true, deleted: true });
}
