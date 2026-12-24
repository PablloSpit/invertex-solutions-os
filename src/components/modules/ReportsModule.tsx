"use client";
import { plural } from "@/lib/domain/plural";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  STATUS_LABELS, addDays, formatDateBR, formatDateTimeBR, saoPauloDay,
  type ReportPayload, type ReportSection,
} from "@/lib/domain/reports";
import {
  Button, DataTable, DateInputBR, EmptyState, ErrorState, Field, FilterBar,
  LoadingState, PageHeader, Select, StatCard,
} from "@/components/ui";

/**
 * Relatórios: números reais por seção, só das fontes que o papel pode
 * ver. Gráfico de barras simples com tabela-resumo equivalente, origem
 * e horário em cada cartão, exportação CSV/PDF pelo servidor.
 */

type Preset = "7" | "30" | "90" | "custom";

const STATUS_OPTIONS = [
  "gerado", "fechado", "rascunho", "cancelado",
  "aguardando_aprovacao", "frio", "morno", "quente", "enviado",
  "respondeu", "interessado", "em_negociacao", "sem_interesse",
  "enviada", "aprovada", "recusada", "expirada",
  "aguardando_criacao", "em_producao", "em_revisao", "entregue", "pausado",
  "pendente", "em_andamento", "aguardando", "concluida",
  "aberto", "em_atendimento", "aguardando_cliente", "resolvido",
  "planejada", "ativa", "pausada", "encerrada",
  "pago", "previsto", "atrasado",
  "em_estoque", "reservado", "vendido", "instalado",
];

function SectionCard({ section }: { section: ReportSection }) {
  const max = Math.max(...section.chart.map((point) => Math.abs(point.value)), 0);
  return (
    <section className="card" aria-label={section.title}>
      <div className="card-head">
        <div>
          <h2>{section.title}</h2>
          <p className="card-sub">
            Fonte: {section.source} · atualizado em{" "}
            {formatDateTimeBR(section.updatedAt)}
          </p>
        </div>
      </div>
      <div className="grid stats-grid">
        {section.kpis.map((kpi) => (
          <StatCard key={kpi.label} label={kpi.label} value={kpi.value}
            hint={kpi.hint} />
        ))}
      </div>
      {section.chart.length > 0 && (
        <div role="img"
          aria-label={`Gráfico de ${section.title}: `
            + section.chart.map((point) => `${point.label} ${point.displayValue}`).join(", ")}>
          <ul className="rows compact-rows" aria-hidden="true">
            {section.chart.map((point) => (
              <li className="row" key={point.label}>
                <span>
                  {point.label}
                  <span className="dash-bar-track">
                    <span className="dash-bar" style={{
                      width: `${max > 0 ? Math.max(2, (Math.abs(point.value) / max) * 100) : 0}%`,
                    }} />
                  </span>
                </span>
                <strong>{point.displayValue}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
      {section.rows.length > 0 ? (
        <DataTable caption={`Resumo de ${section.title}`}
          columns={["Indicador", "Valor", "Detalhe"]}>
          {section.rows.map((row, index) => (
            <tr key={`${row.label}-${index}`}>
              <td>{row.label}</td>
              <td>{row.value}</td>
              <td>{row.detail ?? "—"}</td>
            </tr>
          ))}
        </DataTable>
      ) : (
        <p className="note">Sem registros neste recorte — zero real.</p>
      )}
      <p className="note">{section.note}</p>
    </section>
  );
}

export function ReportsModule() {
  const today = useMemo(() => saoPauloDay(new Date()), []);
  const [preset, setPreset] = useState<Preset>("30");
  const [from, setFrom] = useState(addDays(today, -29));
  const [to, setTo] = useState(today);
  const [clientId, setClientId] = useState("");
  const [responsibleId, setResponsibleId] = useState("");
  const [status, setStatus] = useState("");
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);

  const query = useMemo(() => {
    const params = new URLSearchParams({ from, to });
    if (clientId) params.set("clientId", clientId);
    if (responsibleId) params.set("responsibleId", responsibleId);
    if (status) params.set("status", status);
    return params.toString();
  }, [from, to, clientId, responsibleId, status]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/reports?${query}`);
      const payload = await response.json() as
        { ok?: boolean; error?: string } & Partial<ReportPayload>;
      if (!payload.ok) throw new Error(payload.error ?? "Falha ao carregar.");
      setReport(payload as ReportPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar.");
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 250);
    return () => clearTimeout(timer);
  }, [load]);

  const applyPreset = (value: Preset) => {
    setPreset(value);
    if (value !== "custom") {
      setTo(today);
      setFrom(addDays(today, -(Number(value) - 1)));
    }
  };

  const downloadExport = async (format: "csv" | "pdf") => {
    setExporting(format);
    setExportError(null);
    try {
      const response = await fetch(
        `/api/reports/export?format=${format}&${query}`);
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as
          { error?: string } | null;
        throw new Error(payload?.error ?? "Exportação recusada pelo servidor.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `relatorio-${from}-a-${to}.${format}`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Falha ao exportar.");
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="page">
      <PageHeader eyebrow="Inteligência" title="Relatórios"
        help="Números reais por área, com fonte e período — nada estimado sem rótulo."
        actions={(
          <>
            <Button variant="secondary" loading={exporting === "csv"}
              onClick={() => void downloadExport("csv")}>
              Exportar CSV
            </Button>
            <Button variant="secondary" loading={exporting === "pdf"}
              onClick={() => void downloadExport("pdf")}>
              Exportar PDF
            </Button>
          </>
        )} />

      <div className="reports-filters"><FilterBar>
        <Field label="Período">
          <Select value={preset} aria-label="Período"
            onChange={(event) => applyPreset(event.target.value as Preset)}>
            <option value="7">Últimos 7 dias</option>
            <option value="30">Últimos 30 dias</option>
            <option value="90">Últimos 90 dias</option>
            <option value="custom">Personalizado</option>
          </Select>
        </Field>
        <Field label="De (dd/mm/aaaa)">
          <DateInputBR value={from} aria-label="Data inicial em dia, mês e ano"
            onValueChange={(iso) => { if (iso) { setPreset("custom"); setFrom(iso); } }} />
        </Field>
        <Field label="Até (dd/mm/aaaa)">
          <DateInputBR value={to} aria-label="Data final em dia, mês e ano"
            onValueChange={(iso) => { if (iso) { setPreset("custom"); setTo(iso); } }} />
        </Field>
        <Field label="Cliente">
          <Select value={clientId} aria-label="Cliente"
            onChange={(event) => setClientId(event.target.value)}>
            <option value="">Todos</option>
            {(report?.options.clients ?? []).map((client) => (
              <option key={client.id} value={client.id}>{client.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Responsável">
          <Select value={responsibleId} aria-label="Responsável"
            onChange={(event) => setResponsibleId(event.target.value)}>
            <option value="">Todos</option>
            {(report?.options.people ?? []).map((person) => (
              <option key={person.id} value={person.id}>{person.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Status">
          <Select value={status} aria-label="Status"
            onChange={(event) => setStatus(event.target.value)}>
            <option value="">Todos</option>
            {STATUS_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {STATUS_LABELS[option] ?? option}
              </option>
            ))}
          </Select>
        </Field>
      </FilterBar></div>

      <p className="note">
        Período de {formatDateBR(from)} a {formatDateBR(to)} (America/Sao_Paulo).
        Valor real vem de registro; estimativa e dado manual vão rotulados na
        seção. Saldo do período não é lucro — percentuais seguem [DEFINIR].
        Seção de fonte que seu papel não pode ver não aparece aqui nem na exportação.
      </p>
      {exportError && (
        <p className="alert alert-error" role="alert">{exportError}</p>
      )}

      {loading && <LoadingState text="Carregando relatórios reais…" />}
      {!loading && error && (
        <ErrorState text={error} onRetry={() => void load()} />
      )}
      {!loading && !error && report && report.sections.length === 0 && (
        <EmptyState title="Nenhuma seção disponível"
          text="Seu papel não tem acesso de leitura a nenhuma fonte de relatório neste recorte." />
      )}
      {!loading && !error && report && report.sections.length > 0 && (
        <>
          <p className="note">
            Gerado em {formatDateTimeBR(report.generatedAt)} ·{" "}
            {plural(report.sections.length, "seção permitida", "seções permitidas")} para o seu papel.
          </p>
          {report.sections.map((section) => (
            <SectionCard key={section.key} section={section} />
          ))}
        </>
      )}
    </div>
  );
}
