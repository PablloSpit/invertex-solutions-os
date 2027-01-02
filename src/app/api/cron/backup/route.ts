import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/accessGuard";
import { cronDenied } from "@/lib/server/cronAuth";
import { checkHealth, runBackup } from "@/lib/server/health";
import { jsonError } from "@/lib/server/routeGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Cópia diária do banco e conferência da saúde do sistema. */
export async function GET(request: Request) {
  const denied = cronDenied(request);
  if (denied) return denied;
  const db = adminClient();
  if (!db) return NextResponse.json({ ok: false, error: "Servidor sem configuração." }, { status: 503 });
  try {
    const run = await runBackup(db);
    await checkHealth(db);
    return NextResponse.json({ ok: run.ok, at: run.at, bytes: run.bytes, tables: run.tables },
      { status: run.ok ? 200 : 500 });
  } catch (error) {
    return jsonError(error, "A cópia não terminou.", 500);
  }
}
