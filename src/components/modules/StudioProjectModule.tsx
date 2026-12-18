"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  generateProjectMarkdown, summarizeStudioPayments,
  type StudioBriefData, type StudioReference,
} from "@/lib/domain/studio";
import { canonicalNiche } from "@/lib/domain/studio-niches";
import {
  applyDossierToBrief, buildStudioDossier, dossierMarkdown,
} from "@/lib/domain/studio-dossier";
import { CONTRACT_STATUS_LABELS, PROJECT_STATUS_LABELS } from "@/lib/domain/modules";
import { createStudioData, type StudioProjectData } from "@/lib/data/studio";
import type { ChecklistRow, MarkdownRow } from "@/lib/data/modules";
import { Accordion, brl, downloadText, StatusBadge, useModuleLoad } from "./shared";
import { StudioReferences } from "./StudioReferences";

const splitList = (value: string): string[] =>
  value.split(/[\n,]/).map((i) => i.trim()).filter(Boolean);

/**
 * Página inteira do projeto (rota /studio/[id]): informações de criação
 * preenchidas a partir de lead/cliente/contrato/pagamento, briefing
 * editável e persistido, referências do nicho, checklist real e somente
 * "Gerar texto Markdown" versionado como ação de geração.
 */
export function StudioProjectModule({ projectId }: { projectId: string }) {
  const db = useMemo(() => createStudioData(), []);
  const state = useModuleLoad<StudioProjectData | null>(
    () => db.loadProject(projectId), null);

  const [brief, setBrief] = useState<StudioBriefData | null>(null);
  const [niche, setNiche] = useState<string | null>(null);
  const [pagesText, setPagesText] = useState<string | null>(null);
  const [featuresText, setFeaturesText] = useState<string | null>(null);
  const [references, setReferences] = useState<StudioReference[] | null>(null);
  const [markdowns, setMarkdowns] = useState<MarkdownRow[] | null>(null);
  const [checklist, setChecklist] = useState<ChecklistRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const data = state.data;
  const currentBrief = brief ?? data?.project.brief ?? null;
  const currentNiche = niche ?? canonicalNiche(data?.project.niche ?? data?.lead?.niche);
  const currentReferences = references ?? data?.references ?? [];
  const currentMarkdowns = markdowns ?? data?.markdowns ?? [];
  const currentChecklist = checklist ?? data?.checklist ?? [];
  const latest = currentMarkdowns[0];

  const clientName = data?.client?.company_name ?? data?.lead?.company_name
    ?? data?.project.name ?? "";
  const contact = [
    data?.client?.phone ?? data?.lead?.phone,
    data?.client?.email ?? data?.lead?.email,
    data?.lead?.instagram_url,
  ].filter(Boolean).join(" · ");
  const city = [
    data?.client?.city ?? data?.lead?.city ?? data?.contract?.city,
    data?.client?.state ?? data?.lead?.state,
  ].filter(Boolean).join("/");
  const payment = summarizeStudioPayments(data?.payments ?? []);
  const contractLabel = data?.contract
    ? `${CONTRACT_STATUS_LABELS[data.contract.status] ?? data.contract.status}`
      + (data.contract.total_amount != null
        ? ` · ${brl(Number(data.contract.total_amount))}` : "")
      + (data.contract.services?.length
        ? ` · ${data.contract.services.map((s) => s.name).join(", ")}` : "")
    : "sem contrato ligado";
  const dossier = data ? buildStudioDossier({
    lead: data.lead, client: data.client, contract: data.contract,
    payments: data.payments,
  }) : null;
  const selectedReferences = currentReferences.filter(
    (r) => currentBrief?.referenceUrls.includes(r.repo_url));

  function patchBrief(patch: Partial<StudioBriefData>) {
    if (currentBrief) setBrief({ ...currentBrief, ...patch });
  }

  function briefToSave(): StudioBriefData | null {
    if (!currentBrief) return null;
    return {
      ...currentBrief,
      pages: pagesText !== null ? splitList(pagesText) : currentBrief.pages,
      features: featuresText !== null ? splitList(featuresText) : currentBrief.features,
    };
  }

  async function saveBrief(): Promise<StudioBriefData | null> {
    const toSave = briefToSave();
    if (!toSave || !data) return null;
    const first = selectedReferences[0];
    const result = await db.saveBrief(projectId, toSave, {
      niche: currentNiche,
      referenceRepo: first?.repo_url ?? null,
      referenceLicense: first?.license ?? null,
    });
    if (result.error) { setError(result.error); return null; }
    setBrief(toSave);
    return toSave;
  }

  async function onSave() {
    setBusy(true); setError(null); setMessage(null);
    const saved = await saveBrief();
    setBusy(false);
    if (saved) setMessage("Briefing do projeto salvo.");
  }

  async function generate() {
    if (!data) return;
    setBusy(true); setError(null); setMessage(null);
    // Sem a migration 010 o briefing não persiste, mas o Markdown versionado
    // continua gerável a partir do que está na tela.
    const savedBrief = data.briefPersisted ? await saveBrief() : briefToSave();
    if (!savedBrief) { setBusy(false); return; }
    const result = generateProjectMarkdown({
      projectName: data.project.name,
      clientName,
      niche: currentNiche,
      objective: savedBrief.objective,
      contact: contact || undefined,
      city: city || undefined,
      contractStatus: contractLabel,
      paymentStatus: payment.label,
      colorPalette: savedBrief.colorPalette || undefined,
      security: savedBrief.security || undefined,
      visualIdentity: savedBrief.visualIdentity || undefined,
      approvedData: savedBrief.approvedData || undefined,
      pendingDecisions: savedBrief.pendingDecisions || undefined,
      pages: savedBrief.pages,
      features: savedBrief.features,
      references: selectedReferences.map((r) => ({
        niche: r.niche, repoUrl: r.repo_url, license: r.license,
      })),
      checklist: currentChecklist.map((c) => ({ label: c.label, status: c.status })),
      dossier: dossier ? dossierMarkdown(dossier) : undefined,
    });
    if (!result.ok) { setBusy(false); setError(result.error); return; }
    const saved = await db.saveMarkdown(projectId, data.project.name, result.value);
    setBusy(false);
    if (saved.error || !saved.data) {
      setError(saved.error ?? "Falha ao gravar o texto Markdown.");
      return;
    }
    setCopied(false);
    setMarkdowns([saved.data, ...currentMarkdowns]);
    setMessage(`Texto Markdown versão ${saved.data.version} gravado no projeto.`);
  }

  async function toggleChecklist(item: ChecklistRow) {
    const next = item.status === "aprovado" ? "pendente" : "aprovado";
    setChecklist(currentChecklist.map((c) => (c.id === item.id ? { ...c, status: next } : c)));
    const result = await db.setChecklistItem(item.id, next);
    if (result.error) {
      setChecklist(currentChecklist);
      setError(result.error);
    }
  }

  if (state.loading) {
    return <div className="page"><p className="loading-note" role="status">Carregando projeto…</p></div>;
  }
  if (!state.configured || state.error || !data || !currentBrief) {
    return (
      <div className="page">
        <p><Link href="/studio" className="btn btn-ghost btn-sm">← Voltar ao Studio</Link></p>
        <section className="empty-state" role="alert">
          <div className="empty-line" aria-hidden="true" />
          <h2>{state.configured ? "Projeto não carregado" : "Sistema não conectado neste ambiente"}</h2>
          <p>{state.error ?? "Nada é exibido nem salvo sem a conexão real."}</p>
          <button type="button" className="btn btn-secondary" onClick={state.reload}>
            Tentar de novo
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="page">
      <p><Link href="/studio" className="btn btn-ghost btn-sm">← Voltar ao Studio</Link></p>
      <header className="page-head">
        <p className="eyebrow">Criação do site · página do projeto</p>
        <h1>{data.project.name}</h1>
        <p className="lead">
          Informações de criação preenchidas do lead, cliente, contrato e pagamento.
          Edite o briefing, escolha referências do nicho e gere somente o texto
          Markdown versionado.
        </p>
        <span className="phase-badge">
          {PROJECT_STATUS_LABELS[data.project.status] ?? data.project.status}
        </span>{" "}
        {data.lead && <StatusBadge status={data.lead.status} />}
      </header>

      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}
      {!data.briefPersisted && (
        <p className="alert alert-warn" role="status">
          O briefing ainda não está persistindo neste ambiente: a atualização do
          Studio (migration 202612160010) precisa ser aplicada. O texto Markdown
          continua podendo ser gerado e versionado.
        </p>
      )}

      <section className="card" aria-labelledby="projeto-dados">
        <h2 id="projeto-dados">Cliente e venda</h2>
        <div className="grid">
          <p className="note"><strong>Cliente:</strong> {clientName}</p>
          <p className="note"><strong>Contato:</strong> {contact || "não informado"}</p>
          <p className="note"><strong>Nicho:</strong> {currentNiche || "[definir]"}</p>
          <p className="note"><strong>Cidade:</strong> {city || "não informada"}</p>
          <p className="note"><strong>Contrato:</strong> {contractLabel}</p>
          <p className="note"><strong>Pagamento:</strong> {payment.label}</p>
        </div>
      </section>

      {dossier && (
        <section className="card" aria-labelledby="projeto-dossie">
          <h2 id="projeto-dossie">Dossiê automático — contrato e origem ({dossier.sourceLabel})</h2>
          <p className="note">
            Tudo que já existe do contrato e da busca que trouxe o cliente,
            para criar o site já com as informações dentro. O que falta está
            listado para coletar — nada é inventado.
          </p>
          {dossier.sections.map((section) => (
            <div key={section.title}>
              <h3>{section.title}</h3>
              {section.lines.map((line) => <p key={line} className="note">{line}</p>)}
            </div>
          ))}
          {dossier.missing.length > 0 && (
            <p className="note"><strong>Coletar com o cliente:</strong>{" "}
              {dossier.missing.join(" · ")}</p>
          )}
          <div className="actions">
            <button type="button" className="btn btn-secondary" disabled={busy}
              onClick={() => {
                setBrief(applyDossierToBrief(currentBrief, dossier));
                setMessage("Dossiê aplicado aos campos vazios do briefing. Salve para persistir.");
              }}>
              Usar dossiê no briefing
            </button>
          </div>
        </section>
      )}

      <section className="card" aria-labelledby="projeto-briefing">
        <h2 id="projeto-briefing">Informações de criação</h2>
        <div className="form-grid">
          <label className="field">Objetivo do site
            <textarea value={currentBrief.objective}
              onChange={(e) => patchBrief({ objective: e.target.value })}
              placeholder="Ex.: gerar pedidos no WhatsApp da loja" /></label>
          <label className="field">Nicho
            <input value={currentNiche} onChange={(e) => setNiche(e.target.value)} /></label>
          <label className="field">Páginas (uma por linha ou separadas por vírgula)
            <textarea value={pagesText ?? currentBrief.pages.join("\n")}
              onChange={(e) => setPagesText(e.target.value)} /></label>
          <label className="field">Funcionalidades (uma por linha ou separadas por vírgula)
            <textarea value={featuresText ?? currentBrief.features.join("\n")}
              onChange={(e) => setFeaturesText(e.target.value)} /></label>
          <label className="field">Paleta de cores
            <input value={currentBrief.colorPalette}
              onChange={(e) => patchBrief({ colorPalette: e.target.value })}
              placeholder="Ex.: azul-marinho #0A1628, azul vivo #0057FF, branco" /></label>
          <label className="field">Identidade visual
            <textarea value={currentBrief.visualIdentity}
              onChange={(e) => patchBrief({ visualIdentity: e.target.value })}
              placeholder="Logo, fontes, estilo, fotos reais…" /></label>
          <label className="field">Segurança e privacidade
            <textarea value={currentBrief.security}
              onChange={(e) => patchBrief({ security: e.target.value })}
              placeholder="Dados coletados, formulários, LGPD, acessos…" /></label>
          <label className="field">Dados aprovados pelo cliente
            <textarea value={currentBrief.approvedData}
              onChange={(e) => patchBrief({ approvedData: e.target.value })}
              placeholder="Textos, preços e informações reais aprovados" /></label>
          <label className="field">Pendências e decisões
            <textarea value={currentBrief.pendingDecisions}
              onChange={(e) => patchBrief({ pendingDecisions: e.target.value })} /></label>
        </div>
        <div className="actions">
          <button type="button" className="btn btn-secondary" disabled={busy}
            onClick={() => void onSave()}>
            {busy ? "Salvando…" : "Salvar briefing"}
          </button>
          <button type="button" className="btn btn-primary" disabled={busy}
            onClick={() => void generate()}>
            {busy ? "Gravando…" : "Gerar texto Markdown"}
          </button>
        </div>
        <p className="note">
          Não existe botão de gerar projeto/site automaticamente. A execução do site
          é etapa separada, com preview e aprovações próprias.
        </p>
      </section>

      <StudioReferences
        db={db}
        references={currentReferences}
        initialNiche={currentNiche}
        selectable
        selectedUrls={currentBrief.referenceUrls}
        onRegistered={(reference) => setReferences([reference, ...currentReferences])}
        onToggleSelect={(reference) => {
          const urls = currentBrief.referenceUrls.includes(reference.repo_url)
            ? currentBrief.referenceUrls.filter((u) => u !== reference.repo_url)
            : [...currentBrief.referenceUrls, reference.repo_url];
          patchBrief({ referenceUrls: urls });
        }}
      />
      {selectedReferences.length > 0 && (
        <p className="note">
          Referências selecionadas para este projeto:{" "}
          {selectedReferences.map((r) => `${r.repo_url} (${r.license})`).join(" · ")}
          {" "}— salve o briefing para persistir a seleção.
        </p>
      )}

      <section className="card" aria-labelledby="projeto-checklist">
        <h2 id="projeto-checklist">Checklist</h2>
        {currentChecklist.length === 0 ? (
          <p className="note">Checklist ainda não criado para este projeto.</p>
        ) : (
          <div className="check-grid">
            {currentChecklist.map((item) => (
              <label key={item.id} className="check-card">
                <input type="checkbox" checked={item.status === "aprovado"}
                  onChange={() => void toggleChecklist(item)} />
                <span>{item.label}<small>{item.status}</small></span>
              </label>
            ))}
          </div>
        )}
      </section>

      {latest && (
        <Accordion title={`Texto Markdown — versão ${latest.version} de ${currentMarkdowns.length}`}
          defaultOpen>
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
          {currentMarkdowns.length > 1 && (
            <p className="note">
              Versões gravadas: {currentMarkdowns.map((v) => `v${v.version}`).join(", ")}.
            </p>
          )}
        </Accordion>
      )}
    </div>
  );
}
