import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { buildClosingRows, saoPauloDateKey } from "@/lib/domain/currency";
import { agentServiceClient } from "@/lib/server/agentAuth";
import { getRatesSnapshot } from "@/lib/server/exchangeRates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Fechamento diário do câmbio (decisão de Pabllo, 26/12/2026): no fim da
 * noite grava a cotação do dia de todas as moedas do seletor em
 * exchange_rate_closings (migration 044), formando o histórico consultável
 * em /api/cotacao?historico=N e no seletor de moeda.
 *
 * Agendamento: vercel.json "30 2 * * *" (UTC) = 23h30 America/Sao_Paulo.
 * GET com Authorization: Bearer <CRON_SECRET> (a Vercel envia sozinha).
 * Fonte fora do ar ou sem snapshot fresco: nada é gravado (502) — histórico
 * nunca ganha valor inventado nem repetido como se fosse do dia. Rodar de
 * novo no mesmo dia atualiza o fechamento daquele dia (upsert).
 * Documentação: docs/cotacao-cambio.md.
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
  const current = await getRatesSnapshot();
  if (!current || current.stale) {
    return NextResponse.json(
      { ok: false, error: "Fonte de câmbio fora do ar: fechamento não gravado." },
      { status: 502 });
  }
  const closingDate = saoPauloDateKey(new Date());
  const rows = buildClosingRows(current.snapshot, current.source, closingDate)
    .map((row) => ({ ...row, recorded_at: new Date().toISOString() }));
  if (rows.length === 0) {
    return NextResponse.json(
      { ok: false, error: "Fonte sem cotações válidas: fechamento não gravado." },
      { status: 502 });
  }
  const { error } = await client.from("exchange_rate_closings")
    .upsert(rows, { onConflict: "closing_date,currency_code" });
  if (error) {
    const missingTable = /exchange_rate_closings/.test(error.message)
      && /(does not exist|schema cache|not find)/i.test(error.message);
    return NextResponse.json(
      {
        ok: false,
        error: missingTable
          ? "Tabela de fechamentos ausente: aplicar a migration 044."
          : "Não foi possível gravar o fechamento do câmbio.",
      },
      { status: missingTable ? 503 : 500 });
  }
  return NextResponse.json({
    ok: true,
    closingDate,
    currencies: rows.length,
    source: current.source,
    quotedAt: current.snapshot.quotedAt,
  });
}
