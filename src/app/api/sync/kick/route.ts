import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { processSyncQueue } from "@/lib/server/syncWorker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Disparo imediato pós-ação, autenticado pela sessão Supabase do usuário.
 * O cliente chama sem nenhum segredo; o processamento roda só no servidor.
 * Sem env de sincronização, responde 503 honesto (o job continua na fila).
 */
export async function POST() {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: "Sistema sem conexão agora. Tente de novo em instantes." }, { status: 503 });
  }
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  try {
    const result = await processSyncQueue(5);
    if (!result.configured) {
      return NextResponse.json(
        { ok: false, configured: false, missing: result.missing, queued: true },
        { status: 503 },
      );
    }
    return NextResponse.json({ ok: result.failed === 0, ...result });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? friendlyError(error.message) : "Falha no worker de sincronização." },
      { status: 500 },
    );
  }
}
