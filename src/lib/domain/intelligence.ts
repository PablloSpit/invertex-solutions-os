import {
  canModule, type PermissionModule, type RolePermissionRow,
} from "./permissions.ts";
import type { AppRole } from "./types.ts";
import {
  addDays, formatBRLCents, isValidDay, saoPauloDay,
} from "./reports.ts";

/**
 * InVertex Intelligence (Fase 3) — consulta estruturada sobre dados
 * reais, SEM IA generativa: catálogo fechado de perguntas, cálculo no
 * backend sobre o Supabase com sessão/RLS e resposta com período,
 * filtros, fonte e limitações. A parte generativa fica "pendente de
 * configuração" até os sócios configurarem um provedor — nunca se
 * simula IA nem se inventa número. Nenhuma ação externa é executada:
 * pedido de ação responde que exige confirmação e para por aí.
 */

export const AI_PROVIDER_STATUS = "pendente de configuração" as const;

export type IntelligenceQuestionKey =
  | "leads_sem_contato" | "propostas_pendentes" | "contratos_a_vencer"
  | "projetos_atrasados" | "tarefas_atrasadas" | "chamados_criticos"
  | "receita_recebida" | "despesas" | "rentabilidade_disponivel"
  | "oportunidades";

export type IntelligenceFilterKind = "days" | "period";

export interface IntelligenceQuestion {
  key: IntelligenceQuestionKey;
  label: string;
  description: string;
  /** Módulo fonte: exige view dele além de intelligence.view. */
  module: PermissionModule;
  source: string;
  limitations: string;
  filters: IntelligenceFilterKind[];
  defaultDays?: number;
}

export const INTELLIGENCE_QUESTIONS: IntelligenceQuestion[] = [
  {
    key: "leads_sem_contato", label: "Leads sem contato",
    description: "Leads ativos sem contato registrado há X dias.",
    module: "leads", source: "leads",
    limitations: "Usa a data do último contato (ou a de criação, se nunca houve contato). Lead fechado, bloqueado, arquivado ou sem interesse fica fora.",
    filters: ["days"], defaultDays: 7,
  },
  {
    key: "propostas_pendentes", label: "Propostas pendentes",
    description: "Propostas enviadas aguardando decisão.",
    module: "propostas", source: "proposals",
    limitations: "Só status enviada; valor é o total registrado da proposta, não venda.",
    filters: [],
  },
  {
    key: "contratos_a_vencer", label: "Contratos a vencer",
    description: "Contratos com término nos próximos X dias.",
    module: "contratos", source: "contracts",
    limitations: "Usa ends_on registrado; contrato sem data de término não aparece. Cancelado fica fora.",
    filters: ["days"], defaultDays: 30,
  },
  {
    key: "projetos_atrasados", label: "Projetos atrasados",
    description: "Projetos com prazo vencido e não entregues.",
    module: "projetos", source: "projects",
    limitations: "Usa due_on registrado; projeto sem prazo não conta como atrasado.",
    filters: [],
  },
  {
    key: "tarefas_atrasadas", label: "Tarefas atrasadas",
    description: "Tarefas com prazo vencido e não concluídas.",
    module: "tarefas", source: "tasks",
    limitations: "Usa due_at registrado; tarefa excluída ou cancelada fica fora.",
    filters: [],
  },
  {
    key: "chamados_criticos", label: "Chamados críticos",
    description: "Chamados de prioridade crítica ainda abertos.",
    module: "atendimento", source: "support_tickets",
    limitations: "Só prioridade crítica em aberto/em atendimento/aguardando cliente.",
    filters: [],
  },
  {
    key: "receita_recebida", label: "Receita recebida no período",
    description: "Pagamentos pagos (baixa) no período, valor líquido.",
    module: "financeiro", source: "payments",
    limitations: "Usa paid_at e valor líquido (net_amount ou amount − taxa). Pagamento sem baixa não entra.",
    filters: ["period"],
  },
  {
    key: "despesas", label: "Despesas no período",
    description: "Despesas registradas no período, por categoria.",
    module: "financeiro", source: "costs",
    limitations: "Usa incurred_at; despesa não registrada no sistema não existe para a consulta.",
    filters: ["period"],
  },
  {
    key: "rentabilidade_disponivel", label: "Saldo disponível do período",
    description: "Recebido líquido menos despesas registradas no período.",
    module: "financeiro", source: "payments + costs",
    limitations: "Saldo recebido − despesas registradas; não é lucro. Percentuais e rateios seguem [DEFINIR] pelos sócios. Sem receita ou sem despesa registrada, o dado é insuficiente para concluir.",
    filters: ["period"],
  },
  {
    key: "oportunidades", label: "Oportunidades e clientes sem contato",
    description: "Oportunidades abertas e clientes ativos sem contato há X dias.",
    module: "clientes", source: "opportunities + clients",
    limitations: "Valor de oportunidade é estimativa registrada (rotulada), não receita. Cliente sem contato usa a data do último contato registrada.",
    filters: ["days"], defaultDays: 60,
  },
];

export const questionByKey = (
  key: string,
): IntelligenceQuestion | undefined =>
  INTELLIGENCE_QUESTIONS.find((question) => question.key === key);

/** Intelligence view + view do módulo fonte (override do banco vale). */
export function canAskQuestion(
  role: AppRole,
  question: IntelligenceQuestion,
  overrides?: RolePermissionRow[],
): boolean {
  return canModule(role, "intelligence", "view", overrides)
    && canModule(role, question.module, "view", overrides);
}

export interface IntelligenceFilters {
  days: number | null;
  from: string | null;
  to: string | null;
}

/**
 * Só aceita filtro conhecido e seguro (dias/período). Qualquer outra
 * chave é descartada antes de consultar e de registrar em
 * intelligence_queries — nada sensível é gravado.
 */
export function sanitizeIntelligenceFilters(
  question: IntelligenceQuestion,
  input: unknown,
  now: Date = new Date(),
): { filters: IntelligenceFilters; error?: string } {
  const raw = (input && typeof input === "object")
    ? input as Record<string, unknown> : {};
  const filters: IntelligenceFilters = { days: null, from: null, to: null };
  if (question.filters.includes("days")) {
    const days = Number(raw.days ?? question.defaultDays ?? 7);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      return { filters, error: "Dias deve ser um número inteiro entre 1 e 365." };
    }
    filters.days = days;
  }
  if (question.filters.includes("period")) {
    const today = saoPauloDay(now);
    const from = typeof raw.from === "string" && raw.from ? raw.from : null;
    const to = typeof raw.to === "string" && raw.to ? raw.to : null;
    if ((from && !isValidDay(from)) || (to && !isValidDay(to))) {
      return { filters, error: "Período inválido: use datas no formato AAAA-MM-DD." };
    }
    filters.to = to ?? today;
    filters.from = from ?? addDays(filters.to, -29);
    if (filters.from > filters.to) {
      return { filters, error: "Período inválido: a data inicial é maior que a final." };
    }
  }
  return { filters };
}

const ACTION_VERBS = [
  "enviar", "envie", "manda", "mandar", "excluir", "exclui", "apagar",
  "apaga", "criar", "crie", "alterar", "altere", "editar", "edite",
  "atualizar", "atualize", "aprovar", "aprove", "cancelar", "cancele",
  "cobrar", "cobre", "publicar", "publique", "postar", "poste",
  "agendar", "agende", "executar", "execute", "disparar", "dispare",
];

/**
 * Pedido de ação (texto livre ou campo action) nunca é executado pela
 * consulta: a resposta exige confirmação humana no módulo próprio.
 */
export function detectActionRequest(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const raw = body as Record<string, unknown>;
  if (typeof raw.action === "string" && raw.action.trim()) return true;
  const text = [raw.question, raw.text, raw.prompt]
    .find((value) => typeof value === "string") as string | undefined;
  if (!text) return false;
  const normalized = text.toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return ACTION_VERBS.some((verb) =>
    new RegExp(`\\b${verb}\\b`).test(normalized));
}

export const ACTION_REQUIRES_CONFIRMATION =
  "Isso é uma ação, não uma consulta: nada foi executado. "
  + "Ação externa ou alteração de registro exige confirmação humana "
  + "no módulo próprio do sistema.";

export interface IntelligenceRow {
  name: string;
  status: string;
  date: string | null;
  value: string | null;
}

export interface IntelligenceAnswer {
  questionKey: IntelligenceQuestionKey;
  answer: string;
  period: { from: string; to: string } | null;
  filters: IntelligenceFilters;
  source: string;
  limitations: string;
  rows: IntelligenceRow[];
  resultCount: number;
  insufficientData: boolean;
  aiProvider: typeof AI_PROVIDER_STATUS;
  requiresConfirmation: false;
}

export const MAX_INTELLIGENCE_ROWS = 50;

/** Frase-resposta de contagem: zero é zero real, nunca inventado. */
export function countAnswer(
  count: number, singular: string, plural: string, context: string,
): string {
  if (count === 0) return `Nenhum registro encontrado: 0 ${plural} ${context}.`;
  return `${count} ${count === 1 ? singular : plural} ${context}.`;
}

/**
 * Rentabilidade disponível: sem receita OU sem despesa registrada no
 * período, declara dado insuficiente em vez de concluir saldo/lucro.
 */
export function profitabilityAnswer(input: {
  receivedCents: number;
  receivedCount: number;
  costsCents: number;
  costsCount: number;
}): { answer: string; insufficientData: boolean } {
  const received = formatBRLCents(input.receivedCents);
  const costs = formatBRLCents(input.costsCents);
  if (input.receivedCount === 0 || input.costsCount === 0) {
    const missing = input.receivedCount === 0 && input.costsCount === 0
      ? "nenhum pagamento pago e nenhuma despesa registrados"
      : input.receivedCount === 0
        ? "nenhum pagamento pago registrado"
        : "nenhuma despesa registrada";
    return {
      insufficientData: true,
      answer: `Dados insuficientes no período: ${missing} `
        + `(recebido ${received} em ${input.receivedCount} pagamento(s); `
        + `despesas ${costs} em ${input.costsCount} registro(s)). `
        + "Sem os dois lados registrados não dá para concluir saldo nem rentabilidade.",
    };
  }
  const balance = formatBRLCents(input.receivedCents - input.costsCents);
  return {
    insufficientData: false,
    answer: `Recebido líquido de ${received} (${input.receivedCount} pagamento(s)) `
      + `menos despesas de ${costs} (${input.costsCount} registro(s)) `
      + `= saldo de ${balance} no período. Saldo não é lucro; `
      + "percentuais seguem [DEFINIR] pelos sócios.",
  };
}

/** Receita/despesa vazia: declara ausência de registro, sem inventar. */
export function moneyAnswer(input: {
  label: string;
  cents: number;
  count: number;
}): { answer: string; insufficientData: boolean } {
  if (input.count === 0) {
    return {
      insufficientData: true,
      answer: `Dados insuficientes: nenhum registro de ${input.label} no período `
        + `(${formatBRLCents(0)} nos registros consultados). `
        + "Não dá para distinguir zero real de falta de lançamento.",
    };
  }
  return {
    insufficientData: false,
    answer: `${input.label[0].toUpperCase()}${input.label.slice(1)} de `
      + `${formatBRLCents(input.cents)} em ${input.count} registro(s) no período.`,
  };
}
