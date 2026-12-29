import { displayLabel } from "./display-text.ts";
import type { PermissionModule } from "./permissions.ts";
import { plural } from "./plural.ts";

/**
 * Relatórios (Fase 3) — domínio puro, sem acesso a banco.
 *
 * Regras que valem para toda seção:
 * - número só nasce de linha real consultada no servidor; sem dado, a
 *   seção mostra zero real com nota, nunca valor inventado;
 * - dinheiro soma em centavos inteiros (sem float) e só vira BRL na
 *   exibição;
 * - venda = contrato gerado/fechado no período (mesma definição do
 *   Dashboard); rascunho/cancelado não é venda;
 * - saldo do período = recebido líquido − despesas registradas. Não é
 *   lucro nem percentual: percentuais seguem [DEFINIR] pelos sócios;
 * - métrica de marketing é manual (manual_metrics) e vai rotulada como
 *   manual; estimativa (ex.: valor estimado de oportunidade) nunca se
 *   mistura com valor realizado.
 */

export type ReportSectionKey =
  | "vendas" | "funil" | "propostas" | "contratos" | "projetos"
  | "tarefas" | "atendimento" | "marketing" | "financeiro" | "produtos";

export interface ReportSectionDef {
  key: ReportSectionKey;
  title: string;
  /** Tabela(s) de origem, exibida na tela e na exportação. */
  source: string;
  /** Módulo fonte: a seção só entra com view deste módulo. */
  module: PermissionModule;
}

export const REPORT_SECTIONS: ReportSectionDef[] = [
  { key: "vendas", title: "Vendas", source: "Contratos", module: "contratos" },
  { key: "funil", title: "Funil de leads", source: "Leads", module: "leads" },
  { key: "propostas", title: "Propostas", source: "Propostas", module: "propostas" },
  { key: "contratos", title: "Contratos", source: "Contratos", module: "contratos" },
  { key: "projetos", title: "Projetos", source: "Projetos", module: "projetos" },
  { key: "tarefas", title: "Tarefas", source: "Tarefas", module: "tarefas" },
  { key: "atendimento", title: "Atendimento", source: "Atendimento", module: "atendimento" },
  { key: "marketing", title: "Marketing (manual)", source: "Campanhas", module: "marketing" },
  { key: "financeiro", title: "Financeiro", source: "Pagamentos e custos", module: "financeiro" },
  { key: "produtos", title: "Produtos e estoque", source: "Estoque", module: "estoque" },
];

export interface ReportFilters {
  /** Dias inclusivos AAAA-MM-DD (America/Sao_Paulo). */
  from: string;
  to: string;
  clientId: string | null;
  /** people.id do responsável, quando a tabela suporta. */
  responsibleId: string | null;
  status: string | null;
}

export interface ReportKpi {
  label: string;
  value: string;
  hint?: string;
}

export interface ReportRow {
  label: string;
  value: string;
  detail?: string;
}

export interface ReportChartPoint {
  label: string;
  value: number;
  displayValue: string;
}

export interface ReportSection {
  key: ReportSectionKey;
  title: string;
  source: string;
  updatedAt: string;
  kpis: ReportKpi[];
  rows: ReportRow[];
  chart: ReportChartPoint[];
  note: string;
}

export interface ReportPayload {
  generatedAt: string;
  period: { from: string; to: string };
  filters: ReportFilters;
  sections: ReportSection[];
  options: {
    clients: { id: string; name: string }[];
    people: { id: string; name: string }[];
  };
}

/* ------------------------------------------------------------ dinheiro */

/**
 * Converte valor monetário (numeric do Postgres chega como string ou
 * number) para centavos inteiros, parseando o decimal em texto — sem
 * multiplicar float. Ex.: "0.10" + "0.20" somam 30 centavos exatos.
 */
export function moneyToCents(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0;
  const text = String(value).trim().replace(/\s/g, "");
  const match = /^(-?)(\d+)(?:[.,](\d+))?$/.exec(text);
  if (!match) {
    const numeric = Number(text);
    return Number.isFinite(numeric) ? Math.round(numeric * 100) : 0;
  }
  const [, sign, intPart, fracRaw = ""] = match;
  const frac = (fracRaw + "000").slice(0, 3);
  let cents = Number(intPart) * 100 + Number(frac.slice(0, 2));
  if (Number(frac[2]) >= 5) cents += 1;
  return sign === "-" ? -cents : cents;
}

export function sumCents(values: (number | string | null | undefined)[]): number {
  return values.reduce<number>((total, value) => total + moneyToCents(value), 0);
}

const brlFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency", currency: "BRL",
});

/** Centavos inteiros -> "R$ 1.234,56" (float só na formatação final). */
export function formatBRLCents(cents: number): string {
  return brlFormatter.format(cents / 100);
}

export function formatBRL(value: number | string | null | undefined): string {
  return formatBRLCents(moneyToCents(value));
}

/** Recebido líquido de um pagamento: net_amount, senão amount − fee. */
export function paymentNetCents(payment: {
  amount?: number | string | null;
  fee_amount?: number | string | null;
  net_amount?: number | string | null;
}): number {
  if (payment.net_amount !== null && payment.net_amount !== undefined) {
    return moneyToCents(payment.net_amount);
  }
  return moneyToCents(payment.amount) - moneyToCents(payment.fee_amount);
}

/* --------------------------------------------------------------- datas */

export const REPORT_TIME_ZONE = "America/Sao_Paulo";

const dayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: REPORT_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
});

/** Dia AAAA-MM-DD em America/Sao_Paulo para um instante ISO. */
export function saoPauloDay(iso: string | Date): string {
  return dayFormatter.format(typeof iso === "string" ? new Date(iso) : iso);
}

export function isValidDay(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** "2026-12-24" ou ISO -> "24/12/2026" (dia de SP para instante). */
export function formatDateBR(value: string | null | undefined): string {
  if (!value) return "—";
  const day = isValidDay(value) ? value : saoPauloDay(value);
  return `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
}

export function formatDateTimeBR(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: REPORT_TIME_ZONE,
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  }).format(new Date(iso));
}

/**
 * Normaliza filtros da query: período padrão de 30 dias terminando hoje
 * (SP), datas inválidas viram erro honesto em vez de recorte silencioso.
 */
export function parseReportFilters(
  params: URLSearchParams,
  now: Date = new Date(),
): { filters: ReportFilters; error?: string } {
  const today = saoPauloDay(now);
  const fromRaw = params.get("from");
  const toRaw = params.get("to");
  if ((fromRaw && !isValidDay(fromRaw)) || (toRaw && !isValidDay(toRaw))) {
    return {
      filters: { from: addDays(today, -29), to: today, clientId: null, responsibleId: null, status: null },
      error: "Período inválido: use datas no formato AAAA-MM-DD.",
    };
  }
  const to = toRaw ?? today;
  const from = fromRaw ?? addDays(to, -29);
  if (from > to) {
    return {
      filters: { from, to, clientId: null, responsibleId: null, status: null },
      error: "Período inválido: a data inicial é maior que a final.",
    };
  }
  const clean = (value: string | null) => {
    const trimmed = value?.trim().slice(0, 80);
    return trimmed ? trimmed : null;
  };
  return {
    filters: {
      from, to,
      clientId: clean(params.get("clientId")),
      responsibleId: clean(params.get("responsibleId")),
      status: clean(params.get("status")),
    },
  };
}

/** Limites do período para colunas timestamptz (SP = UTC−3, sem horário de verão). */
export function periodBounds(filters: Pick<ReportFilters, "from" | "to">) {
  return {
    startIso: `${filters.from}T00:00:00-03:00`,
    endExclusiveIso: `${addDays(filters.to, 1)}T00:00:00-03:00`,
  };
}

/* ---------------------------------------------------------- agregações */

export interface GroupTotal {
  label: string;
  count: number;
  cents: number;
}

/** Agrupa linhas por rótulo somando contagem e centavos. Ordena desc. */
export function sumBy<T>(
  rows: T[],
  labelOf: (row: T) => string,
  centsOf: (row: T) => number = () => 0,
): GroupTotal[] {
  const groups = new Map<string, GroupTotal>();
  for (const row of rows) {
    const label = labelOf(row) || "Sem informação";
    const group = groups.get(label) ?? { label, count: 0, cents: 0 };
    group.count += 1;
    group.cents += centsOf(row);
    groups.set(label, group);
  }
  return [...groups.values()].sort(
    (a, b) => b.count - a.count || b.cents - a.cents || a.label.localeCompare(b.label, "pt-BR"),
  );
}

export function countBy<T>(rows: T[], labelOf: (row: T) => string): GroupTotal[] {
  return sumBy(rows, labelOf);
}

export const STATUS_LABELS: Record<string, string> = {
  aguardando_aprovacao: "Aguardando aprovação", frio: "Frio", morno: "Morno",
  quente: "Quente", enviado: "Mensagem enviada", respondeu: "Respondeu",
  interessado: "Interessado", em_negociacao: "Em negociação",
  fechado: "Fechado", sem_interesse: "Sem interesse", bloqueado: "Bloqueado",
  nunca_abordar: "Nunca abordar", arquivado: "Arquivado",
  rascunho: "Rascunho", gerado: "Gerado", cancelado: "Cancelado",
  enviada: "Enviada", aprovada: "Aprovada", recusada: "Recusada",
  expirada: "Expirada", cancelada: "Cancelada",
  aguardando_criacao: "Aguardando criação", em_producao: "Em produção",
  em_revisao: "Em revisão", entregue: "Entregue", pausado: "Pausado",
  pendente: "Pendente", em_andamento: "Em andamento", aguardando: "Aguardando",
  concluida: "Concluída",
  aberto: "Aberto", em_atendimento: "Em atendimento",
  aguardando_cliente: "Aguardando cliente", resolvido: "Resolvido",
  planejada: "Planejada", ativa: "Ativa", pausada: "Pausada", encerrada: "Encerrada",
  previsto: "Previsto", pago: "Pago", atrasado: "Atrasado", estornado: "Estornado",
  em_estoque: "Em estoque", reservado: "Reservado", vendido: "Vendido",
  instalado: "Instalado", devolvido: "Devolvido", perdido: "Perdido",
  ajustado: "Ajustado",
  baixa: "Baixa", normal: "Normal", alta: "Alta", critica: "Crítica",
  active: "Ativo", inactive: "Inativo",
};

export const statusLabel = (status: string | null | undefined): string =>
  status ? (STATUS_LABELS[status] ?? status) : "Sem status";

const chartFromGroups = (groups: GroupTotal[], money = false): ReportChartPoint[] =>
  groups.map((group) => ({
    label: group.label,
    value: money ? group.cents / 100 : group.count,
    displayValue: money ? formatBRLCents(group.cents) : String(group.count),
  }));

const rowsFromGroups = (groups: GroupTotal[], money = false): ReportRow[] =>
  groups.map((group) => ({
    label: group.label,
    value: money ? formatBRLCents(group.cents) : String(group.count),
    detail: money ? plural(group.count, "registro", "registros") : undefined,
  }));

function section(
  def: ReportSectionDef, updatedAt: string,
  kpis: ReportKpi[], groups: GroupTotal[], note: string, money = false,
): ReportSection {
  return {
    key: def.key, title: def.title, source: def.source, updatedAt,
    kpis, rows: rowsFromGroups(groups, money),
    chart: chartFromGroups(groups, money), note,
  };
}

const defOf = (key: ReportSectionKey): ReportSectionDef =>
  REPORT_SECTIONS.find((def) => def.key === key)!;

const emptyNote = (what: string) =>
  `Nenhum registro de ${what} no recorte — zero real, nada estimado.`;

/* --------------------------------------------------- seções (puras) */

export interface ContractRow {
  status: string;
  total_amount?: number | string | null;
  created_at: string;
  ends_on?: string | null;
}

/** Vendas: contratos gerado/fechado criados no período (regra do Dashboard). */
export function buildSalesSection(rows: ContractRow[], updatedAt: string): ReportSection {
  const sales = rows.filter((row) => row.status === "gerado" || row.status === "fechado");
  const totalCents = sumCents(sales.map((row) => row.total_amount));
  const byDay = sumBy(sales, (row) => formatDateBR(row.created_at),
    (row) => moneyToCents(row.total_amount))
    .sort((a, b) => a.label.split("/").reverse().join().localeCompare(
      b.label.split("/").reverse().join()));
  return section(defOf("vendas"), updatedAt, [
    { label: "Vendas no período", value: String(sales.length), hint: "Contratos gerado/fechado" },
    { label: "Valor vendido", value: formatBRLCents(totalCents) },
    {
      label: "Ticket médio observado",
      value: sales.length ? formatBRLCents(Math.round(totalCents / sales.length)) : "—",
      hint: sales.length ? `Valor vendido ÷ ${sales.length} venda(s)` : "Sem venda no período",
    },
  ], byDay, sales.length
    ? "Venda é contrato gerado ou fechado criado no período; rascunho e cancelado ficam fora."
    : emptyNote("venda (contrato gerado/fechado)"), true);
}

export interface LeadRow {
  status: string;
  source?: string | null;
  city?: string | null;
  niche?: string | null;
}

/** Funil: leads criados no período por status + conversão observada. */
export function buildFunnelSection(rows: LeadRow[], updatedAt: string): ReportSection {
  const closed = rows.filter((row) => row.status === "fechado").length;
  const byStatus = countBy(rows, (row) => statusLabel(row.status));
  const conversion = rows.length
    ? `${((closed / rows.length) * 100).toFixed(1).replace(".", ",")}%`
    : "—";
  const result = section(defOf("funil"), updatedAt, [
    { label: "Leads no período", value: String(rows.length) },
    { label: "Fechados", value: String(closed) },
    {
      label: "Conversão observada", value: conversion,
      hint: `Fechados ÷ ${rows.length} lead(s) do período (denominador)`,
    },
  ], byStatus, rows.length
    ? "Conversão observada sobre os leads criados no período; não é meta nem projeção."
    : emptyNote("lead"));
  const bySource = countBy(rows, (row) => row.source ?? "Sem fonte");
  if (bySource.length) {
    result.rows.push(...bySource.map((group) => ({
      label: `Origem: ${displayLabel(group.label)}`, value: String(group.count),
    })));
  }
  return result;
}

export interface ProposalRow {
  status: string;
  total_amount?: number | string | null;
}

export function buildProposalsSection(rows: ProposalRow[], updatedAt: string): ReportSection {
  const totalCents = sumCents(rows.map((row) => row.total_amount));
  const approved = rows.filter((row) => row.status === "aprovada");
  const byStatus = sumBy(rows, (row) => statusLabel(row.status),
    (row) => moneyToCents(row.total_amount));
  return section(defOf("propostas"), updatedAt, [
    { label: "Propostas no período", value: String(rows.length) },
    { label: "Valor total proposto", value: formatBRLCents(totalCents) },
    {
      label: "Aprovadas", value: String(approved.length),
      hint: formatBRLCents(sumCents(approved.map((row) => row.total_amount))),
    },
  ], byStatus, rows.length
    ? "Valor proposto é o total registrado da proposta; só vira venda ao gerar contrato."
    : emptyNote("proposta"), true);
}

export function buildContractsSection(
  rows: ContractRow[], updatedAt: string, today: string,
): ReportSection {
  const totalCents = sumCents(rows.map((row) => row.total_amount));
  const expiringLimit = addDays(today, 30);
  const expiring = rows.filter((row) =>
    row.ends_on && row.ends_on >= today && row.ends_on <= expiringLimit
    && row.status !== "cancelado").length;
  const byStatus = sumBy(rows, (row) => statusLabel(row.status),
    (row) => moneyToCents(row.total_amount));
  return section(defOf("contratos"), updatedAt, [
    { label: "Contratos no período", value: String(rows.length) },
    { label: "Valor total", value: formatBRLCents(totalCents) },
    { label: "Vencendo em 30 dias", value: String(expiring), hint: "Pela data de término do contrato" },
  ], byStatus, rows.length
    ? "Contrato sem data de término registrada não entra no vencimento."
    : emptyNote("contrato"), true);
}

export interface ProjectRow {
  status: string;
  product?: string | null;
  due_on?: string | null;
}

export function buildProjectsSection(
  rows: ProjectRow[], updatedAt: string, today: string,
): ReportSection {
  const late = rows.filter((row) =>
    row.due_on && row.due_on < today
    && !["entregue", "arquivado"].includes(row.status)).length;
  const byStatus = countBy(rows, (row) => statusLabel(row.status));
  const result = section(defOf("projetos"), updatedAt, [
    { label: "Projetos no período", value: String(rows.length) },
    { label: "Entregues", value: String(rows.filter((r) => r.status === "entregue").length) },
    { label: "Atrasados hoje", value: String(late), hint: "Prazo vencido e não entregue" },
  ], byStatus, rows.length
    ? "Atraso usa o prazo registrado; projeto sem prazo não conta como atrasado."
    : emptyNote("projeto"));
  const byProduct = countBy(rows, (row) => row.product ?? "Sem produto");
  if (byProduct.length) {
    result.rows.push(...byProduct.map((group) => ({
      label: `Produto: ${group.label}`, value: String(group.count),
    })));
  }
  return result;
}

export interface TaskRow {
  status: string;
  priority?: string | null;
  due_at?: string | null;
  completed_at?: string | null;
}

export function buildTasksSection(
  rows: TaskRow[], updatedAt: string, nowIso: string,
): ReportSection {
  const done = rows.filter((row) => row.status === "concluida").length;
  const late = rows.filter((row) =>
    row.due_at && row.due_at < nowIso
    && !["concluida", "cancelada"].includes(row.status)).length;
  const byStatus = countBy(rows, (row) => statusLabel(row.status));
  const result = section(defOf("tarefas"), updatedAt, [
    { label: "Tarefas no período", value: String(rows.length) },
    { label: "Concluídas", value: String(done) },
    { label: "Atrasadas agora", value: String(late) },
  ], byStatus, rows.length
    ? "Tarefa excluída fica fora; atraso usa o prazo registrado."
    : emptyNote("tarefa"));
  const byPriority = countBy(rows, (row) => `Prioridade ${statusLabel(row.priority)}`);
  result.rows.push(...byPriority.map((group) => ({
    label: group.label, value: String(group.count),
  })));
  return result;
}

export interface TicketRow {
  status: string;
  priority?: string | null;
  category?: string | null;
  sla_due_at?: string | null;
  resolved_at?: string | null;
}

export function buildSupportSection(
  rows: TicketRow[], updatedAt: string, nowIso: string,
): ReportSection {
  const open = rows.filter((row) =>
    ["aberto", "em_atendimento", "aguardando_cliente"].includes(row.status));
  const critical = open.filter((row) => row.priority === "critica").length;
  const slaLate = open.filter((row) => row.sla_due_at && row.sla_due_at < nowIso).length;
  const byStatus = countBy(rows, (row) => statusLabel(row.status));
  const result = section(defOf("atendimento"), updatedAt, [
    { label: "Chamados no período", value: String(rows.length) },
    { label: "Abertos", value: String(open.length), hint: `${critical} crítico(s)` },
    { label: "SLA vencido (abertos)", value: String(slaLate) },
  ], byStatus, rows.length
    ? "SLA usa o prazo registrado no chamado; chamado excluído fica fora."
    : emptyNote("chamado"));
  const byCategory = countBy(rows, (row) => `Categoria: ${row.category ?? "sem categoria"}`);
  result.rows.push(...byCategory.map((group) => ({
    label: group.label, value: String(group.count),
  })));
  return result;
}

export interface CampaignRow {
  status: string;
  channel?: string | null;
  source?: string | null;
  budget_amount?: number | string | null;
  manual_metrics?: Record<string, unknown> | null;
}

/** Marketing: só campanha manual registrada; métrica manual rotulada. */
export function buildMarketingSection(rows: CampaignRow[], updatedAt: string): ReportSection {
  const budgetCents = sumCents(rows.map((row) => row.budget_amount));
  const withMetrics = rows.filter((row) =>
    row.manual_metrics && Object.keys(row.manual_metrics).length > 0).length;
  const byChannel = sumBy(rows, (row) => displayLabel(row.channel ?? "manual"),
    (row) => moneyToCents(row.budget_amount));
  const result = section(defOf("marketing"), updatedAt, [
    { label: "Campanhas no recorte", value: String(rows.length) },
    { label: "Orçamento registrado", value: formatBRLCents(budgetCents), hint: "Valor manual" },
    { label: "Com métricas manuais", value: String(withMetrics) },
  ], byChannel, rows.length
    ? "Dados cadastrados à mão. Google Ads e Meta Ads ainda não estão conectados."
    : "Nenhuma campanha manual no recorte — zero real. Google/Meta Ads pendente de configuração.", true);
  const byStatus = countBy(rows, (row) => statusLabel(row.status));
  result.rows.push(...byStatus.map((group) => ({
    label: `Status: ${group.label}`, value: String(group.count),
  })));
  return result;
}

export interface PaymentRow {
  amount?: number | string | null;
  fee_amount?: number | string | null;
  net_amount?: number | string | null;
  status: string;
  method?: string | null;
  due_date?: string | null;
  paid_at?: string | null;
}

export interface CostRow {
  category: string;
  amount?: number | string | null;
}

export interface FinanceInput {
  /** Pagamentos pagos com paid_at no período. */
  received: PaymentRow[];
  /** Pagamentos previsto/atrasado com due_date no período. */
  due: PaymentRow[];
  /** Despesas com incurred_at no período. */
  costs: CostRow[];
  today: string;
}

/**
 * Financeiro do período: recebido líquido (paid_at), previsto/vencido
 * (due_date), despesas (incurred_at) e saldo recebido − despesas.
 * Saldo não é lucro e percentual segue [DEFINIR].
 */
export function buildFinanceSection(input: FinanceInput, updatedAt: string): ReportSection {
  const receivedCents = input.received.reduce(
    (total, row) => total + paymentNetCents(row), 0);
  const overdue = input.due.filter((row) =>
    row.status === "atrasado" || (row.due_date !== null && row.due_date !== undefined
      && row.due_date < input.today));
  const upcoming = input.due.filter((row) => !overdue.includes(row));
  const overdueCents = sumCents(overdue.map((row) => row.amount));
  const upcomingCents = sumCents(upcoming.map((row) => row.amount));
  const costsCents = sumCents(input.costs.map((row) => row.amount));
  const balanceCents = receivedCents - costsCents;
  const groups: GroupTotal[] = [
    { label: "Recebido líquido", count: input.received.length, cents: receivedCents },
    { label: "Previsto a vencer", count: upcoming.length, cents: upcomingCents },
    { label: "Vencido em aberto", count: overdue.length, cents: overdueCents },
    { label: "Despesas", count: input.costs.length, cents: costsCents },
    { label: "Saldo do período", count: 0, cents: balanceCents },
  ];
  const result = section(defOf("financeiro"), updatedAt, [
    { label: "Recebido líquido", value: formatBRLCents(receivedCents), hint: "Pago, pela data da baixa" },
    { label: "Previsto + vencido", value: formatBRLCents(upcomingCents + overdueCents), hint: `Vencido: ${formatBRLCents(overdueCents)}` },
    { label: "Despesas", value: formatBRLCents(costsCents) },
    {
      label: "Saldo do período", value: formatBRLCents(balanceCents),
      hint: "Recebido − despesas; não é lucro ([DEFINIR] percentuais)",
    },
  ], groups, "Recebido usa a data do pagamento e o valor já sem a taxa; "
    + "previsto e vencido usam o vencimento; despesa usa a data do gasto. Saldo não é lucro.", true);
  const byCategory = sumBy(input.costs, (row) => `Despesa: ${row.category}`,
    (row) => moneyToCents(row.amount));
  result.rows.push(...rowsFromGroups(byCategory, true));
  const byMethod = sumBy(input.received, (row) => `Recebido via ${row.method ?? "sem método"}`,
    (row) => paymentNetCents(row));
  result.rows.push(...rowsFromGroups(byMethod, true));
  return result;
}

export interface InventoryProductRow {
  id: string;
  name: string;
  min_stock?: number | null;
  status?: string | null;
}

export interface InventoryUnitRow {
  product_id: string;
  status: string;
}

/** Produtos/estoque: posição atual por produto/status e abaixo do mínimo. */
export function buildInventorySection(
  products: InventoryProductRow[], units: InventoryUnitRow[], updatedAt: string,
): ReportSection {
  const inStock = units.filter((unit) => unit.status === "em_estoque");
  const byProduct = new Map<string, number>();
  for (const unit of inStock) {
    byProduct.set(unit.product_id, (byProduct.get(unit.product_id) ?? 0) + 1);
  }
  const belowMin = products.filter((product) =>
    (byProduct.get(product.id) ?? 0) < (product.min_stock ?? 0));
  const byStatus = countBy(units, (row) => statusLabel(row.status));
  const result = section(defOf("produtos"), updatedAt, [
    { label: "Produtos ativos", value: String(products.length) },
    { label: "Unidades em estoque", value: String(inStock.length) },
    {
      label: "Abaixo do mínimo", value: String(belowMin.length),
      hint: belowMin.map((product) => product.name).slice(0, 3).join(", ") || undefined,
    },
  ], byStatus, products.length || units.length
    ? "Posição atual do estoque (não é recorte do período); o mínimo é o cadastrado no produto."
    : emptyNote("produto/unidade de estoque"));
  result.rows.push(...products.map((product) => ({
    label: product.name,
    value: `${byProduct.get(product.id) ?? 0} em estoque`,
    detail: `Mínimo: ${product.min_stock ?? 0}`,
  })));
  return result;
}

/* --------------------------------------------------------------- CSV */

/** Escape CSV (separador ;) com proteção contra fórmula de planilha. */
export function csvEscape(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[";\n\r]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** CSV com BOM UTF-8 para abrir certo no Excel em pt-BR. */
export function buildCsv(rows: (string | number | null | undefined)[][]): string {
  return `\uFEFF${rows.map((row) => row.map(csvEscape).join(";")).join("\r\n")}\r\n`;
}

/** Tabela consolidada da exportação: seção, indicador, valor, fonte. */
export function buildConsolidatedCsv(payload: ReportPayload): string {
  const rows: string[][] = [["secao", "indicador", "valor", "fonte"]];
  for (const sec of payload.sections) {
    for (const kpi of sec.kpis) {
      rows.push([sec.title, kpi.label, kpi.value, sec.source]);
    }
    for (const row of sec.rows) {
      rows.push([sec.title, row.label, row.value, sec.source]);
    }
  }
  return buildCsv(rows);
}

/* --------------------------------------------------------------- PDF */

/**
 * PDF simples válido gerado no servidor, sem biblioteca: texto em
 * Helvetica (WinAnsi), várias páginas, offsets do xref em bytes.
 */
export function buildSimplePdf(title: string, lines: string[]): Uint8Array {
  const LINES_PER_PAGE = 44;
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += LINES_PER_PAGE) {
    pages.push(lines.slice(i, i + LINES_PER_PAGE));
  }
  if (!pages.length) pages.push([]);

  const escapeText = (text: string) => text
    .replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  // WinAnsi cobre latin-1; o que estiver fora vira "?" em vez de quebrar.
  const toLatin1 = (text: string) => [...text]
    .map((char) => (char.codePointAt(0)! <= 0xff ? char : "?")).join("");

  const objects: string[] = [];
  const pageIds: number[] = [];
  // 1 = catálogo, 2 = páginas, 3 = fonte; conteúdo/página a partir de 4.
  pages.forEach((pageLines, index) => {
    const contentId = 4 + index * 2;
    const pageId = contentId + 1;
    pageIds.push(pageId);
    const stream = [
      "BT /F1 16 Tf 48 792 Td", `(${escapeText(toLatin1(title))}) Tj`, "ET",
      "BT /F1 10 Tf 48 762 Td 14 TL",
      ...pageLines.map((line) => `(${escapeText(toLatin1(line.slice(0, 110)))}) Tj T*`),
      "ET",
    ].join("\n");
    // Stream já em latin-1: 1 caractere = 1 byte.
    objects[contentId] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] `
      + `/Contents ${contentId} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`;
  });
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";

  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (text: string) => {
    // latin1: 1 byte por caractere, para o xref bater com o conteúdo.
    const bytes = Uint8Array.from(text, (char) => char.codePointAt(0)! & 0xff);
    chunks.push(bytes);
    length += bytes.length;
  };
  push("%PDF-1.4\n");
  const maxId = objects.length - 1;
  for (let id = 1; id <= maxId; id += 1) {
    offsets[id] = length;
    push(`${id} 0 obj\n${objects[id]}\nendobj\n`);
  }
  const xrefAt = length;
  push(`xref\n0 ${maxId + 1}\n0000000000 65535 f \n`);
  for (let id = 1; id <= maxId; id += 1) {
    push(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  }
  push(`trailer\n<< /Size ${maxId + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`);

  const pdf = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    pdf.set(chunk, at);
    at += chunk.length;
  }
  return pdf;
}

/** Linhas de texto do PDF a partir do payload (mesmos números da tela). */
export function reportPdfLines(payload: ReportPayload): string[] {
  const lines = [
    `Período: ${formatDateBR(payload.period.from)} a ${formatDateBR(payload.period.to)} (America/Sao_Paulo)`,
    `Gerado em: ${formatDateTimeBR(payload.generatedAt)}`,
    "Valores reais dos registros; estimativa vai rotulada e saldo não é lucro.",
    "",
  ];
  for (const sec of payload.sections) {
    lines.push(`== ${sec.title} (fonte: ${sec.source}) ==`);
    for (const kpi of sec.kpis) lines.push(`${kpi.label}: ${kpi.value}`);
    for (const row of sec.rows) {
      lines.push(`- ${row.label}: ${row.value}${row.detail ? ` (${row.detail})` : ""}`);
    }
    lines.push(sec.note, "");
  }
  return lines;
}
