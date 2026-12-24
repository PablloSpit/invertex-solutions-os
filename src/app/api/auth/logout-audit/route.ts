import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { auditAuthEvent } from "@/lib/server/authAudit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Registra o logout em audit_log antes de o cliente encerrar a sessão.
 * Só registra para sessão válida; resposta genérica sempre (o logout
 * no cliente acontece de qualquer forma).
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({})) as { portal?: boolean };
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ ok: true, recorded: false });
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.json({ ok: true, recorded: false });
  const recorded = await auditAuthEvent(
    supabase,
    data.user.id,
    body.portal ? "auth.portal_logout" : "auth.logout",
    { method: "app" },
  );
  return NextResponse.json({ ok: true, recorded });
}
