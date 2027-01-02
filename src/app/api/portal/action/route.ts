import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/server/accessGuard";
import { createSignatureLink } from "@/lib/server/contractSignature";
import { DOCUMENT_BUCKET } from "@/lib/domain/products";
import { portalMustChangePassword } from "@/lib/domain/portal-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Ações do cliente no portal. Toda escrita passa por RPC que deriva o
 * cliente da sessão; ID manipulado de outro cliente não encontra registro.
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
  // Senha provisória ainda ativa: nenhuma ação antes de criar a
  // senha definitiva em /api/portal/password.
  if (portalMustChangePassword(auth.user.user_metadata)) {
    return NextResponse.json({
      ok: false, code: "must_change_password",
      error: "Crie sua senha definitiva para usar o portal.",
    }, { status: 403 });
  }
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const action = String(body.action ?? "");

  if (action === "decide_deliverable") {
    const { data, error } = await supabase.rpc("portal_decide_deliverable", {
      p_deliverable_id: String(body.id ?? ""),
      p_decision: String(body.decision ?? ""),
      p_comment: String(body.comment ?? "") || null,
    });
    if (error) return NextResponse.json(
      { ok: false, error: friendlyError(error.message) }, { status: 400 });
    return NextResponse.json({ ok: true, deliverable: data });
  }

  if (action === "create_ticket") {
    const { data, error } = await supabase.rpc("portal_create_ticket", {
      p_subject: String(body.subject ?? ""),
      p_description: String(body.description ?? ""),
      p_category: String(body.category ?? "suporte"),
      p_priority: String(body.priority ?? "normal"),
      p_project_id: body.projectId ? String(body.projectId) : null,
    });
    if (error) return NextResponse.json(
      { ok: false, error: friendlyError(error.message) }, { status: 400 });
    return NextResponse.json({ ok: true, ticket: data });
  }

  if (action === "ticket_message") {
    const { data, error } = await supabase.rpc("portal_add_ticket_message", {
      p_ticket_id: String(body.ticketId ?? ""),
      p_body: String(body.body ?? ""),
    });
    if (error) return NextResponse.json(
      { ok: false, error: friendlyError(error.message) }, { status: 400 });
    return NextResponse.json({ ok: true, message: data });
  }

  if (action === "update_profile") {
    const { error } = await supabase.rpc("portal_update_client_profile", {
      p_contact_name: String(body.contactName ?? ""),
      p_phone: String(body.phone ?? ""),
      p_address: String(body.address ?? ""),
      p_city: String(body.city ?? ""),
      p_state: String(body.state ?? ""),
    });
    if (error) return NextResponse.json(
      { ok: false, error: friendlyError(error.message) }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (action === "sign_contract") {
    const contractId = String(body.id ?? "");
    // Só passa daqui o contrato liberado do próprio cliente da sessão.
    const { data: own, error: ownError } = await supabase.rpc(
      "portal_contract", { p_contract_id: contractId });
    if (ownError || !own) {
      return NextResponse.json(
        { ok: false, error: "Contrato não encontrado." }, { status: 404 });
    }
    const link = await createSignatureLink(contractId, null);
    if (link.error || !link.token) {
      return NextResponse.json({ ok: false, error: link.error }, { status: 400 });
    }
    return NextResponse.json({ ok: true, url: `/assinar/${link.token}` });
  }

  if (action === "download_document") {
    const documentId = String(body.id ?? "");
    const { data: allowed, error: accessError } = await supabase.rpc(
      "document_can_access", { p_document_id: documentId, p_action: "view" });
    if (accessError || allowed !== true) {
      return NextResponse.json(
        { ok: false, error: "Documento não encontrado." }, { status: 404 });
    }
    const admin = adminClient();
    if (!admin) {
      return NextResponse.json({
        ok: false,
        error: "Download indisponível agora. Avise a InVertex Solutions.",
      }, { status: 503 });
    }
    const { data: doc } = await admin.from("documents")
      .select("id,title,current_version").eq("id", documentId).maybeSingle();
    const { data: version } = doc
      ? await admin.from("document_versions")
        .select("id,storage_path,original_name")
        .eq("document_id", documentId).eq("version", doc.current_version)
        .eq("status", "pronto").maybeSingle()
      : { data: null };
    if (!doc || !version) {
      return NextResponse.json(
        { ok: false, error: "Documento indisponível." }, { status: 404 });
    }
    const { data: signed, error: signError } = await admin.storage
      .from(DOCUMENT_BUCKET)
      .createSignedUrl(version.storage_path, 300, {
        download: version.original_name,
      });
    if (signError || !signed?.signedUrl) {
      return NextResponse.json(
        { ok: false, error: "Não foi possível gerar o download seguro." },
        { status: 500 });
    }
    await supabase.rpc("portal_audit", {
      p_action: "document_download", p_entity: "documents",
      p_entity_id: documentId, p_detail: {},
    });
    return NextResponse.json({ ok: true, url: signed.signedUrl });
  }

  return NextResponse.json(
    { ok: false, error: "Ação desconhecida." }, { status: 400 });
}
