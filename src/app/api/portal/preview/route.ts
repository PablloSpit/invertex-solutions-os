import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import { requireModule } from "@/lib/server/routeGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Painel de um cliente para o ADM Master conferir. Só leitura: usa a mesma
 * consulta do cliente e não registra acesso nem muda dado nenhum.
 */
export async function GET(request: Request) {
  const guard = await requireModule("portal", "view", "ver o portal como cliente");
  if (!guard.ok) return guard.response;
  if (guard.profile.role !== "admin_master") {
    return NextResponse.json(
      { ok: false, error: "Só o ADM Master pode ver o portal como cliente." },
      { status: 403 });
  }
  const clientId = new URL(request.url).searchParams.get("clientId") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(clientId)) {
    return NextResponse.json(
      { ok: false, error: "Escolha o cliente para ver o portal." }, { status: 400 });
  }
  const { data, error } = await guard.supabase.rpc(
    "portal_preview_dashboard", { p_client_id: clientId });
  if (error) {
    return NextResponse.json({ ok: false, error: friendlyError(error.message) }, { status: 403 });
  }
  return NextResponse.json({ ok: true, dashboard: data });
}
