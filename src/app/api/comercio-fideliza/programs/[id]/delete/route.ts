import { NextResponse } from "next/server";
import { adminDb, sessionProfile } from "@/lib/server/comercioFideliza";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Exclui o programa (clientes e pontos dele) em cascata via RPC.
 * Só ADM Master, com confirmação do nome na tela.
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
      { ok: false, error: "Somente ADM Master exclui programa." }, { status: 403 });
  }
  const db = adminDb();
  if (!db) {
    return NextResponse.json({ ok: false, error: "Servidor não configurado." }, { status: 503 });
  }
  const body = await request.json().catch(() => null) as
    { confirmName?: string } | null;
  const { id } = await params;
  const { data: program } = await db.from("loyalty_programs")
    .select("id,name").eq("id", id).maybeSingle();
  if (!program) {
    return NextResponse.json({ ok: false, error: "Programa não encontrado." }, { status: 404 });
  }
  if (!body?.confirmName
    || body.confirmName.trim().toLowerCase() !== program.name.trim().toLowerCase()) {
    return NextResponse.json(
      { ok: false, error: "Confirme o nome do programa para excluir." }, { status: 400 });
  }
  const { error } = await db.rpc("loyalty_delete_program", { p_program_id: id, p_actor: profile.id });
  if (error) {
    return NextResponse.json(
      { ok: false, error: "Não foi possível excluir o programa." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
