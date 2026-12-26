import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/server/accessGuard";
import { requireModule, jsonError } from "@/lib/server/routeGuard";
import { hasModulePermission } from "@/lib/server/permissions";
import {
  encryptSecret, decryptSecret, randomToken, sha256Hex, vaultConfigured,
  appBaseUrl,
} from "@/lib/server/products";
import {
  DOCUMENT_BUCKET, DOCUMENT_MAX_BYTES, safeFileName, validateDocumentFile,
} from "@/lib/domain/products";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Documentos e Cofre. Arquivo em bucket privado; download só por URL
 * assinada curta após document_can_access() no banco. Cofre exige
 * documentos.admin + VAULT_ENCRYPTION_KEY; sem chave, pendente de
 * configuração e nenhum segredo é gravado.
 */

export async function GET() {
  const guard = await requireModule("documentos", "view", "documentos");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;
  const admin = adminClient();
  const ref = admin ?? supabase;
  const vaultAllowed = await hasModulePermission(
    supabase, profile, "documentos", "admin");

  const [folders, documents, versions, permissions, shares, accessLogs,
    clients, projects, contracts, vaultItems] = await Promise.all([
    supabase.from("document_folders").select("*")
      .is("deleted_at", null).order("name").limit(500),
    supabase.from("documents").select("*")
      .is("deleted_at", null).order("updated_at", { ascending: false })
      .limit(500),
    supabase.from("document_versions")
      .select("id,document_id,version,original_name,mime_type,size_bytes,sha256,status,created_at")
      .order("created_at", { ascending: false }).limit(1000),
    supabase.from("document_permissions").select("*")
      .order("created_at", { ascending: false }).limit(500),
    supabase.from("document_share_links")
      .select("id,document_id,label,expires_at,max_downloads,download_count,revoked_at,created_at")
      .order("created_at", { ascending: false }).limit(300),
    supabase.from("document_access_logs")
      .select("id,document_id,action,created_at")
      .order("created_at", { ascending: false }).limit(100),
    ref.from("clients").select("id,company_name")
      .is("deleted_at", null).order("company_name").limit(500),
    ref.from("projects").select("id,name,client_id")
      .order("updated_at", { ascending: false }).limit(500),
    ref.from("contracts").select("id,client_id,status,total_amount,created_at")
      .order("created_at", { ascending: false }).limit(500),
    vaultAllowed
      ? supabase.from("vault_items")
        .select("id,client_id,project_id,title,category,username_hint,url,notes,last_revealed_at,created_at,updated_at")
        .is("deleted_at", null).order("title").limit(300)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (documents.error) {
    return jsonError(documents.error, "Falha ao carregar documentos.", 500);
  }
  return NextResponse.json({
    ok: true,
    folders: folders.data ?? [], documents: documents.data ?? [],
    versions: versions.data ?? [], permissions: permissions.data ?? [],
    shares: shares.data ?? [], accessLogs: accessLogs.data ?? [],
    clients: clients.data ?? [], projects: projects.data ?? [],
    contracts: contracts.data ?? [], vaultItems: vaultItems.data ?? [],
    vaultAllowed, vaultConfigured: vaultConfigured(),
    bucket: DOCUMENT_BUCKET, maxBytes: DOCUMENT_MAX_BYTES,
    antivirus: "Varredura local gratuita ativa no fechamento do upload (EICAR, executável disfarçado e macro bloqueados), além de tipo, tamanho e assinatura. Antivírus de provedor é opcional.",
  });
}

async function canAccess(
  supabase: SupabaseClient,
  documentId: string, action: "view" | "edit" | "share",
): Promise<boolean> {
  const { data } = await supabase.rpc("document_can_access", {
    p_document_id: documentId, p_action: action,
  });
  return data === true;
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const action = String(body.action ?? "");
  const admin = adminClient();

  if (action === "prepare_upload" || action === "create_folder") {
    const guard = await requireModule("documentos", "create", "criar documento");
    if (!guard.ok) return guard.response;
    const { supabase, profile } = guard;

    if (action === "create_folder") {
      const { data, error } = await supabase.from("document_folders")
        .insert({
          name: String(body.name ?? "").trim(),
          category: String(body.category ?? "geral"),
          client_id: body.clientId || null,
          project_id: body.projectId || null,
          contract_id: body.contractId || null,
          parent_id: body.parentId || null,
          portal_visible: body.portalVisible === true,
          sensitivity: body.sensitivity === "restrito" ? "restrito" : "normal",
          created_by: profile.id,
        }).select("*").single();
      if (error) return jsonError(error, "Não foi possível criar a pasta.");
      return NextResponse.json({ ok: true, folder: data });
    }

    const fileName = String(body.fileName ?? "");
    const mimeType = String(body.mimeType ?? "");
    const sizeBytes = Number(body.sizeBytes ?? 0);
    const validation = validateDocumentFile({ name: fileName, mimeType, sizeBytes });
    if (!validation.ok) {
      return NextResponse.json(
        { ok: false, error: validation.error }, { status: 400 });
    }

    let documentId = String(body.documentId ?? "");
    let clientId = body.clientId ? String(body.clientId) : null;
    if (documentId) {
      if (!await canAccess(supabase, documentId, "edit")) {
        return NextResponse.json(
          { ok: false, error: "Sem permissão para nova versão deste documento." },
          { status: 403 });
      }
      const { data: doc } = await supabase.from("documents")
        .select("id,client_id").eq("id", documentId).maybeSingle();
      if (!doc) return NextResponse.json(
        { ok: false, error: "Documento não encontrado." }, { status: 404 });
      clientId = doc.client_id;
    } else {
      const title = String(body.title ?? "").trim();
      if (title.length < 2) {
        return NextResponse.json(
          { ok: false, error: "Informe o título do documento." }, { status: 400 });
      }
      const sensitivity = body.sensitivity === "restrito" ? "restrito" : "normal";
      const { data: doc, error } = await supabase.from("documents").insert({
        title, category: String(body.category ?? "geral"),
        description: String(body.description ?? "").trim() || null,
        folder_id: body.folderId || null,
        client_id: clientId,
        project_id: body.projectId || null,
        contract_id: body.contractId || null,
        sensitivity,
        portal_visible: sensitivity === "normal" && body.portalVisible === true,
        retention_until: body.retentionUntil || null,
        created_by: profile.id,
      }).select("*").single();
      if (error || !doc) return jsonError(error, "Não foi possível criar o documento.");
      documentId = doc.id;
    }

    const { data: last } = await supabase.from("document_versions")
      .select("version").eq("document_id", documentId)
      .order("version", { ascending: false }).limit(1).maybeSingle();
    const version = Number(last?.version ?? 0) + 1;
    const storagePath = `${clientId ?? "interno"}/${documentId}/v${version}-${safeFileName(fileName)}`;
    const { data: versionRow, error: versionError } = await supabase
      .from("document_versions").insert({
        document_id: documentId, version, storage_path: storagePath,
        original_name: fileName, mime_type: mimeType,
        size_bytes: sizeBytes, status: "pendente", uploaded_by: profile.id,
      }).select("*").single();
    if (versionError || !versionRow) {
      return jsonError(versionError, "Não foi possível preparar o upload.");
    }
    return NextResponse.json({
      ok: true, documentId, version: versionRow, storagePath,
      bucket: DOCUMENT_BUCKET,
    });
  }

  if (action.startsWith("vault_")) {
    const guard = await requireModule("documentos", "admin", "o cofre");
    if (!guard.ok) return guard.response;
    const { supabase, profile } = guard;
    if (!vaultConfigured() || !admin) {
      return NextResponse.json({
        ok: false,
        error: "Cofre pendente de configuração: defina VAULT_ENCRYPTION_KEY (32 bytes em base64) e SUPABASE_SERVICE_ROLE_KEY na Vercel. Nenhum segredo foi gravado.",
      }, { status: 503 });
    }
    if (action === "vault_create") {
      const title = String(body.title ?? "").trim();
      const secret = String(body.secret ?? "");
      if (title.length < 2 || !secret) {
        return NextResponse.json(
          { ok: false, error: "Informe título e segredo." }, { status: 400 });
      }
      const { data: item, error } = await supabase.from("vault_items").insert({
        title, category: String(body.category ?? "acesso"),
        client_id: body.clientId || null,
        project_id: body.projectId || null,
        username_hint: String(body.usernameHint ?? "").trim() || null,
        url: String(body.url ?? "").trim() || null,
        notes: String(body.notes ?? "").trim() || null,
        created_by: profile.id,
      }).select("*").single();
      if (error || !item) return jsonError(error, "Não foi possível criar o item do cofre.");
      const encrypted = encryptSecret(secret);
      const { error: secretError } = await admin.from("vault_secrets").insert({
        vault_item_id: item.id, ciphertext: encrypted.ciphertext,
        iv: encrypted.iv, auth_tag: encrypted.authTag,
        key_version: encrypted.keyVersion,
      });
      if (secretError) {
        await supabase.from("vault_items")
          .update({ deleted_at: new Date().toISOString() }).eq("id", item.id);
        return jsonError(secretError, "Não foi possível cifrar/guardar o segredo.", 500);
      }
      return NextResponse.json({ ok: true, item });
    }
    if (action === "vault_reveal") {
      const id = String(body.id ?? "");
      const { data: item } = await supabase.from("vault_items")
        .select("id,title").eq("id", id).is("deleted_at", null).maybeSingle();
      const { data: secretRow } = item
        ? await admin.from("vault_secrets").select("*")
          .eq("vault_item_id", id).maybeSingle()
        : { data: null };
      if (!item || !secretRow) {
        return NextResponse.json(
          { ok: false, error: "Item do cofre não encontrado." }, { status: 404 });
      }
      let secret: string;
      try {
        secret = decryptSecret({
          ciphertext: secretRow.ciphertext, iv: secretRow.iv,
          authTag: secretRow.auth_tag,
        });
      } catch {
        return NextResponse.json({
          ok: false,
          error: "Não foi possível decifrar. Confira se VAULT_ENCRYPTION_KEY é a mesma usada ao gravar.",
        }, { status: 500 });
      }
      await supabase.from("vault_items").update({
        last_revealed_at: new Date().toISOString(),
        last_revealed_by: profile.id,
      }).eq("id", id);
      await admin.from("audit_log").insert({
        actor_profile: profile.id, action: "vault_reveal",
        entity: "vault_items", entity_id: id, origin: "documentos",
        detail: { title: item.title },
      });
      return NextResponse.json(
        { ok: true, secret },
        { headers: { "cache-control": "no-store" } });
    }
    if (action === "vault_delete") {
      const id = String(body.id ?? "");
      const { data: item } = await supabase.from("vault_items")
        .select("id,title").eq("id", id).maybeSingle();
      if (!item || String(body.confirmTitle ?? "") !== item.title) {
        return NextResponse.json({
          ok: false,
          error: "Confirmação reforçada: digite o título exato para excluir do cofre.",
        }, { status: 400 });
      }
      await admin.from("vault_secrets").delete().eq("vault_item_id", id);
      const { error } = await supabase.from("vault_items")
        .update({ deleted_at: new Date().toISOString() }).eq("id", id);
      if (error) return jsonError(error, "Não foi possível excluir do cofre.");
      return NextResponse.json({ ok: true });
    }
  }

  const guard = await requireModule("documentos", "edit", "editar documentos");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;

  if (action === "update_document") {
    const id = String(body.id ?? "");
    if (!await canAccess(supabase, id, "edit")) {
      return NextResponse.json(
        { ok: false, error: "Sem permissão neste documento." }, { status: 403 });
    }
    const sensitivity = body.sensitivity === "restrito" ? "restrito" : "normal";
    const { data, error } = await supabase.from("documents").update({
      title: String(body.title ?? "").trim(),
      category: String(body.category ?? "geral"),
      description: String(body.description ?? "").trim() || null,
      folder_id: body.folderId || null,
      client_id: body.clientId || null,
      project_id: body.projectId || null,
      contract_id: body.contractId || null,
      sensitivity,
      portal_visible: sensitivity === "normal" && body.portalVisible === true,
      retention_until: body.retentionUntil || null,
      legal_hold: body.legalHold === true,
    }).eq("id", id).select("*").single();
    if (error) return jsonError(error, "Não foi possível atualizar o documento.");
    return NextResponse.json({ ok: true, document: data });
  }

  if (action === "delete_document" || action === "restore_document") {
    const id = String(body.id ?? "");
    if (!await canAccess(supabase, id, "edit")) {
      return NextResponse.json(
        { ok: false, error: "Sem permissão neste documento." }, { status: 403 });
    }
    const { data: doc } = await supabase.from("documents")
      .select("id,title,legal_hold,retention_until").eq("id", id).maybeSingle();
    if (!doc) return NextResponse.json(
      { ok: false, error: "Documento não encontrado." }, { status: 404 });
    if (action === "delete_document") {
      if (String(body.confirmTitle ?? "") !== doc.title) {
        return NextResponse.json({
          ok: false,
          error: "Confirmação reforçada: digite o título exato do documento.",
        }, { status: 400 });
      }
      if (doc.legal_hold) {
        return NextResponse.json({
          ok: false,
          error: "Documento em retenção legal (legal hold): exclusão bloqueada.",
        }, { status: 409 });
      }
      const retentionFuture = doc.retention_until
        && new Date(`${doc.retention_until}T23:59:59-03:00`) > new Date();
      if (retentionFuture
        && !await hasModulePermission(supabase, profile, "documentos", "admin")) {
        return NextResponse.json({
          ok: false,
          error: "Documento dentro do prazo de retenção: só sócio ADM Master pode excluir antes.",
        }, { status: 409 });
      }
    }
    const { error } = await supabase.from("documents").update({
      deleted_at: action === "delete_document" ? new Date().toISOString() : null,
      deleted_by: action === "delete_document" ? profile.id : null,
      portal_visible: action === "delete_document" ? false : undefined,
    }).eq("id", id);
    if (error) return jsonError(error, "Não foi possível concluir a ação.");
    await supabase.from("document_access_logs").insert({
      document_id: id, actor_profile: profile.id,
      action: action === "delete_document" ? "delete" : "restore",
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "add_permission") {
    const documentId = body.documentId ? String(body.documentId) : null;
    const folderId = body.folderId ? String(body.folderId) : null;
    if (documentId && !await canAccess(supabase, documentId, "edit")) {
      return NextResponse.json(
        { ok: false, error: "Sem permissão neste documento." }, { status: 403 });
    }
    const targetCount = [body.profileId, body.role, body.portalClientId]
      .filter(Boolean).length;
    if ((!documentId && !folderId) || targetCount !== 1) {
      return NextResponse.json({
        ok: false,
        error: "Escolha documento ou pasta e exatamente um destino da permissão.",
      }, { status: 400 });
    }
    const { data, error } = await supabase.from("document_permissions").insert({
      document_id: documentId, folder_id: folderId,
      profile_id: body.profileId || null,
      role: body.role || null,
      portal_client_id: body.portalClientId || null,
      can_view: body.canView !== false,
      can_edit: body.canEdit === true,
      can_share: body.canShare === true,
      created_by: profile.id,
    }).select("*").single();
    if (error) return jsonError(error, "Não foi possível gravar a permissão.");
    return NextResponse.json({ ok: true, permission: data });
  }

  if (action === "remove_permission") {
    const { error } = await supabase.from("document_permissions")
      .delete().eq("id", String(body.id ?? ""));
    if (error) return jsonError(error, "Não foi possível remover a permissão.");
    return NextResponse.json({ ok: true });
  }

  if (action === "create_share") {
    const documentId = String(body.documentId ?? "");
    if (!await canAccess(supabase, documentId, "share")) {
      return NextResponse.json(
        { ok: false, error: "Sem permissão para compartilhar este documento." },
        { status: 403 });
    }
    if (!admin) {
      return NextResponse.json({
        ok: false,
        error: "Pendente de configuração: compartilhamento seguro exige SUPABASE_SERVICE_ROLE_KEY no servidor.",
      }, { status: 503 });
    }
    const days = Math.min(30, Math.max(1, Number(body.days ?? 7)));
    const expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
    const { data: link, error } = await supabase.from("document_share_links")
      .insert({
        document_id: documentId,
        label: String(body.label ?? "").trim() || null,
        expires_at: expiresAt,
        max_downloads: body.maxDownloads ? Number(body.maxDownloads) : null,
        created_by: profile.id,
      }).select("*").single();
    if (error || !link) return jsonError(error, "Não foi possível criar o link.");
    const token = randomToken();
    const { error: tokenError } = await admin
      .from("document_share_link_tokens")
      .insert({ share_link_id: link.id, token_hash: sha256Hex(token) });
    if (tokenError) {
      await supabase.from("document_share_links")
        .update({ revoked_at: new Date().toISOString() }).eq("id", link.id);
      return jsonError(tokenError, "Não foi possível proteger o link.", 500);
    }
    await supabase.from("document_access_logs").insert({
      document_id: documentId, actor_profile: profile.id, action: "share",
      detail: { expiresAt },
    });
    return NextResponse.json({
      ok: true, link,
      shareUrl: `${appBaseUrl(request)}/compartilhado/${token}`,
      note: "Link temporário mostrado uma única vez; no banco fica só o hash.",
    });
  }

  if (action === "revoke_share") {
    const { error } = await supabase.from("document_share_links").update({
      revoked_at: new Date().toISOString(), revoked_by: profile.id,
    }).eq("id", String(body.id ?? ""));
    if (error) return jsonError(error, "Não foi possível revogar o link.");
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json(
    { ok: false, error: "Ação desconhecida." }, { status: 400 });
}
