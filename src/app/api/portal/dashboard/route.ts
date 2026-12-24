import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Leitura agregada e segura do portal; client_id vem da sessão no banco. */
export async function GET() {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Supabase não conectado neste ambiente." },
      { status: 503 });
  }
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json(
      { ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  const { data, error } = await supabase.rpc("portal_dashboard");
  if (error) {
    return NextResponse.json(
      { ok: false, error: error.message || "Acesso ao portal não autorizado." },
      { status: 403 });
  }
  return NextResponse.json({ ok: true, dashboard: data });
}
