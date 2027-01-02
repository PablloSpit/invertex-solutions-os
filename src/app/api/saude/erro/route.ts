import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/accessGuard";
import { recordError } from "@/lib/server/health";
import { loadSessionProfile } from "@/lib/server/permissions";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A tela que quebrou avisa qual foi; só com sessão e sem detalhe. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const profile = supabase && await loadSessionProfile(supabase);
  if (!profile) return NextResponse.json({ ok: false }, { status: 401 });
  const body = await request.json().catch(() => null) as { path?: unknown } | null;
  const db = adminClient();
  if (db && typeof body?.path === "string") {
    await recordError(db, body.path.slice(0, 200)).catch(() => undefined);
  }
  return NextResponse.json({ ok: true });
}
