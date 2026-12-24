import { NextResponse } from "next/server";
import { adminDb, sessionProfile } from "@/lib/server/comercioFideliza";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Exclui o comércio inteiro (programa, clientes, pontos, equipe) de forma lógica via RPC (ledger preservado). Só ADM Master, com confirmação do nome na tela.
 */
export async function POST(
  request: Request, { params }: { params: Promise<{ id: string }> },
) {
  const profile = await sessionProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  if (profile.role !== "admin_master") {
    return NextResponse.json(
      { ok: false, error: "Somente ADM Master exclui comércio." }, { status: 403 });
  }
  const db = adminDb();
  if (!db) {
    return NextResponse.json({ ok: false, error: "Servidor não configurado." }, { status: 503 });
  }
  const body = await request.json().catch(() => null) as
    { confirmName?: string } | null;
  const { id } = await params;
  const { data: merchant } = await db.from("merchants")
    .select("id,display_name").eq("id", id).maybeSingle();
  if (!merchant) {
    return NextResponse.json({ ok: false, error: "Comércio não encontrado." }, { status: 404 });
  }
  if (!body?.confirmName
    || body.confirmName.trim().toLowerCase() !== merchant.display_name.trim().toLowerCase()) {
    return NextResponse.json(
      { ok: false, error: "Confirme o nome do comércio para excluir." }, { status: 400 });
  }
  const { error } = await db.rpc("loyalty_delete_merchant", { p_merchant_id: id, p_actor: profile.id });
  if (error) {
    return NextResponse.json(
      { ok: false, error: "Não foi possível excluir o comércio." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
