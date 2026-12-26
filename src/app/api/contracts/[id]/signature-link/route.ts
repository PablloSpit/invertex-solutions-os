import { NextResponse } from "next/server";
import { requireModule } from "@/lib/server/routeGuard";
import { createSignatureLink } from "@/lib/server/contractSignature";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Gera o link único de assinatura do contrato (sessão obrigatória):
 * vale 15 minutos, expira sem assinar, morre após assinar e gerar um
 * novo revoga o anterior.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireModule("contratos", "edit", "gerar link de assinatura");
  if (!guard.ok) return guard.response;
  const { id } = await params;
  const result = await createSignatureLink(id, guard.profile.id);
  if (result.error || !result.token) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 500 });
  }
  const origin = new URL(request.url).origin;
  return NextResponse.json({
    ok: true,
    url: `${origin}/assinar/${result.token}`,
    expiresAt: result.expiresAt,
    ttlMinutes: result.ttlMinutes,
  });
}
