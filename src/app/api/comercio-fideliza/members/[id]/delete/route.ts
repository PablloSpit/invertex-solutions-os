import { NextResponse } from "next/server";
import {
  adminDb, audit, merchantRole, sessionProfile,
} from "@/lib/server/comercioFideliza";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Apaga o cliente do painel (exclusão lógica): some da lista, o cartão
 * para de valer e a recuperação não o encontra mais. O ledger imutável
 * e a auditoria ficam preservados. Só dono do comércio ou ADM Master,
 * e só com confirmação explícita do nome na tela.
 */
export async function POST(
  request: Request, { params }: { params: Promise<{ id: string }> },
) {
  const profile = await sessionProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  const db = adminDb();
  if (!db) {
    return NextResponse.json({ ok: false, error: "Servidor não configurado." }, { status: 503 });
  }
  const body = await request.json().catch(() => null) as
    { confirmName?: string } | null;
  const { id } = await params;
  const { data: member } = await db.from("loyalty_members")
    .select("id,merchant_id,customer_name,points_balance,status,deleted_at")
    .eq("id", id).maybeSingle();
  if (!member || member.deleted_at) {
    return NextResponse.json({ ok: false, error: "Cliente não encontrado." }, { status: 404 });
  }
  const role = await merchantRole(profile, member.merchant_id);
  if (role !== "super_admin" && role !== "merchant_owner") {
    return NextResponse.json(
      { ok: false, error: "Somente o dono do comércio apaga cliente." }, { status: 403 });
  }
  if (!body?.confirmName
    || body.confirmName.trim().toLowerCase() !== member.customer_name.trim().toLowerCase()) {
    return NextResponse.json(
      { ok: false, error: "Confirme o nome do cliente para apagar." }, { status: 400 });
  }
  const { count } = await db.from("loyalty_transactions")
    .select("id", { count: "exact", head: true }).eq("member_id", id);
  const { error } = await db.from("loyalty_members").update({
    status: "archived",
    deleted_at: new Date().toISOString(),
    deleted_by: profile.id,
  }).eq("id", id);
  if (error) {
    return NextResponse.json(
      { ok: false, error: "Não foi possível apagar o cliente." }, { status: 500 });
  }
  await audit(member.merchant_id, profile.id, "member.deleted", "loyalty_member", id, {
    customer_name: member.customer_name,
    points_balance: member.points_balance,
    transactions: count ?? 0,
  });
  return NextResponse.json({ ok: true, transactions: count ?? 0 });
}
