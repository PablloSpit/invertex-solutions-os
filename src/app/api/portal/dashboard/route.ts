import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { portalMustChangePassword } from "@/lib/domain/portal-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Leitura agregada e segura do portal; client_id vem da sessão no banco. */
export async function GET() {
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
  // Primeiro acesso com senha provisória: portal só abre depois de
  // criar a senha definitiva (flag no metadata e/ou coluna da 051).
  let mustChange = portalMustChangePassword(auth.user.user_metadata);
  if (!mustChange) {
    const { data: portalUser } = await supabase
      .from("client_portal_users")
      .select("must_change_password")
      .eq("auth_user_id", auth.user.id).maybeSingle();
    mustChange = portalUser?.must_change_password === true;
  }
  if (mustChange) {
    return NextResponse.json({
      ok: false,
      code: "must_change_password",
      error: "Crie sua senha definitiva para abrir o portal.",
    }, { status: 403 });
  }
  const { data, error } = await supabase.rpc("portal_dashboard");
  if (error) {
    return NextResponse.json(
      { ok: false, error: friendlyError(error.message) || "Acesso ao portal não autorizado." },
      { status: 403 });
  }
  return NextResponse.json({ ok: true, dashboard: data });
}
