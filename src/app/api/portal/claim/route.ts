import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Aceite do convite do portal. Exige sessão com o mesmo e-mail convidado;
 * a RPC confere hash, expiração e uso único e vincula a UM cliente.
 * Nunca ativa perfil interno.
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
      { ok: false, error: "Entre com o e-mail convidado para aceitar." },
      { status: 401 });
  }
  const body = await request.json().catch(() => ({})) as { token?: string };
  const token = String(body.token ?? "");
  if (token.length < 32) {
    return NextResponse.json(
      { ok: false, error: "Convite inválido." }, { status: 400 });
  }
  const { data, error } = await supabase.rpc("claim_client_portal_invite", {
    p_token: token,
  });
  if (error) {
    return NextResponse.json(
      { ok: false, error: friendlyError(error.message) || "Convite inválido ou expirado." },
      { status: 400 });
  }
  return NextResponse.json({
    ok: true,
    portalUser: data
      ? { id: data.id, clientId: data.client_id, email: data.email }
      : null,
  });
}
