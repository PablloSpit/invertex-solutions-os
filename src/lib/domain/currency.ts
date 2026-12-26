/**
 * Moeda de exibição do Dashboard/Financeiro com cotação REAL (26/12/2026,
 * correção de Pabllo): nada de taxa editável/registrada nem padrão inventado.
 * A cotação vem de fonte pública gratuita sem chave (ExchangeRate-API aberta,
 * reserva Frankfurter/BCE), buscada no servidor em /api/cotacao, com cache e
 * data/hora exibidas. Fonte fora do ar: vale o último valor conhecido,
 * rotulado com a data. Moeda sem cotação na fonte: "Indisponível" — nunca
 * taxa 1 falsa. Valores dos registros nascem em BRL; a troca converte só a
 * exibição. O fechamento diário (cron fim da noite) grava o histórico em
 * exchange_rate_closings (migration 044).
 */
import { COUNTRIES } from "./countries.ts";

export interface DisplayCurrency {
  code: string; label: string; symbol: string;
}

const MAIN_CURRENCIES: DisplayCurrency[] = [
  { code: "BRL", label: "Real", symbol: "R$" },
  { code: "USD", label: "Dólar", symbol: "US$" },
  { code: "EUR", label: "Euro", symbol: "€" },
  { code: "GBP", label: "Libra", symbol: "£" },
  { code: "ARS", label: "Peso argentino", symbol: "ARS" },
  { code: "MXN", label: "Peso mexicano", symbol: "MX$" },
  { code: "CAD", label: "Dólar canadense", symbol: "CA$" },
  { code: "AUD", label: "Dólar australiano", symbol: "A$" },
  { code: "CHF", label: "Franco suíço", symbol: "CHF" },
  { code: "JPY", label: "Iene", symbol: "¥" },
];
/** TODAS as moedas dos 208 países: principais primeiro, demais pelo país. */
export const DISPLAY_CURRENCIES: DisplayCurrency[] = (() => {
  const byCode = new Map(MAIN_CURRENCIES.map((c) => [c.code, c]));
  for (const country of COUNTRIES) {
    if (byCode.has(country.currency)) continue;
    let symbol = country.currency;
    try {
      symbol = new Intl.NumberFormat("pt-BR", {
        style: "currency", currency: country.currency,
      }).formatToParts(0).find((x) => x.type === "currency")?.value ?? symbol;
    } catch { /* código como símbolo */ }
    byCode.set(country.currency, {
      code: country.currency,
      label: `${country.currency} · ${country.name}`,
      symbol,
    });
  }
  return [...byCode.values()];
})();
export const currencyByCode = (code?: string | null): DisplayCurrency =>
  DISPLAY_CURRENCIES.find((c) => c.code === code) ?? DISPLAY_CURRENCIES[0];
export const isDisplayCurrency = (code: string): boolean =>
  DISPLAY_CURRENCIES.some((c) => c.code === code);

/** Cotação real de 1 unidade da moeda em BRL, com origem e data/hora. */
export interface ExchangeQuote {
  code: string;
  /** Quantos BRL vale 1 unidade (ex.: 1 USD = R$ 5,64). */
  rateBrl: number;
  /** Identificador da fonte: exchangerate-api | frankfurter. */
  source: string;
  sourceLabel: string;
  /** Quando a fonte publicou a cotação (ISO). */
  quotedAt: string;
  /** true quando a fonte falhou e vale o último valor conhecido. */
  stale: boolean;
}
export type QuoteStatus = "loading" | "live" | "stale" | "unavailable";

export const EXCHANGE_SOURCE_LABELS: Record<string, string> = {
  "exchangerate-api": "ExchangeRate-API (open.er-api.com)",
  frankfurter: "Frankfurter / Banco Central Europeu",
};

export interface RatesSnapshot {
  /** BRL por 1 unidade de cada moeda (só cotações válidas da fonte). */
  ratesBrl: Record<string, number>;
  quotedAt: string;
  /** Próxima atualização anunciada pela fonte (ISO), quando houver. */
  nextUpdateAt: string | null;
}

const validRate = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

/**
 * ExchangeRate-API aberta: GET open.er-api.com/v6/latest/BRL devolve
 * { result:"success", base_code:"BRL", time_last_update_unix,
 *   time_next_update_unix, rates:{ USD:0.177, ... } } — rates é quantas
 * unidades da moeda vale 1 BRL; invertemos para BRL por unidade.
 * Payload inválido/erro: null (nunca inventar).
 */
export function parseOpenErApiRates(payload: unknown): RatesSnapshot | null {
  if (!payload || typeof payload !== "object") return null;
  const data = payload as Record<string, unknown>;
  if (data.result !== "success" || data.base_code !== "BRL") return null;
  if (!data.rates || typeof data.rates !== "object") return null;
  const quotedUnix = Number(data.time_last_update_unix);
  if (!Number.isFinite(quotedUnix) || quotedUnix <= 0) return null;
  const ratesBrl: Record<string, number> = {};
  for (const [code, value] of Object.entries(data.rates as Record<string, unknown>)) {
    if (code !== "BRL" && validRate(value)) ratesBrl[code] = 1 / value;
  }
  if (Object.keys(ratesBrl).length === 0) return null;
  const nextUnix = Number(data.time_next_update_unix);
  return {
    ratesBrl,
    quotedAt: new Date(quotedUnix * 1000).toISOString(),
    nextUpdateAt: Number.isFinite(nextUnix) && nextUnix > 0
      ? new Date(nextUnix * 1000).toISOString() : null,
  };
}

/**
 * Frankfurter (reserva, ~30 moedas do BCE):
 * GET api.frankfurter.dev/v1/latest?base=BRL&symbols=USD devolve
 * { amount:1, base:"BRL", date:"2026-12-24", rates:{ USD:0.177 } }.
 * Só há data (sem hora): quotedAt é a data da cotação, rotulada como tal.
 */
export function parseFrankfurterRates(payload: unknown): RatesSnapshot | null {
  if (!payload || typeof payload !== "object") return null;
  const data = payload as Record<string, unknown>;
  if (data.base !== "BRL") return null;
  if (!data.rates || typeof data.rates !== "object") return null;
  const date = typeof data.date === "string" ? data.date : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const ratesBrl: Record<string, number> = {};
  for (const [code, value] of Object.entries(data.rates as Record<string, unknown>)) {
    if (code !== "BRL" && validRate(value)) ratesBrl[code] = 1 / value;
  }
  if (Object.keys(ratesBrl).length === 0) return null;
  return { ratesBrl, quotedAt: `${date}T00:00:00.000Z`, nextUpdateAt: null };
}

export function quoteFromSnapshot(
  snapshot: RatesSnapshot, code: string, source: string, stale = false,
): ExchangeQuote | null {
  const rateBrl = snapshot.ratesBrl[code];
  if (!validRate(rateBrl)) return null;
  return {
    code, rateBrl, source,
    sourceLabel: EXCHANGE_SOURCE_LABELS[source] ?? source,
    quotedAt: snapshot.quotedAt, stale,
  };
}

/** Converte BRL para a moeda de exibição pela cotação real. */
export function convertFromBrl(valueBrl: number, rateBrl: number): number {
  return valueBrl / rateBrl;
}

/**
 * Formata na moeda escolhida. Sem cotação (rateBrl null) devolve o
 * placeholder ("Indisponível" por padrão) — nunca converte com taxa falsa.
 * BRL não precisa de cotação: é a moeda dos registros.
 */
export function formatMoney(
  valueBrl: number | null | undefined,
  currency: DisplayCurrency,
  rateBrl: number | null,
  placeholder = "Indisponível",
): string {
  if (currency.code !== "BRL" && !validRate(rateBrl)) return placeholder;
  const value = currency.code === "BRL"
    ? Number(valueBrl ?? 0)
    : convertFromBrl(Number(valueBrl ?? 0), rateBrl as number);
  return value.toLocaleString("pt-BR", {
    style: "currency", currency: currency.code,
    maximumFractionDigits: currency.code === "JPY" ? 0 : 2,
  });
}

export const formatQuoteDateTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
};

const formatRate = (rateBrl: number): string =>
  rateBrl.toLocaleString("pt-BR", { maximumFractionDigits: 6 });

/** Rótulo honesto da cotação: valor, fonte e data/hora (ou indisponível). */
export function rateLabel(
  currency: DisplayCurrency,
  quote: ExchangeQuote | null,
  status: QuoteStatus,
): string {
  if (currency.code === "BRL") return "Valores em real (moeda dos registros).";
  if (status === "loading" && !quote) {
    return `Buscando cotação real de ${currency.code}…`;
  }
  if (!quote) {
    return `Cotação de ${currency.code} indisponível na fonte agora — `
      + "valores não convertidos (nenhuma taxa inventada).";
  }
  const base = `Cotação real: 1 ${currency.code} = R$ ${formatRate(quote.rateBrl)}`
    + ` · ${quote.sourceLabel} · ${formatQuoteDateTime(quote.quotedAt)} (Brasília).`;
  return quote.stale || status === "stale"
    ? `${base} Fonte fora do ar agora: vale este último valor conhecido.`
    : base;
}

/** Data (AAAA-MM-DD) em America/Sao_Paulo — dia do fechamento. */
export function saoPauloDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);
}

export interface ClosingRow {
  closing_date: string;
  currency_code: string;
  rate_brl: number;
  source: string;
  quoted_at: string;
}

/**
 * Linhas do fechamento diário a partir de um snapshot real da fonte:
 * só moedas do seletor com cotação válida (BRL fora: é a base). Moeda sem
 * cotação simplesmente não entra — histórico nunca ganha valor inventado.
 */
export function buildClosingRows(
  snapshot: RatesSnapshot, source: string, closingDate: string,
): ClosingRow[] {
  return DISPLAY_CURRENCIES
    .filter((c) => c.code !== "BRL" && validRate(snapshot.ratesBrl[c.code]))
    .map((c) => ({
      closing_date: closingDate,
      currency_code: c.code,
      rate_brl: snapshot.ratesBrl[c.code],
      source,
      quoted_at: snapshot.quotedAt,
    }))
    .sort((a, b) => a.currency_code.localeCompare(b.currency_code));
}
