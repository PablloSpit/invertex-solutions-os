import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/accessGuard";
import { ensureContractFichas } from "@/lib/server/contractFichas";
import { requireModule } from "@/lib/server/routeGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Abre as fichas dos serviços vendidos neste contrato (idempotente). */
export async function POST(
  _request: Request, { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireModule("contratos", "create", "abrir fichas da venda");
  if (!guard.ok) return guard.response;
  const { id } = await params;
  // Lido com a sessão: só abre ficha de contrato que a pessoa enxerga.
  const { data: contract } = await guard.supabase.from("contracts")
    .select("id,client_id,lead_id,sold_by,services,items,status")
    .eq("id", id).maybeSingle();
  if (!contract || contract.status === "cancelado") {
    return NextResponse.json(
      { ok: false, error: "Contrato não encontrado." }, { status: 404 });
  }
  const admin = adminClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Servidor sem configuração para abrir as fichas." },
      { status: 503 });
  }
  const result = await ensureContractFichas(admin, contract, guard.profile.id);
  return NextResponse.json({ ok: true, ...result });
}
