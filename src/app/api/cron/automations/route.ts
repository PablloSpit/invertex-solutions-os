import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { agentServiceClient } from "@/lib/server/agentAuth";
import { runAutomations } from "@/lib/server/automations";
import { runSiteChecks } from "@/lib/server/siteMonitor";
import { syncMonitorIncidents } from "@/lib/server/expansion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Cron das automações A–I + monitoramento de sites.
 * GET com Authorization: Bearer <CRON_SECRET>: verifica os sites
 * vencidos pelo intervalo e depois executa as regras LIGADAS (regra
 * desligada não roda). Sem CRON_SECRET configurado responde 503
 * honesto; segredo errado, 401. Execução com service role.
 *
 * Integração pendente do coordenador: registrar esta rota no
 * vercel.json (ex.: de hora em hora) — este bloco não altera o
 * vercel.json. Nenhuma ação externa automática.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET não configurado no servidor." },
      { status: 503 });
  }
  const header = request.headers.get("authorization") ?? "";
  const provided = header.toLowerCase().startsWith("bearer ")
    ? header.slice(7).trim() : "";
  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  if (!provided || a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json(
      { ok: false, error: "Segredo do cron ausente ou inválido." },
      { status: 401 });
  }
  const client = agentServiceClient();
  if (!client) {
    return NextResponse.json(
      { ok: false, error: "Service role não configurado no servidor (SUPABASE_SERVICE_ROLE_KEY)." },
      { status: 503 });
  }
  try {
    const checks = await runSiteChecks(client);
    const incidents = await syncMonitorIncidents(client);
    const automations = await runAutomations(client, {
      dryRun: false,
      actorProfileId: null,
    });
    return NextResponse.json({ ok: true, checks, incidents, automations });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Falha no cron de automações." },
      { status: 500 });
  }
}
