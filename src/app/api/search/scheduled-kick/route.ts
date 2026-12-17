import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { materializeScheduledSearches } from "@/lib/server/scheduledSearches";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Rede de segurança: ao abrir o Buscar após as 07h (SP), materializa o dia se o cron falhou. Idempotente. */
export async function POST() {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ ok:false }, { status:503 });
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ok:false }, { status:401 });
  const hour = Number(new Intl.DateTimeFormat("en-US",{timeZone:"America/Sao_Paulo",hour:"numeric",hour12:false}).format(new Date()));
  if (hour < 7) return NextResponse.json({ ok:true, skipped:"antes_das_07h" });
  const result = await materializeScheduledSearches();
  return NextResponse.json(result, { status: result.status });
}
