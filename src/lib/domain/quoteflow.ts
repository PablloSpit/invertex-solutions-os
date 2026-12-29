/**
 * QuoteFlow — domínio puro (sem rede nem banco), testável.
 *
 * Reaproveita quotes/quote_items/service_catalog/service_prices/proposals/
 * clients/leads/contracts/projects/notifications já existentes; aqui só
 * vivem cálculo, KPIs/relatórios, follow-up, mensagem de WhatsApp e a
 * "IA por regras" (sugestão/resumo montados SOMENTE com dados reais do
 * registro — nada inventado, nenhuma promessa).
 *
 * Moeda: BRL ou USD, sempre separadas. Valor em USD nunca é convertido
 * para BRL (nem o contrário) e os relatórios nunca somam as duas moedas.
 */
import { quoteStateLabel } from "./quote-draft.ts";

export type QuoteCurrency = "BRL" | "USD";
export const QUOTE_CURRENCIES: QuoteCurrency[] = ["BRL", "USD"];
export const isQuoteCurrency = (value: unknown): value is QuoteCurrency =>
  value === "BRL" || value === "USD";

export const OPEN_QUOTE_STATES = [
  "rascunho", "aguardando_revisao_interna", "emitido", "enviado",
] as const;
export const DECIDED_QUOTE_STATES = ["aprovado", "recusado"] as const;

export function formatQuoteMoney(
  cents: number | null | undefined, currency: QuoteCurrency = "BRL",
): string {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) {
    return "—";
  }
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency", currency,
  });
}

/* ------------------------------------------------------------ cálculo */

export interface QuoteFlowItemInput {
  serviceId?: string | null;
  name: string;
  clientDescription?: string | null;
  unit?: string | null;
  quantity: number;
  /** Preço unitário em centavos DA MOEDA do orçamento (sem conversão). */
  unitPriceCents: number | null;
  discountPercent?: number | null;
  increasePercent?: number | null;
  recurring?: boolean;
}

export interface QuoteFlowItemResult extends QuoteFlowItemInput {
  grossCents: number;
  lineTotalCents: number;
}

export interface QuoteFlowResult {
  ok: boolean;
  errors: string[];
  items: QuoteFlowItemResult[];
  /** Soma bruta (qtd × preço), antes de qualquer ajuste. */
  subtotalCents: number;
  /** Depois dos ajustes por item, antes do ajuste geral. */
  adjustedCents: number;
  discountPercent: number;
  discountCents: number;
  increasePercent: number;
  increaseCents: number;
  oneTimeCents: number;
  recurringCents: number;
  totalCents: number;
}

const round = (value: number) => Math.round(value);
const validPercent = (value: number | null | undefined, max = 1000) =>
  value === null || value === undefined
  || (Number.isFinite(value) && value >= 0 && value <= max);

/**
 * Ordem de cálculo (servidor é a fonte da verdade; a tela só pré-visualiza
 * com esta mesma função): qtd × preço → desconto/aumento do item →
 * desconto geral → aumento geral. Valor único e recorrente (mensal)
 * ajustados separadamente, na mesma proporção.
 */
export function calculateQuoteFlow(
  items: QuoteFlowItemInput[],
  general: { discountPercent?: number | null; increasePercent?: number | null } = {},
): QuoteFlowResult {
  const errors: string[] = [];
  if (!items.length) errors.push("Adicione pelo menos um item.");
  if (!validPercent(general.discountPercent, 100)) {
    errors.push("O desconto geral deve ficar entre 0 e 100%.");
  }
  if (!validPercent(general.increasePercent)) {
    errors.push("O aumento geral deve ser um percentual válido.");
  }
  const results: QuoteFlowItemResult[] = items.map((item) => {
    const name = item.name?.trim() || "Item";
    if (!(item.quantity > 0) || !Number.isFinite(item.quantity)) {
      errors.push(`Quantidade inválida: ${name}.`);
    }
    if (item.unitPriceCents === null || item.unitPriceCents === undefined
      || !Number.isFinite(item.unitPriceCents) || item.unitPriceCents < 0) {
      errors.push(`Preço não informado: ${name}.`);
    }
    if (!validPercent(item.discountPercent, 100)) {
      errors.push(`Desconto do item deve ficar entre 0 e 100%: ${name}.`);
    }
    if (!validPercent(item.increasePercent)) {
      errors.push(`Aumento do item inválido: ${name}.`);
    }
    const gross = round((item.unitPriceCents ?? 0) * (item.quantity || 0));
    const afterDiscount = gross
      - round(gross * (item.discountPercent ?? 0) / 100);
    const lineTotal = afterDiscount
      + round(afterDiscount * (item.increasePercent ?? 0) / 100);
    return { ...item, name, grossCents: gross, lineTotalCents: lineTotal };
  });
  const subtotal = results.reduce((sum, i) => sum + i.grossCents, 0);
  const adjustedOneTime = results.filter((i) => !i.recurring)
    .reduce((sum, i) => sum + i.lineTotalCents, 0);
  const adjustedRecurring = results.filter((i) => i.recurring)
    .reduce((sum, i) => sum + i.lineTotalCents, 0);
  const discountPercent = general.discountPercent ?? 0;
  const increasePercent = general.increasePercent ?? 0;
  const applyGeneral = (value: number) => {
    const afterDiscount = value - round(value * discountPercent / 100);
    return afterDiscount + round(afterDiscount * increasePercent / 100);
  };
  const oneTime = applyGeneral(adjustedOneTime);
  const recurring = applyGeneral(adjustedRecurring);
  const adjusted = adjustedOneTime + adjustedRecurring;
  const discountCents = round(adjusted * discountPercent / 100);
  const increaseCents = (oneTime + recurring) - (adjusted - discountCents);
  return {
    ok: errors.length === 0, errors, items: results,
    subtotalCents: subtotal, adjustedCents: adjusted,
    discountPercent, discountCents, increasePercent, increaseCents,
    oneTimeCents: oneTime, recurringCents: recurring,
    totalCents: oneTime + recurring,
  };
}

/* ------------------------------------------------- linhas do banco */

export interface QuoteRow {
  id: string;
  number: number | string;
  client_id: string | null;
  lead_id?: string | null;
  proposal_id?: string | null;
  contract_id?: string | null;
  project_id?: string | null;
  state: string;
  currency?: string | null;
  subtotal_cents?: number | null;
  discount_percent?: number | null;
  discount_cents?: number | null;
  increase_percent?: number | null;
  increase_cents?: number | null;
  one_time_cents: number;
  recurring_cents: number;
  total_cents: number;
  valid_until: string | null;
  deadline: string | null;
  conditions: string | null;
  follow_up_on?: string | null;
  follow_up_note?: string | null;
  sent_at?: string | null;
  decided_at?: string | null;
  decision_name?: string | null;
  decision_comment?: string | null;
  public_token_expires_at?: string | null;
  public_view_count?: number | null;
  public_first_viewed_at?: string | null;
  has_public_link?: boolean;
  created_by: string | null;
  created_at: string;
  updated_at?: string;
  /** Nome de exibição já resolvido (cliente ou lead). */
  party_name?: string | null;
  party_phone?: string | null;
  seller_name?: string | null;
}

export const quoteCurrency = (row: Pick<QuoteRow, "currency">): QuoteCurrency =>
  isQuoteCurrency(row.currency) ? row.currency : "BRL";

/** Data (AAAA-MM-DD) em America/Sao_Paulo. */
export function saoPauloToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
}

export function addDaysKey(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function daysBetweenKeys(fromKey: string, toKey: string): number {
  const from = Date.parse(`${fromKey}T12:00:00Z`);
  const to = Date.parse(`${toKey}T12:00:00Z`);
  return Math.round((to - from) / 86400000);
}

export interface QuoteFilters {
  from?: string | null;
  to?: string | null;
  currency?: QuoteCurrency | "todas";
  state?: string | null;
  search?: string | null;
  sellerId?: string | null;
}

export function filterQuotes<T extends QuoteRow>(
  rows: T[], filters: QuoteFilters,
): T[] {
  const search = (filters.search ?? "").trim().toLowerCase();
  return rows.filter((row) => {
    const day = saoPauloToday(new Date(row.created_at));
    if (filters.from && day < filters.from) return false;
    if (filters.to && day > filters.to) return false;
    if (filters.currency && filters.currency !== "todas"
      && quoteCurrency(row) !== filters.currency) return false;
    if (filters.state && row.state !== filters.state) return false;
    if (filters.sellerId && row.created_by !== filters.sellerId) return false;
    if (search) {
      const haystack = [
        String(row.number), row.party_name ?? "", row.seller_name ?? "",
        quoteStateLabel(row.state), row.conditions ?? "",
      ].join(" ").toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });
}

/* ---------------------------------------------- KPIs e relatórios */

export interface QuoteSummary {
  currency: QuoteCurrency;
  total: number;
  abertos: number;
  enviados: number;
  aprovados: number;
  recusados: number;
  expirados: number;
  /** aprovados / (aprovados + recusados); null sem decisão no período. */
  conversaoPercent: number | null;
  valorAbertoCents: number;
  valorAprovadoCents: number;
  /** Ticket médio dos aprovados; null sem aprovado. */
  ticketMedioAprovadoCents: number | null;
  followUpsVencidos: number;
}

/** Resumo de UMA moeda. Nunca some BRL com USD: chame por moeda. */
export function summarizeQuotes(
  rows: QuoteRow[], currency: QuoteCurrency, today = saoPauloToday(),
): QuoteSummary {
  const mine = rows.filter((row) => quoteCurrency(row) === currency);
  const count = (states: string[]) =>
    mine.filter((row) => states.includes(row.state)).length;
  const aprovados = count(["aprovado"]);
  const recusados = count(["recusado"]);
  const decided = aprovados + recusados;
  const valorAprovado = mine.filter((r) => r.state === "aprovado")
    .reduce((sum, r) => sum + Number(r.total_cents || 0), 0);
  return {
    currency,
    total: mine.length,
    abertos: count([...OPEN_QUOTE_STATES]),
    enviados: count(["enviado"]),
    aprovados, recusados,
    expirados: count(["expirado"]),
    conversaoPercent: decided > 0
      ? Math.round((aprovados / decided) * 1000) / 10 : null,
    valorAbertoCents: mine
      .filter((r) => (OPEN_QUOTE_STATES as readonly string[]).includes(r.state))
      .reduce((sum, r) => sum + Number(r.total_cents || 0), 0),
    valorAprovadoCents: valorAprovado,
    ticketMedioAprovadoCents: aprovados > 0
      ? round(valorAprovado / aprovados) : null,
    followUpsVencidos: overdueFollowUps(mine, today).length,
  };
}

export interface SellerReportRow {
  sellerId: string;
  sellerName: string;
  currency: QuoteCurrency;
  total: number;
  aprovados: number;
  recusados: number;
  conversaoPercent: number | null;
  valorAprovadoCents: number;
  ticketMedioAprovadoCents: number | null;
}

/** Relatório por vendedor, separado por moeda (sem conversão). */
export function sellerReport(rows: QuoteRow[]): SellerReportRow[] {
  const groups = new Map<string, QuoteRow[]>();
  for (const row of rows) {
    const key = `${row.created_by ?? "sem-vendedor"}|${quoteCurrency(row)}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.entries()].map(([key, group]) => {
    const [sellerId, currency] = key.split("|") as [string, QuoteCurrency];
    const summary = summarizeQuotes(group, currency);
    return {
      sellerId,
      sellerName: group.find((r) => r.seller_name)?.seller_name
        ?? "Vendedor não identificado",
      currency,
      total: summary.total,
      aprovados: summary.aprovados,
      recusados: summary.recusados,
      conversaoPercent: summary.conversaoPercent,
      valorAprovadoCents: summary.valorAprovadoCents,
      ticketMedioAprovadoCents: summary.ticketMedioAprovadoCents,
    };
  }).sort((a, b) => b.valorAprovadoCents - a.valorAprovadoCents
    || b.total - a.total);
}

/* ------------------------------------------------------ follow-up */

export const isOpenQuote = (row: Pick<QuoteRow, "state">) =>
  (OPEN_QUOTE_STATES as readonly string[]).includes(row.state);

/** Follow-ups vencidos: data passada, orçamento ainda aberto. */
export function overdueFollowUps<T extends QuoteRow>(
  rows: T[], today = saoPauloToday(),
): T[] {
  return rows
    .filter((row) => isOpenQuote(row) && row.follow_up_on
      && row.follow_up_on < today)
    .sort((a, b) => String(a.follow_up_on).localeCompare(String(b.follow_up_on)));
}

export function followUpsDue<T extends QuoteRow>(
  rows: T[], today = saoPauloToday(),
): T[] {
  return rows
    .filter((row) => isOpenQuote(row) && row.follow_up_on
      && row.follow_up_on <= today)
    .sort((a, b) => String(a.follow_up_on).localeCompare(String(b.follow_up_on)));
}

/* ------------------------------------------- IA por regras (real) */

export interface FollowUpSuggestion {
  /** Data sugerida (AAAA-MM-DD) ou null quando não cabe follow-up. */
  date: string | null;
  reason: string;
  /** Resumo montado só com campos reais do registro. */
  summary: string;
  /** Texto pronto para o vendedor revisar e mandar (nunca automático). */
  messageDraft: string | null;
}

const dateBR = (key: string | null | undefined): string | null => {
  if (!key) return null;
  const [y, m, d] = key.slice(0, 10).split("-");
  return d && m && y ? `${d}/${m}/${y}` : null;
};

/**
 * Sugestão de follow-up + resumo por regras determinísticas sobre os
 * dados reais: estado, envio, visualizações do link, validade e
 * follow-up já marcado. Sem dado, diz que não há dado — não inventa
 * interesse, urgência nem probabilidade.
 */
export function suggestFollowUp(
  row: QuoteRow, today = saoPauloToday(),
): FollowUpSuggestion {
  const currency = quoteCurrency(row);
  const total = formatQuoteMoney(row.total_cents, currency);
  const party = row.party_name?.trim() || "cliente/lead sem nome no cadastro";
  const facts = [
    `Orçamento nº ${row.number} para ${party}`,
    `estado ${quoteStateLabel(row.state).toLowerCase()}`,
    `total ${total}${row.recurring_cents > 0
      ? ` (inclui ${formatQuoteMoney(row.recurring_cents, currency)}/mês)` : ""}`,
    row.valid_until ? `válido até ${dateBR(row.valid_until)}` : "sem validade registrada",
    row.sent_at
      ? `enviado em ${dateBR(saoPauloToday(new Date(row.sent_at)))}`
      : "sem envio registrado",
    Number(row.public_view_count ?? 0) > 0
      ? `link aberto ${row.public_view_count} vez(es)`
      : "link ainda não aberto (ou sem link gerado)",
  ];
  const summary = `${facts.join("; ")}.`;
  if (!isOpenQuote(row)) {
    return {
      date: null, summary, messageDraft: null,
      reason: `Orçamento ${quoteStateLabel(row.state).toLowerCase()}: follow-up comercial não se aplica.`,
    };
  }
  let date: string;
  let reason: string;
  if (row.follow_up_on && row.follow_up_on < today) {
    date = today;
    reason = `Follow-up marcado para ${dateBR(row.follow_up_on)} já venceu e o orçamento segue aberto: retomar hoje.`;
  } else if (row.valid_until) {
    const daysLeft = daysBetweenKeys(today, row.valid_until);
    if (daysLeft < 0) {
      date = today;
      reason = `Validade venceu em ${dateBR(row.valid_until)} sem decisão registrada: confirmar se ainda faz sentido ou reemitir.`;
    } else if (daysLeft <= 3) {
      date = today;
      reason = `Validade termina em ${daysLeft} dia(s) (${dateBR(row.valid_until)}): falar antes de vencer.`;
    } else {
      date = addDaysKey(row.valid_until, -3);
      reason = `Sem decisão até aqui; retomar 3 dias antes da validade (${dateBR(row.valid_until)}).`;
    }
  } else if (row.state === "enviado" && row.sent_at) {
    const sentDay = saoPauloToday(new Date(row.sent_at));
    const suggested = addDaysKey(sentDay, 2);
    date = suggested < today ? today : suggested;
    reason = Number(row.public_view_count ?? 0) > 0
      ? "Link já foi aberto e não há decisão: retomar 2 dias após o envio."
      : "Enviado e link ainda não aberto: retomar 2 dias após o envio para confirmar o recebimento.";
  } else if (row.state === "rascunho"
    || row.state === "aguardando_revisao_interna") {
    date = today;
    reason = "Ainda não foi enviado ao cliente: gerar o link e enviar antes de qualquer follow-up.";
  } else {
    date = addDaysKey(today, 2);
    reason = "Emitido sem envio/validade registrados: retomar em 2 dias.";
  }
  const messageDraft = row.state === "enviado" || row.state === "emitido"
    ? `Olá, ${party}! Passando para saber se conseguiu ver o orçamento `
      + `nº ${row.number} (${total})${row.valid_until
        ? `, válido até ${dateBR(row.valid_until)}` : ""}. `
      + "Se quiser, ajusto qualquer item por aqui."
    : null;
  return { date, reason, summary, messageDraft };
}

/* ------------------------------------------------------- WhatsApp */

/** Telefone para wa.me: só dígitos; BR sem DDI ganha 55. Inválido = null. */
export function whatsappDigits(phone: string | null | undefined): string | null {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  if (digits.length >= 12 && digits.length <= 15) return digits;
  return null;
}

export function quoteWhatsappMessage(input: {
  partyName: string | null | undefined;
  number: number | string;
  totalCents: number;
  recurringCents?: number;
  currency: QuoteCurrency;
  validUntil?: string | null;
  publicUrl: string;
  senderName?: string | null;
}): string {
  const lines = [
    `Olá, ${input.partyName?.trim() || "tudo bem"}! Aqui é `
      + `${input.senderName?.trim() || "da InVertex Solutions"}.`,
    `Segue o orçamento nº ${input.number}: `
      + `${formatQuoteMoney(input.totalCents, input.currency)}`
      + `${(input.recurringCents ?? 0) > 0
        ? ` (inclui ${formatQuoteMoney(input.recurringCents, input.currency)}/mês)` : ""}`
      + `${input.validUntil ? `, válido até ${dateBR(input.validUntil)}` : ""}.`,
    `Você pode ver os itens e aprovar ou recusar por este link: ${input.publicUrl}`,
    "Qualquer dúvida, me chama por aqui.",
  ];
  return lines.join("\n");
}

/** Link wa.me pronto para o vendedor abrir e enviar (nada automático). */
export function quoteWhatsappUrl(
  phone: string | null | undefined, message: string,
): string | null {
  const digits = whatsappDigits(phone);
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/* --------------------------------------------- visão pública/PDF */

export interface PublicQuoteItem {
  name: string;
  description: string | null;
  unit: string | null;
  quantity: number;
  unitPriceCents: number | null;
  discountPercent: number;
  increasePercent: number;
  recurring: boolean;
  lineTotalCents: number | null;
}

/**
 * Visão do cliente por allowlist: nunca custo, margem, vendedor interno
 * ou observação interna. Usada na página pública e no PDF.
 */
export function publicQuoteView(row: QuoteRow, items: PublicQuoteItem[]) {
  return {
    numero: row.number,
    cliente: row.party_name ?? null,
    estado: row.state,
    estadoLabel: quoteStateLabel(row.state),
    moeda: quoteCurrency(row),
    itens: items,
    subtotalCentavos: row.subtotal_cents ?? null,
    descontoPercentual: row.discount_percent ?? 0,
    descontoCentavos: row.discount_cents ?? 0,
    aumentoPercentual: row.increase_percent ?? 0,
    aumentoCentavos: row.increase_cents ?? 0,
    valorUnicoCentavos: row.one_time_cents,
    valorRecorrenteCentavos: row.recurring_cents,
    totalCentavos: row.total_cents,
    validade: row.valid_until,
    prazo: row.deadline,
    condicoes: row.conditions,
    decididoEm: row.decided_at ?? null,
    decisaoNome: row.decision_name ?? null,
  };
}

export function quotePdfLines(
  view: ReturnType<typeof publicQuoteView>,
): string[] {
  const currency = view.moeda;
  const lines: string[] = [
    `# Orçamento nº ${view.numero}`,
    view.cliente ? `Para: ${view.cliente}` : "",
    `Estado: ${view.estadoLabel}`,
    view.validade ? `Válido até: ${dateBR(view.validade)}` : "",
    view.prazo ? `Prazo: ${view.prazo}` : "",
    "",
    "# Itens",
  ];
  for (const item of view.itens) {
    lines.push(
      `${item.quantity} × ${item.name}`
      + `${item.unit ? ` (${item.unit})` : ""} — `
      + `${formatQuoteMoney(item.unitPriceCents, currency)}`
      + `${item.discountPercent ? ` · desconto ${item.discountPercent}%` : ""}`
      + `${item.increasePercent ? ` · aumento ${item.increasePercent}%` : ""}`
      + `${item.recurring ? " · por mês" : ""}`
      + ` = ${formatQuoteMoney(item.lineTotalCents, currency)}`,
    );
    if (item.description) lines.push(item.description);
  }
  lines.push("", "# Totais");
  if (view.subtotalCentavos !== null) {
    lines.push(`Subtotal: ${formatQuoteMoney(view.subtotalCentavos, currency)}`);
  }
  if (view.descontoCentavos) {
    lines.push(`Desconto${view.descontoPercentual ? ` (${view.descontoPercentual}%)` : ""}: -${formatQuoteMoney(view.descontoCentavos, currency)}`);
  }
  if (view.aumentoCentavos) {
    lines.push(`Aumento${view.aumentoPercentual ? ` (${view.aumentoPercentual}%)` : ""}: +${formatQuoteMoney(view.aumentoCentavos, currency)}`);
  }
  lines.push(`Valor único: ${formatQuoteMoney(view.valorUnicoCentavos, currency)}`);
  if (view.valorRecorrenteCentavos > 0) {
    lines.push(`Recorrente: ${formatQuoteMoney(view.valorRecorrenteCentavos, currency)} por mês`);
  }
  lines.push(`Total: ${formatQuoteMoney(view.totalCentavos, currency)}`);
  if (view.condicoes) lines.push("", "# Condições", view.condicoes);
  lines.push("", "InVertex Solutions — orçamento gerado pelo sistema interno.");
  return lines.filter((line, index, all) =>
    line !== "" || all[index - 1] !== "");
}

export { quoteStateLabel };
