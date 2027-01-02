import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkSheetDivergence } from "@/lib/server/syncWorker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Conferência automática site x planilha CRM, autenticada pela sessão. */
export async function POST() {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: "Supabase não conectado." }, { status: 503 });
  }
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  try {
    const result = await checkSheetDivergence();
    if (!result.configured) {
      return NextResponse.json(
        { ok: false, configured: false, missing: result.missing },
        { status: 503 },
      );
    }
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? friendlyError(error.message) : "Falha na conferência." },
      { status: 500 },
    );
  }
}
