"use client";
import { displayLabel } from "@/lib/domain/display-text";
import { useCallback, useEffect, useState } from "react";
import {
  CHECKUP_METHOD_VERSION, CHECKUP_WEIGHTS, type CheckupCheck,
} from "@/lib/domain/checkup";
import { createClient } from "@/lib/supabase/client";
import {
  Button, DataTable, EmptyState, ErrorState, Field, LoadingState,
  PageHeader, Select, StatCard, StatusBadge, TextInput,
} from "@/components/ui";
import { Accordion, AddBox, downloadUrl } from "./shared";

interface CheckupRun {
  id: string;
  url: string;
  final_url: string | null;
  domain: string;
  company_name: string | null;
  status: string;
  score: number | string | null;
  score_method_version: string;
  evaluated_weight: number;
  total_weight: number;
  checks: CheckupCheck[];
  strengths: string[];
  problems: string[];
  recommendations: string[];
  error_message: string | null;
  created_at: string;
}

interface Option { id: string; company_name: string }

const STATUS_TONE = {
  ok: "ok", atencao: "warn", problema: "danger", nao_avaliado: "neutral",
} as const;
const STATUS_LABEL = {
  ok: "OK", atencao: "Atenção", problema: "Problema", nao_avaliado: "Não avaliado",
} as const;

const score = (value: number | string) => Number(value).toLocaleString(
  "pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatDate = (value: string) =>
  new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

/**
 * Check-up: diagnóstico real do site (servidor), score com método
 * transparente, histórico comparável e exportação. Diagnóstico interno,
 * não garantia. SEO/performance externos: pendente de configuração.
 */
export function CheckupModule() {
  const [url, setUrl] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [clientId, setClientId] = useState("");
  const [leadId, setLeadId] = useState("");
  const [clients, setClients] = useState<Option[]>([]);
  const [leads, setLeads] = useState<Option[]>([]);
  const [run, setRun] = useState<CheckupRun | null>(null);
  const [history, setHistory] = useState<CheckupRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const loadHistory = useCallback(async (domain?: string) => {
    const query = domain ? `?domain=${encodeURIComponent(domain)}&limit=20` : "?limit=20";
    const response = await fetch(`/api/checkup${query}`);
    const payload = await response.json().catch(() => null);
    if (response.ok && payload?.ok) setHistory(payload.runs as CheckupRun[]);
    return payload;
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const payload = await loadHistory().catch(() => null);
      if (!cancelled) {
        if (!payload?.ok) {
          setError(payload?.error ?? "Não foi possível carregar o Check-up.");
        }
        setLoading(false);
      }
      const supabase = createClient();
      if (!supabase) return;
      const [clientsResult, leadsResult] = await Promise.all([
        supabase.from("clients").select("id,company_name")
          .order("company_name").limit(200),
        supabase.from("leads").select("id,company_name")
          .order("created_at", { ascending: false }).limit(200),
      ]);
      if (cancelled) return;
      setClients((clientsResult.data ?? []) as Option[]);
      setLeads((leadsResult.data ?? []) as Option[]);
    })();
    return () => { cancelled = true; };
  }, [loadHistory]);

  async function submit(): Promise<boolean> {
    setRunning(true);
    setFormError(null);
    try {
      const response = await fetch("/api/checkup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          url, companyName: companyName || undefined,
          clientId: clientId || undefined, leadId: leadId || undefined,
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) {
        setFormError(payload?.error ?? "Não foi possível executar o check-up.");
        return false;
      }
      setRun(payload.run as CheckupRun);
      await loadHistory((payload.run as CheckupRun).domain);
      return true;
    } catch {
      setFormError("Falha de conexão ao executar o check-up.");
      return false;
    } finally {
      setRunning(false);
    }
  }

  const previous = run
    ? history.find((item) => item.id !== run.id && item.domain === run.domain
      && item.score !== null)
    : undefined;
  const delta = run?.score != null && previous?.score != null
    ? Math.round((Number(run.score) - Number(previous.score)) * 100) / 100
    : null;

  return (
    <div className="page">
      <PageHeader
        title="Check-up"
      />

      <AddBox label="Novo check-up" title="Novo check-up"
        submitLabel={running ? "Executando…" : "Executar check-up"}
        canSubmit={Boolean(url.trim()) && !running}
        error={formError} onSubmit={submit}>
        <div className="form-grid checkup-form">
          <Field label="Site ou domínio" hint="Ex.: empresa.com.br (sem https também funciona)">
            <TextInput value={url} onChange={(e) => setUrl(e.target.value)}
              placeholder="empresa.com.br" inputMode="url" />
          </Field>
          <Field label="Empresa (opcional)">
            <TextInput value={companyName}
              onChange={(e) => setCompanyName(e.target.value)} />
          </Field>
          <Field label="Cliente (opcional)">
            <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
              <option value="">Sem vínculo</option>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>{client.company_name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Lead (opcional)">
            <Select value={leadId} onChange={(e) => setLeadId(e.target.value)}>
              <option value="">Sem vínculo</option>
              {leads.map((lead) => (
                <option key={lead.id} value={lead.id}>{lead.company_name}</option>
              ))}
            </Select>
          </Field>
        </div>
        <p className="note">
          Dados do Google sobre velocidade e busca ainda não estão conectados.
        </p>
      </AddBox>

      {error && <ErrorState text={error} />}
      {loading && <LoadingState text="Carregando histórico do Check-up…" />}

      {run && (
        <>
          <div className="stats-grid">
            <StatCard label="Nota"
              value={run.score === null ? "Dados insuficientes" : score(run.score)}
              hint={`Método ${run.score_method_version} · peso avaliado ${run.evaluated_weight}/${run.total_weight}`} />
            <StatCard label="Domínio" value={run.domain}
              hint={run.final_url ?? run.error_message ?? ""} />
            <StatCard label="Comparação"
              value={delta === null ? "Sem anterior"
                : `${delta > 0 ? "+" : ""}${score(delta)}`}
              hint={previous
                ? `Anterior: ${score(previous.score ?? 0)} em ${formatDate(previous.created_at)}`
                : "Primeiro check-up deste domínio"} />
          </div>
          <div className="actions">
            <button type="button" className="btn btn-secondary"
              onClick={() => void downloadUrl(
                `/api/checkup/export?id=${run.id}&format=csv`, "checkup.csv")}>
              Exportar CSV
            </button>
            <button type="button" className="btn btn-secondary"
              onClick={() => void downloadUrl(
                `/api/checkup/export?id=${run.id}&format=pdf`, "checkup.pdf")}>
              Exportar PDF
            </button>
          </div>

          <section className="card">
            <h2 className="section-title">Verificações</h2>
            <DataTable caption="Verificações do check-up"
              columns={["Verificação", "Status", "Pontos", "Detalhe, método e limites"]}>
              {run.checks.map((item) => (
                <tr key={item.key}>
                  <td>{item.label}</td>
                  <td>
                    <StatusBadge tone={STATUS_TONE[item.status]}>
                      {STATUS_LABEL[item.status]}
                    </StatusBadge>
                  </td>
                  <td>{item.earned}/{item.weight}</td>
                  <td>
                    {item.detail}
                    <details>
                      <summary><small>Método, fonte e limites</small></summary>
                      <small>Método: {item.method}</small>
                      <br /><small>Fonte: {item.source} · {formatDate(item.checkedAt)}</small>
                      <br /><small>Limitação: {item.limitation}</small>
                    </details>
                  </td>
                </tr>
              ))}
            </DataTable>
          </section>

          <div className="grid">
            {([
              ["Pontos fortes", run.strengths],
              ["Problemas", run.problems],
              ["Recomendações", run.recommendations],
            ] as const).map(([title, items]) => (
              <section className="card" key={title}>
                <h2 className="section-title">{title}</h2>
                {items.length
                  ? <ul className="rows">{items.map((item) => (
                    <li className="row" key={item}>{item}</li>))}</ul>
                  : <p className="note">Nenhum item nesta seção.</p>}
              </section>
            ))}
          </div>
        </>
      )}

      <section className="card">
        <h2 className="section-title">Histórico de check-ups</h2>
        {!loading && history.length === 0 && (
          <EmptyState title="Nenhum check-up ainda"
            text="Toque em Novo check-up. Cada execução fica guardada para comparar." />
        )}
        {history.length > 0 && (
          <DataTable caption="Histórico de check-ups"
            columns={["Data", "Domínio", "Empresa", "Nota", "Status", "Exportar"]}>
            {history.map((item) => (
              <tr key={item.id}>
                <td>{formatDate(item.created_at)}</td>
                <td>{item.domain}</td>
                <td>{item.company_name ?? "—"}</td>
                <td>{item.score === null ? "Dados insuficientes" : score(item.score)}</td>
                <td>{displayLabel(item.status)}</td>
                <td>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void downloadUrl(`/api/checkup/export?id=${item.id}&format=csv`, "checkup.csv")}>CSV</button>
                  {" · "}
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void downloadUrl(`/api/checkup/export?id=${item.id}&format=pdf`, "checkup.pdf")}>PDF</button>
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </section>
      <Accordion title={`Metodologia e pesos (método ${CHECKUP_METHOD_VERSION})`}>
        <p className="note">
          Nota = pontos obtidos ÷ peso avaliado × 100. Item não avaliado fica
          fora da conta; com menos de 50 de peso avaliado, o resultado é
          &quot;Dados insuficientes&quot;.
        </p>
        <DataTable caption="Pesos da nota" columns={["Verificação", "Peso", "Método"]}>
          {CHECKUP_WEIGHTS.map((item) => (
            <tr key={item.key}>
              <td>{item.label}</td><td>{item.weight}</td><td>{item.method}</td>
            </tr>
          ))}
        </DataTable>
      </Accordion>
    </div>
  );
}
