"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Button, DataTable, EmptyState, ErrorState, Field, LoadingState,
  PageHeader, SearchInput, StatusBadge, TextInput, Toast, useToast,
} from "@/components/ui";
import {
  ApiError, CHANNEL_LABELS, apiFetch, formatDate, jsonInit,
  type DiagnosticoItem, type DiagnosticoReport,
} from "./DiagnosticoShared";

/* ------------------------------------------------------------ modelos */
interface AnalysisModel {
  id: string;
  name?: string | null;
  title?: string | null;
  channel?: string | null;
  scope?: string | null;
  description?: string | null;
  checklist?: unknown;
  items?: unknown;
}

function checklistLabels(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry) => {
    if (typeof entry === "string") return entry;
    if (entry && typeof entry === "object") {
      const record = entry as Record<string, unknown>;
      const label = record.label ?? record.title ?? record.text ?? record.name;
      return typeof label === "string" ? label : "";
    }
    return "";
  }).filter(Boolean);
}

/** Modelos de análise: checklists por canal usados na leitura. */
export function DiagnosticoModelosModule() {
  const [models, setModels] = useState<AnalysisModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await apiFetch<{ items?: AnalysisModel[] }>(
        "/api/diagnosticos/modelos");
      setModels(payload.items ?? []);
      setError(null);
      setForbidden(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) setForbidden(true);
      else setError(err instanceof Error ? err.message : "Não foi possível carregar.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const payload = await apiFetch<{ items?: AnalysisModel[] }>(
          "/api/diagnosticos/modelos");
        if (!cancelled) {
          setModels(payload.items ?? []); setError(null); setForbidden(false);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 403) setForbidden(true);
        else setError(err instanceof Error ? err.message : "Não foi possível carregar.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="page">
      <PageHeader
        eyebrow="Inteligência"
        title="Modelos de análise"
        help="Checklists que guiam a leitura de cada canal."
        actions={(
          <Link className="btn btn-primary" href="/diagnosticos/novo">
            Novo diagnóstico
          </Link>
        )}
      />
      {forbidden && (
        <EmptyState title="Sem permissão"
          text="Seu papel não tem acesso ao Diagnóstico Digital." />
      )}
      {error && <ErrorState text={error} onRetry={() => void load()} />}
      {loading && <LoadingState text="Carregando modelos…" />}
      {!loading && !error && !forbidden && models.length === 0 && (
        <EmptyState title="Nenhum modelo cadastrado"
          text="Quando os modelos de análise forem cadastrados, os checklists de Google, site e Instagram aparecem aqui." />
      )}
      <div className="grid">
        {models.map((model) => {
          const checklist = checklistLabels(model.checklist ?? model.items);
          const channel = model.channel ?? model.scope ?? "";
          return (
            <section className="card compact-card" key={model.id}>
              <h2 className="section-title" style={{ marginTop: 0 }}>
                {model.name || model.title || "Modelo de análise"}
              </h2>
              {channel && (
                <p><StatusBadge tone="info">
                  {CHANNEL_LABELS[channel] ?? channel}
                </StatusBadge></p>
              )}
              {model.description && <p className="note">{model.description}</p>}
              {checklist.length > 0 ? (
                <details>
                  <summary>Checklist ({checklist.length} itens)</summary>
                  <ul className="scope-list">
                    {checklist.map((label) => <li key={label}>{label}</li>)}
                  </ul>
                </details>
              ) : (
                <p className="note">Checklist ainda não detalhado neste modelo.</p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------- biblioteca */
interface LibraryReport extends DiagnosticoReport {
  diagnosticId: string;
  company: string;
}

/**
 * Biblioteca de relatórios: PDFs gerados, com versão, data e empresa.
 * Monta a partir da lista de diagnósticos + relatórios de cada um;
 * baixar é ação humana, nada é enviado.
 */
export function DiagnosticoRelatoriosModule() {
  const { toast, showToast } = useToast();
  const [reports, setReports] = useState<LibraryReport[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);

  const fetchReports = useCallback(async (): Promise<LibraryReport[]> => {
    const payload = await apiFetch<{ items?: DiagnosticoItem[] }>(
      "/api/diagnosticos");
    const withReports = (payload.items ?? [])
      .filter((item) => ["pdf_gerado", "apresentado",
        "convertido_proposta", "convertido_cliente"].includes(item.status))
      .slice(0, 50);
    const details = await Promise.all(withReports.map(async (item) => {
      try {
        const detail = await apiFetch<{ reports?: DiagnosticoReport[] }>(
          `/api/diagnosticos/${item.id}`);
        return (detail.reports ?? []).map((report) => ({
          ...report,
          diagnosticId: item.id,
          company: report.company_name || item.trade_name || item.company_name,
        }));
      } catch {
        return [] as LibraryReport[];
      }
    }));
    return details.flat().sort((a, b) =>
      String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setReports(await fetchReports());
      setError(null);
      setForbidden(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) setForbidden(true);
      else setError(err instanceof Error ? err.message : "Não foi possível carregar.");
    } finally {
      setLoading(false);
    }
  }, [fetchReports]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const loaded = await fetchReports();
        if (!cancelled) { setReports(loaded); setError(null); setForbidden(false); }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 403) setForbidden(true);
        else setError(err instanceof Error ? err.message : "Não foi possível carregar.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [fetchReports]);

  async function download(report: LibraryReport) {
    setDownloading(report.id);
    try {
      const payload = await apiFetch<{ signed_url?: string }>(
        `/api/diagnosticos/${report.diagnosticId}/pdf?report_id=${report.id}`);
      if (payload.signed_url) {
        window.open(payload.signed_url, "_blank", "noopener,noreferrer");
      } else {
        showToast("PDF ainda não disponível para baixar.", "error");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Não foi possível baixar.", "error");
    } finally {
      setDownloading(null);
    }
  }

  const visible = reports.filter((report) =>
    !q.trim() || report.company.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <div className="page">
      <PageHeader
        eyebrow="Inteligência"
        title="Biblioteca de relatórios"
        help="PDFs gerados, por empresa e versão."
        actions={(
          <Link className="btn btn-ghost" href="/diagnosticos">
            Diagnósticos salvos
          </Link>
        )}
      />
      <Toast message={toast?.message ?? null} tone={toast?.tone} />
      {forbidden && (
        <EmptyState title="Sem permissão"
          text="Seu papel não tem acesso ao Diagnóstico Digital." />
      )}
      {error && <ErrorState text={error} onRetry={() => void load()} />}
      {!forbidden && (
        <section className="card">
          <Field label="Buscar empresa">
            <SearchInput value={q} placeholder="Nome da empresa…"
              onChange={(event) => setQ(event.target.value)} />
          </Field>
          {loading && <LoadingState text="Carregando relatórios…" />}
          {!loading && !error && visible.length === 0 && (
            <EmptyState
              title={q ? "Nenhum relatório nesta busca" : "Nenhum PDF gerado ainda"}
              text={q
                ? "Confira o nome da empresa ou limpe a busca."
                : "Aprove um diagnóstico e gere o PDF para ele aparecer aqui."}
              action={!q && (
                <Link className="btn btn-primary" href="/diagnosticos">
                  Ver diagnósticos
                </Link>
              )}
            />
          )}
          {!loading && visible.length > 0 && (
            <DataTable caption="Biblioteca de relatórios"
              columns={["Empresa", "Versão", "Gerado em", ""]}>
              {visible.map((report) => (
                <tr key={report.id}>
                  <td>
                    <strong>{report.company}</strong>
                    {report.file_name && <><br /><small>{report.file_name}</small></>}
                  </td>
                  <td>{report.version ?? "—"}</td>
                  <td>{formatDate(report.created_at)}</td>
                  <td>
                    <span className="actions" style={{ margin: 0 }}>
                      <Button size="sm" variant="ghost"
                        loading={downloading === report.id}
                        disabled={downloading !== null}
                        onClick={() => void download(report)}>
                        Baixar PDF
                      </Button>
                      <Link href={`/diagnosticos/${report.diagnosticId}`}>
                        Abrir diagnóstico
                      </Link>
                    </span>
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
        </section>
      )}
    </div>
  );
}

/* -------------------------------------------------------- configurações */
interface DiagnosticoSettings {
  contact_name?: string | null;
  contact_phone?: string | null;
  contact_whatsapp?: string | null;
  contact_email?: string | null;
  contact_website?: string | null;
  contact_instagram?: string | null;
  website?: string | null;
  show_score_default?: boolean | null;
  default_show_score?: boolean | null;
  integrations?: Record<string, unknown> | null;
}

const INTEGRATIONS: {
  key: string; label: string; hint: string; missing: string;
}[] = [
  {
    key: "ai",
    label: "IA generativa (análise assistida)",
    hint: "Sem credencial configurada, a análise usa só verificações e materiais enviados — nada é simulado.",
    missing: "Falta: sócios escolherem o provedor de IA e conectarem a credencial dele no servidor. Registro em Usuários · Conexões IA.",
  },
  {
    key: "google",
    label: "APIs do Google (Perfil da Empresa/Maps)",
    hint: "Sem credencial, o Google é avaliado pelos links e prints fornecidos.",
    missing: "Falta: credencial do Google Cloud (OAuth) conectada em Google Connect.",
  },
  {
    key: "instagram",
    label: "API do Instagram (Meta)",
    hint: "Sem credencial, o Instagram é avaliado pelos links e prints fornecidos.",
    missing: "Falta: aplicativo Meta aprovado e token da conta conectados pelos sócios.",
  },
];

/**
 * Configurações do diagnóstico: contatos oficiais do PDF, score padrão
 * e status honesto das integrações (pendente de configuração).
 */
export function DiagnosticoConfigModule() {
  const { toast, showToast } = useToast();
  const [settings, setSettings] = useState<DiagnosticoSettings | null>(null);
  const [form, setForm] = useState({
    contact_name: "", contact_phone: "", contact_email: "",
    contact_website: "", contact_instagram: "", show_score_default: false,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const applySettings = useCallback((loaded: DiagnosticoSettings) => {
    setSettings(loaded);
    setForm({
      contact_name: loaded.contact_name ?? "",
      contact_phone: loaded.contact_phone ?? loaded.contact_whatsapp ?? "",
      contact_email: loaded.contact_email ?? "",
      contact_website: loaded.contact_website ?? loaded.website ?? "",
      contact_instagram: loaded.contact_instagram ?? "",
      show_score_default: Boolean(
        loaded.show_score_default ?? loaded.default_show_score),
    });
    setError(null);
    setForbidden(false);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await apiFetch<{ settings?: DiagnosticoSettings }>(
        "/api/diagnosticos/configuracoes");
      applySettings(payload.settings ?? {});
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) setForbidden(true);
      else setError(err instanceof Error ? err.message : "Não foi possível carregar.");
    } finally {
      setLoading(false);
    }
  }, [applySettings]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const payload = await apiFetch<{ settings?: DiagnosticoSettings }>(
          "/api/diagnosticos/configuracoes");
        if (!cancelled) applySettings(payload.settings ?? {});
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 403) setForbidden(true);
        else setError(err instanceof Error ? err.message : "Não foi possível carregar.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [applySettings]);

  async function save() {
    if (form.contact_email.trim()
      && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contact_email.trim())) {
      showToast("O e-mail oficial não parece válido.", "error");
      return;
    }
    setSaving(true);
    try {
      const payload = await apiFetch<{ settings?: DiagnosticoSettings }>(
        "/api/diagnosticos/configuracoes",
        jsonInit("PATCH", {
          contact_name: form.contact_name.trim() || null,
          contact_phone: form.contact_phone.trim() || null,
          contact_email: form.contact_email.trim() || null,
          contact_website: form.contact_website.trim() || null,
          contact_instagram: form.contact_instagram.trim() || null,
          show_score_default: form.show_score_default,
        }));
      if (payload.settings) setSettings(payload.settings);
      showToast("Configurações salvas.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Não foi possível salvar.", "error");
    } finally {
      setSaving(false);
    }
  }

  const integrationStatus = (key: string): boolean => {
    const raw = settings?.integrations?.[key];
    if (typeof raw === "boolean") return raw;
    if (raw && typeof raw === "object") {
      const record = raw as Record<string, unknown>;
      return Boolean(record.configured ?? record.connected ?? record.active);
    }
    return false;
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="Inteligência"
        title="Configurações do diagnóstico"
        help="Contatos do PDF, score padrão e integrações."
      />
      <Toast message={toast?.message ?? null} tone={toast?.tone} />
      {forbidden && (
        <EmptyState title="Sem permissão"
          text="Seu papel não tem acesso ao Diagnóstico Digital." />
      )}
      {error && <ErrorState text={error} onRetry={() => void load()} />}
      {loading && <LoadingState text="Carregando configurações…" />}

      {!loading && !forbidden && (
        <>
          <section className="card">
            <h2 className="section-title" style={{ marginTop: 0 }}>
              Contatos oficiais no PDF
            </h2>
            <p className="note">
              São os contatos da página final do relatório do cliente.
            </p>
            <div className="form-grid">
              <Field label="Nome / responsável">
                <TextInput value={form.contact_name}
                  onChange={(event) => setForm((current) => ({
                    ...current, contact_name: event.target.value }))} />
              </Field>
              <Field label="WhatsApp / telefone">
                <TextInput value={form.contact_phone} inputMode="tel"
                  onChange={(event) => setForm((current) => ({
                    ...current, contact_phone: event.target.value }))} />
              </Field>
              <Field label="E-mail">
                <TextInput value={form.contact_email} inputMode="email"
                  onChange={(event) => setForm((current) => ({
                    ...current, contact_email: event.target.value }))} />
              </Field>
              <Field label="Site">
                <TextInput value={form.contact_website} inputMode="url"
                  onChange={(event) => setForm((current) => ({
                    ...current, contact_website: event.target.value }))} />
              </Field>
              <Field label="Instagram">
                <TextInput value={form.contact_instagram} inputMode="url"
                  placeholder="https://instagram.com/invertexsolutions"
                  onChange={(event) => setForm((current) => ({
                    ...current, contact_instagram: event.target.value }))} />
              </Field>
            </div>
            <label className="check-inline">
              <input type="checkbox" checked={form.show_score_default}
                onChange={(event) => setForm((current) => ({
                  ...current, show_score_default: event.target.checked }))} />
              Mostrar score no PDF por padrão
            </label>
            <p className="note">
              O score é avaliação própria da InVertex, nunca nota oficial do
              Google ou da Meta, e pode ser ocultado em cada diagnóstico.
            </p>
            <div className="actions">
              <Button loading={saving} disabled={saving}
                onClick={() => void save()}>
                Salvar configurações
              </Button>
            </div>
          </section>

          <section className="card">
            <h2 className="section-title" style={{ marginTop: 0 }}>
              Integrações e APIs
            </h2>
            <p className="note">
              Pendente não quebra o diagnóstico: ele usa links e prints
              fornecidos. Nada é simulado enquanto a credencial não entra.
            </p>
            <ul className="rows">
              {INTEGRATIONS.map((integration) => {
                const configured = integrationStatus(integration.key);
                return (
                  <li className="row" key={integration.key}>
                    <span>
                      <strong>{integration.label}</strong>
                      <br /><small>{integration.hint}</small>
                      {!configured && (
                        <><br /><small>{integration.missing}</small></>
                      )}
                    </span>
                    <StatusBadge tone={configured ? "ok" : "warn"}>
                      {configured ? "Configurada" : "Pendente de configuração"}
                    </StatusBadge>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
