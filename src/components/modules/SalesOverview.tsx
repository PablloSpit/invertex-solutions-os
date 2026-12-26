"use client";
import { useEffect, useMemo, useState } from "react";
import {
  SALES_PERIODS, availableSalesMonths, availableSalesYears, monthLabel,
  resolveSalesPeriod,
  summarizeSales, type SaleContractLike, type SaleCostLike, type SalePaymentLike,
  type SalesDayBucket, type SalesPeriodKey, type SalesRankingEntry, type SalesSummary,
} from "@/lib/domain/sales-dashboard";
import { paymentMethodLabel } from "@/lib/domain/finance";
import {
  DISPLAY_CURRENCIES, currencyByCode, formatMoney, rateLabel,
  type ExchangeQuote, type QuoteStatus,
} from "@/lib/domain/currency";

const CURRENCY_KEY = "invertex-moeda-exibicao";
const LAST_QUOTES_KEY = "invertex-cotacao-ultima";
interface CurrencyState { code: string }
function loadCurrency(): CurrencyState {
  try {
    const raw = JSON.parse(window.localStorage.getItem(CURRENCY_KEY) ?? "null");
    if (raw && typeof raw.code === "string") return { code: raw.code };
  } catch { /* aparelho sem storage */ }
  return { code: "BRL" };
}
/** Última cotação real conhecida neste aparelho (reserva rotulada). */
function loadLastQuote(code: string): ExchangeQuote | null {
  try {
    const raw = JSON.parse(window.localStorage.getItem(LAST_QUOTES_KEY) ?? "null");
    const quote = raw?.[code] as ExchangeQuote | undefined;
    if (quote && quote.code === code && quote.rateBrl > 0) {
      return { ...quote, stale: true };
    }
  } catch { /* aparelho sem storage */ }
  return null;
}
function saveLastQuote(quote: ExchangeQuote) {
  try {
    const raw = JSON.parse(window.localStorage.getItem(LAST_QUOTES_KEY) ?? "{}");
    raw[quote.code] = { ...quote, stale: false };
    window.localStorage.setItem(LAST_QUOTES_KEY, JSON.stringify(raw));
  } catch { /* ok */ }
}

interface QuoteState { quote: ExchangeQuote | null; status: QuoteStatus }
/** Cache compartilhado: seletor, KPIs, gráfico e rankings usam 1 busca. */
const quoteStore = new Map<string, QuoteState & { fetchedAt: number }>();
const quoteInflight = new Map<string, Promise<void>>();
const QUOTE_CLIENT_TTL_MS = 60 * 60 * 1000;

function readQuoteState(code: string): QuoteState {
  if (code === "BRL") return { quote: null, status: "live" };
  const cached = quoteStore.get(code);
  if (cached) return { quote: cached.quote, status: cached.status };
  const last = typeof window === "undefined" ? null : loadLastQuote(code);
  return last
    ? { quote: last, status: "stale" }
    : { quote: null, status: "loading" };
}
function ensureQuote(code: string) {
  if (code === "BRL" || quoteInflight.has(code)) return;
  const cached = quoteStore.get(code);
  if (cached && Date.now() - cached.fetchedAt < QUOTE_CLIENT_TTL_MS) return;
  const request = fetch(`/api/cotacao?code=${encodeURIComponent(code)}`)
    .then(async (response) => {
      const data = await response.json().catch(() => null) as {
        quote?: ExchangeQuote | null; status?: QuoteStatus;
      } | null;
      if (!response.ok || !data) throw new Error("cotação indisponível");
      const quote = data.quote ?? null;
      if (quote && !quote.stale) saveLastQuote(quote);
      quoteStore.set(code, {
        quote,
        status: quote ? (quote.stale ? "stale" : "live") : "unavailable",
        fetchedAt: Date.now(),
      });
    })
    .catch(() => {
      const last = loadLastQuote(code);
      quoteStore.set(code, {
        quote: last,
        status: last ? "stale" : "unavailable",
        fetchedAt: Date.now(),
      });
    })
    .finally(() => {
      quoteInflight.delete(code);
      window.dispatchEvent(new Event("invertex-currency-quote"));
    });
  quoteInflight.set(code, request);
}

/**
 * Moeda de exibição compartilhada Dashboard/Financeiro, convertida pela
 * cotação REAL da fonte pública (sem taxa editável). Sem cotação, money()
 * mostra "Indisponível" — nunca converte com valor inventado.
 */
export function useDisplayCurrency() {
  const [state, setState] = useState<CurrencyState>(
    () => (typeof window === "undefined" ? { code: "BRL" } : loadCurrency()));
  const currency = currencyByCode(state.code);
  const [, setQuoteTick] = useState(0);
  useEffect(() => {
    const onChange = () => setState(loadCurrency());
    window.addEventListener("invertex-currency", onChange);
    return () => window.removeEventListener("invertex-currency", onChange);
  }, []);
  useEffect(() => {
    ensureQuote(currency.code);
    const onQuote = () => setQuoteTick((tick) => tick + 1);
    window.addEventListener("invertex-currency-quote", onQuote);
    return () => window.removeEventListener("invertex-currency-quote", onQuote);
  }, [currency.code]);
  const { quote, status } = readQuoteState(currency.code);
  const rate = currency.code === "BRL" ? 1 : (quote?.rateBrl ?? null);
  const setCode = (code: string) => {
    setState({ code });
    try {
      window.localStorage.setItem(CURRENCY_KEY, JSON.stringify({ code }));
    } catch { /* ok */ }
    window.dispatchEvent(new Event("invertex-currency"));
  };
  return {
    currency, quote, status, rate,
    money: (v: number | null | undefined) => formatMoney(
      v, currency, rate, status === "loading" ? "…" : "Indisponível"),
    setCode,
  };
}

interface ClosingEntry {
  closingDate: string; rateBrl: number; source: string; quotedAt: string;
}
export function CurrencySelector() {
  const { currency, quote, status, setCode } = useDisplayCurrency();
  const [historyState, setHistoryState] = useState<
    { code: string; entries: ClosingEntry[] }>({ code: "BRL", entries: [] });
  const history = historyState.code === currency.code ? historyState.entries : [];
  useEffect(() => {
    if (currency.code === "BRL") return;
    let cancelled = false;
    fetch(`/api/cotacao?code=${encodeURIComponent(currency.code)}&historico=7`)
      .then((response) => response.json().catch(() => null))
      .then((data) => {
        if (!cancelled) {
          setHistoryState({
            code: currency.code,
            entries: Array.isArray(data?.history) ? data.history : [],
          });
        }
      })
      .catch(() => {
        if (!cancelled) setHistoryState({ code: currency.code, entries: [] });
      });
    return () => { cancelled = true; };
  }, [currency.code]);
  return (
    <div className="form-grid" aria-label="Moeda de exibição">
      <label className="field">Moeda de exibição
        <select value={currency.code} onChange={(e) => setCode(e.target.value)}>
          {DISPLAY_CURRENCIES.map((c) => (
            <option key={c.code} value={c.code}>{c.label} ({c.code})</option>
          ))}
        </select>
      </label>
      <p className="note">
        {rateLabel(currency, quote, status)}
        {quote?.source === "exchangerate-api" && (
          <>{" "}<a href="https://www.exchangerate-api.com" target="_blank"
            rel="noreferrer">Rates By Exchange Rate API</a></>
        )}
      </p>
      {currency.code !== "BRL" && history.length > 0 && (
        <details>
          <summary>Fechamentos diários de {currency.code}</summary>
          <ul className="dash-rows">
            {history.map((entry) => (
              <li key={entry.closingDate} className="dash-row">
                <span>{entry.closingDate.split("-").reverse().join("/")}</span>
                <strong>
                  1 {currency.code} = R$ {entry.rateBrl.toLocaleString("pt-BR", {
                    maximumFractionDigits: 6,
                  })}
                </strong>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/**
 * Visão de vendas/caixa compartilhada pelo Dashboard e pelo Financeiro:
 * filtro de período simples no topo, KPIs de venda, gráfico do período e
 * rankings (o que mais vendeu, quem vendeu, métodos). Só dado real de
 * contrato/pagamento/custo — contagem de leads fica no Leads/CRM.
 */

export interface SalesDataInput {
  contracts: SaleContractLike[];
  payments: SalePaymentLike[];
  costs?: SaleCostLike[];
  people?: { id: string; fullName: string }[];
  nowIso: string;
}

export function useSalesPeriod(input: SalesDataInput) {
  const [period, setPeriod] = useState<SalesPeriodKey>("30d");
  const [month, setMonth] = useState<string | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const months = useMemo(
    () => availableSalesMonths({
      contracts: input.contracts, payments: input.payments, nowIso: input.nowIso,
    }),
    [input.contracts, input.payments, input.nowIso],
  );
  const years = useMemo(
    () => availableSalesYears(input.nowIso), [input.nowIso]);
  const range = useMemo(
    () => resolveSalesPeriod(
      period, input.nowIso, month ?? months[0] ?? null, year ?? years[0] ?? null),
    [period, input.nowIso, month, months, year, years],
  );
  const summary = useMemo(
    () => (range ? summarizeSales({ ...input, range }) : null),
    // input é remontado a cada render; as dependências reais são os dados.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [range, input.contracts, input.payments, input.costs, input.people, input.nowIso],
  );
  return {
    period, setPeriod, month, setMonth, months,
    year, setYear, years, range, summary,
  };
}

export type SalesPeriodState = ReturnType<typeof useSalesPeriod>;

export function SalesPeriodFilter({ state }: { state: SalesPeriodState }) {
  const {
    period, setPeriod, month, setMonth, months, year, setYear, years, range,
  } = state;
  return (
    <div className="sales-period">
      <div className="dash-seg sales-period-seg" role="group" aria-label="Período das vendas">
        {SALES_PERIODS.map((option) => (
          <button key={option.key} type="button" aria-pressed={period === option.key}
            onClick={() => setPeriod(option.key)}>
            {option.label}
          </button>
        ))}
      </div>
      {period === "mes" && (
        <label className="sales-period-month">
          <span>Mês</span>
          <select value={month ?? months[0] ?? ""}
            onChange={(event) => setMonth(event.target.value)}
            aria-label="Mês das vendas">
            {months.map((value) => (
              <option key={value} value={value}>{monthLabel(value)}</option>
            ))}
          </select>
        </label>
      )}
      {period === "ano" && (
        <label className="sales-period-month">
          <span>Ano</span>
          <select value={year ?? years[0] ?? ""}
            onChange={(event) => setYear(Number(event.target.value))}
            aria-label="Ano das vendas">
            {years.map((value) => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
        </label>
      )}
      {range && <p className="sales-period-label">{range.label}</p>}
    </div>
  );
}

const pct = (value: number) => `${String(value).replace(".", ",")}%`;
const deltaText = (delta: number | null) => delta === null
  ? "sem base no período anterior"
  : `${delta > 0 ? "+" : ""}${pct(delta)} vs. período anterior`;

export function SalesKpis({ summary }: { summary: SalesSummary }) {
  const { money } = useDisplayCurrency();
  const topProduct = summary.byProduct[0];
  const kpis = [
    {
      label: "Valor de vendas",
      value: money(summary.salesAmount),
      detail: `${summary.salesCount} venda(s) no período · ${deltaText(summary.salesAmountDeltaPercent)}`,
    },
    {
      label: "Quantidade de vendas",
      value: String(summary.salesCount),
      detail: summary.previous.salesCount > 0 || summary.salesCount > 0
        ? `${summary.previous.salesCount} no período anterior`
        : "nenhuma venda registrada ainda",
    },
    {
      label: "Ticket médio",
      value: summary.ticketAverage != null ? money(summary.ticketAverage) : "—",
      detail: summary.ticketAverage != null
        ? "valor de vendas ÷ quantidade de vendas"
        : "aparece na primeira venda do período",
    },
    {
      label: "Recebido no período",
      value: money(summary.received),
      detail: `${summary.receivedCount} parcela(s) paga(s) · ${deltaText(summary.receivedDeltaPercent)}`
        + (summary.fees > 0 ? ` · taxas ${money(summary.fees)}` : ""),
    },
    {
      label: "A receber (em aberto)",
      value: money(summary.receivableOpen),
      detail: `${summary.receivableOpenCount} parcela(s) em aberto`
        + (summary.overdueOpen > 0
          ? ` · ${money(summary.overdueOpen)} vencido (${summary.overdueOpenCount})`
          : " · nada vencido"),
    },
    {
      label: "Saldo do período",
      value: money(summary.balance),
      detail: `recebido − custos (${money(summary.costs)})`
        + (topProduct ? ` · mais vendido: ${topProduct.label}` : ""),
    },
  ];
  return (
    <section className="dash-grid dash-kpis" aria-label="Vendas e caixa do período">
      {kpis.map((kpi) => (
        <article key={kpi.label} className="dash-card dash-kpi">
          <p className="dash-kpi-label">{kpi.label}</p>
          <p className="dash-kpi-value">{kpi.value}</p>
          <p className="dash-kpi-detail">{kpi.detail}</p>
        </article>
      ))}
    </section>
  );
}

const compactMoney = (value: number, money: (v: number) => string) => money(value);

/** Barras = valor de vendas; linha = recebido (por dia, ou por mês no ano). */
function SalesChart({ series }: { series: SalesDayBucket[] }) {
  const { money } = useDisplayCurrency();
  const width = 720; const height = 250;
  const padL = 58; const padR = 14; const padT = 16; const padB = 34;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const max = Math.max(1, ...series.map((d) => Math.max(d.salesAmount, d.received)));
  const slot = innerW / Math.max(series.length, 1);
  const barW = Math.min(30, Math.max(4, slot * 0.55));
  const x = (i: number) => padL + slot * i + slot / 2;
  const y = (value: number) => padT + innerH - (value / max) * innerH;
  const receivedPoints = series
    .map((d, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(d.received).toFixed(1)}`)
    .join(" ");
  const labelEvery = Math.max(1, Math.ceil(series.length / 10));
  const ticks = [0, max / 2, max];
  return (
    <svg className="dash-chart" viewBox={`0 0 ${width} ${height}`} role="img"
      aria-label="Gráfico do período: valor de vendas e recebido">
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={padL} x2={width - padR} y1={y(tick)} y2={y(tick)}
            stroke="rgba(10,22,40,.09)" strokeDasharray="3 5" />
          <text x={padL - 8} y={y(tick) + 4} textAnchor="end" fontSize={11} fill="#5B6B82">
            {compactMoney(tick, money)}
          </text>
        </g>
      ))}
      {series.map((day, i) => (
        <g key={day.day}>
          <title>{`${day.label}: ${day.sales} venda(s), ${money(day.salesAmount)} vendido, ${money(day.received)} recebido`}</title>
          {day.salesAmount > 0 && (
            <rect x={x(i) - barW / 2} y={y(day.salesAmount)} width={barW}
              height={Math.max(3, padT + innerH - y(day.salesAmount))} rx={4} fill="#0057FF" />
          )}
          {(i % labelEvery === 0 || i === series.length - 1) && (
            <text x={x(i)} y={height - 12} textAnchor="middle" fontSize={11} fill="#5B6B82">
              {day.label}
            </text>
          )}
        </g>
      ))}
      {series.length > 1 && (
        <path d={receivedPoints} fill="none" stroke="#0A1628" strokeWidth={2.4}
          strokeLinejoin="round" strokeLinecap="round" opacity={0.85} />
      )}
      {series.map((day, i) => day.received > 0 && (
        <circle key={`r-${day.day}`} cx={x(i)} cy={y(day.received)} r={3.4}
          fill="#fff" stroke="#0A1628" strokeWidth={2} />
      ))}
    </svg>
  );
}

export function SalesChartCard({ summary }: { summary: SalesSummary }) {
  const { money } = useDisplayCurrency();
  const hasMovement = summary.series.some((d) => d.salesAmount > 0 || d.received > 0);
  return (
    <section className="dash-card" aria-label="Vendas e recebido no período">
      <div className="dash-card-head">
        <div>
          <h2>Vendas no período</h2>
          <p className="dash-card-sub">{summary.range.label}</p>
        </div>
        <div className="dash-legend">
          <span><span className="dash-dot" style={{ background: "#0057FF" }} />Valor de vendas</span>
          <span><span className="dash-dot" style={{ background: "#0A1628" }} />Recebido</span>
        </div>
      </div>
      {hasMovement ? <SalesChart series={summary.series} /> : (
        <p className="dash-note">
          Nenhuma venda nem recebimento neste período — o gráfico acende com o
          próximo contrato fechado ou parcela paga. Troque o período no topo
          para ver outros dias.
        </p>
      )}
      {summary.receivedUndatedCount > 0 && (
        <p className="dash-note">
          {money(summary.receivedUndated)} recebido sem data de baixa registrada
          ({summary.receivedUndatedCount} parcela(s)) não entra em nenhum
          período, para não chutar a data.
        </p>
      )}
    </section>
  );
}

function RankingRows({ entries, quantityLabel }: {
  entries: SalesRankingEntry[]; quantityLabel: (entry: SalesRankingEntry) => string;
}) {
  const { money } = useDisplayCurrency();
  const max = Math.max(1, ...entries.map((e) => e.amount));
  return (
    <ul className="dash-rows">
      {entries.slice(0, 8).map((entry) => (
        <li key={entry.key} className="dash-row"
          style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
          <span style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <span>{entry.label} <small>· {quantityLabel(entry)}</small></span>
            <strong>{money(entry.amount)} <small>({pct(entry.sharePercent)})</small></strong>
          </span>
          <span className="dash-bar-track" aria-hidden="true">
            <span className="dash-bar" style={{ width: `${(entry.amount / max) * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}

const initials = (name: string) => name.trim().split(/\s+/)
  .slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "?";

export function SalesRankings({ summary }: { summary: SalesSummary }) {
  const { money } = useDisplayCurrency();
  const methodEntries = summary.byMethod.map((entry) => ({
    ...entry,
    label: entry.key === "nao_informado"
      ? "Método não informado" : paymentMethodLabel(entry.key),
  }));
  const receivedMethodEntries = summary.receivedByMethod.map((entry) => ({
    ...entry,
    label: entry.key === "nao_informado"
      ? "Método não informado" : paymentMethodLabel(entry.key),
  }));
  return (
    <div className="dash-grid dash-cols-2">
      <section className="dash-card" aria-label="O que mais vendeu no período">
        <div className="dash-card-head">
          <div>
            <h2>O que mais vendeu</h2>
            <p className="dash-card-sub">Serviços e produtos dos contratos do período</p>
          </div>
        </div>
        {summary.byProduct.length === 0 ? (
          <p className="dash-note">Nenhuma venda neste período.</p>
        ) : (
          <RankingRows entries={summary.byProduct}
            quantityLabel={(e) => `${e.quantity} vendido(s)`} />
        )}
      </section>

      <section className="dash-card" aria-label="Quem vendeu no período">
        <div className="dash-card-head">
          <div>
            <h2>Quem vendeu</h2>
            <p className="dash-card-sub">Vendedor registrado no contrato</p>
          </div>
        </div>
        {summary.bySeller.length === 0 ? (
          <p className="dash-note">Nenhuma venda neste período.</p>
        ) : (
          <ul className="dash-rows">
            {summary.bySeller.map((seller) => (
              <li key={seller.personId ?? "sem-vendedor"} className="dash-row">
                <span className="dash-person">
                  <span className="dash-avatar" aria-hidden="true">
                    {seller.name ? initials(seller.name) : "?"}
                  </span>
                  <span style={{ minWidth: 0 }}>
                    {seller.name ?? (seller.personId ? "Sem nome cadastrado" : "Sem vendedor registrado")}
                    <small style={{ display: "block" }}>
                      {seller.sales} venda(s) · {pct(seller.sharePercent)} do valor
                    </small>
                  </span>
                </span>
                <strong>{money(seller.amount)}</strong>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="dash-card" aria-label="Métodos de pagamento no período">
        <div className="dash-card-head">
          <div>
            <h2>Métodos de pagamento</h2>
            <p className="dash-card-sub">Vendas do período por método do contrato</p>
          </div>
        </div>
        {methodEntries.length === 0 ? (
          <p className="dash-note">Nenhuma venda neste período.</p>
        ) : (
          <RankingRows entries={methodEntries}
            quantityLabel={(e) => `${e.quantity} venda(s)`} />
        )}
        {receivedMethodEntries.length > 0 && (
          <>
            <h3 style={{ margin: "16px 0 8px", fontSize: 15 }}>Recebido por método</h3>
            <ul className="dash-rows">
              {receivedMethodEntries.map((entry) => (
                <li key={entry.key} className="dash-row">
                  <span>{entry.label} <small>· {entry.quantity} parcela(s)</small></span>
                  <span className="dash-amount-pos">{money(entry.amount)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="dash-card" aria-label="Caixa do período">
        <div className="dash-card-head">
          <div>
            <h2>Caixa</h2>
            <p className="dash-card-sub">Recebido, a receber e custos reais</p>
          </div>
        </div>
        <ul className="dash-rows">
          <li className="dash-row">
            <span>Recebido no período</span>
            <span className="dash-amount-pos">{money(summary.received)}</span>
          </li>
          <li className="dash-row">
            <span>A receber em aberto</span>
            <strong>{money(summary.receivableOpen)}</strong>
          </li>
          <li className="dash-row">
            <span>Vencido em aberto</span>
            <strong>{money(summary.overdueOpen)}</strong>
          </li>
          <li className="dash-row">
            <span>Vencendo no período (em aberto)</span>
            <strong>{money(summary.dueInPeriod)}</strong>
          </li>
          <li className="dash-row">
            <span>Custos do período</span>
            <strong>{money(summary.costs)}</strong>
          </li>
          <li className="dash-row">
            <span>Saldo do período</span>
            <strong>{money(summary.balance)}</strong>
          </li>
        </ul>
      </section>
    </div>
  );
}
