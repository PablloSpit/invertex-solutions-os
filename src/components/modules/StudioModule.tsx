"use client";
import { friendlyError } from "@/lib/domain/display-text";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { buildStudioClients, type StudioClientCard } from "@/lib/domain/studio";
import { PROJECT_STATUS_LABELS, CONTRACT_STATUS_LABELS } from "@/lib/domain/modules";
import { createStudioData, type StudioHomeData } from "@/lib/data/studio";
import { Accordion, brl, StatusBadge, useModuleLoad } from "./shared";
import { StudioReferences } from "./StudioReferences";
import { StudioGeneration } from "./StudioGeneration";
import { StudioMiniApps } from "./StudioMiniApps";
import { StudioSmartLinks } from "./StudioSmartLinks";

const EMPTY: StudioHomeData = {
  leads: [], clients: [], contracts: [], payments: [], projects: [], references: [],
};

/** Estado honesto do Studio, sem citar o provedor do banco. */
function StudioState({ loading, configured, error, reload }: {
  loading: boolean; configured: boolean; error: string | null; reload: () => void;
}) {
  if (loading) return <p className="loading-note" role="status">Carregando…</p>;
  if (!configured) {
    return (
      <section className="empty-state">
        <div className="empty-line" aria-hidden="true" />
        <h2>Sistema não conectado neste ambiente</h2>
        <p>Nada é exibido nem salvo sem conexão. Fale com o administrador e recarregue a página.</p>
      </section>
    );
  }
  if (error) {
    return (
      <section className="empty-state" role="alert">
        <div className="empty-line" aria-hidden="true" />
        <h2>Não foi possível carregar</h2>
        <p>{friendlyError(error)}</p>
        <button type="button" className="btn btn-secondary" onClick={reload}>Tentar de novo</button>
      </section>
    );
  }
  return null;
}

export function StudioModule() {
  const router = useRouter();
  const db = useMemo(() => createStudioData(), []);
  const state = useModuleLoad<StudioHomeData>(() => db.loadHome(), EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [newClient, setNewClient] = useState("");
  const [newNiche, setNewNiche] = useState("");

  const cards = useMemo(() => buildStudioClients(state.data), [state.data]);
  const orphanProjects = state.data.projects.filter(
    (p) => !cards.some((c) => c.projects.some((cp) => cp.id === p.id)));

  async function createSite(card: StudioClientCard) {
    setBusyKey(card.key); setError(null);
    const existing = card.projects.find((p) => p.status !== "arquivado") ?? card.projects[0];
    const result = await db.ensureProjectForClient({
      name: card.name, niche: card.niche, clientId: card.clientId,
      leadId: card.leadId, contractId: card.contractId,
      existingProjectId: existing?.id ?? null,
    });
    setBusyKey(null);
    if (result.error || !result.data) {
      setError(result.error ?? "Falha ao abrir o projeto do cliente.");
      return;
    }
    router.push(`/studio/${result.data.id}`);
  }

  async function createManual() {
    if (!newClient.trim()) { setError("Informe o nome do cliente."); return; }
    setBusyKey("manual"); setError(null);
    const result = await db.createManualClientProject({
      companyName: newClient.trim(), niche: newNiche.trim(),
    });
    setBusyKey(null);
    if (result.error || !result.data) {
      setError(result.error ?? "Falha ao criar cliente e projeto.");
      return;
    }
    router.push(`/studio/${result.data.id}`);
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Clientes, projetos, referências e domínios</p>
        <h1>Studio</h1>
        <p className="lead">Clientes, projetos, sites em massa, mini apps por nicho e link inteligente que converte.</p>
        <span className="phase-badge">Preview só publica depois da sua aprovação</span>
      </header>

      <StudioState {...state} />
      {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}

      {!state.loading && state.configured && !state.error && (
        <>
          <StudioGeneration />

          <StudioMiniApps />

          <StudioSmartLinks />

          <section aria-labelledby="studio-clientes">
            <div className="list-toolbar">
              <h2 id="studio-clientes">Clientes interligados</h2>
              <span className="list-count">{cards.length} cliente(s)</span>
            </div>
            {cards.length === 0 ? (
              <p className="note">
                Nenhum cliente ainda. Lead marcado como interessado, contrato gerado
                ou pagamento registrado aparece aqui automaticamente, com os dados
                já preenchidos.
              </p>
            ) : (
              <div className="grid">
                {cards.map((card) => (
                  <article key={card.key} className="card">
                    <div className="card-head">
                      <h3>{card.name}</h3>
                      {card.leadStatus && <StatusBadge status={card.leadStatus} />}
                    </div>
                    <p className="note">
                      {card.origins.join(" · ")}
                      {card.niche ? ` · Nicho: ${card.niche}` : " · Nicho: [definir]"}
                      {card.city ? ` · ${card.city}` : ""}
                    </p>
                    <p className="note">{card.contact || "Contato não informado"}</p>
                    <p className="note">
                      Contrato: {card.contractStatus
                        ? `${CONTRACT_STATUS_LABELS[card.contractStatus] ?? card.contractStatus}`
                          + (card.contractTotal != null ? ` · ${brl(Number(card.contractTotal))}` : "")
                        : "sem contrato"}
                      {" · "}Pagamento: {card.paymentStatus}
                    </p>
                    {card.projects.length > 0 && (
                      <p className="note">
                        Projeto: {card.projects.map((p) =>
                          `${p.name} (${PROJECT_STATUS_LABELS[p.status] ?? p.status})`).join(" · ")}
                      </p>
                    )}
                    <div className="actions">
                      <button type="button" className="btn btn-primary"
                        disabled={busyKey === card.key}
                        onClick={() => void createSite(card)}>
                        {busyKey === card.key ? "Abrindo…" : "Criar site"}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <Accordion title={`Projetos (${state.data.projects.length})`}
            hint="Cada projeto abre na página inteira de criação.">
            {state.data.projects.length === 0 ? (
              <p className="note">Nenhum projeto ainda.</p>
            ) : (
              <ul className="rows">
                {state.data.projects.map((p) => (
                  <li key={p.id} className="row">
                    <span>
                      <strong>{p.name}</strong>
                      <small>
                        {p.niche ? ` · ${p.niche}` : ""}
                        {` · ${PROJECT_STATUS_LABELS[p.status] ?? p.status}`}
                        {orphanProjects.some((o) => o.id === p.id) ? " · sem cliente ligado" : ""}
                      </small>
                    </span>
                    <Link href={`/studio/${p.id}`} className="btn btn-ghost btn-sm">
                      Abrir projeto
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Accordion inline title="Novo cliente manual"
              hint="Para cliente fora do fluxo de lead/contrato.">
              <div className="form-grid">
                <label className="field">Nome do cliente
                  <input value={newClient} onChange={(e) => setNewClient(e.target.value)} /></label>
                <label className="field">Nicho
                  <input value={newNiche} onChange={(e) => setNewNiche(e.target.value)} /></label>
              </div>
              <button type="button" className="btn btn-secondary" disabled={busyKey === "manual"}
                onClick={() => void createManual()}>
                {busyKey === "manual" ? "Criando…" : "Criar cliente e abrir projeto"}
              </button>
            </Accordion>
          </Accordion>

          <StudioReferences
            db={db}
            references={state.data.references}
            onRegistered={(reference) => state.setData((current) => ({
              ...current, references: [reference, ...current.references],
            }))}
          />
        </>
      )}
    </div>
  );
}
