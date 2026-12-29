import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/accessGuard";
import { requireModule, jsonError } from "@/lib/server/routeGuard";
import { provisionPortalAccess } from "@/lib/server/portalAccess";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Administração interna do Portal do Cliente.
 * Convite: token bruto aparece uma única vez (link copiável/e-mail);
 * no banco fica só o SHA-256 em tabela sem policy para o cliente.
 */

const RELEASE_TABLES: Record<string, string> = {
  project: "projects",
  contract: "contracts",
  payment: "payments",
  deliverable: "deliverables",
  document: "documents",
  domain: "domains",
  site: "monitored_sites",
};

export async function GET(request: Request) {
  const guard = await requireModule("portal", "view", "o Portal do Cliente");
  if (!guard.ok) return guard.response;
  const { supabase } = guard;
  const clientId = new URL(request.url).searchParams.get("clientId");
  const admin = adminClient();
  const ref = admin ?? supabase;

  const [clients, users, invites, logs] = await Promise.all([
    ref.from("clients").select("id,company_name,contact_name,email,status")
      .is("deleted_at", null).order("company_name").limit(500),
    supabase.from("client_portal_users")
      .select("id,client_id,email,display_name,status,invited_at,accepted_at,last_seen_at,must_change_password,password_changed_at")
      .order("created_at", { ascending: false }).limit(300),
    supabase.from("client_portal_invites")
      .select("id,client_id,email,display_name,status,expires_at,created_at,accepted_at,revoked_at,origin,contract_id,email_status,email_sent_at")
      .order("created_at", { ascending: false }).limit(300),
    supabase.from("portal_access_logs")
      .select("id,client_id,action,entity,entity_id,created_at")
      .order("created_at", { ascending: false }).limit(100),
  ]);
  // Migration 051 pendente: relê sem as colunas novas, sem quebrar a tela.
  let usersData = users.data;
  let invitesData = invites.data;
  if (users.error || invites.error) {
    const [legacyUsers, legacyInvites] = await Promise.all([
      supabase.from("client_portal_users")
        .select("id,client_id,email,display_name,status,invited_at,accepted_at,last_seen_at")
        .order("created_at", { ascending: false }).limit(300),
      supabase.from("client_portal_invites")
        .select("id,client_id,email,display_name,status,expires_at,created_at,accepted_at,revoked_at")
        .order("created_at", { ascending: false }).limit(300),
    ]);
    const firstError = legacyUsers.error ?? legacyInvites.error;
    if (firstError) return jsonError(firstError, "Falha ao carregar o portal.", 500);
    usersData = legacyUsers.data as typeof usersData;
    invitesData = legacyInvites.data as typeof invitesData;
  }

  let releasable: Record<string, unknown[]> = {};
  if (clientId) {
    const [projects, contracts, payments, deliverables, documents,
      domains, sites] = await Promise.all([
      ref.from("projects").select("id,name,status,portal_visible,updated_at")
        .eq("client_id", clientId).order("updated_at", { ascending: false }),
      ref.from("contracts")
        .select("id,status,total_amount,currency,portal_visible,created_at")
        .eq("client_id", clientId).order("created_at", { ascending: false }),
      ref.from("payments")
        .select("id,installment_number,installments,amount,currency,status,due_date,portal_visible")
        .eq("client_id", clientId).order("due_date", { ascending: true }),
      ref.from("deliverables")
        .select("id,title,version,status,portal_visible,created_at")
        .eq("client_id", clientId).order("created_at", { ascending: false }),
      ref.from("documents")
        .select("id,title,category,sensitivity,current_version,portal_visible,updated_at")
        .eq("client_id", clientId).is("deleted_at", null)
        .order("updated_at", { ascending: false }),
      ref.from("domains").select("id,domain,status,expires_at,portal_visible")
        .eq("client_id", clientId).is("deleted_at", null),
      ref.from("monitored_sites")
        .select("id,name,url,publication_status,last_status,portal_visible")
        .eq("client_id", clientId).is("deleted_at", null),
    ]);
    releasable = {
      projects: projects.data ?? [], contracts: contracts.data ?? [],
      payments: payments.data ?? [], deliverables: deliverables.data ?? [],
      documents: documents.data ?? [], domains: domains.data ?? [],
      sites: sites.data ?? [],
    };
  }

  return NextResponse.json({
    ok: true,
    canPreview: guard.profile.role === "admin_master",
    clients: clients.data ?? [], users: usersData ?? [],
    invites: invitesData ?? [], logs: logs.data ?? [], releasable,
  });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const action = String(body.action ?? "");

  if (action === "invite" || action === "resend_access") {
    const guard = await requireModule("portal", "create", "enviar acesso ao portal");
    if (!guard.ok) return guard.response;
    const admin = adminClient();
    if (!admin) {
      return NextResponse.json({
        ok: false,
        error: "Falta uma configuração do servidor para gerar o acesso. Avise o administrador.",
      }, { status: 503 });
    }
    const clientId = String(body.clientId ?? "");
    const email = String(body.email ?? "").trim().toLowerCase();
    if (!clientId || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return NextResponse.json(
        { ok: false, error: "Selecione o cliente e informe um e-mail válido." },
        { status: 400 });
    }
    const result = await provisionPortalAccess(admin, {
      clientId,
      email,
      displayName: String(body.displayName ?? "").trim() || null,
      invitedBy: guard.profile.id,
      origin: "manual",
      // Reenvio explícito gera novo link + nova senha provisória;
      // convite comum respeita acesso ativo/convite pendente.
      force: action === "resend_access",
      request,
    });
    return NextResponse.json(
      { ok: result.status !== "recusado", ...result },
      { status: result.status === "recusado" ? 400 : 200 });
  }

  const guard = await requireModule("portal", "edit", "administrar o portal");
  if (!guard.ok) return guard.response;
  const { supabase } = guard;
  const admin = adminClient();

  if (action === "revoke_invite") {
    const { error } = await supabase.from("client_portal_invites")
      .update({
        status: "revoked", revoked_by: guard.profile.id,
        revoked_at: new Date().toISOString(),
      })
      .eq("id", String(body.id ?? "")).eq("status", "pending");
    if (error) return jsonError(error, "Não foi possível revogar o convite.");
    return NextResponse.json({ ok: true });
  }

  if (action === "set_user_status") {
    const status = String(body.status ?? "");
    if (!["active", "suspended", "revoked"].includes(status)) {
      return NextResponse.json(
        { ok: false, error: "Status inválido." }, { status: 400 });
    }
    const { error } = await supabase.from("client_portal_users")
      .update({ status }).eq("id", String(body.id ?? ""));
    if (error) return jsonError(error, "Não foi possível mudar o acesso.");
    return NextResponse.json({ ok: true });
  }

  if (action === "set_visibility") {
    const table = RELEASE_TABLES[String(body.entity ?? "")];
    const id = String(body.id ?? "");
    const visible = body.visible === true;
    if (!table || !id) {
      return NextResponse.json(
        { ok: false, error: "Item inválido." }, { status: 400 });
    }
    const writer = admin ?? supabase;
    if (table === "documents" && visible) {
      const { data: doc } = await writer.from("documents")
        .select("sensitivity,current_version").eq("id", id).maybeSingle();
      if (!doc || doc.sensitivity !== "normal" || doc.current_version < 1) {
        return NextResponse.json({
          ok: false,
          error: "Documento restrito ou ainda sem arquivo pronto não pode ser liberado no portal.",
        }, { status: 400 });
      }
    }
    const { error } = await writer.from(table)
      .update({ portal_visible: visible }).eq("id", id);
    if (error) return jsonError(error, "Não foi possível liberar/ocultar o item.");
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json(
    { ok: false, error: "Ação desconhecida." }, { status: 400 });
}
