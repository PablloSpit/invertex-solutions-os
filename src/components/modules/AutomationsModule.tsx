"use client";
import { plural } from "@/lib/domain/plural";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  RULE_META, normalizeRuleConfig, ruleMeta, type RuleKey,
} from "@/lib/domain/automations";
import {
  Button, ConfirmDialog, DataTable, EmptyState, ErrorState, Field,
  LoadingState, PageHeader, StatCard, StatusBadge, Tabs, TextInput, Toast,
  useToast,
} from "@/components/ui";

/**
 * Tela /automacoes: só as regras fixas A–I (liga/desliga, condições,
 * simular, executar com confirmação) e o histórico delas.
 * Monitoramento de sites mora no InVertex Monitor e regras por
 * evento em Regras de automação (26/12/2026) — nada misturado aqui.
 * Nenhuma ação externa automática: só tarefa, notificação interna e
 * oportunidade para revisão humana.
 */

interface RuleRow {
  key: RuleKey; name: string; description: string;
  enabled: boolean; config: Record<string, unknown>; updated_at: string;
}
interface RunRow {
  id: string; rule_key: RuleKey; status: string;
  entity_type: string | null; entity_id: string | null;
  detail: { actions?: string[]; results?: string[] } | null;
  attempts: number; error_message: string | null;
  created_at: string; finished_at: string | null;
}
interface Summary {
  ruleKey: RuleKey; evaluated: number; acted: number; skipped: number;
  errors: number; simulated: number; note?: string;
}
interface AutomationsData {
  canEdit: boolean; rules: RuleRow[]; runs: RunRow[];
}

const RUN_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "neutral" | "info" }> = {
  concluido: { label: "Concluído", tone: "ok" },
  simulacao: { label: "Simulação", tone: "info" },
  erro: { label: "Erro", tone: "danger" },
  ignorado_duplicado: { label: "Duplicado ignorado", tone: "warn" },
};

function fmtDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await response.json().catch(() => null) as
    (T & { ok?: boolean; error?: string }) | null;
  if (!response.ok || !body || body.ok === false) {
    throw new Error(body?.error ?? "Falha na comunicação com o servidor.");
  }
  return body;
}

export function AutomationsModule() {
  const [data, setData] = useState<AutomationsData | null>(null);
  const [part, setPart] = useState<"regras" | "historico">("regras");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({});
  const [summaries, setSummaries] = useState<Summary[] | null>(null);
  const [summariesDryRun, setSummariesDryRun] = useState(false);
  const [confirmRun, setConfirmRun] = useState<RuleKey | "todas" | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const { toast, showToast } = useToast();

  const applyData = useCallback((result: AutomationsData) => {
    setData(result);
    setLoadError(null);
    const nextDrafts: Record<string, Record<string, string>> = {};
    for (const rule of result.rules) {
      const config = normalizeRuleConfig(rule.key, rule.config);
      nextDrafts[rule.key] = Object.fromEntries(
        Object.entries(config).map(([field, value]) => [field, String(value)]));
    }
    setDrafts(nextDrafts);
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      applyData(await api<AutomationsData>("/api/automations"));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Falha ao carregar.");
    } finally {
      setLoading(false);
    }
  }, [applyData]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await api<AutomationsData>("/api/automations");
        if (!cancelled) applyData(result);
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Falha ao carregar.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [applyData]);

  const rulesByKey = useMemo(() => {
    const map = new Map<RuleKey, RuleRow>();
    for (const rule of data?.rules ?? []) map.set(rule.key, rule);
    return map;
  }, [data]);

  async function patchRule(key: RuleKey, patch: { enabled?: boolean; config?: Record<string, number> }) {
    setBusy(`patch:${key}`);
    try {
      await api("/api/automations", {
        method: "PATCH", body: JSON.stringify({ key, ...patch }),
      });
      showToast("Regra atualizada.");
      await reload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Falha ao atualizar a regra.", "error");
    } finally {
      setBusy(null);
    }
  }

  function saveConfig(key: RuleKey) {
    const draft = drafts[key] ?? {};
    const config: Record<string, number> = {};
    for (const field of ruleMeta(key).configFields) {
      const value = Number(draft[field.field]);
      if (!Number.isInteger(value)) {
        showToast(`${field.label} deve ser um número inteiro.`, "error");
        return;
      }
      config[field.field] = value;
    }
    void patchRule(key, { config });
  }

  async function run(dryRun: boolean, ruleKey?: RuleKey) {
    setBusy(dryRun ? `sim:${ruleKey ?? "todas"}` : `run:${ruleKey ?? "todas"}`);
    setRunError(null);
    try {
      const result = await api<{ result: { summaries: Summary[] } }>(
        "/api/automations/run", {
          method: "POST",
          body: JSON.stringify({ dryRun, ruleKey: ruleKey ?? null }),
        });
      setSummaries(result.result.summaries);
      setSummariesDryRun(dryRun);
      showToast(dryRun
        ? "Simulação concluída. Nenhuma ação foi executada."
        : "Execução concluída. Veja o resumo e o histórico.");
      setConfirmRun(null);
      await reload();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Falha na execução.";
      if (dryRun) showToast(message, "error");
      else setRunError(message);
    } finally {
      setBusy(null);
    }
  }

  const canEdit = data?.canEdit ?? false;

  return (
    <div className="page">
      <PageHeader
        title="Automações"
        actions={(
          <>
            <Button variant="secondary" loading={busy === "sim:todas"}
              disabled={loading || !data}
              onClick={() => void run(true)}>
              Simular todas
            </Button>
            <Button loading={busy === "run:todas"}
              disabled={loading || !data || !canEdit}
              onClick={() => setConfirmRun("todas")}>
              Executar ligadas agora
            </Button>
          </>
        )}
      />
      <Toast message={toast?.message ?? null} tone={toast?.tone} />
      <p className="note" role="note">
        Só tarefa e aviso internos. Nunca mensagem, cobrança ou publicação.
      </p>

      {loading && <LoadingState />}
      {!loading && loadError && (
        <ErrorState text={loadError} onRetry={() => void reload()} />
      )}

      {!loading && data && (
        <>
          {summaries && (
            <section className="card" aria-live="polite">
              <div className="card-head">
                <h2 className="section-title">
                  {summariesDryRun ? "Resultado da simulação" : "Resultado da execução"}
                </h2>
              </div>
              <ul className="rows">
                {summaries.map((summary) => {
                  const meta = ruleMeta(summary.ruleKey);
                  return (
                    <li className="row" key={summary.ruleKey}>
                      <span>
                        <strong>{meta.letter} · {meta.name}</strong>
                        <br />
                        <small>
                          {plural(summary.evaluated, "caso encontrado", "casos encontrados")}
                          {summariesDryRun
                            ? ` · ${plural(summary.simulated, "ação prevista", "ações previstas")}, nada executado`
                            : ` · ${plural(summary.acted, "executado", "executados")} · ${plural(summary.skipped, "já existia", "já existiam")} · ${plural(summary.errors, "erro", "erros")}`}
                          {summary.note ? ` · ${summary.note}` : ""}
                        </small>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <div className="grid" aria-label="Resumo das automações">
            <StatCard label="Regras" value={String(RULE_META.length)} />
            <StatCard label="Ligadas" value={String(data.rules.filter((rule) => rule.enabled).length)} />
            <StatCard label="Desligadas" value={String(RULE_META.length - data.rules.filter((rule) => rule.enabled).length)} />
          </div>
          <Tabs label="Automações" value={part} onChange={setPart} tabs={[
            { id: "regras", label: "Regras", count: RULE_META.length },
            { id: "historico", label: "Histórico", count: data.runs.length },
          ]} />
          {part === "regras" && (
          <>
          <div className="grid">
            {RULE_META.map((meta) => {
              const rule = rulesByKey.get(meta.key);
              return (
                <details className="card" key={meta.key}>
                  <summary className="acc-summary" style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", cursor: "pointer" }}>
                    <strong>{meta.letter} · {rule?.name.replace(/^[A-I] · /, "") ?? meta.name}</strong>
                    <StatusBadge tone={rule?.enabled ? "ok" : "neutral"}>
                      {rule ? (rule.enabled ? "Ligada" : "Desligada") : "Não cadastrada"}
                    </StatusBadge>
                  </summary>
                  <p className="note">{rule?.description ?? meta.description}</p>
                  {!rule && (
                    <p className="alert alert-warn">
                      Regra ainda não cadastrada.
                    </p>
                  )}
                  {rule && meta.configFields.map((field) => (
                    <Field key={field.field} label={field.label}
                      hint={`Entre ${field.min} e ${field.max}.`}>
                      <TextInput type="number" inputMode="numeric"
                        min={field.min} max={field.max} step={1}
                        disabled={!canEdit}
                        value={drafts[meta.key]?.[field.field] ?? ""}
                        onChange={(event) => setDrafts((current) => ({
                          ...current,
                          [meta.key]: {
                            ...(current[meta.key] ?? {}),
                            [field.field]: event.target.value,
                          },
                        }))} />
                    </Field>
                  ))}
                  <div className="actions">
                    {rule && meta.configFields.length > 0 && (
                      <Button variant="secondary" size="sm" disabled={!canEdit}
                        loading={busy === `patch:${meta.key}`}
                        onClick={() => saveConfig(meta.key)}>
                        Salvar condição
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" disabled={!rule}
                      loading={busy === `sim:${meta.key}`}
                      onClick={() => void run(true, meta.key)}>
                      Testar (simular)
                    </Button>
                    <Button variant="ghost" size="sm" disabled={!rule || !canEdit}
                      loading={busy === `run:${meta.key}`}
                      onClick={() => setConfirmRun(meta.key)}>
                      Executar agora
                    </Button>
                    {rule && (
                      <Button
                        variant={rule.enabled ? "danger" : "secondary"} size="sm"
                        disabled={!canEdit}
                        loading={busy === `patch:${meta.key}`}
                        onClick={() => void patchRule(meta.key, { enabled: !rule.enabled })}>
                        {rule.enabled ? "Desligar" : "Ligar"}
                      </Button>
                    )}
                  </div>
                </details>
              );
            })}
          </div>
          {!canEdit && (
            <p className="note">
              Você pode simular e consultar.
            </p>
          )}

          <p className="note">
            <Link href="/monitor">InVertex Monitor</Link> ·{" "}
            <Link href="/regras-automacao">Regras por evento</Link>
          </p>
          </>
          )}

          {part === "historico" && (
          <section className="card">
          <h2 className="section-title">Histórico de execuções e simulações</h2>
          {data.runs.length === 0 ? (
            <EmptyState title="Nenhuma execução ainda"
              text="Simule uma regra para ver aqui o que ela faria, sem executar nada." />
          ) : (
            <DataTable caption="Histórico de execuções das automações"
              columns={["Quando", "Regra", "Status", "Tentativas", "Detalhe"]}>
              {data.runs.map((runRow) => {
                const meta = ruleMeta(runRow.rule_key);
                const status = RUN_STATUS[runRow.status]
                  ?? { label: runRow.status, tone: "neutral" as const };
                return (
                  <tr key={runRow.id}>
                    <td>{fmtDateTime(runRow.created_at)}</td>
                    <td>{meta.letter} · {meta.name}</td>
                    <td><StatusBadge tone={status.tone}>{status.label}</StatusBadge></td>
                    <td>{runRow.attempts}</td>
                    <td>
                      <small>
                        {(runRow.detail?.results ?? runRow.detail?.actions ?? [])
                          .join(" ")}
                        {runRow.error_message && runRow.status === "erro"
                          ? ` Erro: ${runRow.error_message}` : ""}
                      </small>
                    </td>
                  </tr>
                );
              })}
            </DataTable>
          )}
          </section>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirmRun !== null}
        title="Executar automação agora?"
        text={confirmRun === "todas"
          ? "Executa as regras ligadas: cria tarefas, notificações internas e oportunidades de revisão. Nenhuma mensagem ou cobrança é enviada. Rodar de novo não duplica."
          : `Executa a regra ${confirmRun ? ruleMeta(confirmRun).letter : ""} se ela estiver ligada. Nenhuma ação externa. Rodar de novo não duplica.`}
        confirmLabel="Executar"
        loading={busy?.startsWith("run:") ?? false}
        onConfirm={() => void run(false, confirmRun === "todas" ? undefined : confirmRun ?? undefined)}
        error={runError}
        onCancel={() => { setConfirmRun(null); setRunError(null); }}
      />
    </div>
  );
}
