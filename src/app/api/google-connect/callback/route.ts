import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/accessGuard";
import {
  exchangeAndStoreGoogleCode, GOOGLE_PROVIDER_LABELS, googleAccountLabel,
  googleConnectConfig, syncGoogleConnection, type GoogleProvider,
} from "@/lib/server/googleConnect";
import { appBaseUrl, sha256Hex } from "@/lib/server/products";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Retorno do OAuth Google. State de uso único (hash no banco, 15 min),
 * troca do código no servidor, token cifrado e sincronização imediata
 * dos recursos. Volta para /google-connect com resultado legível.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const base = appBaseUrl(request);
  const fail = (message: string) => NextResponse.redirect(
    `${base}/google-connect?erro=${encodeURIComponent(message)}`);
  const oauthError = url.searchParams.get("error");
  if (oauthError) return fail("Autorização cancelada no Google.");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return fail("Retorno do Google incompleto.");
  const config = googleConnectConfig(request);
  if (!config) return fail("Google Connect pendente de configuração no servidor.");
  const admin = adminClient();
  if (!admin) return fail("Servidor sem chave para guardar a autorização.");

  const { data: stateRow } = await admin
    .from("google_connect_oauth_states").select("*")
    .eq("state_hash", sha256Hex(state)).maybeSingle();
  if (!stateRow || stateRow.used_at
    || new Date(stateRow.expires_at).getTime() < Date.now()) {
    return fail("Autorização expirada. Clique em Conectar de novo.");
  }
  await admin.from("google_connect_oauth_states")
    .update({ used_at: new Date().toISOString() })
    .eq("state_hash", sha256Hex(state));

  const provider = stateRow.provider as GoogleProvider;
  const connectionId = stateRow.connection_id as string;
  try {
    const tokens = await exchangeAndStoreGoogleCode(
      admin, config, connectionId, code);
    const label = await googleAccountLabel(tokens.accessToken);
    const { data: connection } = await admin.from("external_connections")
      .select("id,created_by").eq("id", connectionId).maybeSingle();
    await admin.from("external_connections").update({
      account_label: label, state: "sincronizando", last_error: null,
      updated_at: new Date().toISOString(),
    }).eq("id", connectionId);
    const result = await syncGoogleConnection(admin, config, {
      id: connectionId, provider,
      created_by: (connection?.created_by as string | null) ?? null,
    });
    const message = result.warning
      ?? `${GOOGLE_PROVIDER_LABELS[provider]} conectado: ${result.resources} recurso(s) encontrado(s).`;
    return NextResponse.redirect(
      `${base}/google-connect?resultado=${encodeURIComponent(message)}`);
  } catch (error) {
    const message = error instanceof Error
      ? friendlyError(error.message) : "Falha ao conectar o Google.";
    await admin.from("external_connections").update({
      state: "erro", last_error: message,
      updated_at: new Date().toISOString(),
    }).eq("id", connectionId);
    return fail(message);
  }
}
