import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/accessGuard";
import { requireModule } from "@/lib/server/routeGuard";
import { DOCUMENT_BUCKET } from "@/lib/domain/products";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Download interno: permissão do módulo + document_can_access() no banco. */
export async function POST(request: Request) {
  const guard = await requireModule("documentos", "view", "documentos");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;
  const body = await request.json().catch(() => ({})) as { id?: string };
  const documentId = String(body.id ?? "");
  const { data: allowed } = await supabase.rpc("document_can_access", {
    p_document_id: documentId, p_action: "view",
  });
  if (allowed !== true) {
    return NextResponse.json(
      { ok: false, error: "Documento não encontrado." }, { status: 404 });
  }
  const admin = adminClient();
  if (!admin) {
    return NextResponse.json({
      ok: false,
      error: "Pendente de configuração: download seguro exige SUPABASE_SERVICE_ROLE_KEY no servidor.",
    }, { status: 503 });
  }
  const { data: doc } = await admin.from("documents")
    .select("id,current_version").eq("id", documentId).maybeSingle();
  const { data: version } = doc
    ? await admin.from("document_versions")
      .select("id,storage_path,original_name")
      .eq("document_id", documentId).eq("version", doc.current_version)
      .eq("status", "pronto").maybeSingle()
    : { data: null };
  if (!doc || !version) {
    return NextResponse.json(
      { ok: false, error: "Documento ainda sem arquivo pronto." },
      { status: 404 });
  }
  const { data: signed, error } = await admin.storage
    .from(DOCUMENT_BUCKET)
    .createSignedUrl(version.storage_path, 300, {
      download: version.original_name,
    });
  if (error || !signed?.signedUrl) {
    return NextResponse.json(
      { ok: false, error: "Não foi possível gerar o download seguro." },
      { status: 500 });
  }
  await supabase.from("document_access_logs").insert({
    document_id: documentId, version_id: version.id,
    actor_profile: profile.id, action: "download",
  });
  return NextResponse.json({ ok: true, url: signed.signedUrl });
}
