import {
  parseFrankfurterRates, parseOpenErApiRates, quoteFromSnapshot,
  type ExchangeQuote, type RatesSnapshot,
} from "@/lib/domain/currency";

/**
 * Cotação real de câmbio (somente servidor, sem chave):
 * 1) ExchangeRate-API aberta — open.er-api.com/v6/latest/BRL (~160 moedas,
 *    atualiza 1x/dia; termos pedem crédito visível na tela, feito no
 *    CurrencySelector). 2) Reserva Frankfurter/BCE para as ~30 principais.
 * Cache em memória até a próxima atualização anunciada (teto 6h) + cache de
 * fetch do Next. Fonte fora do ar: devolve o último snapshot conhecido com
 * stale=true; sem nenhum snapshot, null — taxa nunca inventada.
 */

const OPEN_ER_API_URL = "https://open.er-api.com/v6/latest/BRL";
const FRANKFURTER_URL = "https://api.frankfurter.dev/v1/latest";
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;

interface CachedSnapshot {
  snapshot: RatesSnapshot;
  source: string;
  fetchedAt: number;
  expiresAt: number;
}

let cache: CachedSnapshot | null = null;

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    next: { revalidate: 21600 },
  });
  if (!response.ok) throw new Error(`Fonte de câmbio respondeu ${response.status}.`);
  return response.json();
}

async function fetchPrimary(): Promise<CachedSnapshot> {
  const snapshot = parseOpenErApiRates(await fetchJson(OPEN_ER_API_URL));
  if (!snapshot) throw new Error("Resposta inválida da ExchangeRate-API.");
  const now = Date.now();
  const next = snapshot.nextUpdateAt ? Date.parse(snapshot.nextUpdateAt) : NaN;
  return {
    snapshot, source: "exchangerate-api", fetchedAt: now,
    expiresAt: Math.min(
      now + CACHE_TTL_MS,
      Number.isFinite(next) && next > now ? next : now + CACHE_TTL_MS,
    ),
  };
}

/** Snapshot completo (todas as moedas da fonte), com cache e último conhecido. */
export async function getRatesSnapshot(): Promise<
  { snapshot: RatesSnapshot; source: string; stale: boolean } | null
> {
  if (cache && cache.expiresAt > Date.now()) {
    return { snapshot: cache.snapshot, source: cache.source, stale: false };
  }
  try {
    cache = await fetchPrimary();
    return { snapshot: cache.snapshot, source: cache.source, stale: false };
  } catch {
    // Fonte fora do ar: último valor conhecido, rotulado como tal.
    if (cache) return { snapshot: cache.snapshot, source: cache.source, stale: true };
    return null;
  }
}

/** Reserva Frankfurter para uma moeda (quando a principal falha/não tem). */
async function fetchFrankfurterQuote(code: string): Promise<ExchangeQuote | null> {
  try {
    const url = `${FRANKFURTER_URL}?base=BRL&symbols=${encodeURIComponent(code)}`;
    const snapshot = parseFrankfurterRates(await fetchJson(url));
    return snapshot ? quoteFromSnapshot(snapshot, code, "frankfurter") : null;
  } catch {
    return null;
  }
}

/**
 * Cotação real de uma moeda. BRL = 1 (moeda dos registros). Moeda fora das
 * fontes: null (a tela mostra "Indisponível", sem taxa falsa).
 */
export async function getExchangeQuote(code: string): Promise<ExchangeQuote | null> {
  if (code === "BRL") {
    return {
      code, rateBrl: 1, source: "registros", sourceLabel: "Moeda dos registros",
      quotedAt: new Date().toISOString(), stale: false,
    };
  }
  const current = await getRatesSnapshot();
  if (current) {
    const quote = quoteFromSnapshot(
      current.snapshot, code, current.source, current.stale);
    if (quote) return quote;
    // Moeda fora da fonte principal: tenta a reserva antes de desistir.
    return fetchFrankfurterQuote(code);
  }
  return fetchFrankfurterQuote(code);
}
