import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { processSyncQueue } from "@/lib/server/syncWorker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Worker sistema → planilha CRM, chamado por cron/agendador ou ponte Muse.
 * Exige segredo interno de servidor (CRON_SECRET ou AGENT_BRIDGE_SECRET)
 * no header Authorization: Bearer <segredo> ou x-sync-secret.
 * Sem env de sincronização, responde 503 honesto — nunca finge que sincronizou.
 */
function authorized(request: Request): boolean {
  const secrets = [process.env.CRON_SECRET, process.env.AGENT_BRIDGE_SECRET]
    .map((s) => s?.trim())
    .filter((s): s is string => Boolean(s));
  if (secrets.length === 0) return false;
  const header = request.headers.get("authorization") ?? "";
  const provided = header.toLowerCase().startsWith("bearer ")
    ? header.slice(7).trim()
    : request.headers.get("x-sync-secret")?.trim() ?? "";
  if (!provided) return false;
  return secrets.some((secret) => {
    const a = Buffer.from(provided);
    const b = Buffer.from(secret);
    return a.length === b.length && timingSafeEqual(a, b);
  });
}

async function handle(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json(
      { ok: false, error: "Segredo interno ausente ou inválido." },
      { status: 401 },
    );
  }
  try {
    const result = await processSyncQueue();
    if (!result.configured) {
      return NextResponse.json(
        {
          ok: false,
          configured: false,
          missing: result.missing,
          error: "Sincronização com a planilha ainda não configurada neste ambiente.",
        },
        { status: 503 },
      );
    }
    return NextResponse.json({ ok: result.failed === 0, ...result });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Falha no worker de sincronização." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  return handle(request);
}

/** GET para o cron da Vercel (rede de segurança de 2h), mesma autenticação. */
export async function GET(request: Request) {
  return handle(request);
}
