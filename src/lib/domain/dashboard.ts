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
