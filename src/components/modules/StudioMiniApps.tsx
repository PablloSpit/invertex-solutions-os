"use client";
import { friendlyError } from "@/lib/domain/display-text";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  MINI_APP_STATUS_LABELS, templatesForNiche,
  type MiniAppTemplate,
} from "@/lib/domain/studio-mini-apps";
import { Accordion, StatusBadge, brl } from "./shared";

interface Entry {
  id: string; title: string; data: Record<string, unknown>;
  amount: number | null; status: string; created_at: string;
}
interface MiniApp {
  id: string; client_id: string | null; template_key: string;
  name: string; business_name: string; niche: string | null;
  description: string | null; slug: string; status: "ativo" | "inativo";
  path: string;
  summary: { total: number; pendentes: number; soma: number };
  entries: Entry[];
}
interface ClientOption { id: string; company_name: string }

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "Falha na operação.");
  return data;
}

/**
 * Fábrica de mini apps dentro do Studio: catálogo por nicho, gerar para
 * um comércio/cliente, link público /app/<slug>, registros salvos e
 * gestão (editar, ativar/desativar, excluir com confirmação).
 */
export function StudioMiniApps() {
  const [templates, setTemplates] = useState<MiniAppTemplate[]>([]);
  const [apps, setApps] = useState<MiniApp[]>([]);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [templateKey, setTemplateKey] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [niche, setNiche] = useState("");
  const [description, setDescription] = useState("");
  const [clientId, setClientId] = useState("");
  const [openAppId, setOpenAppId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{ name: string; description: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{
        templates: MiniAppTemplate[]; apps: MiniApp[]; clients: ClientOption[];
      }>("/api/studio/mini-apps");
      setTemplates(data.templates);
      setApps(data.apps);
      setClients(data.clients);
      setTemplateKey((current) => current || data.templates[0]?.key || "");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar mini apps.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const suggested = useMemo(
    () => (templates.length ? templatesForNiche(niche) : []),
    [templates, niche]);
  const selectedTemplate = templates.find((t) => t.key === templateKey) ?? null;

  async function create() {
    if (!templateKey || !businessName.trim()) {
      setError("Escolha o modelo e informe o nome do comércio.");
      return;
    }
    setBusy("create"); setError(null); setNotice(null);
    try {
      const data = await api<{ app: { path: string } }>("/api/studio/mini-apps", {
        method: "POST",
        body: JSON.stringify({
          templateKey,
          businessName: businessName.trim(),
          niche: niche.trim() || undefined,
          description: description.trim() || undefined,
          clientId: clientId || undefined,
        }),
      });
      setNotice(`Mini app criado e ativo em ${data.app.path}. Envie o link ao comércio.`);
      setBusinessName(""); setDescription("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao criar mini app.");
    } finally {
      setBusy(null);
    }
  }

  async function patch(app: MiniApp, body: Record<string, unknown>, done: string) {
    setBusy(app.id); setError(null); setNotice(null);
    try {
      await api(`/api/studio/mini-apps/${app.id}`, {
        method: "PATCH", body: JSON.stringify(body),
      });
      setNotice(done);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na ação.");
    } finally {
      setBusy(null);
    }
  }

  async function remove(app: MiniApp) {
    setBusy(app.id); setError(null); setNotice(null);
    try {
      await api(`/api/studio/mini-apps/${app.id}`, { method: "DELETE" });
      setConfirmDeleteId(null);
      setNotice(`Mini app de ${app.business_name} excluído com os registros.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao excluir.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="studio-mini-apps">
      <div className="list-toolbar">
        <h2 id="studio-mini-apps">Fábrica de mini apps</h2>
        <span className="list-count">{apps.length} mini app(s)</span>
      </div>
      <p className="note">
        Mini app por nicho para o comércio: agenda, fiado, orçamento,
        calculadora, cardápio, ganhos e checklist. Link público no
        próprio sistema; registros ficam salvos aqui, nunca públicos.
      </p>
      {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
      {notice && <p className="alert alert-ok" role="status">{notice}</p>}

      <Accordion title="Gerar mini app para um comércio"
        hint="Modelo + nicho + descrição. Sai ativo, com link pronto.">
        <div className="form-grid">
          <label className="field">Nicho (sugere modelos)
            <input value={niche} onChange={(e) => setNiche(e.target.value)}
              placeholder="Ex.: manicure, mercadinho, confeitaria" /></label>
          <label className="field">Modelo
            <select value={templateKey}
              onChange={(e) => setTemplateKey(e.target.value)}>
              {suggested.map((t) => (
                <option key={t.key} value={t.key}>{t.name}</option>
              ))}
            </select></label>
          <label className="field">Nome do comércio
            <input value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="Ex.: Studio Unhas da Ana" /></label>
          <label className="field">Cliente vinculado (opcional)
            <select value={clientId} onChange={(e) => {
              setClientId(e.target.value);
              const client = clients.find((c) => c.id === e.target.value);
              if (client && !businessName) setBusinessName(client.company_name);
            }}>
              <option value="">Sem vínculo</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.company_name}</option>
              ))}
            </select></label>
          <label className="field">Descrição (opcional)
            <input value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={selectedTemplate?.description ?? ""} /></label>
        </div>
        {selectedTemplate && (
          <p className="note">
            {selectedTemplate.description} Público faz: {selectedTemplate.publicAction}.
            {" "}Campos: {selectedTemplate.fields.map((f) => f.label).join(", ")}.
          </p>
        )}
        <button type="button" className="btn btn-primary"
          disabled={busy === "create"} onClick={() => void create()}>
          {busy === "create" ? "Gerando…" : "Gerar mini app"}
        </button>
      </Accordion>

      <Accordion title={`Catálogo de modelos (${templates.length})`}
        hint="Estrutura pronta por nicho; registro só existe com envio real.">
        <div className="grid">
          {templates.map((t) => (
            <article key={t.key} className="card compact-card">
              <div className="card-head"><h3>{t.name}</h3></div>
              <p className="note">{t.description}</p>
              <p className="note">Nichos: {t.niches.join(", ")}</p>
              <div className="actions">
                <button type="button" className="btn btn-ghost btn-sm"
                  onClick={() => setTemplateKey(t.key)}>
                  Usar este modelo
                </button>
              </div>
            </article>
          ))}
        </div>
      </Accordion>

      {loading ? (
        <p className="loading-note" role="status">Carregando mini apps…</p>
      ) : apps.length === 0 ? (
        <p className="note">Nenhum mini app ainda. Gere o primeiro acima.</p>
      ) : (
        <ul className="rows">
          {apps.map((app) => (
            <li key={app.id} className="row">
              <span>
                <strong>{app.business_name}</strong>
                <small>
                  {` · ${app.name}`}
                  {app.niche ? ` · ${app.niche}` : ""}
                  {` · ${app.summary.total} registro(s)`}
                  {app.summary.pendentes
                    ? ` · ${app.summary.pendentes} novo(s)` : ""}
                  {app.summary.soma ? ` · soma ${brl(app.summary.soma)}` : ""}
                  {` · ${app.path}`}
                </small>
              </span>
              <StatusBadge status={app.status} />
              <span className="note">{MINI_APP_STATUS_LABELS[app.status]}</span>
              <span className="actions">
                <a className="btn btn-ghost btn-sm" href={app.path}
                  target="_blank" rel="noreferrer">Abrir</a>
                <button type="button" className="btn btn-ghost btn-sm"
                  onClick={() => {
                    void navigator.clipboard?.writeText(
                      `${window.location.origin}${app.path}`);
                    setNotice("Link do mini app copiado.");
                  }}>Copiar link</button>
                <button type="button" className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setOpenAppId(openAppId === app.id ? null : app.id);
                    setEditDraft({ name: app.name, description: app.description ?? "" });
                  }}>
                  Registros ({app.summary.total}) / Editar
                </button>
                <button type="button" className="btn btn-secondary btn-sm"
                  disabled={busy === app.id}
                  onClick={() => void patch(app,
                    { status: app.status === "ativo" ? "inativo" : "ativo" },
                    app.status === "ativo"
                      ? "Mini app desativado: link fora do ar."
                      : "Mini app ativado.")}>
                  {app.status === "ativo" ? "Desativar" : "Ativar"}
                </button>
                {confirmDeleteId === app.id ? (
                  <>
                    <button type="button" className="btn btn-danger btn-sm"
                      disabled={busy === app.id}
                      onClick={() => void remove(app)}>
                      Confirmar exclusão
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm"
                      onClick={() => setConfirmDeleteId(null)}>Voltar</button>
                  </>
                ) : (
                  <button type="button" className="btn btn-ghost btn-sm"
                    onClick={() => setConfirmDeleteId(app.id)}>Excluir</button>
                )}
              </span>
              {openAppId === app.id && (
                <div style={{ flexBasis: "100%" }}>
                  <div className="form-grid">
                    <label className="field">Nome do mini app
                      <input value={editDraft?.name ?? app.name}
                        onChange={(e) => setEditDraft({
                          name: e.target.value,
                          description: editDraft?.description ?? "",
                        })} /></label>
                    <label className="field">Descrição pública
                      <input value={editDraft?.description ?? ""}
                        onChange={(e) => setEditDraft({
                          name: editDraft?.name ?? app.name,
                          description: e.target.value,
                        })} /></label>
                  </div>
                  <div className="actions">
                    <button type="button" className="btn btn-secondary btn-sm"
                      disabled={busy === app.id || !editDraft}
                      onClick={() => editDraft && void patch(app, {
                        name: editDraft.name, description: editDraft.description,
                      }, "Mini app atualizado.")}>
                      Salvar edição
                    </button>
                  </div>
                  {app.entries.length === 0 ? (
                    <p className="note">Nenhum registro enviado ainda.</p>
                  ) : (
                    <ul className="rows">
                      {app.entries.map((entry) => (
                        <li key={entry.id} className="row">
                          <span>
                            <strong>{entry.title}</strong>
                            <small>
                              {` · ${new Date(entry.created_at)
                                .toLocaleString("pt-BR")}`}
                              {entry.amount !== null
                                ? ` · ${brl(Number(entry.amount))}` : ""}
                              {` · ${Object.entries(entry.data)
                                .map(([k, v]) => `${k}: ${String(v)}`)
                                .join(" · ")}`}
                            </small>
                          </span>
                          <StatusBadge status={entry.status} />
                          <span className="actions">
                            {entry.status === "novo" && (
                              <button type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={busy === app.id}
                                onClick={() => void patch(app,
                                  { entry: { id: entry.id, status: "em_atendimento" } },
                                  "Registro em atendimento.")}>
                                Atender
                              </button>
                            )}
                            {entry.status !== "concluido" && (
                              <button type="button"
                                className="btn btn-ghost btn-sm"
                                disabled={busy === app.id}
                                onClick={() => void patch(app,
                                  { entry: { id: entry.id, status: "concluido" } },
                                  "Registro concluído.")}>
                                Concluir
                              </button>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
