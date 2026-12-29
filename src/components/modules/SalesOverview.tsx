"use client";
import { useEffect, useMemo, useState } from "react";
import {
  SALES_PERIODS, availableSalesMonths, availableSalesYears, monthLabel,
  resolveSalesPeriod,
  summarizeSales, type SaleContractLike, type SaleCostLike, type SalePaymentLike,
  type SalesDayBucket, type SalesPeriodKey, type SalesRankingEntry, type SalesSummary,
} from "@/lib/domain/sales-dashboard";
import { paymentMethodLabel } from "@/lib/domain/finance";
import { DISPLAY_CURRENCIES, currencyByCode } from "@/lib/domain/currency";

const CURRENCY_KEY = "invertex-moeda-exibicao";
interface CurrencyState { code: "BRL" | "USD" }
function loadCurrency(): CurrencyState {
  try {
    const raw = JSON.parse(window.localStorage.getItem(CURRENCY_KEY) ?? "null");
    if (raw && (raw.code === "BRL" || raw.code === "USD")) return { code: raw.code };
  } catch { /* aparelho sem storage */ }
  return { code: "BRL" };
}
/**
 * Moeda das vendas (correção Pabllo 29/12): trocar a moeda NÃO converte.
 * Só aparecem registros vendidos/recebidos naquela moeda original —
 * vendeu em real, em dólar mostra zero. Sem cotação na exibição.
 */
export function formatNativeMoney(
  value: number | null | undefined, code: string,
): string {
  try {
    return Number(value ?? 0).toLocaleString("pt-BR", {
      style: "currency", currency: code,
      maximumFractionDigits: code === "JPY" ? 0 : 2,
    });
  } catch {
    return `${code} ${Number(value ?? 0).toFixed(2)}`;
  }
}

export function useDisplayCurrency() {
  const [state, setState] = useState<CurrencyState>(
    () => (typeof window === "undefined" ? { code: "BRL" } : loadCurrency()));
  const currency = currencyByCode(state.code);
  useEffect(() => {
    const onChange = () => setState(loadCurrency());
    window.addEventListener("invertex-currency", onChange);
    return () => window.removeEventListener("invertex-currency", onChange);
  }, []);
  const setCode = (code: string) => {
    if (code !== "BRL" && code !== "USD") return;
    setState({ code });
    try {
      window.localStorage.setItem(CURRENCY_KEY, JSON.stringify({ code }));
    } catch { /* ok */ }
    window.dispatchEvent(new Event("invertex-currency"));
  };
  return {
    currency,
    money: (v: number | null | undefined) => formatNativeMoney(v, currency.code),
    setCode,
  };
}

export function CurrencySelector() {
  const { currency, setCode } = useDisplayCurrency();
  return (
    <div className="form-grid" aria-label="Moeda das vendas">
      <label className="field">Moeda
        <select value={currency.code} onChange={(e) => setCode(e.target.value)}>
          {DISPLAY_CURRENCIES.filter((c) => c.code === "BRL" || c.code === "USD").map((c) => (
            <option key={c.code} value={c.code}>{c.label} ({c.code})</option>
          ))}
        </select>
      </label>
      <p className="note">
        Só valores vendidos em {currency.code}, sem conversão de outra moeda.
      </p>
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
  const { currency } = useDisplayCurrency();
  const [period, setPeriod] = useState<SalesPeriodKey>("30d");
  const [month, setMonth] = useState<string | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const months = useMemo(
    () => availableSalesMonths({
      contracts: input.contracts, payments: input.payments,
      nowIso: input.nowIso, currency: currency.code,
    }),
    [input.contracts, input.payments, input.nowIso, currency.code],
  );
  const years = useMemo(
    () => availableSalesYears(input.nowIso), [input.nowIso]);
  const range = useMemo(
    () => resolveSalesPeriod(
      period, input.nowIso, month ?? months[0] ?? null, year ?? years[0] ?? null),
    [period, input.nowIso, month, months, year, years],
  );
  const summary = useMemo(
    () => (range
      ? summarizeSales({ ...input, range, currency: currency.code }) : null),
    // input é remontado a cada render; as dependências reais são os dados.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [range, input.contracts, input.payments, input.costs, input.people,
      input.nowIso, currency.code],
  );
  return {
    period, setPeriod, month, setMonth, months,
    year, setYear, years, range, summary, currency,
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

/** Filtro de período reutilizável (Contratos, Clientes, Propostas...). */
export function useListPeriod(nowIso: string, dates: (string | null | undefined)[] = []) {
  const [period, setPeriod] = useState<SalesPeriodKey>("30d");
  const [month, setMonth] = useState<string | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const datesKey = dates.join("|");
  const months = useMemo(() => {
    const set = new Set<string>([nowIso.slice(0, 7)]);
    for (const d of dates) if (d) set.add(d.slice(0, 7));
    return [...set].sort().reverse();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nowIso, datesKey]);
  const years = useMemo(() => availableSalesYears(nowIso), [nowIso]);
  const range = useMemo(
    () => resolveSalesPeriod(
      period, nowIso, month ?? months[0] ?? null, year ?? years[0] ?? null),
    [period, nowIso, month, months, year, years],
  );
  const inRange = (iso: string | null | undefined) =>
    range !== null && !!iso
    && iso.slice(0, 10) >= range.startDay && iso.slice(0, 10) <= range.endDay;
  return {
    period, setPeriod, month, setMonth, months,
    year, setYear, years, range, inRange,
  };
}
export type ListPeriodState = ReturnType<typeof useListPeriod>;
export function PeriodFilter({ state }: { state: ListPeriodState }) {
  return <SalesPeriodFilter state={state as unknown as SalesPeriodState} />;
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
