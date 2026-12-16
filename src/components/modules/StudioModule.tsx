"use client";
import { useState } from "react";
import { CHECKLIST_ITEMS, generateProjectMarkdown, nextMarkdownVersion, type MarkdownVersion } from "@/lib/domain/studio";
import { downloadText, LocalModeBanner } from "./shared";

export function StudioModule() {
  const [project, setProject] = useState("");
  const [client, setClient] = useState("");
  const [niche, setNiche] = useState("");
  const [objective, setObjective] = useState("");
  const [repo, setRepo] = useState("");
  const [license, setLicense] = useState("");
  const [pages, setPages] = useState("Início, Serviços, Sobre, Contato");
  const [versions, setVersions] = useState<MarkdownVersion[]>([]);
  const [checklist, setChecklist] = useState<boolean[]>(CHECKLIST_ITEMS.map(() => false));
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const latest = versions[versions.length - 1];

  function generate() {
    const result = generateProjectMarkdown({
      projectName: project, clientName: client, niche, objective,
      referenceRepo: repo || undefined, referenceLicense: license || undefined,
      pages: pages.split(",").map((p) => p.trim()).filter(Boolean),
      features: ["Botão de WhatsApp", "Formulário de contato"],
    });
    if (!result.ok) { setError(result.error); return; }
    setError(null); setCopied(false);
    setVersions((current) => [...current, nextMarkdownVersion(current, project, result.value, new Date().toISOString())]);
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Clientes, projetos, biblioteca e domínios</p>
        <h1>Studio</h1>
        <p className="lead">Briefing completo e somente “Gerar texto Markdown”, com versões.</p>
        <span className="phase-badge">Não existe botão de gerar projeto/site automaticamente</span>
      </header>
      <LocalModeBanner />
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      <section className="card" aria-labelledby="wizard">
        <h2 id="wizard">Novo projeto (wizard)</h2>
        <div className="form-grid">
          <label className="field">Projeto<input value={project} onChange={(e) => setProject(e.target.value)} /></label>
          <label className="field">Cliente<input value={client} onChange={(e) => setClient(e.target.value)} /></label>
          <label className="field">Nicho<input value={niche} onChange={(e) => setNiche(e.target.value)} /></label>
          <label className="field">Objetivo<input value={objective} onChange={(e) => setObjective(e.target.value)} /></label>
          <label className="field">Repositório de referência (biblioteca licenciada)
            <input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="dono/repositorio" /></label>
          <label className="field">Licença verificada
            <input value={license} onChange={(e) => setLicense(e.target.value)} placeholder="Ex.: MIT" /></label>
          <label className="field">Páginas (separadas por vírgula)
            <input value={pages} onChange={(e) => setPages(e.target.value)} /></label>
        </div>
        <button type="button" className="btn btn-secondary" onClick={generate}>Gerar texto Markdown</button>
        <p className="note">A execução do site é etapa separada, fora deste botão, com preview e aprovações próprias. Demonstrativo usa dados fictícios rotulados.</p>
      </section>

      {latest && (
        <section className="card">
          <h2>Markdown — versão {latest.version} de {versions.length}</h2>
          <div className="actions">
            <button type="button" className="btn btn-ghost" onClick={async () => {
              await navigator.clipboard.writeText(latest.content); setCopied(true);
            }}>{copied ? "Copiado" : "Copiar"}</button>
            <button type="button" className="btn btn-ghost" onClick={() => downloadText(`${project || "projeto"}-v${latest.version}.md`, latest.content)}>Baixar .md</button>
          </div>
          <pre className="markdown-preview">{latest.content}</pre>
        </section>
      )}

      <div className="grid">
        <section className="card">
          <h2>Checklist de qualidade</h2>
          <ul className="rows">
            {CHECKLIST_ITEMS.map((item, i) => (
              <li key={item} className="row">
                <label className="check-inline">
                  <input type="checkbox" checked={checklist[i]}
                    onChange={() => setChecklist((c) => c.map((v, j) => j === i ? !v : v))} />
                  {item}
                </label>
              </li>
            ))}
          </ul>
        </section>
        <section className="card">
          <h2>Clientes, projetos e domínios</h2>
          <p>Nenhum cliente/projeto real conectado nesta tela. Contrato fechado cria cliente e projeto sem duplicar pelo ID do lead.</p>
          <p className="note">
            Alerta de domínio: vencimento em até 60 dias entra na lista de atenção (regra ativa e testada).
          </p>
          <p className="note">Biblioteca GitHub: somente repositórios públicos de terceiros com licença permissiva verificada; lacunas de nicho são mostradas com honestidade, sem disfarçar adaptável como específico.</p>
        </section>
      </div>
    </div>
  );
}
