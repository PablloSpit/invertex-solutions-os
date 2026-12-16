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
