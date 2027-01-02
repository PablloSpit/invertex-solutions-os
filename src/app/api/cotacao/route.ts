import { NextResponse } from "next/server";
import { isDisplayCurrency } from "@/lib/domain/currency";
import { getExchangeQuote } from "@/lib/server/exchangeRates";
import { hasModulePermission, loadSessionProfile } from "@/lib/server/permissions";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Cotação real da moeda de exibição (Dashboard/Financeiro).
 * GET /api/cotacao?code=USD[&historico=7]
 * Devolve a cotação da fonte pública (com data/hora e stale quando é o
 * último valor conhecido) ou quote:null quando a moeda não tem cotação —
 * nunca taxa inventada/editável. historico traz os fechamentos diários
 * gravados pelo cron (migration 044); sem a tabela, lista vazia honesta.
 */
export async function GET(request: Request) {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Sistema sem conexão agora. Tente de novo em instantes." }, { status: 503 });
  }
  const profile = await loadSessionProfile(supabase);
  if (!profile) {
    return NextResponse.json(
      { ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  const allowed = await hasModulePermission(supabase, profile, "dashboard", "view")
    || await hasModulePermission(supabase, profile, "financeiro", "view");
  if (!allowed) {
    return NextResponse.json(
      { ok: false, error: "Sem permissão para ver cotações." }, { status: 403 });
  }
  const params = new URL(request.url).searchParams;
  const code = (params.get("code") ?? "BRL").trim().toUpperCase();
  if (!isDisplayCurrency(code)) {
    return NextResponse.json(
      { ok: false, error: "Moeda não reconhecida." }, { status: 400 });
  }
  const quote = await getExchangeQuote(code);
  const historyLimit = Math.min(90, Math.max(0, Number(params.get("historico")) || 0));
  let history: {
    closingDate: string; rateBrl: number; source: string; quotedAt: string;
  }[] = [];
  if (historyLimit > 0 && code !== "BRL") {
    const { data } = await supabase.from("exchange_rate_closings")
      .select("closing_date,rate_brl,source,quoted_at")
      .eq("currency_code", code)
      .order("closing_date", { ascending: false })
      .limit(historyLimit);
    history = (data ?? []).map((row) => ({
      closingDate: row.closing_date as string,
      rateBrl: Number(row.rate_brl),
      source: row.source as string,
      quotedAt: row.quoted_at as string,
    }));
  }
  return NextResponse.json({
    ok: true,
    code,
    quote,
    status: quote ? (quote.stale ? "stale" : "live") : "unavailable",
    history,
  });
}
