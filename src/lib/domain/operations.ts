/**
 * Fluxo operacional (Fase 2): regras puras e testáveis do caminho
 * lead -> cliente -> proposta -> contrato -> onboarding -> projeto/tarefas
 * -> entrega/aprovação -> faturamento -> atendimento -> renovação.
 *
 * Dinheiro sempre em centavos inteiros aqui; o banco guarda numeric(14,2).
 * Nenhuma classificação sem motivo: saúde do cliente devolve as razões.
 */

import { plural } from "./plural.ts";

export const onlyDigits = (value: string | null | undefined): string =>
  (value ?? "").replace(/\D/g, "");

export const normalizeEmail = (value: string | null | undefined): string =>
  (value ?? "").trim().toLowerCase();

export const normalizeName = (value: string | null | undefined): string =>
  (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export interface ClientIdentity {
  id: string;
  companyName: string;
  document?: string | null;
  email?: string | null;
  phone?: string | null;
  city?: string | null;
}

export interface DuplicateCandidate {
  clientId: string;
  companyName: string;
  reasons: string[];
  /** Forte = documento/e-mail/telefone iguais. Fraco = só nome+cidade. */
  strength: "forte" | "fraca";
}

/**
 * Critérios de duplicidade de cliente. Nunca mescla sozinho: devolve os
 * candidatos com o motivo para confirmação humana na tela/RPC.
 */
export function findClientDuplicates(
  candidate: Omit<ClientIdentity, "id">,
  existing: ClientIdentity[],
): DuplicateCandidate[] {
  const doc = onlyDigits(candidate.document);
  const email = normalizeEmail(candidate.email);
  const phone = onlyDigits(candidate.phone);
  const name = normalizeName(candidate.companyName);
  const city = normalizeName(candidate.city);
  const out: DuplicateCandidate[] = [];
  for (const client of existing) {
    const reasons: string[] = [];
    let strong = false;
    if (doc && doc === onlyDigits(client.document)) {
      reasons.push("mesmo CNPJ/CPF"); strong = true;
    }
    if (email && email === normalizeEmail(client.email)) {
      reasons.push("mesmo e-mail"); strong = true;
    }
    if (phone.length >= 10 && phone === onlyDigits(client.phone)) {
      reasons.push("mesmo telefone"); strong = true;
    }
    if (name && name === normalizeName(client.companyName)
      && city && city === normalizeName(client.city)) {
      reasons.push("mesmo nome na mesma cidade");
    }
    if (reasons.length > 0) {
      out.push({
        clientId: client.id, companyName: client.companyName, reasons,
        strength: strong ? "forte" : "fraca",
      });
    }
  }
  return out.sort((a, b) =>
    (a.strength === b.strength ? 0 : a.strength === "forte" ? -1 : 1));
}

/* ------------------------------------------------------------ propostas */

export const PROPOSAL_STATUSES = [
  "rascunho", "enviada", "aprovada", "recusada", "expirada", "cancelada",
] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

export const PROPOSAL_STATUS_LABELS: Record<string, string> = {
  rascunho: "Rascunho", enviada: "Enviada", aprovada: "Aprovada",
  recusada: "Recusada", expirada: "Expirada", cancelada: "Cancelada",
};

/** Transições permitidas; visualizada não existe sem rastreamento real. */
export const PROPOSAL_TRANSITIONS: Record<ProposalStatus, ProposalStatus[]> = {
  rascunho: ["enviada", "aprovada", "cancelada"],
  enviada: ["aprovada", "recusada", "expirada", "cancelada"],
  aprovada: ["cancelada"],
  recusada: ["rascunho"],
  expirada: ["rascunho", "cancelada"],
  cancelada: ["rascunho"],
};

export function canTransitionProposal(
  from: string, to: string,
): boolean {
  return (PROPOSAL_TRANSITIONS[from as ProposalStatus] ?? [])
    .includes(to as ProposalStatus);
}

export interface ProposalItemInput {
  name: string;
  description?: string | null;
  quantity: number;
  unitAmountCents: number;
  discountCents?: number;
}

export interface ProposalTotals {
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
}

export function proposalTotals(
  items: ProposalItemInput[], extraDiscountCents = 0,
): ProposalTotals {
  let subtotal = 0;
  let discount = Math.max(0, Math.trunc(extraDiscountCents));
  for (const item of items) {
    const qty = Math.max(0, Math.trunc(item.quantity));
    subtotal += qty * Math.max(0, Math.trunc(item.unitAmountCents));
    discount += Math.max(0, Math.trunc(item.discountCents ?? 0));
  }
  discount = Math.min(discount, subtotal);
  return {
    subtotalCents: subtotal, discountCents: discount,
    totalCents: subtotal - discount,
  };
}

export function validateProposal(input: {
  clientId?: string | null; leadId?: string | null;
  validUntil?: string | null; items: ProposalItemInput[];
  discountCents?: number; discountAuthorizedBy?: string | null;
}): string | null {
  if (!input.clientId && !input.leadId) {
    return "Selecione o cliente ou o lead da proposta.";
  }
  if (input.items.length === 0) return "Adicione pelo menos um item.";
  for (const item of input.items) {
    if (!item.name.trim()) return "Item sem nome.";
    if (!Number.isInteger(item.quantity) || item.quantity < 1) {
      return `Quantidade inválida em "${item.name}".`;
    }
    if (!(item.unitAmountCents >= 0)) return `Preço inválido em "${item.name}".`;
    if ((item.discountCents ?? 0) > item.quantity * item.unitAmountCents) {
      return `Desconto maior que o item "${item.name}".`;
    }
  }
  const totals = proposalTotals(input.items, input.discountCents ?? 0);
  if (totals.totalCents <= 0) return "O total da proposta precisa ser maior que zero.";
  if (totals.discountCents > 0 && !input.discountAuthorizedBy) {
    return "Desconto precisa de quem autorizou.";
  }
  if (input.validUntil && !/^\d{4}-\d{2}-\d{2}$/.test(input.validUntil)) {
    return "Validade inválida.";
  }
  return null;
}

/** Expirada de verdade: enviada/rascunho com validade vencida (dia SP). */
export function proposalEffectiveStatus(
  status: string, validUntil: string | null, todayIso: string,
): string {
  if ((status === "enviada" || status === "rascunho")
    && validUntil && validUntil.slice(0, 10) < todayIso.slice(0, 10)) {
    return "expirada";
  }
  return status;
}

export const centsToAmount = (cents: number): number =>
  Math.trunc(cents) / 100;
export const amountToCents = (amount: number): number =>
  Math.round((Number(amount) || 0) * 100);

/* ------------------------------------------------------- saúde do cliente */

export interface ClientHealthInput {
  overduePayments: number;
  openCriticalTickets: number;
  openTickets: number;
  lastContactAt: string | null;
  nextRenewalAt: string | null;
  pendingOnboardingItems: number;
  overdueTasks: number;
  todayIso: string;
}

export interface ClientHealth {
  level: "boa" | "atencao" | "risco";
  label: string;
  reasons: string[];
}

const daysBetween = (fromIso: string, toIso: string): number =>
  Math.floor((Date.parse(toIso) - Date.parse(fromIso)) / 86_400_000);

/** Saúde por critérios objetivos, sempre com o motivo exibido. */
export function clientHealth(input: ClientHealthInput): ClientHealth {
  const reasons: string[] = [];
  let risk = false;
  if (input.overduePayments > 0) {
    reasons.push(plural(input.overduePayments, "pagamento vencido", "pagamentos vencidos"));
    risk = true;
  }
  if (input.openCriticalTickets > 0) {
    reasons.push(plural(input.openCriticalTickets, "chamado crítico aberto", "chamados críticos abertos"));
    risk = true;
  }
  if (input.overdueTasks > 0) {
    reasons.push(plural(input.overdueTasks, "tarefa atrasada", "tarefas atrasadas"));
  }
  if (input.pendingOnboardingItems > 0) {
    reasons.push(plural(input.pendingOnboardingItems, "pendência de onboarding", "pendências de onboarding"));
  }
  if (input.openTickets > input.openCriticalTickets) {
    reasons.push(plural(input.openTickets, "chamado aberto", "chamados abertos"));
  }
  if (!input.lastContactAt) {
    reasons.push("sem contato registrado");
  } else if (daysBetween(input.lastContactAt, input.todayIso) > 30) {
    reasons.push(`sem contato há ${daysBetween(input.lastContactAt, input.todayIso)} dias`);
  }
  if (input.nextRenewalAt) {
    const days = daysBetween(input.todayIso, input.nextRenewalAt);
    if (days < 0) { reasons.push("renovação vencida"); risk = true; }
    else if (days <= 30) reasons.push(`renovação em ${plural(days, "dia", "dias")}`);
  }
  if (reasons.length === 0) {
    return { level: "boa", label: "Boa", reasons: ["sem pendências registradas"] };
  }
  return risk
    ? { level: "risco", label: "Em risco", reasons }
    : { level: "atencao", label: "Atenção", reasons };
}

/* ------------------------------------------------------------ faturamento */

/**
 * Divide o total cobrado em parcelas de centavos exatos: a soma das
 * parcelas é sempre o total (última absorve o resto). Juros/taxa do
 * cliente entram no total cobrado; a taxa é a diferença para o líquido.
 */
export function splitInstallmentsCents(
  totalCents: number, installments: number,
): number[] {
  const n = Math.min(12, Math.max(1, Math.trunc(installments)));
  const total = Math.max(0, Math.trunc(totalCents));
  const base = Math.floor(total / n);
  const parts = Array.from({ length: n }, () => base);
  parts[n - 1] += total - base * n;
  return parts;
}

export interface BillingPayment {
  amount: number;
  status: string;
  dueDate: string | null;
  paidAt: string | null;
}

export interface BillingSummary {
  /** Total contratado/faturado (contratos gerados/fechados). */
  billedCents: number;
  receivedCents: number;
  /** Previsto ainda não vencido. */
  forecastCents: number;
  overdueCents: number;
  openCents: number;
}

export function summarizeBilling(input: {
  contracts: { totalAmount: number | null; status: string }[];
  payments: BillingPayment[];
  todayIso: string;
}): BillingSummary {
  const billed = input.contracts
    .filter((c) => c.status === "gerado" || c.status === "fechado")
    .reduce((sum, c) => sum + amountToCents(c.totalAmount ?? 0), 0);
  let received = 0; let forecast = 0; let overdue = 0;
  for (const payment of input.payments) {
    const cents = amountToCents(payment.amount);
    if (payment.status === "pago") received += cents;
    else if (payment.status === "atrasado"
      || (payment.status === "previsto" && payment.dueDate
        && payment.dueDate.slice(0, 10) < input.todayIso.slice(0, 10))) {
      overdue += cents;
    } else if (payment.status === "previsto") forecast += cents;
  }
  return {
    billedCents: billed, receivedCents: received,
    forecastCents: forecast, overdueCents: overdue,
    openCents: forecast + overdue,
  };
}

/* ------------------------------------------------- tarefas / SLA / agenda */

export const TASK_STATUSES = [
  "pendente", "em_andamento", "aguardando", "concluida", "cancelada",
] as const;
export const TASK_STATUS_LABELS: Record<string, string> = {
  pendente: "Pendente", em_andamento: "Em andamento",
  aguardando: "Aguardando", concluida: "Concluída", cancelada: "Cancelada",
};
export const PRIORITIES = ["baixa", "normal", "alta", "critica"] as const;
export const PRIORITY_LABELS: Record<string, string> = {
  baixa: "Baixa", normal: "Normal", alta: "Alta", critica: "Crítica",
};

export function isTaskOverdue(
  status: string, dueAt: string | null, nowIso: string,
): boolean {
  return status !== "concluida" && status !== "cancelada"
    && Boolean(dueAt) && Date.parse(dueAt as string) < Date.parse(nowIso);
}

/** SLA padrão em horas por prioridade (configurável na tabela do banco). */
export const DEFAULT_SLA_HOURS: Record<string, number> = {
  critica: 4, alta: 24, normal: 72, baixa: 168,
};

export function slaDueAt(createdAtIso: string, priority: string,
  slaHours: Record<string, number> = DEFAULT_SLA_HOURS): string {
  const hours = slaHours[priority] ?? DEFAULT_SLA_HOURS.normal;
  return new Date(Date.parse(createdAtIso) + hours * 3_600_000).toISOString();
}

export function isSlaBreached(input: {
  status: string; slaDueAt: string | null; resolvedAt: string | null;
  nowIso: string;
}): boolean {
  if (!input.slaDueAt) return false;
  const limit = Date.parse(input.slaDueAt);
  if (input.resolvedAt) return Date.parse(input.resolvedAt) > limit;
  if (["resolvido", "fechado", "cancelado"].includes(input.status)) return false;
  return Date.parse(input.nowIso) > limit;
}

/** Agrupa tarefas por dia (America/Sao_Paulo) para agenda dia/semana/mês. */
export function saoPauloDayKey(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

export function groupTasksByDay<T extends { dueAt: string | null }>(
  tasks: T[],
): { day: string; tasks: T[] }[] {
  const map = new Map<string, T[]>();
  for (const task of tasks) {
    const day = task.dueAt ? saoPauloDayKey(task.dueAt) : "sem-prazo";
    map.set(day, [...(map.get(day) ?? []), task]);
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a === "sem-prazo" ? 1 : b === "sem-prazo" ? -1 : a.localeCompare(b)))
    .map(([day, grouped]) => ({ day, tasks: grouped }));
}


export interface AgendaTaskLike {
  status: string;
  dueAt: string | null;
  priority?: string | null;
  completedAt?: string | null;
}

export interface AgendaBuckets<T extends AgendaTaskLike> {
  todayKey: string;
  overdue: T[];
  today: T[];
  nextSevenDays: T[];
  later: T[];
  noDue: T[];
  completedToday: T[];
  closed: T[];
  days: { day: string; tasks: T[] }[];
}

const AGENDA_PRIORITY_ORDER: Record<string, number> = {
  critica: 0, alta: 1, normal: 2, baixa: 3,
};

/** Soma dias a uma chave YYYY-MM-DD sem depender do fuso do aparelho. */
export function addAgendaDays(dayKey: string, amount: number): string {
  const [year, month, day] = dayKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + amount, 12));
  return date.toISOString().slice(0, 10);
}

function sortAgendaTasks<T extends AgendaTaskLike>(tasks: T[]): T[] {
  return [...tasks].sort((a, b) => {
    const dueA = a.dueAt ? Date.parse(a.dueAt) : Number.POSITIVE_INFINITY;
    const dueB = b.dueAt ? Date.parse(b.dueAt) : Number.POSITIVE_INFINITY;
    if (dueA !== dueB) return dueA - dueB;
    return (AGENDA_PRIORITY_ORDER[a.priority ?? "normal"] ?? 2)
      - (AGENDA_PRIORITY_ORDER[b.priority ?? "normal"] ?? 2);
  });
}

/**
 * Organização da Agenda e Tarefas no dia de America/Sao_Paulo.
 * Vencida é tarefa aberta de dia anterior; tarefa de hoje com horário
 * já passado continua em Hoje (a tela sinaliza o atraso), para o dia
 * não sumir da agenda. Concluída hoje entra no progresso do dia.
 */
export function agendaBuckets<T extends AgendaTaskLike>(
  tasks: T[], nowIso: string, dayCount = 7,
): AgendaBuckets<T> {
  const todayKey = saoPauloDayKey(nowIso);
  const nextLimit = addAgendaDays(todayKey, 7);
  const overdue: T[] = [];
  const today: T[] = [];
  const nextSevenDays: T[] = [];
  const later: T[] = [];
  const noDue: T[] = [];
  const completedToday: T[] = [];
  const closed: T[] = [];

  for (const task of tasks) {
    if (task.status === "concluida" || task.status === "cancelada") {
      closed.push(task);
      if (task.status === "concluida" && task.completedAt
        && saoPauloDayKey(task.completedAt) === todayKey) {
        completedToday.push(task);
      }
      continue;
    }
    if (!task.dueAt) { noDue.push(task); continue; }
    const day = saoPauloDayKey(task.dueAt);
    if (day < todayKey) overdue.push(task);
    else if (day === todayKey) today.push(task);
    else if (day <= nextLimit) nextSevenDays.push(task);
    else later.push(task);
  }

  const openByDay = groupTasksByDay(tasks.filter((task) =>
    task.status !== "concluida" && task.status !== "cancelada" && task.dueAt));
  const byDay = new Map(openByDay.map((group) => [group.day, group.tasks]));
  const safeDayCount = Math.min(31, Math.max(1, Math.trunc(dayCount) || 7));
  const days = Array.from({ length: safeDayCount }, (_, index) => {
    const day = addAgendaDays(todayKey, index);
    return { day, tasks: sortAgendaTasks(byDay.get(day) ?? []) };
  });

  return {
    todayKey,
    overdue: sortAgendaTasks(overdue),
    today: sortAgendaTasks(today),
    nextSevenDays: sortAgendaTasks(nextSevenDays),
    later: sortAgendaTasks(later),
    noDue: sortAgendaTasks(noDue),
    completedToday: sortAgendaTasks(completedToday),
    closed: sortAgendaTasks(closed),
    days,
  };
}

/* ------------------------------------------------------------- onboarding */

export const ONBOARDING_SERVICE_TYPES = [
  "site", "otimizacao_google", "nfc", "mini_app", "fideliza", "geral",
] as const;
export const ONBOARDING_SERVICE_LABELS: Record<string, string> = {
  site: "Site", otimizacao_google: "Otimização Google", nfc: "Placa NFC",
  mini_app: "Mini app", fideliza: "Comércio Fideliza", geral: "Geral",
};

export function onboardingProgress(
  items: { status: string; required: boolean }[],
): { done: number; total: number; percent: number; canComplete: boolean } {
  const total = items.length;
  const done = items.filter((i) =>
    i.status === "concluido" || i.status === "nao_aplicavel").length;
  const requiredPending = items.some((i) => i.required
    && i.status !== "concluido" && i.status !== "nao_aplicavel");
  return {
    done, total,
    percent: total === 0 ? 100 : Math.round((done / total) * 100),
    canComplete: total > 0 && !requiredPending,
  };
}

/* ------------------------------------------------- entregas / oportunidades */

export const DELIVERABLE_STATUSES = [
  "rascunho", "em_revisao", "aprovado", "alteracao_solicitada", "rejeitado",
] as const;
export const DELIVERABLE_STATUS_LABELS: Record<string, string> = {
  rascunho: "Rascunho", em_revisao: "Em revisão", aprovado: "Aprovado",
  alteracao_solicitada: "Alteração solicitada", rejeitado: "Rejeitado",
};

export const TICKET_STATUSES = [
  "aberto", "em_atendimento", "aguardando_cliente", "resolvido",
  "fechado", "cancelado",
] as const;
export const TICKET_STATUS_LABELS: Record<string, string> = {
  aberto: "Aberto", em_atendimento: "Em atendimento",
  aguardando_cliente: "Aguardando cliente", resolvido: "Resolvido",
  fechado: "Fechado", cancelado: "Cancelado",
};
export const TICKET_CATEGORIES = [
  "suporte", "alteracao", "duvida", "financeiro", "comercial", "outro",
] as const;
export const TICKET_CATEGORY_LABELS: Record<string, string> = {
  suporte: "Suporte", alteracao: "Alteração", duvida: "Dúvida",
  financeiro: "Financeiro", comercial: "Comercial", outro: "Outro",
};

export const OPPORTUNITY_KINDS = [
  "renovacao", "novo_servico", "expansao", "indicacao",
] as const;
export const OPPORTUNITY_KIND_LABELS: Record<string, string> = {
  renovacao: "Renovação", novo_servico: "Novo serviço",
  expansao: "Expansão", indicacao: "Indicação",
};
export const OPPORTUNITY_STATUSES = [
  "aberta", "em_contato", "ganha", "perdida", "descartada",
] as const;
export const OPPORTUNITY_STATUS_LABELS: Record<string, string> = {
  aberta: "Aberta", em_contato: "Em contato", ganha: "Ganha",
  perdida: "Perdida", descartada: "Descartada",
};

/** Alerta de renovação: vencimento dentro da janela configurada. */
export function renewalAlert(
  endsOn: string | null, alertDays: number, todayIso: string,
): { daysLeft: number; level: "vencido" | "proximo" | "ok" } | null {
  if (!endsOn) return null;
  const daysLeft = daysBetween(todayIso, endsOn);
  if (daysLeft < 0) return { daysLeft, level: "vencido" };
  if (daysLeft <= Math.max(0, alertDays)) return { daysLeft, level: "proximo" };
  return { daysLeft, level: "ok" };
}

/* --------------------------------------------------------- linha do tempo */

export interface TimelineEvent {
  id: string;
  at: string;
  kind: string;
  title: string;
  detail?: string | null;
}

/** Mescla eventos de várias fontes sem duplicar pelo id. */
export function mergeTimeline(events: TimelineEvent[]): TimelineEvent[] {
  const seen = new Set<string>();
  return events
    .filter((event) => {
      if (!event.at || seen.has(event.id)) return false;
      seen.add(event.id);
      return true;
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
