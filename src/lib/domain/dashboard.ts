import type { Lead } from "./types.ts";
import { isFollowUpDue, isReactivationEligible } from "./leads.ts";

export interface DashboardSummary {
  totalLeads: number;
  awaitingApproval: number;
  notCalled: number;
  sent: number;
  followUpsDue: number;
  reactivations: number;
  interested: number;
  closed: number;
  cold: number;
  bySource: { source: string; total: number }[];
  hasData: boolean;
}

/** Resumo honesto: sem dados, tudo zero e hasData=false (tela mostra estado vazio). */
export function summarizeDashboard(leads: Lead[], nowIso: string): DashboardSummary {
  const count = (fn: (l: Lead) => boolean) => leads.filter(fn).length;
  return {
    totalLeads: leads.length,
    awaitingApproval: count((l) => l.status === "aguardando_aprovacao"),
    notCalled: count((l) => ["frio", "morno", "quente"].includes(l.status) && l.attempts === 0),
    sent: count((l) => l.attempts > 0 || l.status === "enviado"),
    followUpsDue: count((l) => isFollowUpDue(l, nowIso)),
    reactivations: count((l) => isReactivationEligible(l, nowIso)),
    interested: count((l) => l.status === "interessado" || l.status === "quente"),
    closed: count((l) => l.status === "fechado"),
    cold: count((l) => l.status === "frio"),
    bySource: [...leads.reduce((acc, l) => acc.set(l.source, (acc.get(l.source) ?? 0) + 1), new Map<string, number>())]
      .map(([source, total]) => ({ source, total }))
      .sort((a, b) => b.total - a.total),
    hasData: leads.length > 0,
  };
}

// --------------------------------------------------------------------- funil
export interface FunnelStage {
  key: string;
  label: string;
  total: number;
  /** % do total de leads (0 quando não há lead). */
  percentOfTotal: number;
}

/** Funil de prospecção a partir dos status/tentativas reais, sem estimativa. */
export function summarizeFunnel(leads: Lead[]): FunnelStage[] {
  const count = (fn: (l: Lead) => boolean) => leads.filter(fn).length;
  const stages: [string, string, number][] = [
    ["total", "Leads no sistema", leads.length],
    ["awaiting", "Aguardando aprovação do lote",
      count((l) => l.status === "aguardando_aprovacao")],
    ["notCalled", "Aprovados, ainda não chamados",
      count((l) => ["frio", "morno", "quente"].includes(l.status) && l.attempts === 0)],
    ["called", "Chamados (mensagem enviada)",
      count((l) => l.attempts > 0
        || ["enviado", "respondeu", "interessado", "em_negociacao", "fechado"].includes(l.status))],
    ["replied", "Responderam / interessados",
      count((l) => ["respondeu", "interessado", "em_negociacao", "fechado"].includes(l.status))],
    ["negotiating", "Em negociação",
      count((l) => l.status === "em_negociacao")],
    ["closed", "Fechados",
      count((l) => l.status === "fechado")],
    ["refused", "Não quiseram / bloqueados",
      count((l) => ["sem_interesse", "bloqueado", "nunca_abordar"].includes(l.status))],
  ];
  return stages.map(([key, label, total]) => ({
    key, label, total,
    percentOfTotal: leads.length > 0
      ? Math.round((total / leads.length) * 1000) / 10 : 0,
  }));
}

// ---------------------------------------------------------------- follow-ups
const spDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
});

/** Dia (AAAA-MM-DD) em America/Sao_Paulo; null para data inválida. */
export function saoPauloDay(iso: string): string | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : spDay.format(date);
}

export interface FollowUpLead {
  id: string;
  companyName: string;
  city?: string;
  state?: string;
  nextContactAt: string;
}

export interface FollowUpsSummary {
  /** next_contact_at em dia anterior a hoje (SP), status enviado. */
  overdue: FollowUpLead[];
  /** next_contact_at hoje (SP), status enviado. */
  today: FollowUpLead[];
}

/** Follow-ups vencidos e de hoje, pelo dia em America/Sao_Paulo. */
export function summarizeFollowUps(leads: Lead[], nowIso: string): FollowUpsSummary {
  const today = saoPauloDay(nowIso);
  const overdue: FollowUpLead[] = [];
  const dueToday: FollowUpLead[] = [];
  if (!today) return { overdue, today: dueToday };
  for (const lead of leads) {
    if (lead.status !== "enviado" || !lead.nextContactAt) continue;
    const day = saoPauloDay(lead.nextContactAt);
    if (!day || day > today) continue;
    const item: FollowUpLead = {
      id: lead.id, companyName: lead.companyName,
      city: lead.city, state: lead.state, nextContactAt: lead.nextContactAt,
    };
    (day < today ? overdue : dueToday).push(item);
  }
  const byDate = (a: FollowUpLead, b: FollowUpLead) =>
    a.nextContactAt.localeCompare(b.nextContactAt);
  return { overdue: overdue.sort(byDate), today: dueToday.sort(byDate) };
}

// ------------------------------------------------- quem prospectou/chamou/vendeu
export interface LeadAttribution {
  prospectedBy?: string | null;
  contactedBy?: string | null;
  soldBy?: string | null;
}

export interface PersonCount {
  personId: string;
  /** Nome em public.people; null = id sem nome cadastrado (não inventa). */
  name: string | null;
  total: number;
}

export interface AttributionSummary {
  prospected: PersonCount[];
  contacted: PersonCount[];
  sold: PersonCount[];
  /** Leads sem atribuição registrada em cada etapa. */
  unattributed: { prospected: number; contacted: number; sold: number };
  hasData: boolean;
}

/**
 * Quem prospectou / chamou / vendeu, pelas colunas prospected_by,
 * contacted_by e sold_by ligadas a public.people. Sem registro, conta
 * como "sem atribuição" — nunca atribui a alguém por chute.
 */
export function summarizeAttribution(
  rows: LeadAttribution[],
  people: { id: string; fullName: string }[],
): AttributionSummary {
  const nameById = new Map(people.map((p) => [p.id, p.fullName]));
  const tally = (pick: (row: LeadAttribution) => string | null | undefined) => {
    const counts = new Map<string, number>();
    let unattributed = 0;
    for (const row of rows) {
      const id = pick(row);
      if (!id) unattributed += 1;
      else counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    const list: PersonCount[] = [...counts.entries()]
      .map(([personId, total]) => ({
        personId, name: nameById.get(personId) ?? null, total,
      }))
      .sort((a, b) => b.total - a.total);
    return { list, unattributed };
  };
  const prospected = tally((r) => r.prospectedBy);
  const contacted = tally((r) => r.contactedBy);
  const sold = tally((r) => r.soldBy);
  return {
    prospected: prospected.list,
    contacted: contacted.list,
    sold: sold.list,
    unattributed: {
      prospected: prospected.unattributed,
      contacted: contacted.unattributed,
      sold: sold.unattributed,
    },
    hasData: rows.length > 0,
  };
}

// ------------------------------------------------- séries no tempo (gráficos)
export interface DayBucket {
  /** Dia AAAA-MM-DD em America/Sao_Paulo. */
  day: string;
  /** Rótulo curto dd/MM. */
  label: string;
  leads: number;
  contacts: number;
  sales: number;
  salesAmount: number;
}

export interface TimedContract {
  created_at: string;
  status: string;
  total_amount: number | null;
}

/**
 * Últimos N dias (SP): leads que entraram (createdAt), contatos registrados
 * (lastContactAt) e contratos fechados/gerados. Registro sem data válida
 * simplesmente não entra na série — nenhum ponto é inventado.
 */
export function buildTimeSeries(
  leads: Lead[], contracts: TimedContract[], nowIso: string, days = 14,
): DayBucket[] {
  const today = saoPauloDay(nowIso);
  if (!today || days < 1) return [];
  const buckets: DayBucket[] = [];
  const byDay = new Map<string, DayBucket>();
  const base = new Date(`${today}T12:00:00Z`).getTime();
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = new Date(base - i * 86_400_000).toISOString().slice(0, 10);
    const bucket: DayBucket = {
      day, label: `${day.slice(8, 10)}/${day.slice(5, 7)}`,
      leads: 0, contacts: 0, sales: 0, salesAmount: 0,
    };
    buckets.push(bucket);
    byDay.set(day, bucket);
  }
  for (const lead of leads) {
    const created = lead.createdAt ? saoPauloDay(lead.createdAt) : null;
    if (created && byDay.has(created)) byDay.get(created)!.leads += 1;
    const contact = lead.lastContactAt ? saoPauloDay(lead.lastContactAt) : null;
    if (contact && byDay.has(contact)) byDay.get(contact)!.contacts += 1;
  }
  for (const contract of contracts) {
    if (contract.status === "cancelado") continue;
    const day = saoPauloDay(contract.created_at);
    if (day && byDay.has(day)) {
      const bucket = byDay.get(day)!;
      bucket.sales += 1;
      bucket.salesAmount += contract.total_amount ?? 0;
    }
  }
  return buckets;
}

// ------------------------------------------------------- financeiro do painel
export interface TimedPayment {
  amount: number;
  net_amount: number | null;
  status: string;
  due_date: string | null;
  paid_at: string | null;
  created_at: string;
}

export interface FinanceKpis {
  /** Recebido (parcelas pagas, líquido quando gravado). */
  received: number;
  paidCount: number;
  /** A receber (parcelas pendentes/atrasadas). */
  receivable: number;
  pendingCount: number;
  overdueCount: number;
  /** Vendas do mês corrente (SP): contratos não cancelados e valor total. */
  salesThisMonth: number;
  salesAmountThisMonth: number;
  /** Recebido no mês corrente (SP), para a meta mensal. */
  receivedThisMonth: number;
  hasData: boolean;
}

export function summarizeFinanceKpis(
  payments: TimedPayment[], contracts: TimedContract[], nowIso: string,
): FinanceKpis {
  const today = saoPauloDay(nowIso);
  const month = today?.slice(0, 7) ?? "";
  const kpis: FinanceKpis = {
    received: 0, paidCount: 0, receivable: 0, pendingCount: 0, overdueCount: 0,
    salesThisMonth: 0, salesAmountThisMonth: 0, receivedThisMonth: 0,
    hasData: payments.length > 0 || contracts.length > 0,
  };
  for (const payment of payments) {
    if (payment.status === "pago" || payment.status === "paid") {
      const value = payment.net_amount ?? payment.amount;
      kpis.received += value;
      kpis.paidCount += 1;
      const paidDay = payment.paid_at ? saoPauloDay(payment.paid_at) : null;
      if (paidDay && paidDay.startsWith(month)) kpis.receivedThisMonth += value;
    } else if (payment.status !== "cancelado" && payment.status !== "cancelled") {
      kpis.receivable += payment.amount;
      kpis.pendingCount += 1;
      if (today && payment.due_date && payment.due_date.slice(0, 10) < today) {
        kpis.overdueCount += 1;
      }
    }
  }
  for (const contract of contracts) {
    if (contract.status === "cancelado") continue;
    const day = saoPauloDay(contract.created_at);
    if (day && day.startsWith(month)) {
      kpis.salesThisMonth += 1;
      kpis.salesAmountThisMonth += contract.total_amount ?? 0;
    }
  }
  return kpis;
}

// ------------------------------------------------------------------- donut
/** Paleta do donut: azuis da marca + cinza-azulado + branco. Sem cor nova. */
export const DONUT_COLORS = [
  "#0057FF", "#5B93FF", "#9DC2FF", "#5B6B82", "#C7D3E6", "#FFFFFF",
] as const;

export interface DonutSegment {
  key: string;
  total: number;
  percent: number;
  color: string;
  /** Fração acumulada antes deste segmento (0–1), para desenhar o arco. */
  offset: number;
}

export function buildDonutSegments(
  entries: { source: string; total: number }[],
): DonutSegment[] {
  const total = entries.reduce((sum, e) => sum + e.total, 0);
  if (total <= 0) return [];
  let acc = 0;
  return entries.map((entry, index) => {
    const fraction = entry.total / total;
    const segment: DonutSegment = {
      key: entry.source,
      total: entry.total,
      percent: Math.round(fraction * 1000) / 10,
      color: DONUT_COLORS[index % DONUT_COLORS.length],
      offset: acc,
    };
    acc += fraction;
    return segment;
  });
}

// --------------------------------------------------------------------- meta
export interface GoalProgress {
  goal: number;
  achieved: number;
  percent: number;
}

/** Meta só existe quando definida em Configurações; sem meta, null. */
export function goalProgress(
  monthlyGoal: number | null | undefined, receivedThisMonth: number,
): GoalProgress | null {
  if (!monthlyGoal || monthlyGoal <= 0) return null;
  return {
    goal: monthlyGoal,
    achieved: receivedThisMonth,
    percent: Math.min(100, Math.round((receivedThisMonth / monthlyGoal) * 1000) / 10),
  };
}
