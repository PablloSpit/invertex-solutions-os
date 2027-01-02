import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  ACTION_REQUIRES_CONFIRMATION, AI_PROVIDER_STATUS, MAX_INTELLIGENCE_ROWS,
  canAskQuestion, countAnswer, detectActionRequest, moneyAnswer,
  profitabilityAnswer, questionByKey, sanitizeIntelligenceFilters,
  type IntelligenceAnswer, type IntelligenceFilters,
  type IntelligenceQuestion, type IntelligenceRow,
} from "@/lib/domain/intelligence";
import {
  addDays, formatBRL, formatBRLCents, formatDateBR, paymentNetCents,
  periodBounds, saoPauloDay, statusLabel, sumBy, moneyToCents,
} from "@/lib/domain/reports";
import { MODULE_LABELS, canModule } from "@/lib/domain/permissions";
import { clientNames } from "@/lib/server/reports";
import {
  loadRoleOverrides, loadSessionProfile,
  type SessionProfile,
} from "@/lib/server/permissions";
import type { SupabaseClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * InVertex Intelligence: consulta estruturada (catálogo fechado) sobre
 * dados reais, calculada no backend com a sessão do usuário (RLS).
 * Exige intelligence.view + view do módulo fonte. Sem IA generativa:
 * aiProvider vai "pendente de configuração" e nada é simulado. Pedido
 * de ação não executa — responde que exige confirmação. Toda consulta
 * é registrada em intelligence_queries sem dado sensível.
 */

const MONEY_FETCH_LIMIT = 5000;

interface RunResult {
  answer: string;
  rows: IntelligenceRow[];
  resultCount: number;
  insufficientData: boolean;
  period: { from: string; to: string } | null;
}

async function runQuestion(
  supabase: SupabaseClient,
  question: IntelligenceQuestion,
  filters: IntelligenceFilters,
): Promise<RunResult> {
  const now = new Date();
  const nowIso = now.toISOString();
  const today = saoPauloDay(now);
  const days = filters.days ?? question.defaultDays ?? 7;
  const cutoffIso = new Date(now.getTime() - days * 86_400_000).toISOString();

  switch (question.key) {
    case "leads_sem_contato": {
      const { data, count } = await supabase.from("leads")
        .select("company_name,status,city,niche,last_contact_at,created_at",
          { count: "exact" })
        .not("status", "in", "(fechado,bloqueado,arquivado,sem_interesse,nunca_abordar)")
        .or(`last_contact_at.lt.${cutoffIso},and(last_contact_at.is.null,created_at.lt.${cutoffIso})`)
        .order("created_at", { ascending: true })
        .limit(MAX_INTELLIGENCE_ROWS);
      const rows = (data ?? []).map((row) => ({
        name: row.company_name,
        status: statusLabel(row.status),
        date: row.last_contact_at ?? row.created_at,
        value: [row.city, row.niche].filter(Boolean).join(" · ") || null,
      }));
      return {
        answer: countAnswer(count ?? rows.length, "lead ativo", "leads ativos",
          `sem contato registrado há mais de ${days} dia(s)`),
        rows, resultCount: count ?? rows.length, insufficientData: false,
        period: { from: addDays(today, -days), to: today },
      };
    }
    case "propostas_pendentes": {
      const { data, count } = await supabase.from("proposals")
        .select("title,status,total_amount,valid_until,client_id,created_at",
          { count: "exact" })
        .eq("status", "enviada").is("deleted_at", null)
        .order("valid_until", { ascending: true, nullsFirst: false })
        .limit(MAX_INTELLIGENCE_ROWS);
      const names = await clientNames(supabase, (data ?? []).map((r) => r.client_id));
      const rows = (data ?? []).map((row) => ({
        name: row.client_id && names.get(row.client_id)
          ? `${row.title} — ${names.get(row.client_id)}` : row.title,
        status: statusLabel(row.status),
        date: row.valid_until ?? row.created_at,
        value: formatBRL(row.total_amount),
      }));
      return {
        answer: countAnswer(count ?? rows.length, "proposta enviada",
          "propostas enviadas", "aguardando decisão"),
        rows, resultCount: count ?? rows.length, insufficientData: false,
        period: { from: today, to: today },
      };
    }
    case "contratos_a_vencer": {
      const until = addDays(today, days);
      const { data, count } = await supabase.from("contracts")
        .select("status,total_amount,ends_on,client_id", { count: "exact" })
        .neq("status", "cancelado")
        .gte("ends_on", today).lte("ends_on", until)
        .order("ends_on", { ascending: true })
        .limit(MAX_INTELLIGENCE_ROWS);
      const names = await clientNames(supabase, (data ?? []).map((r) => r.client_id));
      const rows = (data ?? []).map((row) => ({
        name: (row.client_id && names.get(row.client_id)) || "Contrato sem cliente vinculado",
        status: statusLabel(row.status),
        date: row.ends_on,
        value: formatBRL(row.total_amount),
      }));
      return {
        answer: countAnswer(count ?? rows.length, "contrato", "contratos",
          `vencendo entre ${formatDateBR(today)} e ${formatDateBR(until)}`),
        rows, resultCount: count ?? rows.length, insufficientData: false,
        period: { from: today, to: until },
      };
    }
    case "projetos_atrasados": {
      const { data, count } = await supabase.from("projects")
        .select("name,status,product,due_on,client_id", { count: "exact" })
        .not("status", "in", "(entregue,arquivado)")
        .lt("due_on", today)
        .order("due_on", { ascending: true })
        .limit(MAX_INTELLIGENCE_ROWS);
      const names = await clientNames(supabase, (data ?? []).map((r) => r.client_id));
      const rows = (data ?? []).map((row) => ({
        name: row.client_id && names.get(row.client_id)
          ? `${row.name} — ${names.get(row.client_id)}` : row.name,
        status: statusLabel(row.status),
        date: row.due_on,
        value: row.product ?? null,
      }));
      return {
        answer: countAnswer(count ?? rows.length, "projeto", "projetos",
          `com prazo vencido antes de ${formatDateBR(today)} e não entregues`),
        rows, resultCount: count ?? rows.length, insufficientData: false,
        period: { from: today, to: today },
      };
    }
    case "tarefas_atrasadas": {
      const { data, count } = await supabase.from("tasks")
        .select("title,status,priority,due_at,client_id", { count: "exact" })
        .not("status", "in", "(concluida,cancelada)")
        .is("deleted_at", null).lt("due_at", nowIso)
        .order("due_at", { ascending: true })
        .limit(MAX_INTELLIGENCE_ROWS);
      const rows = (data ?? []).map((row) => ({
        name: row.title,
        status: statusLabel(row.status),
        date: row.due_at,
        value: `Prioridade ${statusLabel(row.priority).toLowerCase()}`,
      }));
      return {
        answer: countAnswer(count ?? rows.length, "tarefa", "tarefas",
          "com prazo vencido e não concluídas"),
        rows, resultCount: count ?? rows.length, insufficientData: false,
        period: { from: today, to: today },
      };
    }
    case "chamados_criticos": {
      const { data, count } = await supabase.from("support_tickets")
        .select("number,subject,status,category,sla_due_at,client_id,created_at",
          { count: "exact" })
        .eq("priority", "critica")
        .in("status", ["aberto", "em_atendimento", "aguardando_cliente"])
        .is("deleted_at", null)
        .order("sla_due_at", { ascending: true, nullsFirst: false })
        .limit(MAX_INTELLIGENCE_ROWS);
      const names = await clientNames(supabase, (data ?? []).map((r) => r.client_id));
      const rows = (data ?? []).map((row) => ({
        name: `${row.number} — ${row.subject}`
          + (names.get(row.client_id) ? ` (${names.get(row.client_id)})` : ""),
        status: statusLabel(row.status),
        date: row.sla_due_at ?? row.created_at,
        value: row.category,
      }));
      return {
        answer: countAnswer(count ?? rows.length, "chamado crítico",
          "chamados críticos", "ainda abertos"),
        rows, resultCount: count ?? rows.length, insufficientData: false,
        period: { from: today, to: today },
      };
    }
    case "receita_recebida":
    case "despesas":
    case "rentabilidade_disponivel": {
      const from = filters.from ?? addDays(today, -29);
      const to = filters.to ?? today;
      const { startIso, endExclusiveIso } = periodBounds({ from, to });
      const [paymentsResult, costsResult] = await Promise.all([
        question.key === "despesas"
          ? Promise.resolve({ data: [] as never[] })
          : supabase.from("payments")
            .select("amount,fee_amount,net_amount,status,method,paid_at,client_id")
            .eq("status", "pago")
            .gte("paid_at", startIso).lt("paid_at", endExclusiveIso)
            .order("paid_at", { ascending: false })
            .limit(MONEY_FETCH_LIMIT),
        question.key === "receita_recebida"
          ? Promise.resolve({ data: [] as never[] })
          : supabase.from("costs")
            .select("category,amount,incurred_at")
            .gte("incurred_at", from).lte("incurred_at", to)
            .order("incurred_at", { ascending: false })
            .limit(MONEY_FETCH_LIMIT),
      ]);
      const payments = paymentsResult.data ?? [];
      const costs = costsResult.data ?? [];
      const receivedCents = payments.reduce(
        (total, row) => total + paymentNetCents(row), 0);
      const costsCents = costs.reduce(
        (total, row) => total + moneyToCents(row.amount), 0);

      if (question.key === "receita_recebida") {
        const { answer, insufficientData } = moneyAnswer({
          label: "receita recebida líquida",
          cents: receivedCents, count: payments.length,
        });
        const names = await clientNames(
          supabase, payments.slice(0, MAX_INTELLIGENCE_ROWS).map((r) => r.client_id));
        return {
          answer, insufficientData,
          rows: payments.slice(0, MAX_INTELLIGENCE_ROWS).map((row) => ({
            name: (row.client_id && names.get(row.client_id))
              || "Pagamento sem cliente vinculado",
            status: statusLabel(row.status),
            date: row.paid_at,
            value: formatBRLCents(paymentNetCents(row)),
          })),
          resultCount: payments.length,
          period: { from, to },
        };
      }
      if (question.key === "despesas") {
        const { answer, insufficientData } = moneyAnswer({
          label: "despesas", cents: costsCents, count: costs.length,
        });
        const byCategory = sumBy(costs, (row) => row.category,
          (row) => moneyToCents(row.amount));
        return {
          answer: byCategory.length
            ? `${answer} Maior categoria: ${byCategory[0].label} `
              + `(${formatBRLCents(byCategory[0].cents)}).`
            : answer,
          insufficientData,
          rows: costs.slice(0, MAX_INTELLIGENCE_ROWS).map((row) => ({
            name: row.category, status: "Registrada",
            date: row.incurred_at, value: formatBRL(row.amount),
          })),
          resultCount: costs.length,
          period: { from, to },
        };
      }
      const { answer, insufficientData } = profitabilityAnswer({
        receivedCents, receivedCount: payments.length,
        costsCents, costsCount: costs.length,
      });
      const byCategory = sumBy(costs, (row) => row.category,
        (row) => moneyToCents(row.amount));
      return {
        answer, insufficientData,
        rows: [
          {
            name: "Recebido líquido", status: `${payments.length} pagamento(s)`,
            date: null, value: formatBRLCents(receivedCents),
          },
          {
            name: "Despesas registradas", status: `${costs.length} registro(s)`,
            date: null, value: formatBRLCents(costsCents),
          },
          ...byCategory.slice(0, MAX_INTELLIGENCE_ROWS - 2).map((group) => ({
            name: `Despesa: ${group.label}`,
            status: `${group.count} registro(s)`,
            date: null, value: formatBRLCents(group.cents),
          })),
        ],
        resultCount: payments.length + costs.length,
        period: { from, to },
      };
    }
    case "oportunidades": {
      const [opportunities, staleClients] = await Promise.all([
        supabase.from("opportunities")
          .select("title,kind,status,estimated_amount,due_on,client_id",
            { count: "exact" })
          .in("status", ["aberta", "em_contato"])
          .order("due_on", { ascending: true, nullsFirst: false })
          .limit(MAX_INTELLIGENCE_ROWS),
        supabase.from("clients")
          .select("company_name,status,last_contact_at,created_at",
            { count: "exact" })
          .eq("status", "active").is("deleted_at", null)
          .or(`last_contact_at.lt.${cutoffIso},and(last_contact_at.is.null,created_at.lt.${cutoffIso})`)
          .order("created_at", { ascending: true })
          .limit(MAX_INTELLIGENCE_ROWS),
      ]);
      const names = await clientNames(
        supabase, (opportunities.data ?? []).map((r) => r.client_id));
      const opportunityRows: IntelligenceRow[] = (opportunities.data ?? [])
        .map((row) => ({
          name: names.get(row.client_id)
            ? `${row.title} — ${names.get(row.client_id)}` : row.title,
          status: statusLabel(row.status),
          date: row.due_on,
          value: row.estimated_amount !== null
            ? `${formatBRL(row.estimated_amount)} (estimativa)` : null,
        }));
      const clientRows: IntelligenceRow[] = (staleClients.data ?? [])
        .map((row) => ({
          name: row.company_name,
          status: "Cliente ativo sem contato",
          date: row.last_contact_at ?? row.created_at,
          value: null,
        }));
      const opportunityCount = opportunities.count ?? opportunityRows.length;
      const clientCount = staleClients.count ?? clientRows.length;
      return {
        answer: `${opportunityCount} oportunidade(s) aberta(s) e `
          + `${clientCount} cliente(s) ativo(s) sem contato registrado `
          + `há mais de ${days} dia(s). Valor de oportunidade é estimativa, não receita.`,
        rows: [...opportunityRows, ...clientRows].slice(0, MAX_INTELLIGENCE_ROWS),
        resultCount: opportunityCount + clientCount,
        insufficientData: false,
        period: { from: addDays(today, -days), to: today },
      };
    }
  }
}

async function recordQuery(
  supabase: SupabaseClient,
  profile: SessionProfile,
  questionKey: string,
  filters: IntelligenceFilters,
  resultCount: number | null,
  insufficientData: boolean,
): Promise<boolean> {
  const { error } = await supabase.from("intelligence_queries").insert({
    profile_id: profile.id,
    question_key: questionKey,
    filters,
    result_count: resultCount,
    insufficient_data: insufficientData,
  });
  return !error;
}

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Sistema sem conexão agora. Tente de novo em instantes." },
      { status: 503 });
  }
  const profile = await loadSessionProfile(supabase);
  if (!profile) {
    return NextResponse.json(
      { ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  const overrides = await loadRoleOverrides(supabase, profile.role);
  if (!canModule(profile.role, "intelligence", "view", overrides)) {
    return NextResponse.json(
      { ok: false, error: "Sem permissão para o Intelligence." },
      { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Corpo inválido: envie JSON com questionKey e filters." },
      { status: 400 });
  }
  const raw = (body && typeof body === "object")
    ? body as Record<string, unknown> : {};

  if (detectActionRequest(body)) {
    await recordQuery(supabase, profile, "acao_requer_confirmacao",
      { days: null, from: null, to: null }, 0, false);
    return NextResponse.json({
      ok: true,
      answer: ACTION_REQUIRES_CONFIRMATION,
      requiresConfirmation: true,
      executed: false,
      aiProvider: AI_PROVIDER_STATUS,
      rows: [], resultCount: 0, insufficientData: false,
    });
  }

  const question = typeof raw.questionKey === "string"
    ? questionByKey(raw.questionKey) : undefined;
  if (!question) {
    return NextResponse.json(
      { ok: false, error: "Pergunta fora do catálogo fechado do Intelligence." },
      { status: 400 });
  }
  if (!canAskQuestion(profile.role, question, overrides)) {
    return NextResponse.json({
      ok: false,
      error: `Sem permissão para ver a fonte desta pergunta `
        + `(${MODULE_LABELS[question.module]}).`,
    }, { status: 403 });
  }
  const { filters, error } = sanitizeIntelligenceFilters(
    question, raw.filters);
  if (error) {
    return NextResponse.json({ ok: false, error }, { status: 400 });
  }

  const result = await runQuestion(supabase, question, filters);
  const historyRecorded = await recordQuery(
    supabase, profile, question.key, filters,
    result.resultCount, result.insufficientData);

  const payload: IntelligenceAnswer & { ok: true; historyRecorded: boolean } = {
    ok: true,
    questionKey: question.key,
    answer: result.answer,
    period: result.period,
    filters,
    source: question.source,
    limitations: question.limitations,
    rows: result.rows.slice(0, MAX_INTELLIGENCE_ROWS),
    resultCount: result.resultCount,
    insufficientData: result.insufficientData,
    aiProvider: AI_PROVIDER_STATUS,
    requiresConfirmation: false,
    historyRecorded,
  };
  return NextResponse.json(payload);
}

/** Histórico das próprias consultas (RLS: só as do usuário). */
export async function GET() {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Sistema sem conexão agora. Tente de novo em instantes." },
      { status: 503 });
  }
  const profile = await loadSessionProfile(supabase);
  if (!profile) {
    return NextResponse.json(
      { ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  const overrides = await loadRoleOverrides(supabase, profile.role);
  if (!canModule(profile.role, "intelligence", "view", overrides)) {
    return NextResponse.json(
      { ok: false, error: "Sem permissão para o Intelligence." },
      { status: 403 });
  }
  const { data, error } = await supabase.from("intelligence_queries")
    .select("id,question_key,filters,result_count,insufficient_data,created_at")
    .eq("profile_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) {
    return NextResponse.json({
      ok: true, history: [],
      warning: "Histórico indisponível: a tabela intelligence_queries "
        + "pode ainda não existir neste ambiente (migration 035).",
    });
  }
  return NextResponse.json({ ok: true, history: data ?? [] });
}
