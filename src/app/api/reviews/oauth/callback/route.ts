import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/server/accessGuard";
import { loadSessionProfile, hasModulePermission } from "@/lib/server/permissions";
import { googleBusinessConfig, sha256Hex } from "@/lib/server/products";
import {
  exchangeGoogleCode, storeGoogleTokens, syncGoogleReviews,
} from "@/lib/server/googleBusiness";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Retorno do OAuth oficial do Business Profile. State de uso único,
 * sessão interna com produtos.edit e token cifrado fora do alcance do
 * cliente. Sem location_id, fica aguardando seleção — sem simular sync.
 */
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const fail = (message: string) => NextResponse.redirect(
    `${origin}/reviews?oauth=erro&mensagem=${encodeURIComponent(message)}`);
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const oauthError = request.nextUrl.searchParams.get("error");
  if (oauthError) return fail("Autorização cancelada no Google.");
  if (!code || !state) return fail("Retorno do Google incompleto.");

  const supabase = await createClient();
  const admin = adminClient();
  const config = googleBusinessConfig(request);
  if (!supabase || !admin || !config) {
    return fail("Reviews Google pendente de configuração no servidor.");
  }
  const profile = await loadSessionProfile(supabase);
  if (!profile
    || !await hasModulePermission(supabase, profile, "produtos", "edit")) {
    return fail("Sessão interna sem permissão para conectar Reviews.");
  }

  const { data: stateRow } = await admin.from("google_oauth_states")
    .select("*").eq("state_hash", sha256Hex(state)).maybeSingle();
  if (!stateRow || stateRow.used_at
    || new Date(stateRow.expires_at) <= new Date()
    || stateRow.profile_id !== profile.id) {
    return fail("Autorização expirada ou já usada. Comece de novo.");
  }
  await admin.from("google_oauth_states")
    .update({ used_at: new Date().toISOString() })
    .eq("state_hash", stateRow.state_hash).is("used_at", null);

  try {
    const tokens = await exchangeGoogleCode(config, code);
    await storeGoogleTokens(admin, stateRow.connection_id, tokens);
    const { data: connection } = await admin
      .from("google_business_connections").select("*")
      .eq("id", stateRow.connection_id).single();
    if (connection.location_id) {
      await syncGoogleReviews(admin, connection, config);
      return NextResponse.redirect(`${origin}/reviews?oauth=conectado`);
    }
    await admin.from("google_business_connections").update({
      status: "aguardando_autorizacao",
      last_error: "Autorizado. Informe o location_id do perfil verificado e sincronize.",
    }).eq("id", connection.id);
    return NextResponse.redirect(`${origin}/reviews?oauth=autorizado`);
  } catch (error) {
    const message = error instanceof Error
      ? friendlyError(error.message) : "Falha ao conectar o Google.";
    await admin.from("google_business_connections").update({
      status: "erro", last_error: message.slice(0, 500),
    }).eq("id", stateRow.connection_id);
    return fail(message);
  }
}
