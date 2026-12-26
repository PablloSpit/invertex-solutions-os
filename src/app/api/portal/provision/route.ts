import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/accessGuard";
import { requireModule } from "@/lib/server/routeGuard";
import { provisionPortalAccess } from "@/lib/server/portalAccess";
import type { PortalAccessOrigin } from "@/lib/domain/portal-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Gera o acesso ao Portal do Cliente a partir de uma venda/contrato
 * (chamado ao gerar o contrato) ou de envio manual da equipe.
 * Idempotente: acesso ativo/convite pendente não são resetados sem
 * force explícito. A senha provisória volta uma única vez.
 */
export async function POST(request: Request) {
  const guard = await requireModule("portal", "create", "gerar acesso ao portal");
  if (!guard.ok) return guard.response;
  const admin = adminClient();
  if (!admin) {
    return NextResponse.json({
      ok: false,
      error: "Pendente de configuração: SUPABASE_SERVICE_ROLE_KEY é "
        + "necessária para gerar o acesso com segurança.",
    }, { status: 503 });
  }
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const clientId = String(body.clientId ?? "");
  if (!clientId) {
    return NextResponse.json(
      { ok: false, error: "Selecione o cliente." }, { status: 400 });
  }
  let email = String(body.email ?? "").trim();
  if (!email) {
    const { data: client } = await admin.from("clients")
      .select("email").eq("id", clientId).maybeSingle();
    email = String(client?.email ?? "");
  }
  const origin: PortalAccessOrigin = body.origin === "contrato"
    ? "contrato" : "manual";
  const result = await provisionPortalAccess(admin, {
    clientId,
    email,
    displayName: String(body.displayName ?? "").trim() || null,
    invitedBy: guard.profile.id,
    origin,
    contractId: String(body.contractId ?? "") || null,
    force: body.force === true,
    request,
  });
  return NextResponse.json(
    { ok: result.status !== "recusado", ...result },
    { status: result.status === "recusado" ? 400 : 200 });
}
