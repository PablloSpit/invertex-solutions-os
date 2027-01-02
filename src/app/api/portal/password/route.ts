import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/server/accessGuard";
import { validatePortalPassword } from "@/lib/domain/portal-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Criação da senha definitiva no primeiro acesso ao portal.
 * A senha é gravada no Supabase Auth pelo servidor (service role),
 * a flag de troca obrigatória sai do metadata e da coluna (051) e a
 * troca fica auditada. Só usuário externo vinculado ao portal.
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
  const body = await request.json().catch(() => ({})) as {
    password?: string; confirmation?: string;
  };
  const password = String(body.password ?? "");
  const validation = validatePortalPassword(password);
  if (!validation.ok) {
    return NextResponse.json(
      { ok: false, error: validation.error }, { status: 400 });
  }
  if (password !== String(body.confirmation ?? "")) {
    return NextResponse.json(
      { ok: false, error: "A confirmação não bate com a nova senha." },
      { status: 400 });
  }

  const admin = adminClient();
  if (!admin) {
    return NextResponse.json({
      ok: false,
      error: "Pendente de configuração: SUPABASE_SERVICE_ROLE_KEY é "
        + "necessária para gravar a senha com segurança.",
    }, { status: 503 });
  }
  const { data: portalUser } = await admin.from("client_portal_users")
    .select("id,client_id,status").eq("auth_user_id", auth.user.id)
    .maybeSingle();
  if (!portalUser || portalUser.status !== "active") {
    return NextResponse.json(
      { ok: false, error: "Acesso ao portal não autorizado." },
      { status: 403 });
  }

  const metadata = { ...(auth.user.user_metadata ?? {}) };
  delete metadata.portal_must_change_password;
  const { error } = await admin.auth.admin.updateUserById(auth.user.id, {
    password,
    user_metadata: { ...metadata, portal_must_change_password: false },
  });
  if (error) {
    return NextResponse.json(
      { ok: false, error: "Não foi possível gravar a nova senha. Tente de novo." },
      { status: 500 });
  }
  // Baixa auditada da troca obrigatória; sem a 051, vale o metadata.
  const { error: rpcError } = await supabase
    .rpc("portal_mark_password_changed");
  if (rpcError) {
    await admin.from("portal_access_logs").insert({
      portal_user_id: portalUser.id, client_id: portalUser.client_id,
      action: "password_changed", entity: "client_portal_users",
      entity_id: String(portalUser.id),
    }).then(() => undefined, () => undefined);
  }
  return NextResponse.json({ ok: true });
}
