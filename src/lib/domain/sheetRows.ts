import { normalizeHeader, sheetDate } from "./sheetSync.ts";
import {
  AUDIT_ANSWER_LABELS, AUDIT_CRITERIA, MONTHLY_PLAN_LABELS, ONBOARDING_FIELDS,
  OTIMIZACAO_ACCESS_LABELS, OTIMIZACAO_PAYMENT_LABELS, OTIMIZACAO_SERVICE_NAME,
  OTIMIZACAO_SHEET_HEADERS, OTIMIZACAO_SHEET_TABS, OTIMIZACAO_STATUS_LABELS,
  OTIMIZACAO_TASK_LABELS, onboardingSheetRow,
} from "./otimizacao-google.ts";

/**
 * Linhas das planilhas cérebro além dos leads: contratos, pagamentos e a
 * planilha mestre da Otimização Google. Puro e testável: monta as linhas a
 * partir do estado atual do banco e planeja upsert por chave estável
 * (edita a linha existente, acrescenta se não existe — nunca apaga,
 * nunca duplica). O worker (servidor) só executa o plano no transporte.
 */

export interface SheetRowInput {
  /** Valores por cabeçalho esperado da aba. */
  values: Record<string, string>;
  /** Cabeçalhos que identificam a linha (chave estável do upsert). */
  keyHeaders: string[];
}

export interface SheetTabSpec {
  tab: string;
  headers: string[];
  rows: SheetRowInput[];
}

export interface PlannedCellUpdate {
  column: number; // 0-based
  rowIndex: number; // 0-based
  value: string;
}

export interface TabUpsertPlan {
  updates: PlannedCellUpdate[];
  appends: string[][];
}

/**
 * Planeja o upsert das linhas numa aba já lida. Casa colunas pelo
 * cabeçalho real da aba (sem depender de acento/caixa/ordem); aba vazia
 * usa os cabeçalhos esperados (o worker cria aba/cabeçalho antes).
 * Célula igual não gera edição; coluna sem correspondente na aba é
 * ignorada sem apagar nada do que já está lá.
 */
export function planTabUpserts(existing: string[][], spec: SheetTabSpec): TabUpsertPlan {
  const existingHeaders = (existing[0] ?? []).filter((h) => h.trim() !== "");
  const headers = existingHeaders.length > 0 ? existing[0] : spec.headers;
  const columnByHeader = new Map<string, number>();
  headers.forEach((header, index) => {
    const key = normalizeHeader(header);
    if (key && !columnByHeader.has(key)) columnByHeader.set(key, index);
  });
  const columnOf = (header: string) => columnByHeader.get(normalizeHeader(header));

  const updates: PlannedCellUpdate[] = [];
  const appends: string[][] = [];
  const appendedKeys = new Set<string>();

  for (const row of spec.rows) {
    const keyValues = row.keyHeaders.map((h) => (row.values[h] ?? "").trim());
    if (keyValues.every((v) => v === "")) continue; // sem chave não grava
    const keySignature = keyValues.join("␟");
    if (appendedKeys.has(keySignature)) continue;

    let foundIndex = -1;
    for (let i = 1; i < existing.length; i++) {
      const cells = existing[i] ?? [];
      const keyColumns = row.keyHeaders.map(columnOf);
      const matches = keyColumns.every((column, k) =>
        column !== undefined && (cells[column] ?? "").trim() === keyValues[k]);
      // Aba antiga sem a coluna-chave: procura a chave em qualquer célula.
      const fallback = keyColumns.some((c) => c === undefined) &&
        keyValues[0] !== "" && cells.some((cell) => (cell ?? "").trim() === keyValues[0]);
      if (matches || fallback) { foundIndex = i; break; }
    }

    if (foundIndex >= 0) {
      const cells = existing[foundIndex] ?? [];
      for (const [header, value] of Object.entries(row.values)) {
        const column = columnOf(header);
        if (column === undefined) continue;
        if ((cells[column] ?? "") !== value) {
          updates.push({ column, rowIndex: foundIndex, value });
        }
      }
    } else {
      const appended = new Array<string>(headers.length).fill("");
      for (const [header, value] of Object.entries(row.values)) {
        const column = columnOf(header);
        if (column !== undefined) appended[column] = value;
      }
      appends.push(appended);
      appendedKeys.add(keySignature);
    }
  }
  return { updates, appends };
}

/* ------------------------- formatação ------------------------- */

export function sheetMoney(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "";
  return Number(value).toFixed(2).replace(".", ",");
}

function text(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "Sim" : "Não";
  return String(value);
}

function dateOnly(value: string | null | undefined): string {
  if (!value) return "";
  // Coluna date do banco vem AAAA-MM-DD; timestamptz passa pelo fuso.
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? sheetDate(`${value}T12:00:00-03:00`) : sheetDate(value);
}

/* ------------------------- contratos e pagamentos ------------------------- */

export const CONTRACTS_SHEET_TAB = "Contratos Fechados";
export const CONTRACTS_SHEET_HEADERS = [
  "ID do contrato", "Data", "Empresa", "Cidade", "ID do Lead", "Serviços",
  "Produtos adicionais", "Valor total", "Valor cobrado", "Taxa operadora",
  "Forma de pagamento", "Gateway", "Link de pagamento", "Parcelas",
  "Domínio (anos)", "Domínio (valor)", "Domínio adicional cliente",
  "Vencimento", "Prazo de entrega", "Status", "Quem vendeu", "País", "Idioma", "Moeda",
  "Produto oficial", "Entrada (assinatura)", "Mensalidade",
];

export interface ContractSheetState {
  id: string;
  companyName: string;
  city?: string | null;
  externalLeadId?: string | null;
  services: { name: string; amount: number }[];
  items: { name: string; quantity: number; unitAmount: number }[];
  totalAmount?: number | null;
  chargeAmount?: number | null;
  feeAmount?: number | null;
  paymentMethod?: string | null;
  gateway?: string | null;
  paymentLink?: string | null;
  installments?: number | null;
  domainYears?: number | null;
  domainAmount?: number | null;
  domainAdditionalAmount?: number | null;
  dueDate?: string | null;
  deadline?: string | null;
  status: string;
  soldByName?: string | null;
  createdAt?: string | null;
  officialProduct?: string | null;
  setupAmount?: number | null;
  monthlyAmount?: number | null;
}

export function contractSheetSpec(state: ContractSheetState): SheetTabSpec {
  return {
    tab: CONTRACTS_SHEET_TAB,
    headers: CONTRACTS_SHEET_HEADERS,
    rows: [{
      keyHeaders: ["ID do contrato"],
      values: {
        "ID do contrato": state.id,
        "Data": dateOnly(state.createdAt),
        "Empresa": state.companyName,
        "Cidade": text(state.city),
        "ID do Lead": text(state.externalLeadId),
        "Serviços": state.services.map((s) => `${s.name} (${sheetMoney(s.amount)})`).join("; "),
        "Produtos adicionais": state.items
          .map((i) => `${i.quantity}x ${i.name} (${sheetMoney(i.unitAmount)})`).join("; "),
        "Valor total": sheetMoney(state.totalAmount),
        "Valor cobrado": sheetMoney(state.chargeAmount ?? state.totalAmount),
        "Taxa operadora": sheetMoney(state.feeAmount),
        "Forma de pagamento": text(state.paymentMethod),
        "Gateway": text(state.gateway),
        "Link de pagamento": text(state.paymentLink),
        "Parcelas": state.installments ? String(state.installments) : "",
        "Domínio (anos)": state.domainYears ? String(state.domainYears) : "",
        "Domínio (valor)": sheetMoney(state.domainAmount),
        "Domínio adicional cliente": sheetMoney(state.domainAdditionalAmount),
        "Vencimento": dateOnly(state.dueDate),
        "Prazo de entrega": text(state.deadline),
        "Status": state.status,
        "Quem vendeu": text(state.soldByName),
        "Produto oficial": text(state.officialProduct),
        "Entrada (assinatura)": sheetMoney(state.setupAmount),
        "Mensalidade": sheetMoney(state.monthlyAmount),
      },
    }],
  };
}

export const PAYMENTS_SHEET_TAB = "Pagamentos";
export const PAYMENTS_SHEET_HEADERS = [
  "ID do pagamento", "ID do contrato", "Empresa", "Parcela", "Valor",
  "Taxa operadora", "Valor líquido", "Forma de pagamento", "Gateway",
  "Link de pagamento", "Status", "Vencimento", "Pago em", "Origem",
  "Produto oficial", "Tipo (entrada/mensalidade)", "Moeda",
];

export interface PaymentSheetState {
  id: string;
  contractId?: string | null;
  companyName: string;
  installmentNumber?: number | null;
  installments?: number | null;
  amount: number;
  feeAmount?: number | null;
  netAmount?: number | null;
  method?: string | null;
  gateway?: string | null;
  paymentLink?: string | null;
  status: string;
  dueDate?: string | null;
  paidAt?: string | null;
  origin: string;
  officialProduct?: string | null;
  chargeKind?: string | null;
  currency?: string | null;
}

export function paymentsSheetSpec(payments: PaymentSheetState[]): SheetTabSpec {
  return {
    tab: PAYMENTS_SHEET_TAB,
    headers: PAYMENTS_SHEET_HEADERS,
    rows: payments.map((payment) => ({
      keyHeaders: ["ID do pagamento"],
      values: {
        "ID do pagamento": payment.id,
        "ID do contrato": text(payment.contractId),
        "Empresa": payment.companyName,
        "Parcela": payment.installmentNumber
          ? `${payment.installmentNumber}${payment.installments ? `/${payment.installments}` : ""}`
          : "",
        "Valor": sheetMoney(payment.amount),
        "Taxa operadora": sheetMoney(payment.feeAmount),
        "Valor líquido": sheetMoney(payment.netAmount),
        "Forma de pagamento": text(payment.method),
        "Gateway": text(payment.gateway),
        "Link de pagamento": text(payment.paymentLink),
        "Status": payment.status,
        "Vencimento": dateOnly(payment.dueDate),
        "Pago em": dateOnly(payment.paidAt),
        "Origem": payment.origin,
        "Produto oficial": text(payment.officialProduct),
        "Tipo (entrada/mensalidade)": text(payment.chargeKind),
        "Moeda": text(payment.currency ?? "BRL"),
      },
    })),
  };
}

/* ------------------------- assinaturas Cakto ------------------------- */

export const SUBSCRIPTIONS_SHEET_TAB = "Assinaturas";
export const SUBSCRIPTIONS_SHEET_HEADERS = [
  "ID da assinatura", "Empresa", "Produto oficial", "Entrada", "Mensalidade",
  "Moeda", "Estado", "Último evento", "Atualizado em", "Sócio (Cakto)",
];

export interface SubscriptionSheetState {
  id: string;
  companyName: string;
  officialProduct?: string | null;
  setupAmount?: number | null;
  monthlyAmount?: number | null;
  currency?: string | null;
  state: string;
  lastEvent?: string | null;
  updatedAt?: string | null;
  /** Dono da conta Cakto (Pabllo/Matheus); vazio = não identificado. */
  sellerLabel?: string | null;
}

/** Assinaturas (Otimização/Fideliza) → aba Assinaturas, upsert por ID. */
export function subscriptionsSheetSpec(
  subscriptions: SubscriptionSheetState[],
): SheetTabSpec {
  return {
    tab: SUBSCRIPTIONS_SHEET_TAB,
    headers: SUBSCRIPTIONS_SHEET_HEADERS,
    rows: subscriptions.map((sub) => ({
      keyHeaders: ["ID da assinatura"],
      values: {
        "ID da assinatura": sub.id,
        "Empresa": sub.companyName,
        "Produto oficial": text(sub.officialProduct),
        "Entrada": sheetMoney(sub.setupAmount),
        "Mensalidade": sheetMoney(sub.monthlyAmount),
        "Moeda": text(sub.currency ?? "BRL"),
        "Estado": sub.state,
        "Último evento": text(sub.lastEvent),
        "Atualizado em": dateOnly(sub.updatedAt),
        "Sócio (Cakto)": text(sub.sellerLabel),
      },
    })),
  };
}

/* ------------------------- planilha mestre Otimização Google ------------------------- */

export interface OtimizacaoSheetProject {
  code: string;
  companyName: string;
  officialName?: string | null;
  legalName?: string | null;
  document?: string | null;
  contactName?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  city?: string | null;
  state?: string | null;
  niche?: string | null;
  mapsUrl?: string | null;
  website?: string | null;
  instagram?: string | null;
  origin: string;
  status: string;
  paymentStatus: string;
  proposedAmount?: number | null;
  discountAmount?: number | null;
  contractedAmount?: number | null;
  paymentMethod?: string | null;
  startedAt?: string | null;
  deadline?: string | null;
  nextContactAt?: string | null;
  driveFolderUrl?: string | null;
  reportUrl?: string | null;
  notes?: string | null;
  responsibleName?: string | null;
  createdAt?: string | null;
  monthlyPlanStatus: string;
  monthlyAmount?: number | null;
  monthlyDay?: number | null;
}

export interface OtimizacaoSheetState {
  project: OtimizacaoSheetProject;
  onboarding?: {
    answers: Record<string, string>;
    completeness: number;
    submittedAt?: string | null;
  } | null;
  access?: {
    status: string;
    mapsUrl?: string | null;
    profileVerified?: string | null;
    ownerKnown?: string | null;
    inviteSent: boolean;
    inviteAccepted: boolean;
    managerConfirmed: boolean;
    confirmedAt?: string | null;
    duplicated: boolean;
    suspended: boolean;
    pendingNote?: string | null;
    instructionSentAt?: string | null;
    updatedAt?: string | null;
  } | null;
  audit?: {
    criteria: Record<string, string>;
    score: number;
    priorities?: string | null;
    competitors?: string | null;
    metrics: Record<string, unknown>;
    notes?: string | null;
    auditedAt?: string | null;
  } | null;
  checklist: {
    stage: string; label: string; status: string;
    evidenceUrl?: string | null; note?: string | null;
    dueDate?: string | null; completedAt?: string | null; createdAt?: string | null;
    responsibleName?: string | null;
  }[];
  monthlyCharges: {
    period: string; amount: number; dueDate?: string | null;
    paidAt?: string | null; method?: string | null;
    paymentLink?: string | null; status: string;
  }[];
  monthlyTasks: { period: string; status: string }[];
  /** Pagamentos do contrato ligado (aba FINANCEIRO da mestre). */
  contractPayments: PaymentSheetState[];
}

const YES_NO_UNKNOWN: Record<string, string> = { sim: "Sim", nao: "Não", nao_sei: "Não sei" };

function spec(tab: string, rows: SheetRowInput[]): SheetTabSpec {
  return { tab, headers: OTIMIZACAO_SHEET_HEADERS[tab] ?? [], rows };
}

function zipRow(headers: string[], values: string[], keyHeaders: string[]): SheetRowInput {
  const record: Record<string, string> = {};
  headers.forEach((header, index) => { record[header] = values[index] ?? ""; });
  return { values: record, keyHeaders };
}

/**
 * Todas as abas da mestre para um cliente, do estado atual do banco.
 * Job de qualquer evento regrava a ficha inteira (upsert por CL-0001):
 * job atrasado nunca regride a planilha e nada fica só num evento.
 */
export function otimizacaoSheetSpecs(state: OtimizacaoSheetState): SheetTabSpec[] {
  const p = state.project;
  const code = p.code;
  const specs: SheetTabSpec[] = [];

  specs.push(spec(OTIMIZACAO_SHEET_TABS.leads, [{
    keyHeaders: ["ID do lead"],
    values: {
      "ID do lead": code,
      "Data de entrada": dateOnly(p.createdAt),
      "Nome da empresa": p.companyName,
      "Nome do responsavel": text(p.contactName),
      "WhatsApp": text(p.whatsapp),
      "E-mail": text(p.email),
      "Cidade": [p.city, p.state].filter(Boolean).join("/"),
      "Nicho": text(p.niche),
      "Link do Perfil Google Maps": text(p.mapsUrl),
      "Site/Instagram": [p.website, p.instagram].filter(Boolean).join(" · "),
      "Origem do lead": p.origin,
      "Interesse declarado": OTIMIZACAO_SERVICE_NAME,
      "Diagnostico enviado": "",
      "Status do lead": OTIMIZACAO_STATUS_LABELS[p.status] ?? p.status,
      "Proximo contato": dateOnly(p.nextContactAt),
      "Responsavel interno": text(p.responsibleName),
      "Observacoes": text(p.notes),
    },
  }]));

  specs.push(spec(OTIMIZACAO_SHEET_TABS.propostasVendas, [{
    keyHeaders: ["ID da proposta"],
    values: {
      "ID da proposta": code,
      "ID do lead": code,
      "ID do cliente": code,
      "Empresa": p.companyName,
      "Servico": OTIMIZACAO_SERVICE_NAME,
      "Valor proposto": sheetMoney(p.proposedAmount ?? p.contractedAmount),
      "Desconto concedido": sheetMoney(p.discountAmount),
      "Valor final": sheetMoney(p.contractedAmount),
      "Forma de pagamento": text(p.paymentMethod),
      "Status do pagamento": OTIMIZACAO_PAYMENT_LABELS[p.paymentStatus] ?? p.paymentStatus,
      "Data de proposta": dateOnly(p.createdAt),
      "Validade": "",
      "Data de fechamento": dateOnly(p.startedAt),
      "Prazo de entrega prometido": dateOnly(p.deadline),
      "Link da proposta": "",
      "Motivo de perda": p.status === "cancelado" ? text(p.notes) : "",
    },
  }]));

  specs.push(spec(OTIMIZACAO_SHEET_TABS.clientes, [{
    keyHeaders: ["ID do cliente"],
    values: {
      "ID do cliente": code,
      "Empresa": p.companyName,
      "Nome comercial oficial": text(p.officialName),
      "Razao social": text(p.legalName),
      "CNPJ": text(p.document),
      "Responsavel": text(p.contactName),
      "WhatsApp": text(p.whatsapp),
      "E-mail": text(p.email),
      "Cidade/UF": [p.city, p.state].filter(Boolean).join("/"),
      "Nicho": text(p.niche),
      "Data de inicio": dateOnly(p.startedAt),
      "Prazo de entrega": dateOnly(p.deadline),
      "Status do projeto": OTIMIZACAO_STATUS_LABELS[p.status] ?? p.status,
      "Valor contratado": sheetMoney(p.contractedAmount),
      "Status do pagamento": OTIMIZACAO_PAYMENT_LABELS[p.paymentStatus] ?? p.paymentStatus,
      "Link da pasta Drive": text(p.driveFolderUrl),
      "Link do Perfil Google Maps": text(p.mapsUrl),
      "Link do formulario de onboarding": "",
      "Link do relatorio final": text(p.reportUrl),
      "Proximo contato": dateOnly(p.nextContactAt),
      "Observacoes internas": text(p.notes),
    },
  }]));

  if (state.onboarding) {
    const headers = OTIMIZACAO_SHEET_HEADERS[OTIMIZACAO_SHEET_TABS.onboarding];
    const row = onboardingSheetRow(
      code, p.companyName, state.onboarding.answers,
      state.onboarding.submittedAt ?? new Date().toISOString());
    // onboardingSheetRow já vem na ordem dos cabeçalhos (inclui completude).
    specs.push(spec(OTIMIZACAO_SHEET_TABS.onboarding, [
      zipRow(headers, row, ["ID do cliente"]),
    ]));
  }

  if (state.access) {
    const a = state.access;
    specs.push(spec(OTIMIZACAO_SHEET_TABS.acessoGoogle, [{
      keyHeaders: ["ID cliente"],
      values: {
        "ID cliente": code,
        "Link Maps": text(a.mapsUrl ?? p.mapsUrl),
        "Perfil verificado": YES_NO_UNKNOWN[a.profileVerified ?? ""] ?? text(a.profileVerified),
        "Status de propriedade": OTIMIZACAO_ACCESS_LABELS[a.status] ?? a.status,
        "Convite de gerente enviado": text(a.inviteSent),
        "Acesso de gerente confirmado": text(a.managerConfirmed),
        "Data de acesso": dateOnly(a.confirmedAt),
        "Perfil duplicado identificado": text(a.duplicated),
        "Perfil suspenso": text(a.suspended),
        "Pendencia atual": text(a.pendingNote),
        "Instrucao enviada ao cliente": dateOnly(a.instructionSentAt),
        "Ultima atualizacao": dateOnly(a.updatedAt),
      },
    }]));
  }

  if (state.audit) {
    const audit = state.audit;
    const values: Record<string, string> = {
      "ID cliente": code,
      "Data da auditoria": dateOnly(audit.auditedAt),
      "Quantidade de fotos": text(audit.metrics.fotos ?? audit.metrics.quantidade_fotos),
      "Nota media": text(audit.metrics.nota ?? audit.metrics.nota_media),
      "Quantidade de avaliacoes": text(audit.metrics.avaliacoes ?? audit.metrics.quantidade_avaliacoes),
      "Concorrentes analisados": text(audit.competitors),
      "Nota interna de auditoria (0 a 100)": String(audit.score),
      "Prioridades encontradas": text(audit.priorities),
      "Observacoes": text(audit.notes),
    };
    for (const criterion of AUDIT_CRITERIA) {
      const answer = audit.criteria[criterion.key] ?? "";
      values[criterion.label] = AUDIT_ANSWER_LABELS[answer] ?? answer;
    }
    specs.push(spec(OTIMIZACAO_SHEET_TABS.auditoria, [
      { values, keyHeaders: ["ID cliente"] },
    ]));
    specs.push(spec(OTIMIZACAO_SHEET_TABS.metricas, [{
      keyHeaders: ["ID cliente"],
      values: {
        "ID cliente": code,
        "Data de coleta": dateOnly(audit.auditedAt),
        "Nota media": text(audit.metrics.nota ?? audit.metrics.nota_media),
        "Numero de avaliacoes": text(audit.metrics.avaliacoes ?? audit.metrics.quantidade_avaliacoes),
        "Numero de fotos": text(audit.metrics.fotos ?? audit.metrics.quantidade_fotos),
        "Visualizacoes do perfil": text(audit.metrics.visualizacoes),
        "Ligacoes": text(audit.metrics.ligacoes),
        "Cliques no site": text(audit.metrics.cliques_site),
        "Pedidos de rota": text(audit.metrics.pedidos_rota),
        "Cliques em WhatsApp/agendamento": text(audit.metrics.cliques_whatsapp),
        "Termos de busca disponiveis": text(audit.metrics.termos_busca),
        "Capturas de tela/links de evidencia": text(audit.metrics.evidencias),
      },
    }]));
  }

  if (state.checklist.length > 0) {
    specs.push(spec(OTIMIZACAO_SHEET_TABS.checklist, state.checklist.map((item) => ({
      keyHeaders: ["ID cliente", "Etapa", "Tarefa"],
      values: {
        "ID cliente": code,
        "Etapa": item.stage,
        "Tarefa": item.label,
        "Responsavel": text(item.responsibleName),
        "Status": OTIMIZACAO_TASK_LABELS[item.status] ?? item.status,
        "Data de criacao": dateOnly(item.createdAt),
        "Prazo": dateOnly(item.dueDate),
        "Data de conclusao": dateOnly(item.completedAt),
        "Evidencia/link": text(item.evidenceUrl),
        "Observacao": text(item.note),
      },
    }))));
  }

  const financeiroRows: SheetRowInput[] = [
    ...state.contractPayments.map((payment) => ({
      keyHeaders: ["ID lancamento"],
      values: {
        "ID lancamento": payment.id,
        "ID cliente": code,
        "Empresa": p.companyName,
        "Servico": OTIMIZACAO_SERVICE_NAME,
        "Valor contratado": sheetMoney(p.contractedAmount),
        "Valor recebido": payment.status === "pago" ? sheetMoney(payment.amount) : "",
        "Data de vencimento": dateOnly(payment.dueDate),
        "Data de pagamento": dateOnly(payment.paidAt),
        "Forma de pagamento": text(payment.method),
        "Status": payment.status,
        "Comprovante/link": text(payment.paymentLink),
        "Observacoes": payment.installmentNumber
          ? `Parcela ${payment.installmentNumber}${payment.installments ? `/${payment.installments}` : ""} do contrato`
          : "Contrato",
      },
    })),
    ...state.monthlyCharges.map((charge) => ({
      keyHeaders: ["ID lancamento"],
      values: {
        "ID lancamento": `${code}-mensal-${charge.period}`,
        "ID cliente": code,
        "Empresa": p.companyName,
        "Servico": `${OTIMIZACAO_SERVICE_NAME} — mensal ${charge.period}`,
        "Valor contratado": sheetMoney(charge.amount),
        "Valor recebido": charge.status === "pago" ? sheetMoney(charge.amount) : "",
        "Data de vencimento": dateOnly(charge.dueDate),
        "Data de pagamento": dateOnly(charge.paidAt),
        "Forma de pagamento": text(charge.method),
        "Status": charge.status,
        "Comprovante/link": text(charge.paymentLink),
        "Observacoes": "Plano mensal recorrente",
      },
    })),
  ];
  if (financeiroRows.length > 0) {
    specs.push(spec(OTIMIZACAO_SHEET_TABS.financeiro, financeiroRows));
  }

  if (state.monthlyCharges.length > 0 || p.monthlyPlanStatus === "ativo") {
    const periods = new Set([
      ...state.monthlyCharges.map((c) => c.period),
      ...state.monthlyTasks.map((t) => t.period),
    ]);
    specs.push(spec(OTIMIZACAO_SHEET_TABS.mensal, [...periods].sort().map((period) => {
      const charge = state.monthlyCharges.find((c) => c.period === period);
      const tasks = state.monthlyTasks.filter((t) => t.period === period);
      return {
        keyHeaders: ["ID cliente", "Periodo"],
        values: {
          "ID cliente": code,
          "Empresa": p.companyName,
          "Periodo": period,
          "Plano mensal": MONTHLY_PLAN_LABELS[p.monthlyPlanStatus] ?? p.monthlyPlanStatus,
          "Valor mensal": sheetMoney(charge?.amount ?? p.monthlyAmount),
          "Dia da cobranca": p.monthlyDay ? String(p.monthlyDay) : "",
          "Status da cobranca": text(charge?.status),
          "Data de pagamento": dateOnly(charge?.paidAt),
          "Tarefas do mes concluidas": String(tasks.filter((t) => t.status === "concluida").length),
          "Tarefas do mes total": String(tasks.length),
          "Observacoes": "",
        },
      };
    })));
  }

  return specs;
}

/** Cobranças mensais também na planilha financeira (Pagamentos). */
export function monthlyChargePayments(state: OtimizacaoSheetState): PaymentSheetState[] {
  return state.monthlyCharges.map((charge) => ({
    id: `otimizacao-${state.project.code}-${charge.period}`,
    contractId: null,
    companyName: state.project.companyName,
    amount: charge.amount,
    method: charge.method,
    gateway: null,
    paymentLink: charge.paymentLink,
    status: charge.status,
    dueDate: charge.dueDate,
    paidAt: charge.paidAt,
    origin: `Otimização Google mensal ${charge.period} (${state.project.code})`,
  }));
}

export { ONBOARDING_FIELDS };
