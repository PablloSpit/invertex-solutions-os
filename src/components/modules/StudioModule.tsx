"use client";
import { useMemo, useState } from "react";
import { generateProjectMarkdown } from "@/lib/domain/studio";
import { PROJECT_STATUS_LABELS } from "@/lib/domain/modules";
import {
  createModulesData, type ClientRow, type MarkdownRow, type ProjectRow,
} from "@/lib/data/modules";
import { Accordion, downloadText, ModuleState, useModuleLoad } from "./shared";

interface StudioData { projects: ProjectRow[]; clients: ClientRow[] }

export function StudioModule() {
  const db = useMemo(() => createModulesData(), []);
  const state = useModuleLoad<StudioData>(async () => {
    const [projects, clients] = await Promise.all([db.listProjects(), db.listClients()]);
    return {
      data: { projects: projects.data, clients: clients.data },
      configured: projects.configured, error: projects.error ?? clients.error,
    };
  }, { projects: [], clients: [] });

  const [projectId, setProjectId] = useState("");
  const [newProject, setNewProject] = useState("");
  const [newClientName, setNewClientName] = useState("");
  const [clientId, setClientId] = useState("");
  const [niche, setNiche] = useState("");
  const [objective, setObjective] = useState("");
  const [repo, setRepo] = useState("");
  const [license, setLicense] = useState("");
  const [pages, setPages] = useState("Início, Serviços, Sobre, Contato");
  const [versions, setVersions] = useState<MarkdownRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const project = state.data.projects.find((p) => p.id === projectId);
  const clientName = (id: string | null) =>
    id ? state.data.clients.find((c) => c.id === id)?.company_name ?? "Cliente" : "sem cliente";
  const latest = versions[0];

  async function selectProject(id: string) {
    setProjectId(id);
    setVersions([]);
    if (!id) return;
    const result = await db.listProjectMarkdowns(id);
    if (result.error) setError(result.error);
    else setVersions(result.data);
    const selected = state.data.projects.find((p) => p.id === id);
    if (selected) {
      setNiche(selected.niche ?? "");
      setRepo(selected.reference_repo ?? "");
      setLicense(selected.reference_license ?? "");
    }
  }

  async function createClientAndProject() {
    if (!newProject.trim()) { setError("Informe o nome do projeto."); return; }
    setBusy(true); setError(null); setMessage(null);
    let finalClientId = clientId || null;
    if (!finalClientId && newClientName.trim()) {
      const client = await db.createClient({ companyName: newClientName.trim() });
      if (client.error || !client.data) {
        setBusy(false); setError(client.error ?? "Falha ao criar cliente."); return;
      }
      finalClientId = client.data.id;
    }
    const result = await db.createProject({
      name: newProject.trim(), clientId: finalClientId, niche,
      product: "Site", referenceRepo: repo || undefined,
      referenceLicense: license || undefined,
    });
    setBusy(false);
    if (result.error || !result.data) { setError(result.error ?? "Falha ao criar projeto."); return; }
    setMessage(`Projeto ${result.data.name} criado no Supabase.`);
    setNewProject(""); setNewClientName("");
    state.reload();
    setProjectId(result.data.id);
  }

  async function generate() {
    if (!project) { setError("Selecione ou crie um projeto real antes de gerar o texto Markdown."); return; }
    const result = generateProjectMarkdown({
      projectName: project.name,
      clientName: clientName(project.client_id),
      niche: niche || project.niche || "",
      objective,
      referenceRepo: repo || undefined,
      referenceLicense: license || undefined,
      pages: pages.split(",").map((p) => p.trim()).filter(Boolean),
      features: ["Botão de WhatsApp", "Formulário de contato"],
    });
    if (!result.ok) { setError(result.error); return; }
    setBusy(true); setError(null); setMessage(null);
    const saved = await db.saveProjectMarkdown(project.id, project.name, result.value);
    setBusy(false);
    if (saved.error || !saved.data) { setError(saved.error ?? "Falha ao gravar Markdown."); return; }
    setCopied(false);
    setVersions((current) => [saved.data as MarkdownRow, ...current]);
    setMessage(`Texto Markdown versão ${saved.data.version} gravado no projeto.`);
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Clientes, projetos, biblioteca e domínios</p>
        <h1>Studio</h1>
        <p className="lead">Clientes e projetos reais do Supabase, com somente “Gerar texto Markdown” versionado.</p>
        <span className="phase-badge">Não existe botão de gerar projeto/site automaticamente</span>
      </header>

      <ModuleState {...state} />
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      {!state.loading && state.configured && !state.error && (
        <>
          <div className="grid">
            <Accordion title={`Clientes reais (${state.data.clients.length})`}>
              {state.data.clients.length === 0
                ? <p className="note">Nenhum cliente ainda. Contrato fechado cria o cliente, ou cadastre no wizard ao lado.</p>
                : (
                  <ul className="rows">
                    {state.data.clients.map((client) => (
                      <li key={client.id} className="row">
                        <span><strong>{client.company_name}</strong>
                          <small>{client.city ? ` · ${client.city}` : ""}{client.email ? ` · ${client.email}` : ""}</small>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
            </Accordion>
            <Accordion title={`Projetos reais (${state.data.projects.length})`}>
              {state.data.projects.length === 0
                ? <p className="note">Nenhum projeto ainda.</p>
                : (
                  <ul className="rows">
                    {state.data.projects.map((p) => (
                      <li key={p.id} className="row">
                        <span><strong>{p.name}</strong>
                          <small> · {clientName(p.client_id)} · {PROJECT_STATUS_LABELS[p.status] ?? p.status}</small>
                        </span>
                        <button type="button" className="btn btn-ghost"
                          onClick={() => void selectProject(p.id)}>
                          Abrir no wizard
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
            </Accordion>
          </div>

          <section className="card" aria-labelledby="wizard">
            <h2 id="wizard">Wizard do projeto</h2>
            <div className="form-grid">
              <label className="field">Projeto existente
                <select value={projectId} onChange={(e) => void selectProject(e.target.value)}>
                  <option value="">Selecione…</option>
                  {state.data.projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} · {clientName(p.client_id)}</option>
                  ))}
                </select></label>
              <label className="field">Objetivo
                <input value={objective} onChange={(e) => setObjective(e.target.value)} /></label>
              <label className="field">Nicho
                <input value={niche} onChange={(e) => setNiche(e.target.value)} /></label>
              <label className="field">Repositório de referência (biblioteca licenciada)
                <input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="dono/repositorio" /></label>
              <label className="field">Licença verificada
                <input value={license} onChange={(e) => setLicense(e.target.value)} placeholder="Ex.: MIT" /></label>
              <label className="field">Páginas (separadas por vírgula)
                <input value={pages} onChange={(e) => setPages(e.target.value)} /></label>
            </div>
            <button type="button" className="btn btn-secondary" disabled={busy || !project}
              onClick={() => void generate()}>
              {busy ? "Gravando…" : "Gerar texto Markdown"}
            </button>
            <p className="note">A execução do site é etapa separada, fora deste botão, com preview e aprovações próprias.</p>

            <Accordion inline title="Novo projeto" hint="Crie o projeto real e depois gere o texto Markdown acima.">
            <div className="form-grid">
              <label className="field">Nome do projeto
                <input value={newProject} onChange={(e) => setNewProject(e.target.value)} /></label>
              <label className="field">Cliente existente
                <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
                  <option value="">Selecione ou cadastre ao lado…</option>
                  {state.data.clients.map((c) => (
                    <option key={c.id} value={c.id}>{c.company_name}</option>
                  ))}
                </select></label>
              <label className="field">Ou novo cliente
                <input value={newClientName} onChange={(e) => setNewClientName(e.target.value)}
                  placeholder="Nome da empresa" /></label>
            </div>
            <button type="button" className="btn btn-ghost" disabled={busy}
              onClick={() => void createClientAndProject()}>
              Criar projeto real
            </button>
            </Accordion>
          </section>

          {latest && (
            <Accordion title={`Markdown — versão ${latest.version} de ${versions.length}`} defaultOpen>
              <div className="actions">
                <button type="button" className="btn btn-ghost" onClick={async () => {
                  await navigator.clipboard.writeText(latest.content); setCopied(true);
                }}>{copied ? "Copiado" : "Copiar"}</button>
                <button type="button" className="btn btn-ghost"
                  onClick={() => downloadText(`${latest.title || "projeto"}-v${latest.version}.md`, latest.content)}>
                  Baixar .md
                </button>
              </div>
              <pre className="markdown-preview">{latest.content}</pre>
              {versions.length > 1 && (
                <p className="note">
                  Versões gravadas: {versions.map((v) => `v${v.version}`).join(", ")}.
                </p>
              )}
            </Accordion>
          )}
        </>
      )}
    </div>
  );
}
