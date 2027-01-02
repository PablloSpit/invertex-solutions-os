import { createClient as createAdminClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { supabaseUrl } from "@/lib/supabase/config";
import { validateInvite } from "@/lib/domain/roles";
import { hasModulePermission, loadSessionProfile } from "@/lib/server/permissions";
import type { AppRole } from "@/lib/domain/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Convite de usuário (somente ADM Master logado):
 * 1. Registra o convite em public.user_invites (papel + validade).
 * 2. Com SUPABASE_SERVICE_ROLE_KEY no servidor, envia o e-mail pelo
 *    Supabase Auth (admin.inviteUserByEmail). A chave nunca vai ao cliente.
 * 3. Sem service_role, responde honesto: convite registrado, sem e-mail —
 *    a pessoa entra com Google/link e o papel do convite é aplicado.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Sistema sem conexão agora. Tente de novo em instantes." }, { status: 503 });
  }
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  const profile = await loadSessionProfile(supabase);
  if (!profile
    || !await hasModulePermission(supabase, profile, "usuarios", "admin")) {
    return NextResponse.json(
      { ok: false, error: "Somente ADM Master convida pessoas." }, { status: 403 });
  }

  const body = await request.json().catch(() => ({})) as { email?: string; role?: string };
  const valid = validateInvite(body.email ?? "", (body.role ?? "") as AppRole, "admin_master");
  if (!valid.ok) {
    return NextResponse.json({ ok: false, error: valid.error }, { status: 400 });
  }

  // Convite pendente do mesmo e-mail é atualizado, nunca duplicado
  // (índice único parcial em lower(email) where status = 'pending').
  const { data: existing } = await supabase.from("user_invites")
    .select("id").ilike("email", valid.value.email).eq("status", "pending")
    .maybeSingle();
  const inviteRow = {
    email: valid.value.email, role: valid.value.role, status: "pending",
    invited_by: auth.user.id,
    expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
  };
  const { error: inviteError } = existing
    ? await supabase.from("user_invites").update(inviteRow).eq("id", existing.id)
    : await supabase.from("user_invites").insert(inviteRow);
  if (inviteError) {
    return NextResponse.json(
      { ok: false, error: `Registrar convite falhou: ${inviteError.message}` },
      { status: 500 });
  }

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceRoleKey || !supabaseUrl) {
    return NextResponse.json({
      ok: true, emailed: false,
      warning: "SUPABASE_SERVICE_ROLE_KEY não configurada no servidor; e-mail não enviado.",
    });
  }

  const admin = createAdminClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim() || new URL(request.url).origin;
  const { error: emailError } = await admin.auth.admin.inviteUserByEmail(
    valid.value.email, { redirectTo: `${appUrl}/auth/callback` },
  );
  if (emailError) {
    return NextResponse.json({
      ok: true, emailed: false,
      warning: `Convite registrado, mas o e-mail do Auth falhou: ${emailError.message}`,
    });
  }
  return NextResponse.json({ ok: true, emailed: true });
}
