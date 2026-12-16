"use client";
import { useState } from "react";
import { approveBatch } from "@/lib/domain/leads";
import { cancelTask, createSearchTasks, SEARCH_SOURCES, validateSearchRequest, type MuseTask } from "@/lib/domain/search";
import type { Lead, SearchBatch, SearchSource } from "@/lib/domain/types";
import { LocalModeBanner, STATUS_LABELS } from "./shared";

const DEMO_BATCH_LEADS: Lead[] = [
  { id: "demo-b1", companyName: "Barbearia Exemplo (fictícia)", source: "instagram", city: "Cidade Exemplo", phone: "5500000000001", lastActivityAt: new Date().toISOString(), status: "aguardando_aprovacao", batchId: "lote-demo", attempts: 0 },
  { id: "demo-b2", companyName: "Loja Sem Contato (fictícia)", source: "google", city: "Cidade Exemplo", lastActivityAt: new Date().toISOString(), status: "aguardando_aprovacao", batchId: "lote-demo", attempts: 0 },
];

export function SearchModule() {
  const [sources, setSources] = useState<SearchSource[]>(["google_maps", "instagram"]);
  const [niche, setNiche] = useState("");
  const [city, setCity] = useState("");
  const [quantity, setQuantity] = useState(30);
  const [tasks, setTasks] = useState<MuseTask[]>([]);
  const [batch, setBatch] = useState<SearchBatch>({
    id: "lote-demo", status: "aguardando_aprovacao", sourcesRunning: [], createdAt: new Date().toISOString(),
  });
  const [batchLeads, setBatchLeads] = useState<Lead[]>(DEMO_BATCH_LEADS);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function toggleSource(source: SearchSource) {
    setSources((current) => current.includes(source) ? current.filter((s) => s !== source) : [...current, source]);
  }

  function queueSearch() {
    const request = { sources, niche, country: "Brasil", city, quantityPerSource: quantity };
    const valid = validateSearchRequest(request);
    if (!valid.ok) { setError(valid.error); setMessage(null); return; }
    const created = createSearchTasks(request, `lote-${Date.now()}`, new Date().toISOString());
    if (!created.ok) { setError(created.error); return; }
    setTasks((current) => [...created.value, ...current]);
    setError(null);
    setMessage("Tarefas criadas na fila local. Com o Supabase ligado, elas vão para a fila da Muse; nenhum lead entra aprovado automaticamente.");
  }

  function approveDemoBatch() {
    const result = approveBatch(batch, batchLeads, "usuario-local", new Date().toISOString());
    if (!result.ok) { setError(result.error); return; }
    setBatch(result.value.batch);
    setBatchLeads(result.value.leads);
    setError(null);
    setMessage(`Lote fictício aprovado: ${result.value.leads.length} lead(s) no CRM, ${result.value.discarded.length} descartado(s) pelos filtros.`);
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Prospecção · segunda opção do menu</p>
        <h1>Buscar</h1>
        <p className="lead">Fontes, programação, fila da Muse e lote aguardando aprovação manual.</p>
        <span className="phase-badge">Busca automática diária às 07h (America/Sao_Paulo)</span>
      </header>
      <LocalModeBanner />
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}

      <section className="card" aria-labelledby="nova-busca">
        <h2 id="nova-busca">Nova busca</h2>
        <fieldset className="field">
          <legend>Fontes (1–30 por fonte, sem somar)</legend>
          <div className="check-grid">
            {SEARCH_SOURCES.map((source) => (
              <label key={source.id} className="check-card">
                <input type="checkbox" checked={sources.includes(source.id)} onChange={() => toggleSource(source.id)} />
                <span><strong>{source.label}</strong><small>{source.rule}</small></span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="form-grid">
          <label className="field">Nicho
            <input value={niche} onChange={(e) => setNiche(e.target.value)} placeholder="Ex.: barbearia" />
          </label>
          <label className="field">Cidade/região
            <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Ex.: São José dos Campos, SP" />
          </label>
          <label className="field">Quantidade por fonte
            <input type="number" min={1} max={30} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} />
          </label>
        </div>
        <button type="button" className="btn btn-secondary" onClick={queueSearch}>Criar tarefas na fila</button>
        <p className="note">Filtros obrigatórios: última atividade ≤7 dias (Facebook: post do dono ≤48h), contato confirmado, origem marcada e deduplicação.</p>
      </section>

      <section className="card" aria-labelledby="fila">
        <h2 id="fila">Fila da Muse</h2>
        {tasks.length === 0 ? <p>Nenhuma tarefa na fila local.</p> : (
          <ul className="rows">
            {tasks.map((task) => (
              <li key={task.id} className="row">
                <span><strong>{SEARCH_SOURCES.find((s) => s.id === task.source)?.label ?? task.type}</strong>
                  <small> · {STATUS_LABELS[task.status]} · chave {task.idempotencyKey}</small></span>
                {task.status === "queued" && (
                  <button type="button" className="btn btn-ghost" onClick={() => {
                    const cancelled = cancelTask(task);
                    if (cancelled.ok) setTasks((c) => c.map((t) => t.id === task.id ? cancelled.value : t));
                  }}>Cancelar</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" aria-labelledby="lote">
        <h2 id="lote">Lote aguardando aprovação <span className="badge">{STATUS_LABELS[batch.status]}</span></h2>
        <p>Demonstração fictícia da regra: aprovação do lote inteiro, bloqueada enquanto fonte roda; lead sem contato é descartado.</p>
        <ul className="rows">
          {batchLeads.map((lead) => (
            <li key={lead.id} className="row"><span>{lead.companyName}<small> · {STATUS_LABELS[lead.status]}</small></span></li>
          ))}
        </ul>
        <button type="button" className="btn btn-secondary" disabled={batch.status !== "aguardando_aprovacao"} onClick={approveDemoBatch}>
          Aprovar lote inteiro (demonstração)
        </button>
      </section>
    </div>
  );
}
