import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/accessGuard";
import { cronDenied } from "@/lib/server/cronAuth";
import { runDailyRoutines } from "@/lib/server/director";
import { jsonError } from "@/lib/server/routeGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Rotinas ligadas dos sócios. Só prepara; nada sai sem aprovação. */
export async function GET(request: Request) {
  const denied = cronDenied(request);
  if (denied) return denied;
  const db = adminClient();
  if (!db) return NextResponse.json({ ok: false, error: "Servidor sem configuração." }, { status: 503 });
  try {
    return NextResponse.json({ ok: true, ...await runDailyRoutines(db, 40_000) });
  } catch (error) {
    return jsonError(error, "As rotinas não rodaram.", 500);
  }
}
