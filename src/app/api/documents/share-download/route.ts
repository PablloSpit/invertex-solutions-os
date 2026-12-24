import { NextResponse } from "next/server";
import { createClient as createPublicClient } from "@supabase/supabase-js";
import { supabasePublicKey, supabaseUrl } from "@/lib/supabase/config";
import { adminClient } from "@/lib/server/accessGuard";
import { DOCUMENT_BUCKET } from "@/lib/domain/products";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Download por link temporário. A RPC confere hash/expiração/teto e
 * incrementa o contador atomicamente; só depois sai URL assinada curta.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { token?: string };
  const token = String(body.token ?? "");
  if (token.length < 32) {
    return NextResponse.json(
      { ok: false, error: "Link inválido ou expirado." }, { status: 404 });
  }
  const admin = adminClient();
  if (!admin) {
    return NextResponse.json({
      ok: false,
      error: "Download temporário pendente de configuração no servidor.",
    }, { status: 503 });
  }
  const publicClient = createPublicClient(supabaseUrl, supabasePublicKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await publicClient.rpc("resolve_document_share", {
    p_token: token,
  });
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row?.storage_path) {
    return NextResponse.json(
      { ok: false, error: "Link inválido ou expirado." }, { status: 404 });
  }
  const { data: signed, error: signError } = await admin.storage
    .from(DOCUMENT_BUCKET)
    .createSignedUrl(row.storage_path, 300, { download: row.original_name });
  if (signError || !signed?.signedUrl) {
    return NextResponse.json(
      { ok: false, error: "Não foi possível gerar o download agora." },
      { status: 500 });
  }
  return NextResponse.json({
    ok: true, url: signed.signedUrl, title: row.title,
    expiresAt: row.expires_at,
  });
}
