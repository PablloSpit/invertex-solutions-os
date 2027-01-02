import { NextResponse } from "next/server";
import { lastGoodBackup, type HealthDoc } from "@/lib/domain/health";
import { adminClient } from "@/lib/server/accessGuard";
import { auditEvent } from "@/lib/server/authAudit";
import { checkHealth, connections, loadHealth, runBackup } from "@/lib/server/health";
import { jsonError, requireModule } from "@/lib/server/routeGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function guard() {
  const g = await requireModule("monitor", "view", "a saúde do sistema");
  if (!g.ok) return g;
  const db = adminClient();
  if (g.profile.role !== "admin_master" || !db) {
    return { ok: false as const, response: NextResponse.json(
      { ok: false, error: "Só os sócios abrem esta parte." }, { status: 403 }) };
  }
  return { ...g, db };
}

const view = (doc: HealthDoc) => ({
  checkedAt: doc.checkedAt, lastGood: lastGoodBackup(doc) ?? null,
  backups: doc.backups.slice(0, 14),
  incidents: doc.incidents.slice(0, 30),
});

export async function GET() {
  const g = await guard();
  if (!g.ok) return g.response;
  try {
    const [doc, links] = await Promise.all([loadHealth(g.db), connections(g.db)]);
    return NextResponse.json({ ok: true, ...view(doc), connections: links },
      { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return jsonError(error, "Não foi possível ler a saúde do sistema."); }
}

export async function POST(request: Request) {
  const g = await guard();
  if (!g.ok) return g.response;
  try {
    const { action } = await request.json() as { action?: string };
    if (action === "copiar") {
      const run = await runBackup(g.db);
      await auditEvent(g.supabase, g.profile.id, "saude.copia", "system_health", null, { ok: run.ok });
      const doc = await checkHealth(g.db);
      if (!run.ok) throw new Error(run.note);
      return NextResponse.json({ ok: true, ...view(doc) });
    }
    if (action === "verificar") return NextResponse.json({ ok: true, ...view(await checkHealth(g.db)) });
    throw new Error("Ação inválida.");
  } catch (error) { return jsonError(error, "Não foi possível concluir."); }
}
