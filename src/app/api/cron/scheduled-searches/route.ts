import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { materializeScheduledSearches } from "@/lib/server/scheduledSearches";
import { notifyDueBillingReminders, notifyDueFollowUps } from "@/lib/server/pushNotifications";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function authorized(request: Request): boolean {
  const secrets = [process.env.CRON_SECRET, process.env.AGENT_BRIDGE_SECRET].map((s)=>s?.trim()).filter((s): s is string=>Boolean(s));
  if (!secrets.length) return false;
  const header = request.headers.get("authorization") ?? "";
  const provided = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : request.headers.get("x-sync-secret")?.trim() ?? "";
  if (!provided) return false;
  return secrets.some((secret)=>{ const a=Buffer.from(provided); const b=Buffer.from(secret); return a.length===b.length && timingSafeEqual(a,b); });
}
async function handle(request: Request) {
  if (!authorized(request)) return NextResponse.json({ ok:false, error:"Segredo interno ausente ou inválido." }, { status:401 });
  const result = await materializeScheduledSearches();
  // Mesmo cron diário (07h SP): pergunta "cliente X respondeu?" dos
  // follow-ups vencidos. Falha de push não derruba a busca programada.
  const followUps = await notifyDueFollowUps().catch(() => null);
  // Mesmo cron: mensalidade vencendo amanhã/hoje/vencida avisa o dono
  // no celular e no desktop (push existente, 1x por dia por lembrete).
  const cobrancas = await notifyDueBillingReminders().catch(() => null);
  return NextResponse.json({ ...result, followUps, cobrancas }, { status: result.status });
}
export async function GET(request: Request) { return handle(request); }
export async function POST(request: Request) { return handle(request); }
