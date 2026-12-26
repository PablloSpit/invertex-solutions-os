"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AI_PROVIDER_STATUS, INTELLIGENCE_QUESTIONS,
  type IntelligenceAnswer, type IntelligenceQuestionKey,
} from "@/lib/domain/intelligence";
import {
  addDays, formatDateBR, formatDateTimeBR, saoPauloDay,
} from "@/lib/domain/reports";
import {
  Button, DataTable, DateInputBR, EmptyState, ErrorState, Field, LoadingState,
  PageHeader, Select, StatusBadge, TextInput,
} from "@/components/ui";

/**
 * InVertex Intelligence: perguntas fechadas calculadas no servidor
 * sobre dados reais, com período, filtros, fonte e limitações na
 * resposta. IA generativa pendente de configuração — nada simulado.
 */

interface HistoryItem {
  id: string;
  question_key: string;
  filters: { days?: number | null; from?: string | null; to?: string | null };
  result_count: number | null;
  insufficient_data: boolean;
  created_at: string;
}

const questionLabel = (key: string) =>
  INTELLIGENCE_QUESTIONS.find((question) => question.key === key)?.label
  ?? (key === "acao_requer_confirmacao" ? "Ação (não executada)" : key);

export function IntelligenceModule() {
  const today = useMemo(() => saoPauloDay(new Date()), []);
  const [questionKey, setQuestionKey] = useState<IntelligenceQuestionKey>(
    INTELLIGENCE_QUESTIONS[0].key);
  const question = INTELLIGENCE_QUESTIONS.find(
    (item) => item.key === questionKey) ?? INTELLIGENCE_QUESTIONS[0];
  const [days, setDays] = useState(question.defaultDays ?? 7);
  const [from, setFrom] = useState(addDays(today, -29));
  const [to, setTo] = useState(today);
  const [answer, setAnswer] = useState<IntelligenceAnswer | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [historyWarning, setHistoryWarning] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);

  const loadHistory = useCallback(async () => {
    try {
      const response = await fetch("/api/intelligence");
      const payload = await response.json() as {
        ok?: boolean; history?: HistoryItem[]; warning?: string; error?: string;
      };
      if (!payload.ok) throw new Error(payload.error ?? "Falha no histórico.");
      setHistory(payload.history ?? []);
      setHistoryWarning(payload.warning ?? null);
    } catch (err) {
      setHistoryWarning(
        err instanceof Error ? err.message : "Histórico indisponível.");
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void loadHistory(), 0);
    return () => clearTimeout(timer);
  }, [loadHistory]);

  const selectQuestion = (key: IntelligenceQuestionKey) => {
    setQuestionKey(key);
    const next = INTELLIGENCE_QUESTIONS.find((item) => item.key === key);
    if (next?.defaultDays) setDays(next.defaultDays);
    setAnswer(null);
    setError(null);
  };

  const ask = async () => {
    setLoading(true);
    setError(null);
    try {
      const filters: Record<string, unknown> = {};
      if (question.filters.includes("days")) filters.days = days;
      if (question.filters.includes("period")) {
        filters.from = from;
        filters.to = to;
      }
      const response = await fetch("/api/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionKey, filters }),
      });
      const payload = await response.json() as
        { ok?: boolean; error?: string } & Partial<IntelligenceAnswer>;
      if (!payload.ok) throw new Error(payload.error ?? "Consulta recusada.");
      setAnswer(payload as IntelligenceAnswer);
      void loadHistory();
    } catch (err) {
      setAnswer(null);
      setError(err instanceof Error ? err.message : "Falha na consulta.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="page">
      <PageHeader eyebrow="Inteligência" title="InVertex Intelligence"
        help="Perguntas sobre dados reais, com fonte e limitações." />

      <section className="card compact-card" aria-label="Configuração da IA">
        <h2>IA generativa: {AI_PROVIDER_STATUS}</h2>
        <p className="note">
          O que funciona hoje: perguntas fechadas calculadas no servidor
          sobre os registros reais, com fonte e limitações — sem IA.
          O que falta para IA generativa: os sócios escolherem um provedor
          e conectarem a credencial dele (chave nunca vai no chat nem no
          código). Registro da conexão em{" "}
          <Link href="/usuarios">Usuários · Conexões IA</Link>. Enquanto
          isso, nenhuma resposta é simulada e nenhuma ação externa é
          executada por esta tela.
        </p>
      </section>

      <section className="card" aria-label="Perguntas">
        <div className="card-head">
          <h2>Escolha a pergunta</h2>
        </div>
        <div className="actions" role="group" aria-label="Perguntas disponíveis">
          {INTELLIGENCE_QUESTIONS.map((item) => (
            <Button key={item.key} size="sm"
              variant={item.key === questionKey ? "primary" : "secondary"}
              aria-pressed={item.key === questionKey}
              onClick={() => selectQuestion(item.key)}>
              {item.label}
            </Button>
          ))}
        </div>
        <p>{question.description}</p>
        <p className="note">
          Fonte: {question.source}. {question.limitations}
        </p>
        <div className="filters">
          {question.filters.includes("days") && (
            <Field label="Dias">
              <TextInput type="number" min={1} max={365} value={days}
                onChange={(event) => setDays(Number(event.target.value))} />
            </Field>
          )}
          {question.filters.includes("period") && (
            <>
              <Field label="De (dd/mm/aaaa)">
                <DateInputBR aria-label="De (dd/mm/aaaa)" value={from}
                  onValueChange={(iso) => { if (iso) setFrom(iso); }} />
              </Field>
              <Field label="Até (dd/mm/aaaa)">
                <DateInputBR aria-label="Até (dd/mm/aaaa)" value={to}
                  onValueChange={(iso) => { if (iso) setTo(iso); }} />
              </Field>
              <Field label="Atalho de período">
                <Select aria-label="Atalho de período" defaultValue=""
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    if (value) {
                      setTo(today);
                      setFrom(addDays(today, -(value - 1)));
                    }
                  }}>
                  <option value="">Personalizado</option>
                  <option value="7">Últimos 7 dias</option>
                  <option value="30">Últimos 30 dias</option>
                  <option value="90">Últimos 90 dias</option>
                </Select>
              </Field>
            </>
          )}
        </div>
        <div className="actions">
          <Button loading={loading} onClick={() => void ask()}>
            Consultar dados reais
          </Button>
        </div>
      </section>

      {loading && <LoadingState text="Consultando os registros…" />}
      {!loading && error && (
        <ErrorState title="Consulta não realizada" text={error}
          onRetry={() => void ask()} />
      )}
      {!loading && !error && !answer && (
        <EmptyState title="Nenhuma consulta ainda"
          text="Escolha uma pergunta e consulte: a resposta traz período, filtros, fonte e limitações." />
      )}
      {!loading && answer && (
        <section className="card" aria-label="Resposta">
          <div className="card-head">
            <h2>{questionLabel(answer.questionKey)}</h2>
            {answer.insufficientData
              ? <StatusBadge tone="warn">Dados insuficientes</StatusBadge>
              : <StatusBadge tone="ok">{answer.resultCount} registro(s)</StatusBadge>}
          </div>
          <p>{answer.answer}</p>
          <ul className="rows compact-rows">
            <li className="row">
              <span>Período</span>
              <strong>
                {answer.period
                  ? `${formatDateBR(answer.period.from)} a ${formatDateBR(answer.period.to)}`
                  : "Agora"}
              </strong>
            </li>
            <li className="row">
              <span>Filtros</span>
              <strong>
                {[
                  answer.filters.days ? `${answer.filters.days} dia(s)` : null,
                  answer.filters.from && answer.filters.to
                    ? `${formatDateBR(answer.filters.from)} a ${formatDateBR(answer.filters.to)}`
                    : null,
                ].filter(Boolean).join(" · ") || "Sem filtro"}
              </strong>
            </li>
            <li className="row">
              <span>Fonte</span><strong>{answer.source}</strong>
            </li>
            <li className="row">
              <span>IA generativa</span><strong>{answer.aiProvider}</strong>
            </li>
          </ul>
          <p className="note">Limitações: {answer.limitations}</p>
          {answer.rows.length > 0 ? (
            <DataTable caption="Registros da resposta"
              columns={["Nome", "Status", "Data", "Valor"]}>
              {answer.rows.map((row, index) => (
                <tr key={`${row.name}-${index}`}>
                  <td>{row.name}</td>
                  <td>{row.status}</td>
                  <td>{row.date ? formatDateBR(row.date) : "—"}</td>
                  <td>{row.value ?? "—"}</td>
                </tr>
              ))}
            </DataTable>
          ) : (
            <p className="note">
              Nenhum registro na resposta — zero real nos dados consultados.
            </p>
          )}
          {answer.resultCount > answer.rows.length && (
            <p className="note">
              Mostrando {answer.rows.length} de {answer.resultCount} registro(s).
            </p>
          )}
        </section>
      )}

      <section className="card" aria-label="Histórico">
        <div className="card-head">
          <h2>Suas consultas</h2>
        </div>
        {historyLoading && <LoadingState text="Carregando histórico…" />}
        {!historyLoading && historyWarning && (
          <p className="note">{historyWarning}</p>
        )}
        {!historyLoading && !historyWarning && history.length === 0 && (
          <p className="note">Nenhuma consulta registrada ainda.</p>
        )}
        {history.length > 0 && (
          <DataTable caption="Histórico das suas consultas"
            columns={["Pergunta", "Quando", "Resultados", "Dados"]}>
            {history.map((item) => (
              <tr key={item.id}>
                <td>{questionLabel(item.question_key)}</td>
                <td>{formatDateTimeBR(item.created_at)}</td>
                <td>{item.result_count ?? "—"}</td>
                <td>{item.insufficient_data ? "Insuficientes" : "Completos"}</td>
              </tr>
            ))}
          </DataTable>
        )}
      </section>
    </div>
  );
}
