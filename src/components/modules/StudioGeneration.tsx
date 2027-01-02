"use client";
import { plural } from "@/lib/domain/plural";
import { displayLabel, friendlyError } from "@/lib/domain/display-text";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CRAFT_ANYTHING, CRAFT_ANYTHING_STANDARD_LINES,
  GENERATION_EXECUTOR_LABELS, GENERATION_MODE_LABELS,
  GENERATION_STATUS_LABELS, MAX_GENERATION_BATCH, executorForMode,
  type GenerationExecutor, type GenerationMode, type GenerationStatus,
  type SiteSkillStep,
} from "@/lib/domain/studio-generation";
import { whatsappMessageLink } from "@/lib/domain/messages";
import { Accordion, StatusBadge } from "./shared";
import { ScrollableTabRow } from "@/components/ui";

interface Generation {
  id: string; lead_id: string | null; client_id: string | null;
  mode: GenerationMode; origin: string; status: GenerationStatus;
  business_name: string; niche: string | null; city: string | null;
  slug: string; current_version: number; feedback: string | null;
  error_message: string | null; created_at: string;
}
interface Candidate {
  id: string; company_name: string; niche?: string | null;
  city?: string | null; state?: string | null; status?: string;
  phone?: string | null; source?: string | null;
}
interface Detail {
  generation: Generation; html: string | null;
  previewUrl: string; message: string | null;
  versions: { version: number; status: string; provider: string | null }[];
  executor: GenerationExecutor;
  skillPlan: SiteSkillStep[];
  officialCommand: string;
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok && !(data as { created?: unknown[] }).created) {
    throw new Error(data.error ?? "Falha na operação.");
  }
  return data;
}

/**
 * Geração de sites em massa dentro do Studio: selecionar até 10 comércios
 * (lote aprovado/Frios ou busca nova nicho+cidade), o executor gera pela
 * ponte, Pabllo aprova o preview e só então a mensagem sai pronta com o
 * link — envio manual pelo canal de origem. Executor (26/12/2026):
 * demonstrativo quem cria é a Muse, modelando o pensamento das skills
 * do kit; site final de cliente quem executa é o Claude Code, com as
 * skills instaladas, seguindo o comando oficial montado das
 * especificações do cliente e devolvendo pela fila/MCP.
 */
export function StudioGeneration() {
  const [generations, setGenerations] = useState<Generation[]>([]);
  const [demoCandidates, setDemoCandidates] = useState<Candidate[]>([]);
  const [finalClients, setFinalClients] = useState<Candidate[]>([]);
  const [closedLeads, setClosedLeads] = useState<Candidate[]>([]);
  const [mode, setMode] = useState<GenerationMode>("demonstrativo");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [niche, setNiche] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [specs, setSpecs] = useState({
    objective: "", pages: "", features: "", visualIdentity: "",
    colorPalette: "", approvedData: "", references: "",
    pendingDecisions: "",
  });
  const [detail, setDetail] = useState<Detail | null>(null);
  const [showCommand, setShowCommand] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [showMessage, setShowMessage] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{
        generations: Generation[];
        candidates: {
          demonstrativo: Candidate[];
          final: { clients: Candidate[]; closedLeads: Candidate[] };
        };
      }>("/api/studio/generations");
      setGenerations(data.generations);
      setDemoCandidates(data.candidates.demonstrativo);
      setFinalClients(data.candidates.final.clients);
      setClosedLeads(data.candidates.final.closedLeads);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar gerações.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const candidates = useMemo(
    () => mode === "demonstrativo"
      ? demoCandidates.map((c) => ({ ...c, kind: "lead" as const }))
      : [
          ...finalClients.map((c) => ({ ...c, kind: "client" as const })),
          ...closedLeads.map((c) => ({ ...c, kind: "lead" as const })),
        ],
    [mode, demoCandidates, finalClients, closedLeads]);

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_GENERATION_BATCH) next.add(id);
      else setError(`Máximo de ${MAX_GENERATION_BATCH} comércios por vez.`);
      return next;
    });
  }

  async function generate() {
    const chosen = candidates.filter((c) => selected.has(c.id));
    if (!chosen.length) { setError("Selecione ao menos um comércio."); return; }
    setBusy("generate"); setError(null); setNotice(null);
    try {
      const data = await api<{
        created: Generation[];
        failures: { companyName: string; error: string }[];
      }>("/api/studio/generations", {
        method: "POST",
        body: JSON.stringify({
          mode,
          leadIds: chosen.filter((c) => c.kind === "lead").map((c) => c.id),
          clientIds: chosen.filter((c) => c.kind === "client").map((c) => c.id),
          // Especificações do cliente: só no site final (Claude Code).
          // Mesclam no servidor com o briefing do projeto, se houver.
          specs: mode === "final" ? specs : undefined,
        }),
      });
      setSelected(new Set());
      setNotice(mode === "final"
        ? `${plural(data.created.length, "site final", "sites finais")} na fila do Claude Code, `
          + "com o comando oficial e as skills selecionadas por site. "
          + "A entrega volta aqui aguardando sua aprovação."
        : `${plural(data.created.length, "site demonstrativo", "sites demonstrativos")} na fila da Muse. `
          + "Quando ficarem prontos, aprove o preview aqui antes de qualquer mensagem.");
      if (data.failures.length) {
        setError(data.failures.map((f) => `${f.companyName}: ${f.error}`).join(" · "));
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao enfileirar.");
    } finally {
      setBusy(null);
    }
  }

  async function search() {
    if (!niche.trim() || !city.trim()) {
      setError("Informe nicho e cidade para buscar comércios sem site.");
      return;
    }
    setBusy("search"); setError(null); setNotice(null);
    try {
      const data = await api<{ note: string }>("/api/studio/search", {
        method: "POST",
        body: JSON.stringify({
          niche: niche.trim(), city: city.trim(),
          state: state.trim() || undefined, quantity: MAX_GENERATION_BATCH,
        }),
      });
      setNotice(data.note);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na busca.");
    } finally {
      setBusy(null);
    }
  }

  async function openDetail(generation: Generation) {
    setBusy(generation.id); setError(null); setShowMessage(false);
    setShowCommand(false);
    try {
      const data = await api<Detail>(`/api/studio/generations/${generation.id}`);
      setDetail(data);
      setNotice(`Preview de ${data.generation.business_name} aberto abaixo (${GENERATION_STATUS_LABELS[data.generation.status]}).`);
      window.setTimeout(() => document.getElementById("studio-preview-detalhe")
        ?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
      setFeedback(data.generation.feedback ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao abrir o preview.");
    } finally {
      setBusy(null);
    }
  }

  async function act(action: "aprovar" | "rejeitar" | "regenerar" | "cancelar") {
    if (!detail) return;
    setBusy(action); setError(null); setNotice(null);
    try {
      await api(`/api/studio/generations/${detail.generation.id}`, {
        method: "PATCH",
        body: JSON.stringify({ action, feedback: feedback.trim() || undefined }),
      });
      setNotice(action === "aprovar"
        ? `${detail.generation.business_name}: preview aprovado e publicado. Use “Ver mensagem” abaixo para copiar a mensagem com o link (envio manual).`
        : action === "rejeitar"
          ? `${detail.generation.business_name}: preview rejeitado. Ajuste o feedback e clique em regenerar quando quiser.`
          : action === "regenerar"
            ? `${detail.generation.business_name}: regeneração na fila do executor `
              + `(${GENERATION_EXECUTOR_LABELS[executorForMode(detail.generation.mode)]}), `
              + "com as mesmas especificações e o feedback."
            : `${detail.generation.business_name}: geração cancelada.`);
      await load();
      await openDetail(detail.generation);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na ação.");
    } finally {
      setBusy(null);
    }
  }

  const detailPhone = useMemo(() => {
    if (!detail) return null;
    const lead = [...demoCandidates, ...closedLeads]
      .find((c) => c.id === detail.generation.lead_id);
    const client = finalClients.find((c) => c.id === detail.generation.client_id);
    return lead?.phone ?? client?.phone ?? null;
  }, [detail, demoCandidates, closedLeads, finalClients]);

  return (
    <section aria-labelledby="studio-geracao">
      <div className="list-toolbar">
        <h2 id="studio-geracao">Gerar sites em massa</h2>
        <span className="list-count">{plural(generations.length, "geração", "gerações")}</span>
      </div>
      {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
      {notice && <p className="alert alert-ok" role="status">{notice}</p>}

      <ScrollableTabRow label="Modo de geração" activeKey={mode}>
        {(Object.keys(GENERATION_MODE_LABELS) as GenerationMode[]).map((item) => (
          <button key={item} type="button" role="tab"
            aria-selected={mode === item}
            className={`tab${mode === item ? " active" : ""}`}
            onClick={() => { setMode(item); setSelected(new Set()); }}>
            {GENERATION_MODE_LABELS[item]}
          </button>
        ))}
      </ScrollableTabRow>

      {mode === "demonstrativo" && (
        <Accordion title="Buscar comércios sem site (nicho + cidade)"
          hint="Até 10 por busca; voltam aguardando aprovação manual.">
          <div className="form-grid">
            <label className="field">Nicho
              <input value={niche} onChange={(e) => setNiche(e.target.value)}
                placeholder="Ex.: assistência técnica" /></label>
            <label className="field">Cidade
              <input value={city} onChange={(e) => setCity(e.target.value)}
                placeholder="Ex.: São José dos Campos" /></label>
            <label className="field">Estado (opcional)
              <input value={state} onChange={(e) => setState(e.target.value)}
                placeholder="SP" maxLength={2} /></label>
          </div>
          <button type="button" className="btn btn-secondary"
            disabled={busy === "search"} onClick={() => void search()}>
            {busy === "search" ? "Enfileirando…" : "Buscar até 10 sem site"}
          </button>
        </Accordion>
      )}

      {mode === "final" && (
        <Accordion title="Craft Anything — padrão de toda criação de site"
          hint="Primeira vez instala; depois sempre ativo com as referências e a economia de tokens.">
          <p className="note">
            Programa aberto {CRAFT_ANYTHING.repo} ({CRAFT_ANYTHING.license},{" "}
            {CRAFT_ANYTHING.status}), não é skill: estuda a referência em
            3 larguras, o Claude Code constrói e ele pontua a semelhança
            em loop até ~90%, usando o limite da conta Claude. O padrão
            abaixo já vai dentro do comando oficial de cada site final.
          </p>
          <ul>
            {CRAFT_ANYTHING_STANDARD_LINES.map((line) => (
              <li key={line.slice(0, 32)} className="note">{line}</li>
            ))}
          </ul>
          <p className="note">
            Instalação oficial:{" "}
            <a href={CRAFT_ANYTHING.url} target="_blank" rel="noreferrer">
              {CRAFT_ANYTHING.url}
            </a>{" "}
            (releases oficiais). Nada é instalado na sua máquina sem você.
          </p>
        </Accordion>
      )}

      {mode === "final" && (
        <Accordion title="Especificações do cliente (comando do Claude Code)">
          <div className="form-grid">
            <label className="field">Objetivo do site
              <input value={specs.objective}
                onChange={(e) => setSpecs({ ...specs, objective: e.target.value })}
                placeholder="Ex.: captar pedidos pelo WhatsApp" /></label>
            <label className="field">Páginas / seções (separar por vírgula)
              <input value={specs.pages}
                onChange={(e) => setSpecs({ ...specs, pages: e.target.value })}
                placeholder="Início, Serviços, Sobre, Contato" /></label>

            <fieldset className="field"><legend>O que entra no site (selecione várias)</legend>
              <div className="form-grid">
              {["Início","Serviços","Sobre","Depoimentos","Galeria/Fotos","Cardápio/Catálogo","Agendamento","Botão WhatsApp","Mapa/Como chegar","Avaliações Google","Instagram","Formulário de orçamento","Blog","Área do cliente","Link inteligente","Placa NFC","Fideliza"].map((opt) => {
                const chosen = specs.features.split(",").map((x) => x.trim()).includes(opt);
                return (<label key={opt}><input type="checkbox" checked={chosen}
                  onChange={() => setSpecs({ ...specs, features: chosen
                    ? specs.features.split(",").map((x) => x.trim()).filter((x) => x && x !== opt).join(", ")
                    : [specs.features, opt].filter(Boolean).join(", ") })} /> {opt}</label>);
              })}
              </div>
            </fieldset>
            <label className="field">Funcionalidades (separar por vírgula)
              <input value={specs.features}
                onChange={(e) => setSpecs({ ...specs, features: e.target.value })}
                placeholder="Botão de WhatsApp, agendamento, cardápio" /></label>
            <label className="field">Identidade visual do cliente
              <input value={specs.visualIdentity}
                onChange={(e) => setSpecs({ ...specs, visualIdentity: e.target.value })}
                placeholder="Ex.: logo atual, visual limpo e premium" /></label>
            <label className="field">Paleta de cores
              <input value={specs.colorPalette}
                onChange={(e) => setSpecs({ ...specs, colorPalette: e.target.value })}
                placeholder="Ex.: azul-marinho, azul vivo e branco" /></label>
            <label className="field">Referências (modelar, nunca copiar)
              <input value={specs.references}
                onChange={(e) => setSpecs({ ...specs, references: e.target.value })}
                placeholder="Links ou nomes de referência aprovados" /></label>
          </div>
          <label className="field">Dados reais aprovados (serviços, preços, textos)
            <textarea value={specs.approvedData} rows={3}
              onChange={(e) => setSpecs({ ...specs, approvedData: e.target.value })}
              placeholder="Só o que o cliente aprovou. O que não estiver aqui, o Claude Code não inventa." />
          </label>
          <label className="field">Pendências / decisões em aberto
            <textarea value={specs.pendingDecisions} rows={2}
              onChange={(e) => setSpecs({ ...specs, pendingDecisions: e.target.value })}
              placeholder="Ex.: aguardando fotos reais do cliente" />
          </label>
        </Accordion>
      )}

      <h3>
        {mode === "demonstrativo"
          ? "Lote aprovado / Frios sem site"
          : "Clientes fechados"}
        {` (${candidates.length})`}
      </h3>
      {loading ? (
        <p className="loading-note" role="status">Carregando comércios reais…</p>
      ) : candidates.length === 0 ? (
        <p className="note">
          {mode === "demonstrativo"
            ? "Nenhum comércio elegível agora. Aprove um lote no Buscar ou busque nicho + cidade acima."
            : "Nenhum cliente fechado ainda. O modo final libera com contrato/cliente cadastrado."}
        </p>
      ) : (
        <>
          <ul className="rows">
            {candidates.slice(0, 100).map((candidate) => (
              <li key={`${candidate.kind}-${candidate.id}`} className="row">
                <label>
                  <input type="checkbox"
                    checked={selected.has(candidate.id)}
                    onChange={() => toggle(candidate.id)} />{" "}
                  <strong>{candidate.company_name}</strong>
                  <small>
                    {candidate.niche ? ` · ${candidate.niche}` : ""}
                    {candidate.city ? ` · ${candidate.city}` : ""}
                    {candidate.state ? `/${candidate.state}` : ""}
                    {candidate.status ? ` · ${displayLabel(candidate.status)}` : ""}
                  </small>
                </label>
              </li>
            ))}
          </ul>
          <div className="actions">
            <button type="button" className="btn btn-primary"
              disabled={busy === "generate" || selected.size === 0}
              onClick={() => void generate()}>
              {busy === "generate"
                ? "Enfileirando…"
                : mode === "final"
                  ? `Enviar ${selected.size || ""} sites finais para o Claude Code`.trim()
                  : `Gerar ${selected.size || ""} demonstrativos com a Muse`.trim()}
            </button>
            <span className="note">{selected.size}/{MAX_GENERATION_BATCH} selecionados</span>
          </div>
        </>
      )}

      <h3>Fila e previews</h3>
      {generations.length === 0 ? (
        <p className="note">Nenhuma geração ainda.</p>
      ) : (
        <ul className="rows">
          {generations.map((generation) => (
            <li key={generation.id} className="row">
              <span>
                <strong>{generation.business_name}</strong>
                <small>
                  {` · ${GENERATION_MODE_LABELS[generation.mode]}`}
                  {` · executor: ${GENERATION_EXECUTOR_LABELS[executorForMode(generation.mode)]}`}
                  {generation.city ? ` · ${generation.city}` : ""}
                  {generation.current_version > 0
                    ? ` · versão ${generation.current_version}` : ""}
                  {generation.error_message ? ` · ${generation.error_message}` : ""}
                </small>
              </span>
              <StatusBadge status={generation.status} />
              <span className="note">{GENERATION_STATUS_LABELS[generation.status]}</span>
              <button type="button" className="btn btn-ghost btn-sm"
                disabled={busy === generation.id}
                onClick={() => void openDetail(generation)}>
                {generation.status === "aprovado_publicado"
                  ? "Ver mensagem / preview" : "Abrir preview"}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="actions">
        <button type="button" className="btn btn-ghost btn-sm"
          onClick={() => void load()}>Atualizar fila</button>
      </div>

      {detail && (
        <section className="card" id="studio-preview-detalhe" aria-label="Preview do site gerado">
          <div className="card-head">
            <h3>{detail.generation.business_name}</h3>
            <StatusBadge status={detail.generation.status} />
          </div>
          <p className="note">
            {GENERATION_STATUS_LABELS[detail.generation.status]}
            {detail.generation.current_version > 0
              ? ` · versão ${detail.generation.current_version}` : ""}
            {detail.generation.status === "aprovado_publicado"
              ? ` · ${detail.previewUrl}` : " · ainda não publicado"}
            {` · executor: ${GENERATION_EXECUTOR_LABELS[detail.executor]}`}
          </p>
          <div className="actions">
            <button type="button" className="btn btn-ghost btn-sm"
              onClick={() => setShowCommand((v) => !v)}>
              {showCommand ? "Esconder comando oficial" : "Ver comando oficial deste site"}
            </button>
            {detail.officialCommand && (
              <button type="button" className="btn btn-secondary btn-sm"
                onClick={() => {
                  void navigator.clipboard?.writeText(detail.officialCommand);
                  setNotice(detail.executor === "claude_code"
                    ? "Comando oficial copiado. Cole direto no Claude Code se quiser executar fora da fila; a entrega volta pelo MCP."
                    : "Comando oficial copiado.");
                }}>
                Copiar comando
              </button>
            )}
          </div>
          {showCommand && (
            <>
              {detail.skillPlan.length > 0 && (
                <p className="note">
                  Skills selecionadas, nesta ordem:{" "}
                  {detail.skillPlan.map((step) => step.skill).join(" → ")}
                </p>
              )}
              <label className="field">
                Comando oficial ({GENERATION_EXECUTOR_LABELS[detail.executor]})
                <textarea readOnly rows={14} value={detail.officialCommand} />
              </label>
            </>
          )}
          {detail.html ? (
            <iframe title={`Preview de ${detail.generation.business_name}`}
              srcDoc={detail.html} sandbox="allow-scripts"
              style={{
                width: "100%", height: 560, border: "1px solid var(--border)",
                borderRadius: 16, background: "#fff",
              }} />
          ) : (
            <p className="note">
              {detail.generation.status === "bloqueado_apagado"
                ? "Preview apagado automaticamente: o comércio bloqueou na 3ª recusa."
                : `O executor (${GENERATION_EXECUTOR_LABELS[detail.executor]}) ainda não devolveu este site. Ele aparece aqui para aprovação.`}
            </p>
          )}
          {detail.generation.status === "aguardando_aprovacao" && (
            <>
              <label className="field">Feedback se rejeitar (opcional)
                <textarea value={feedback}
                  onChange={(e) => setFeedback(e.target.value)} rows={3}
                  placeholder="Ex.: hero mais limpo, menos texto, cor mais escura…" />
              </label>
              <div className="actions">
                <button type="button" className="btn btn-primary"
                  disabled={busy !== null} onClick={() => void act("aprovar")}>
                  Aprovar e publicar preview
                </button>
                <button type="button" className="btn btn-secondary"
                  disabled={busy !== null} onClick={() => void act("rejeitar")}>
                  Rejeitar
                </button>
              </div>
            </>
          )}
          {["rejeitado", "falhou", "aprovado_publicado"].includes(detail.generation.status) && (
            <>
              <label className="field">Ajuste para regenerar (opcional)
                <textarea value={feedback}
                  onChange={(e) => setFeedback(e.target.value)} rows={3} />
              </label>
              <div className="actions">
                <button type="button" className="btn btn-secondary"
                  disabled={busy !== null} onClick={() => void act("regenerar")}>
                  Regenerar com o executor ({GENERATION_EXECUTOR_LABELS[detail.executor]})
                </button>
              </div>
            </>
          )}
          {["na_fila", "gerando"].includes(detail.generation.status) && (
            <div className="actions">
              <button type="button" className="btn btn-ghost"
                disabled={busy !== null} onClick={() => void act("cancelar")}>
                Cancelar geração
              </button>
            </div>
          )}
          {detail.generation.status === "aprovado_publicado" && detail.message && (
            <>
              <div className="actions">
                <button type="button" className="btn btn-primary"
                  onClick={() => setShowMessage((v) => !v)}>
                  Ver mensagem
                </button>
                <a className="btn btn-ghost" href={detail.previewUrl}
                  target="_blank" rel="noreferrer">Abrir preview publicado</a>
              </div>
              {showMessage && (
                <>
                  <label className="field">Mensagem personalizada (envio manual)
                    <textarea readOnly rows={7} value={detail.message} />
                  </label>
                  <div className="actions">
                    <button type="button" className="btn btn-secondary"
                      onClick={() => {
                        void navigator.clipboard?.writeText(detail.message ?? "");
                        setNotice(`Mensagem de ${detail.generation.business_name} copiada. Envie manualmente pelo canal de origem, em horário comercial.`);
                      }}>
                      Copiar mensagem
                    </button>
                    {whatsappMessageLink(detailPhone, detail.message) && (
                      <a className="btn btn-ghost"
                        href={whatsappMessageLink(detailPhone, detail.message) ?? undefined}
                        target="_blank" rel="noreferrer">
                        Abrir WhatsApp com a mensagem
                      </a>
                    )}
                  </div>
                  <p className="note">
                    Nada é enviado automaticamente. Confira e envie você,
                    pelo canal de origem, em horário comercial.
                  </p>
                </>
              )}
            </>
          )}
        </section>
      )}
    </section>
  );
}
