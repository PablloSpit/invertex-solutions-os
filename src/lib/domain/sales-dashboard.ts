import { saoPauloDay } from "./dashboard.ts";
import { roundMoney } from "./types.ts";

/**
 * Dashboard financeiro / Financeiro por período — só vendas e caixa.
 *
 * Contagem de leads, funil e prospecção NÃO moram aqui: isso é do
 * Leads/CRM. Este módulo lê contratos (a venda), pagamentos (o caixa) e
 * custos reais do sistema e recorta pelo período escolhido, sempre pelo
 * dia em America/Sao_Paulo. Nada é estimado: contrato cancelado/rascunho
 * não é venda, pagamento sem data de baixa não entra no recebido do
 * período (fica sinalizado à parte) e "a receber" é o saldo em aberto
 * agora, não uma soma do período.
 */

export type SalesPeriodKey =
  "hoje" | "ontem" | "7d" | "15d" | "30d" | "mes" | "ano";

/** Primeiro ano oferecido no filtro "Por ano" (pedido do Pabllo). */
export const FIRST_SALES_YEAR = 2026;

export const SALES_PERIODS: { key: SalesPeriodKey; label: string }[] = [
  { key: "hoje", label: "Hoje" },
  { key: "ontem", label: "Ontem" },
  { key: "7d", label: "7 dias" },
  { key: "15d", label: "15 dias" },
  { key: "30d", label: "Últimos 30 dias" },
  { key: "mes", label: "Por mês" },
  { key: "ano", label: "Por ano" },
];

export interface SalesPeriodRange {
  key: SalesPeriodKey;
  /** Rótulo legível do recorte, ex.: "Últimos 30 dias · 22/11 a 21/12". */
  label: string;
  /** Primeiro e último dia do recorte (AAAA-MM-DD, SP), inclusivos. */
  startDay: string;
  endDay: string;
  /** Janela anterior de mesmo tamanho, para comparar sem inventar. */
  previousStartDay: string;
  previousEndDay: string;
  /** Mês escolhido (AAAA-MM) quando key = "mes"; senão null. */
  month: string | null;
  /** Ano escolhido quando key = "ano"; senão null. */
  year: number | null;
}

const DAY_MS = 86_400_000;
const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

const dayToMs = (day: string) => new Date(`${day}T12:00:00Z`).getTime();
const msToDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (day: string, days: number) => msToDay(dayToMs(day) + days * DAY_MS);
const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

export function monthLabel(month: string): string {
  const [year, m] = month.split("-").map(Number);
  const name = MONTH_NAMES[(m ?? 1) - 1] ?? month;
  return `${name} de ${year}`;
}

function lastDayOfMonth(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return msToDay(Date.UTC(year, m, 0, 12));
}

/**
 * Recorte do período. "7 dias" = hoje e os 6 dias anteriores (SP);
 * "por mês" = mês escolhido inteiro (mês corrente vai até hoje, para o
 * gráfico não desenhar dias futuros vazios como se fossem resultado);
 * "por ano" = ano escolhido de janeiro até hoje no ano corrente (em
 * janeiro só janeiro; em fevereiro, janeiro e fevereiro; e assim por
 * diante) e janeiro a dezembro inteiro em ano já fechado.
 */
export function resolveSalesPeriod(
  key: SalesPeriodKey, nowIso: string, month?: string | null,
  year?: number | null,
): SalesPeriodRange | null {
  const today = saoPauloDay(nowIso);
  if (!today) return null;
  const currentYear = Number(today.slice(0, 4));

  if (key === "ano") {
    const chosen = year != null && Number.isInteger(year)
      && year >= FIRST_SALES_YEAR && year <= currentYear
      ? year : currentYear;
    const startDay = `${chosen}-01-01`;
    // Ano corrente para em hoje; ano fechado vai até 31/12.
    const endDay = chosen === currentYear ? today : `${chosen}-12-31`;
    const endMonthName = MONTH_NAMES[Number(endDay.slice(5, 7)) - 1];
    const monthsLabel = endDay.slice(5, 7) === "01"
      ? "janeiro" : `janeiro a ${endMonthName}`;
    // Comparação justa: mesmo trecho do ano anterior.
    const prevEndDay = `${chosen - 1}-${endDay.slice(5)}`;
    return {
      key, month: null, year: chosen, startDay, endDay,
      previousStartDay: `${chosen - 1}-01-01`,
      // 29/02 em ano bissexto não existe no anterior: volta p/ 28/02.
      previousEndDay: prevEndDay.endsWith("-02-29")
        && lastDayOfMonth(`${chosen - 1}-02`).endsWith("-28")
        ? `${chosen - 1}-02-28` : prevEndDay,
      label: `Ano de ${chosen} · ${monthsLabel} · `
        + `${shortDay(startDay)} a ${shortDay(endDay)}`,
    };
  }

  if (key === "mes") {
    const chosen = month && /^\d{4}-\d{2}$/.test(month) ? month : today.slice(0, 7);
    const startDay = `${chosen}-01`;
    const monthEnd = lastDayOfMonth(chosen);
    const endDay = chosen === today.slice(0, 7) && today < monthEnd ? today : monthEnd;
    const [year, m] = chosen.split("-").map(Number);
    const prevMonth = msToDay(Date.UTC(year, m - 2, 1, 12)).slice(0, 7);
    const prevStart = `${prevMonth}-01`;
    // Comparação justa: mesmo número de dias do mês anterior.
    const span = Math.round((dayToMs(endDay) - dayToMs(startDay)) / DAY_MS);
    const prevEnd = addDays(prevStart, span);
    return {
      key, month: chosen, year: null, startDay, endDay,
      previousStartDay: prevStart,
      previousEndDay: prevEnd > lastDayOfMonth(prevMonth) ? lastDayOfMonth(prevMonth) : prevEnd,
      label: `${monthLabel(chosen)} · ${shortDay(startDay)} a ${shortDay(endDay)}`,
    };
  }

  const spanByKey: Record<Exclude<SalesPeriodKey, "mes" | "ano">, number> = {
    hoje: 1, ontem: 1, "7d": 7, "15d": 15, "30d": 30,
  };
  const span = spanByKey[key];
  const endDay = key === "ontem" ? addDays(today, -1) : today;
  const startDay = addDays(endDay, -(span - 1));
  const label = key === "hoje" ? `Hoje · ${shortDay(today)}`
    : key === "ontem" ? `Ontem · ${shortDay(endDay)}`
    : `${key === "30d" ? "Últimos 30 dias" : `${span} dias`} · ${shortDay(startDay)} a ${shortDay(endDay)}`;
  return {
    key, month: null, year: null, startDay, endDay,
    previousStartDay: addDays(startDay, -span),
    previousEndDay: addDays(startDay, -1),
    label,
  };
}

// ------------------------------------------------------------------ entradas
export interface SaleContractLike {
  id: string;
  status: string;
  total_amount: number | null;
  currency?: string | null;
  created_at: string;
  sold_by?: string | null;
  payment_method?: string | null;
  services?: ({ name: string; amount: number } | string)[] | null;
  items?: ({ name: string; quantity: number; unitAmount: number } | string)[] | null;
  domain_additional_amount?: number | null;
}

export interface SalePaymentLike {
  amount: number;
  currency?: string | null;
  fee_amount?: number | null;
  net_amount?: number | null;
  status: string;
  method?: string | null;
  due_date?: string | null;
  paid_at?: string | null;
  created_at: string;
}

export interface SaleCostLike {
  amount: number;
  currency?: string | null;
  incurred_at?: string | null;
  created_at?: string;
}

export interface SalesRankingEntry {
  key: string;
  label: string;
  /** Quantidade vendida (serviço = nº de contratos; produto = unidades). */
  quantity: number;
  amount: number;
  /** % do valor de vendas do período. */
  sharePercent: number;
}

export interface SellerEntry {
  personId: string | null;
  name: string | null;
  sales: number;
  amount: number;
  sharePercent: number;
}

export interface SalesDayBucket {
  day: string;
  label: string;
  sales: number;
  salesAmount: number;
  received: number;
}

export interface SalesSummary {
  range: SalesPeriodRange;
  /** Vendas do período: contratos gerados/fechados (sem rascunho/cancelado). */
  salesCount: number;
  salesAmount: number;
  ticketAverage: number | null;
  /** Recebido no período: parcelas pagas com baixa (paid_at) no recorte. */
  received: number;
  receivedCount: number;
  fees: number;
  /** Pagas sem data de baixa: fora do período, nunca chutadas para dentro. */
  receivedUndated: number;
  receivedUndatedCount: number;
  /** A receber em aberto agora (não é recorte do período). */
  receivableOpen: number;
  receivableOpenCount: number;
  overdueOpen: number;
  overdueOpenCount: number;
  /** Parcelas em aberto vencendo dentro do período. */
  dueInPeriod: number;
  dueInPeriodCount: number;
  costs: number;
  /** Recebido do período − custos do período. */
  balance: number;
  /** O que mais vendeu: serviços + produtos do contrato, por valor. */
  byProduct: SalesRankingEntry[];
  bySeller: SellerEntry[];
  /** Vendas por método de pagamento do contrato. */
  byMethod: SalesRankingEntry[];
  /** Recebido no período por método da parcela. */
  receivedByMethod: SalesRankingEntry[];
  series: SalesDayBucket[];
  previous: { salesCount: number; salesAmount: number; received: number };
  /** Variação % vs. janela anterior; null quando a anterior é zero. */
  salesAmountDeltaPercent: number | null;
  receivedDeltaPercent: number | null;
  /** Existe alguma venda/pagamento no sistema (em qualquer data). */
  hasData: boolean;
}

/** Moeda original do registro; sem moeda gravada = BRL (legado). */
export const recordCurrency = (currency?: string | null) =>
  (typeof currency === "string" ? currency : "BRL").trim().toUpperCase() || "BRL";
export const inCurrency = (
  record: { currency?: string | null }, currency: string,
) => recordCurrency(record.currency) === recordCurrency(currency);

const isSale = (contract: SaleContractLike) =>
  contract.status !== "cancelado" && contract.status !== "rascunho";
const isPaid = (payment: SalePaymentLike) =>
  payment.status === "pago" || payment.status === "paid";
const isOpen = (payment: SalePaymentLike) =>
  ["previsto", "atrasado", "pendente", "pending"].includes(payment.status);
const inRange = (day: string | null, start: string, end: string) =>
  day !== null && day >= start && day <= end;
const deltaPercent = (current: number, previous: number) =>
  previous > 0 ? Math.round(((current - previous) / previous) * 1000) / 10 : null;

function ranking(
  entries: Map<string, { label: string; quantity: number; amount: number }>,
  totalAmount: number,
): SalesRankingEntry[] {
  return [...entries.entries()]
    .map(([key, entry]) => ({
      key, label: entry.label, quantity: entry.quantity,
      amount: roundMoney(entry.amount),
      sharePercent: totalAmount > 0
        ? Math.round((entry.amount / totalAmount) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.amount - a.amount || b.quantity - a.quantity);
}

export function summarizeSales(input: {
  contracts: SaleContractLike[];
  payments: SalePaymentLike[];
  costs?: SaleCostLike[];
  people?: { id: string; fullName: string }[];
  range: SalesPeriodRange;
  nowIso: string;
  /** Só registros vendidos/recebidos NESTA moeda; nunca converte. */
  currency?: string;
}): SalesSummary {
  const { range } = input;
  const currency = recordCurrency(input.currency);
  input = {
    ...input,
    contracts: input.contracts.filter((c) => inCurrency(c, currency)),
    payments: input.payments.filter((pay) => inCurrency(pay, currency)),
    costs: (input.costs ?? []).filter((c) => inCurrency(c, currency)),
  };
  const today = saoPauloDay(input.nowIso) ?? range.endDay;
  const nameById = new Map((input.people ?? []).map((p) => [p.id, p.fullName]));

  const salesIn = (start: string, end: string) => input.contracts.filter(
    (c) => isSale(c) && inRange(saoPauloDay(c.created_at), start, end));
  const periodSales = salesIn(range.startDay, range.endDay);
  const previousSales = salesIn(range.previousStartDay, range.previousEndDay);
  const salesAmount = roundMoney(
    periodSales.reduce((sum, c) => sum + (Number(c.total_amount) || 0), 0));
  const previousSalesAmount = roundMoney(
    previousSales.reduce((sum, c) => sum + (Number(c.total_amount) || 0), 0));

  // O que mais vendeu / quem vendeu / método — só das vendas do período.
  const products = new Map<string, { label: string; quantity: number; amount: number }>();
  const addProduct = (label: unknown, quantity: number, amount: number) => {
    if (typeof label !== "string") return;
    const key = label.trim().toLowerCase();
    if (!key) return;
    const entry = products.get(key) ?? { label: label.trim(), quantity: 0, amount: 0 };
    entry.quantity += quantity;
    entry.amount += amount;
    products.set(key, entry);
  };
  const sellers = new Map<string, SellerEntry>();
  const methods = new Map<string, { label: string; quantity: number; amount: number }>();
  for (const contract of periodSales) {
    const total = Number(contract.total_amount) || 0;
    // services/items podem vir como texto puro (ex.: dado de demonstração
    // gravado como ["Site profissional"]) em vez de objeto {name, amount}.
    // Normalizar aqui: texto vira nome sem valor, nunca derruba a tela.
    for (const service of Array.isArray(contract.services) ? contract.services : []) {
      if (typeof service === "string") addProduct(service, 1, 0);
      else if (service) addProduct(service.name, 1, Number(service.amount) || 0);
    }
    for (const item of Array.isArray(contract.items) ? contract.items : []) {
      if (typeof item === "string") { addProduct(item, 1, 0); continue; }
      if (!item) continue;
      const quantity = Number(item.quantity) || 0;
      addProduct(item.name, quantity, quantity * (Number(item.unitAmount) || 0));
    }
    const domainExtra = Number(contract.domain_additional_amount) || 0;
    if (domainExtra > 0) addProduct("Domínio (anos adicionais)", 1, domainExtra);

    const sellerKey = contract.sold_by ?? "";
    const seller = sellers.get(sellerKey) ?? {
      personId: contract.sold_by ?? null,
      name: contract.sold_by ? nameById.get(contract.sold_by) ?? null : null,
      sales: 0, amount: 0, sharePercent: 0,
    };
    seller.sales += 1;
    seller.amount += total;
    sellers.set(sellerKey, seller);

    const methodKey = contract.payment_method ?? "nao_informado";
    const method = methods.get(methodKey)
      ?? { label: methodKey, quantity: 0, amount: 0 };
    method.quantity += 1;
    method.amount += total;
    methods.set(methodKey, method);
  }
  const bySeller = [...sellers.values()]
    .map((seller) => ({
      ...seller,
      amount: roundMoney(seller.amount),
      sharePercent: salesAmount > 0
        ? Math.round((seller.amount / salesAmount) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.amount - a.amount || b.sales - a.sales);

  // Caixa: recebido pela data da baixa; a receber é saldo aberto de agora.
  let received = 0, receivedCount = 0, fees = 0;
  let receivedUndated = 0, receivedUndatedCount = 0;
  let previousReceived = 0;
  let receivableOpen = 0, receivableOpenCount = 0;
  let overdueOpen = 0, overdueOpenCount = 0;
  let dueInPeriod = 0, dueInPeriodCount = 0;
  const receivedMethods = new Map<string, { label: string; quantity: number; amount: number }>();
  for (const payment of input.payments) {
    const amount = Number(payment.amount) || 0;
    if (isPaid(payment)) {
      const net = payment.net_amount != null
        ? Number(payment.net_amount) : amount - (Number(payment.fee_amount) || 0);
      const paidDay = payment.paid_at ? saoPauloDay(payment.paid_at) : null;
      if (!paidDay) {
        receivedUndated += net;
        receivedUndatedCount += 1;
      } else if (inRange(paidDay, range.startDay, range.endDay)) {
        received += net;
        receivedCount += 1;
        fees += Number(payment.fee_amount) || 0;
        const methodKey = payment.method ?? "nao_informado";
        const method = receivedMethods.get(methodKey)
          ?? { label: methodKey, quantity: 0, amount: 0 };
        method.quantity += 1;
        method.amount += net;
        receivedMethods.set(methodKey, method);
      } else if (inRange(paidDay, range.previousStartDay, range.previousEndDay)) {
        previousReceived += net;
      }
    } else if (isOpen(payment)) {
      receivableOpen += amount;
      receivableOpenCount += 1;
      const dueDay = typeof payment.due_date === "string" ? payment.due_date.slice(0, 10) : null;
      if (payment.status === "atrasado" || (dueDay && dueDay < today)) {
        overdueOpen += amount;
        overdueOpenCount += 1;
      }
      if (inRange(dueDay, range.startDay, range.endDay)) {
        dueInPeriod += amount;
        dueInPeriodCount += 1;
      }
    }
  }

  const costs = roundMoney((input.costs ?? [])
    .filter((cost) => inRange(
      typeof cost.incurred_at === "string" ? cost.incurred_at.slice(0, 10)
        : cost.created_at ? saoPauloDay(cost.created_at) : null,
      range.startDay, range.endDay))
    .reduce((sum, cost) => sum + (Number(cost.amount) || 0), 0));

  // Série do recorte: barras de venda + recebido. Diária nos recortes
  // curtos; no "por ano", um balde por mês (janeiro até o mês atual no
  // ano corrente, janeiro a dezembro no ano fechado), mesmo sem venda.
  const MONTH_SHORT = [
    "jan", "fev", "mar", "abr", "mai", "jun",
    "jul", "ago", "set", "out", "nov", "dez",
  ];
  const series: SalesDayBucket[] = [];
  const byDay = new Map<string, SalesDayBucket>();
  if (range.key === "ano") {
    const endMonth = Number(range.endDay.slice(5, 7));
    for (let m = 1; m <= endMonth; m += 1) {
      const month = `${range.startDay.slice(0, 4)}-${String(m).padStart(2, "0")}`;
      const bucket: SalesDayBucket = {
        day: `${month}-01`, label: MONTH_SHORT[m - 1],
        sales: 0, salesAmount: 0, received: 0,
      };
      series.push(bucket);
      byDay.set(month, bucket);
    }
  } else {
    for (let day = range.startDay; day <= range.endDay; day = addDays(day, 1)) {
      const bucket: SalesDayBucket = {
        day, label: shortDay(day), sales: 0, salesAmount: 0, received: 0,
      };
      series.push(bucket);
      byDay.set(day, bucket);
    }
  }
  const bucketKey = (day: string | null) =>
    day === null ? "" : range.key === "ano" ? day.slice(0, 7) : day;
  for (const contract of periodSales) {
    const bucket = byDay.get(bucketKey(saoPauloDay(contract.created_at)));
    if (bucket) {
      bucket.sales += 1;
      bucket.salesAmount = roundMoney(
        bucket.salesAmount + (Number(contract.total_amount) || 0));
    }
  }
  for (const payment of input.payments) {
    if (!isPaid(payment) || !payment.paid_at) continue;
    const bucket = byDay.get(bucketKey(saoPauloDay(payment.paid_at)));
    if (bucket) {
      const net = payment.net_amount != null
        ? Number(payment.net_amount)
        : (Number(payment.amount) || 0) - (Number(payment.fee_amount) || 0);
      bucket.received = roundMoney(bucket.received + net);
    }
  }

  return {
    range,
    salesCount: periodSales.length,
    salesAmount,
    ticketAverage: periodSales.length > 0
      ? roundMoney(salesAmount / periodSales.length) : null,
    received: roundMoney(received),
    receivedCount,
    fees: roundMoney(fees),
    receivedUndated: roundMoney(receivedUndated),
    receivedUndatedCount,
    receivableOpen: roundMoney(receivableOpen),
    receivableOpenCount,
    overdueOpen: roundMoney(overdueOpen),
    overdueOpenCount,
    dueInPeriod: roundMoney(dueInPeriod),
    dueInPeriodCount,
    costs,
    balance: roundMoney(received - costs),
    byProduct: ranking(products, salesAmount),
    bySeller,
    byMethod: ranking(methods, salesAmount),
    receivedByMethod: ranking(receivedMethods, received),
    series,
    previous: {
      salesCount: previousSales.length,
      salesAmount: previousSalesAmount,
      received: roundMoney(previousReceived),
    },
    salesAmountDeltaPercent: deltaPercent(salesAmount, previousSalesAmount),
    receivedDeltaPercent: deltaPercent(received, previousReceived),
    hasData: input.contracts.some(isSale) || input.payments.length > 0,
  };
}

/** Meses (AAAA-MM) com venda ou baixa registrada + mês corrente, recentes primeiro. */
export function availableSalesMonths(input: {
  contracts: SaleContractLike[];
  payments: SalePaymentLike[];
  nowIso: string;
  currency?: string;
}): string[] {
  if (input.currency) {
    input = {
      ...input,
      contracts: input.contracts.filter((c) => inCurrency(c, input.currency!)),
      payments: input.payments.filter((pay) => inCurrency(pay, input.currency!)),
    };
  }
  const months = new Set<string>();
  const today = saoPauloDay(input.nowIso);
  if (today) months.add(today.slice(0, 7));
  for (const contract of input.contracts) {
    if (!isSale(contract)) continue;
    const day = saoPauloDay(contract.created_at);
    if (day) months.add(day.slice(0, 7));
  }
  for (const payment of input.payments) {
    const day = payment.paid_at ? saoPauloDay(payment.paid_at) : null;
    if (day) months.add(day.slice(0, 7));
  }
  return [...months].sort().reverse();
}

/**
 * Anos do filtro "Por ano": de 2026 até o ano corrente, recentes
 * primeiro — mesmo sem venda ainda, para o ano todo já ficar visível.
 */
export function availableSalesYears(nowIso: string): number[] {
  const today = saoPauloDay(nowIso);
  const currentYear = today ? Number(today.slice(0, 4)) : FIRST_SALES_YEAR;
  const years: number[] = [];
  for (let year = Math.max(currentYear, FIRST_SALES_YEAR);
    year >= FIRST_SALES_YEAR; year -= 1) {
    years.push(year);
  }
  return years;
}
