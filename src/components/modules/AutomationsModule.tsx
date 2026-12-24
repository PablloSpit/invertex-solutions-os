"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  RULE_META, normalizeRuleConfig, ruleMeta, validateMonitorUrl,
  type RuleKey,
} from "@/lib/domain/automations";
import { createClient } from "@/lib/supabase/client";
import {
  Button, ConfirmDialog, DataTable, EmptyState, ErrorState, Field,
  LoadingState, PageHeader, Select, StatusBadge, TextInput, Toast,
  useToast,
} from "@/components/ui";

/**
 * Tela /automacoes: regras A–I (liga/desliga, condições, simular,
 * executar com confirmação), histórico de execuções e monitoramento
 * de sites. Cadastro de site pelo cliente do navegador (RLS);
 * execução/simulação/verificação pelas rotas /api/automations.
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
interface SiteRow {
  id: string; name: string; url: string; client_id: string | null;
  active: boolean; check_interval_minutes: number;
  consecutive_failures: number; last_status: string | null;
  last_http_status: number | null; last_checked_at: string | null;
  ssl_expires_at: string | null;
}
interface CheckRow {
  id: string; monitored_site_id: string; checked_at: string; ok: boolean;
  http_status: number | null; response_ms: number | null;
  ssl_valid: boolean | null; ssl_expires_at: string | null;
  error_message: string | null;
}
interface Summary {
  ruleKey: RuleKey; evaluated: number; acted: number; skipped: number;
  errors: number; simulated: number; note?: string;
}
interface AutomationsData {
  canEdit: boolean; rules: RuleRow[]; runs: RunRow[]; sites: SiteRow[];
  checks: CheckRow[]; clients: { id: string; company_name: string }[];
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
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({});
  const [summaries, setSummaries] = useState<Summary[] | null>(null);
  const [summariesDryRun, setSummariesDryRun] = useState(false);
  const [confirmRun, setConfirmRun] = useState<RuleKey | "todas" | null>(null);
  const [siteToDelete, setSiteToDelete] = useState<SiteRow | null>(null);
  const [siteForm, setSiteForm] = useState({
    name: "", url: "", clientId: "", interval: "1440",
  });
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

  const checksBySite = useMemo(() => {
    const map = new Map<string, CheckRow[]>();
    for (const check of data?.checks ?? []) {
      const list = map.get(check.monitored_site_id) ?? [];
      if (list.length < 5) list.push(check);
      map.set(check.monitored_site_id, list);
    }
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
      await reload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Falha na execução.", "error");
    } finally {
      setBusy(null);
      setConfirmRun(null);
    }
  }

  async function createSite() {
    const name = siteForm.name.trim();
    const validated = validateMonitorUrl(siteForm.url);
    if (!name) { showToast("Informe o nome do site.", "error"); return; }
    if (!validated.ok) { showToast(validated.error, "error"); return; }
    const supabase = createClient();
    if (!supabase) { showToast("Sistema não conectado neste ambiente.", "error"); return; }
    setBusy("site:create");
    try {
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await supabase.from("monitored_sites").insert({
        name,
        url: validated.url.toString(),
        client_id: siteForm.clientId || null,
        check_interval_minutes: Number(siteForm.interval),
        active: true,
        created_by: auth.user?.id ?? null,
      });
      if (error) throw new Error(error.message);
      setSiteForm({ name: "", url: "", clientId: "", interval: "1440" });
      showToast("Site cadastrado para monitoramento.");
      await reload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Falha ao cadastrar o site.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function updateSite(site: SiteRow, patch: Record<string, unknown>, message: string) {
    const supabase = createClient();
    if (!supabase) { showToast("Sistema não conectado neste ambiente.", "error"); return; }
    setBusy(`site:${site.id}`);
    try {
      const { error } = await supabase.from("monitored_sites")
        .update(patch).eq("id", site.id);
      if (error) throw new Error(error.message);
      showToast(message);
      await reload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Falha ao atualizar o site.", "error");
    } finally {
      setBusy(null);
      setSiteToDelete(null);
    }
  }

  async function checkSiteNow(site: SiteRow) {
    setBusy(`check:${site.id}`);
    try {
      const result = await api<{
        checks: { results: { ok: boolean; httpStatus: number | null; error: string | null }[] };
      }>("/api/automations/run", {
        method: "POST", body: JSON.stringify({ checkSiteId: site.id }),
      });
      const first = result.checks.results[0];
      showToast(first?.ok
        ? `${site.name} respondeu (HTTP ${first.httpStatus ?? "—"}).`
        : `${site.name} falhou: ${first?.error ?? "sem resposta."}`,
      first?.ok ? "ok" : "error");
      await reload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Falha na verificação.", "error");
    } finally {
      setBusy(null);
    }
  }

  const canEdit = data?.canEdit ?? false;

  return (
    <div className="page">
      <PageHeader
        eyebrow="Inteligência"
        title="Automações"
        help="Regras internas A–I e monitoramento de sites. Nenhuma ação externa automática."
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
      <p className="alert alert-warn" role="note">
        As automações só criam tarefa interna, notificação interna ou
        oportunidade para revisão humana. Nunca enviam mensagem, cobrança
        ou publicação. Regra desligada não executa; simulação não executa
        ação nenhuma.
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
                          {summary.evaluated} caso(s) encontrado(s)
                          {summariesDryRun
                            ? ` · ${summary.simulated} ação(ões) prevista(s), nada executado`
                            : ` · ${summary.acted} executado(s) · ${summary.skipped} já existia(m) · ${summary.errors} erro(s)`}
                          {summary.note ? ` · ${summary.note}` : ""}
                        </small>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <h2 className="section-title">Regras A–I</h2>
          <div className="grid">
            {RULE_META.map((meta) => {
              const rule = rulesByKey.get(meta.key);
              return (
                <section className="card" key={meta.key}>
                  <div className="card-head">
                    <h3>{meta.letter} · {rule?.name.replace(/^[A-I] · /, "") ?? meta.name}</h3>
                    <StatusBadge tone={rule?.enabled ? "ok" : "neutral"}>
                      {rule ? (rule.enabled ? "Ligada" : "Desligada") : "Não cadastrada"}
                    </StatusBadge>
                  </div>
                  <p className="note">{rule?.description ?? meta.description}</p>
                  {!rule && (
                    <p className="alert alert-warn">
                      Regra ainda não existe no banco (migration 035 pendente).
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
                </section>
              );
            })}
          </div>
          {!canEdit && (
            <p className="note">
              Seu papel pode simular e consultar; ligar regra e executar
              exige permissão de edição em Automações.
            </p>
          )}

          <h2 className="section-title">Monitoramento de sites</h2>
          <section className="card">
            <div className="form-grid">
              <Field label="Nome do site">
                <TextInput value={siteForm.name} disabled={!canEdit}
                  placeholder="Ex.: Site da loja"
                  onChange={(e) => setSiteForm({ ...siteForm, name: e.target.value })} />
              </Field>
              <Field label="URL (http/https)" hint="Endereço público; IP privado/local é bloqueado.">
                <TextInput value={siteForm.url} disabled={!canEdit}
                  placeholder="https://exemplo.com.br"
                  onChange={(e) => setSiteForm({ ...siteForm, url: e.target.value })} />
              </Field>
              <Field label="Cliente (opcional)">
                <Select value={siteForm.clientId} disabled={!canEdit}
                  onChange={(e) => setSiteForm({ ...siteForm, clientId: e.target.value })}>
                  <option value="">Sem cliente</option>
                  {data.clients.map((client) => (
                    <option key={client.id} value={client.id}>{client.company_name}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Verificar a cada">
                <Select value={siteForm.interval} disabled={!canEdit}
                  onChange={(e) => setSiteForm({ ...siteForm, interval: e.target.value })}>
                  <option value="60">1 hora</option>
                  <option value="360">6 horas</option>
                  <option value="720">12 horas</option>
                  <option value="1440">24 horas</option>
                  <option value="10080">7 dias</option>
                </Select>
              </Field>
              <Button disabled={!canEdit} loading={busy === "site:create"}
                onClick={() => void createSite()}>
                Cadastrar site
              </Button>
            </div>
          </section>

          {data.sites.length === 0 ? (
            <EmptyState title="Nenhum site monitorado"
              text="Cadastre o primeiro site acima. A verificação é real (HTTP/SSL) e a regra I cria o incidente após as falhas seguidas configuradas." />
          ) : (
            <section className="card">
              <ul className="rows">
                {data.sites.map((site) => {
                  const clientName = data.clients
                    .find((client) => client.id === site.client_id)?.company_name;
                  const checks = checksBySite.get(site.id) ?? [];
                  return (
                    <li className="row" key={site.id}>
                      <span>
                        <strong>{site.name}</strong>{" "}
                        <StatusBadge tone={!site.active ? "neutral"
                          : site.last_status === "ok" ? "ok"
                            : site.last_status === "falha" ? "danger" : "warn"}>
                          {!site.active ? "Pausado"
                            : site.last_status === "ok" ? "No ar"
                              : site.last_status === "falha" ? "Falha" : "Nunca verificado"}
                        </StatusBadge>
                        <br />
                        <small>
                          {site.url}
                          {clientName ? ` · ${clientName}` : ""}
                          {` · a cada ${site.check_interval_minutes} min`}
                          {` · falhas seguidas: ${site.consecutive_failures}`}
                          {site.last_http_status ? ` · HTTP ${site.last_http_status}` : ""}
                          {` · última verificação: ${fmtDateTime(site.last_checked_at)}`}
                          {site.ssl_expires_at
                            ? ` · SSL até ${fmtDateTime(site.ssl_expires_at)}` : ""}
                        </small>
                        {checks.length > 0 && (
                          <details>
                            <summary>Verificações recentes</summary>
                            <ul className="rows">
                              {checks.map((check) => (
                                <li className="row" key={check.id}>
                                  <small>
                                    {fmtDateTime(check.checked_at)} ·{" "}
                                    {check.ok ? "ok" : "falha"}
                                    {check.http_status ? ` · HTTP ${check.http_status}` : ""}
                                    {check.response_ms !== null ? ` · ${check.response_ms} ms` : ""}
                                    {check.ssl_valid !== null
                                      ? ` · SSL ${check.ssl_valid ? "válido" : "inválido"}` : ""}
                                    {check.error_message ? ` · ${check.error_message}` : ""}
                                  </small>
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </span>
                      <span className="actions">
                        <Button variant="secondary" size="sm" disabled={!canEdit}
                          loading={busy === `check:${site.id}`}
                          onClick={() => void checkSiteNow(site)}>
                          Verificar agora
                        </Button>
                        <Button variant="ghost" size="sm" disabled={!canEdit}
                          loading={busy === `site:${site.id}`}
                          onClick={() => void updateSite(
                            site, { active: !site.active },
                            site.active ? "Monitoramento pausado." : "Monitoramento retomado.")}>
                          {site.active ? "Pausar" : "Retomar"}
                        </Button>
                        <Button variant="danger" size="sm" disabled={!canEdit}
                          onClick={() => setSiteToDelete(site)}>
                          Excluir
                        </Button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <h2 className="section-title">Histórico de execuções</h2>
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
        </>
      )}

      <ConfirmDialog
        open={confirmRun !== null}
        title="Executar automação agora?"
        text={confirmRun === "todas"
          ? "Executa as regras ligadas sobre os dados reais: cria tarefas, notificações internas e oportunidades de revisão. Nenhuma mensagem ou cobrança é enviada. Rodar de novo não duplica."
          : `Executa a regra ${confirmRun ? ruleMeta(confirmRun).letter : ""} se ela estiver ligada, sobre os dados reais. Nenhuma ação externa. Rodar de novo não duplica.`}
        confirmLabel="Executar"
        loading={busy?.startsWith("run:") ?? false}
        onConfirm={() => void run(false, confirmRun === "todas" ? undefined : confirmRun ?? undefined)}
        onCancel={() => setConfirmRun(null)}
      />
      <ConfirmDialog
        open={siteToDelete !== null}
        title="Excluir site monitorado?"
        text={`"${siteToDelete?.name ?? ""}" sai do monitoramento (exclusão lógica; o histórico de verificações é preservado).`}
        confirmLabel="Excluir"
        danger
        loading={busy === `site:${siteToDelete?.id}`}
        onConfirm={() => siteToDelete && void updateSite(
          siteToDelete,
          { deleted_at: new Date().toISOString(), active: false },
          "Site excluído do monitoramento.")}
        onCancel={() => setSiteToDelete(null)}
      />
    </div>
  );
}
