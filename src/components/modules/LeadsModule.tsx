"use client";
import { useState } from "react";
import { claimLead, registerManualSend, registerResponse, renderTemplate, type LeadResponse } from "@/lib/domain/leads";
import { enqueueSyncJob, type SyncJob } from "@/lib/domain/sync";
import type { Lead } from "@/lib/domain/types";
import { LocalModeBanner, STATUS_LABELS } from "./shared";

const DEMO: Lead[] = [
  { id: "demo-1", companyName: "Barbearia Exemplo (fictícia)", source: "instagram", city: "Cidade Exemplo", niche: "barbearia", phone: "5500000000001", lastActivityAt: new Date().toISOString(), status: "frio", attempts: 0 },
  { id: "demo-2", companyName: "Pet Shop Exemplo (fictício)", source: "google_maps", city: "Cidade Exemplo", niche: "pet shop", phone: "5500000000002", lastActivityAt: new Date().toISOString(), status: "enviado", attempts: 1, assignedTo: "Matheus", lastContactAt: new Date().toISOString(), nextContactAt: new Date(Date.now() + 2 * 86400000).toISOString() },
];

export function LeadsModule() {
  const [leads, setLeads] = useState<Lead[]>(DEMO);
  const [person, setPerson] = useState("Pablo");
  const [syncQueue, setSyncQueue] = useState<SyncJob[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  function apply(lead: Lead, result: { ok: true; value: Lead } | { ok: false; error: string }, event: Parameters<typeof enqueueSyncJob>[1]["eventType"]) {
    if (!result.ok) { setError(result.error); setMessage(null); return; }
    setLeads((current) => current.map((l) => l.id === lead.id ? result.value : l));
    const enqueued = enqueueSyncJob(syncQueue, {
      eventType: event, entityId: lead.id, version: result.value.attempts + 1,
      payload: { status: result.value.status },
    }, new Date().toISOString());
    setSyncQueue(enqueued.queue);
    setError(null);
    setMessage(enqueued.deduplicated
      ? "Evento já estava na fila de sincronização (idempotente, sem duplicar)."
      : "Registrado localmente e evento colocado na fila de sincronização imediata da planilha.");
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="eyebrow">Pipeline e Controle de Envio</p>
        <h1>Leads e CRM</h1>
        <p className="lead">Trava para não chamarem o mesmo cliente, envio sempre manual e follow-up em 2 dias.</p>
      </header>
      <LocalModeBanner />
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}
      <section className="card">
        <label className="field">Quem está chamando
          <select value={person} onChange={(e) => setPerson(e.target.value)}>
            <option>Pablo</option><option>Matheus</option>
          </select>
        </label>
        <p className="note">Empresas abaixo são fictícias de demonstração.</p>
        <ul className="rows">
          {leads.map((lead) => (
            <li key={lead.id} className="row row-stack">
              <span>
                <strong>{lead.companyName}</strong>
                <small> · {lead.city} · {STATUS_LABELS[lead.status]}
                  {lead.assignedTo ? ` · assumido por ${lead.assignedTo}` : " · livre"}
                  {lead.nextContactAt ? ` · próximo contato ${new Date(lead.nextContactAt).toLocaleDateString("pt-BR")}` : ""}
                </small>
              </span>
              <span className="actions">
                <button type="button" className="btn btn-ghost" onClick={() => apply(lead, claimLead(lead, person, new Date().toISOString()), "lead.status_changed")}>Assumir</button>
                <button type="button" className="btn btn-ghost" onClick={() => setPreview(renderTemplate(
                  "Olá, {{empresa}}! Vi o trabalho de vocês em {{cidade}} e posso mostrar uma forma de captar mais clientes pelo Google e Instagram. Posso te mandar os detalhes?",
                  { companyName: lead.companyName, city: lead.city, senderName: person },
                ))}>Ver mensagem</button>
                <button type="button" className="btn btn-ghost" onClick={() => apply(lead, registerManualSend(lead, new Date().toISOString()), "lead.message_sent")}>Marcar enviado</button>
                {(["interessado", "sem_interesse", "nunca_abordar"] as LeadResponse[]).map((response) => (
                  <button key={response} type="button" className="btn btn-ghost"
                    onClick={() => apply(lead, { ok: true, value: registerResponse(lead, response, new Date().toISOString()) }, "lead.response")}>
                    {response === "interessado" ? "Interessado" : response === "sem_interesse" ? "Sem interesse" : "Nunca abordar"}
                  </button>
                ))}
              </span>
            </li>
          ))}
        </ul>
        {preview && <pre className="markdown-preview" aria-label="Prévia da mensagem">{preview}</pre>}
      </section>
      <section className="card">
        <h2>Fila de sincronização com a planilha</h2>
        {syncQueue.length === 0 ? <p>Nenhum evento pendente nesta tela.</p> : (
          <ul className="rows">{syncQueue.map((job) => (
            <li key={job.id} className="row"><span>{job.eventType}<small> · {STATUS_LABELS[job.status]} · {job.idempotencyKey}</small></span></li>
          ))}</ul>
        )}
        <p className="note">Com o servidor ligado, cada evento sincroniza em segundos; a conferência de 2 horas é só rede de segurança. Nenhuma linha da planilha é apagada.</p>
      </section>
    </div>
  );
}
