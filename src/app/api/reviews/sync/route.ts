import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/accessGuard";
import { requireModule, jsonError } from "@/lib/server/routeGuard";
import { googleBusinessConfig, googleBusinessMissing } from "@/lib/server/products";
import { syncGoogleReviews } from "@/lib/server/googleBusiness";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Sincroniza avaliações reais da API oficial; sem config, recusa honesta. */
export async function POST(request: Request) {
  const guard = await requireModule("produtos", "edit", "sincronizar Reviews");
  if (!guard.ok) return guard.response;
  const config = googleBusinessConfig(request);
  const admin = adminClient();
  if (!config || !admin) {
    return NextResponse.json({
      ok: false,
      error: `Pendente de configuração: faltam ${googleBusinessMissing(request).join(", ") || "SUPABASE_SERVICE_ROLE_KEY"}. Nenhuma avaliação foi simulada.`,
    }, { status: 503 });
  }
  const body = await request.json().catch(() => ({})) as { id?: string };
  const { data: connection } = await guard.supabase
    .from("google_business_connections").select("*")
    .eq("id", String(body.id ?? "")).maybeSingle();
  if (!connection) {
    return NextResponse.json(
      { ok: false, error: "Conexão não encontrada." }, { status: 404 });
  }
  try {
    const result = await syncGoogleReviews(admin, connection, config);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? friendlyError(error.message) : "Falha ao sincronizar.";
    await admin.from("google_business_connections").update({
      status: "erro", last_error: message.slice(0, 500),
    }).eq("id", connection.id);
    return jsonError(error, "Falha ao sincronizar Reviews.");
  }
}
