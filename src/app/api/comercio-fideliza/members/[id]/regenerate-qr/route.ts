import { NextResponse } from "next/server";
import {
  adminDb, audit, merchantRole, newOpaqueToken, sessionProfile, tokenHash,
} from "@/lib/server/comercioFideliza";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Regenera o QR do cliente: token anterior deixa de valer na hora. */
export async function POST(
  _request: Request, { params }: { params: Promise<{ id: string }> },
) {
  const profile = await sessionProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  const db = adminDb();
  if (!db) {
    return NextResponse.json({ ok: false, error: "Servidor não configurado." }, { status: 503 });
  }
  const { id } = await params;
  const { data: member } = await db.from("loyalty_members")
    .select("id,merchant_id").eq("id", id).maybeSingle();
  if (!member) {
    return NextResponse.json({ ok: false, error: "Cliente não encontrado." }, { status: 404 });
  }
  const role = await merchantRole(profile, member.merchant_id);
  if (role !== "super_admin" && role !== "merchant_owner") {
    return NextResponse.json(
      { ok: false, error: "Somente o dono do comércio regenera o QR." }, { status: 403 });
  }
  const qrToken = newOpaqueToken();
  const { error } = await db.from("loyalty_members")
    .update({ wallet_qr_token_hash: tokenHash(qrToken) }).eq("id", id);
  if (error) {
    return NextResponse.json({ ok: false, error: "Não foi possível regenerar." }, { status: 500 });
  }
  await audit(member.merchant_id, profile.id, "member.qr_regenerated", "loyalty_member", id);
  // Token puro só nesta resposta.
  return NextResponse.json({ ok: true, qrToken });
}
