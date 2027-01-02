import { gzipSync } from "node:zlib";
import { NextResponse } from "next/server";
import { lastGoodBackup, withoutSecrets, type BackupData } from "@/lib/domain/health";
import { adminClient } from "@/lib/server/accessGuard";
import { auditEvent } from "@/lib/server/authAudit";
import { loadHealth, openBackup } from "@/lib/server/health";
import { jsonError, requireModule } from "@/lib/server/routeGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Baixa a última cópia boa no aparelho do sócio, com registro. */
export async function GET() {
  const g = await requireModule("monitor", "view", "a cópia de segurança");
  if (!g.ok) return g.response;
  const db = adminClient();
  if (g.profile.role !== "admin_master" || !db) {
    return NextResponse.json({ ok: false, error: "Só os sócios baixam a cópia." }, { status: 403 });
  }
  try {
    const good = lastGoodBackup(await loadHealth(db));
    if (!good?.file) throw new Error("Ainda não existe cópia para baixar.");
    const copy = JSON.parse((await openBackup(db, good.file)).toString("utf8")) as BackupData;
    const tables = Object.fromEntries(Object.entries(copy.tables)
      .map(([name, rows]) => [name, withoutSecrets(rows)]));
    const file = gzipSync(Buffer.from(JSON.stringify({ ...copy, tables })));
    await auditEvent(g.supabase, g.profile.id, "saude.baixar_copia", "system_health", null,
      { copia: good.at });
    // Em partes: a hospedagem limita resposta única a poucos megabytes.
    const parts = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let at = 0; at < file.length; at += 65_536) {
          controller.enqueue(new Uint8Array(file.subarray(at, at + 65_536)));
        }
        controller.close();
      },
    });
    return new Response(parts, { headers: {
      "Content-Type": "application/gzip", "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="invertex-copia-${good.at.slice(0, 10)}.json.gz"`,
    } });
  } catch (error) { return jsonError(error, "Não foi possível baixar a cópia."); }
}
