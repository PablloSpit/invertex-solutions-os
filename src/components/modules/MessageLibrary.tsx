"use client";
import { useMemo, useState } from "react";
import {
  MESSAGE_LIBRARY, messageLibraryForNiche, renderMessageTemplate,
  type MessageTemplate,
} from "@/lib/domain/message-library";
import { whatsappMessageLink } from "@/lib/domain/messages";
import type { Lead } from "@/lib/domain/types";

const CUSTOM_KEY = "invertex-biblioteca-mensagens";

/**
 * Biblioteca de mensagens por nicho, reutilizável: modelos prontos +
 * modelos próprios salvos no aparelho. Copiar ou abrir WhatsApp com o
 * texto; envio sempre manual.
 */
export function MessageLibrary({ leads, senderName }: {
  leads: Lead[];
  senderName: string;
}) {
  const niches = useMemo(
    () => [...new Set(MESSAGE_LIBRARY.map((t) => t.niche))], []);
  const [niche, setNiche] = useState("geral");
  const [leadId, setLeadId] = useState("");
  const [custom, setCustom] = useState<MessageTemplate[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = JSON.parse(window.localStorage.getItem(CUSTOM_KEY) ?? "[]");
      return Array.isArray(saved) ? saved : [];
    } catch { return []; }
  });
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [draft, setDraft] = useState({ title: "", niche: "", text: "" });

  const templates = useMemo(
    () => messageLibraryForNiche(niche, custom), [niche, custom]);
  const lead = leads.find((l) => l.id === leadId) ?? null;
  const render = (template: MessageTemplate) => renderMessageTemplate(
    template,
    {
      empresa: lead?.companyName ?? "sua empresa",
      cidade: lead?.city ?? null,
      nicho: lead?.niche ?? niche,
    },
    senderName,
  );

  async function copy(template: MessageTemplate) {
    try {
      await navigator.clipboard.writeText(render(template));
      setCopiedId(template.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch { setCopiedId(null); }
  }

  function saveCustom() {
    if (!draft.title.trim() || !draft.text.trim()) return;
    const template: MessageTemplate = {
      id: `custom-${Date.now()}`,
      niche: draft.niche.trim() || "geral",
      title: draft.title.trim(),
      text: draft.text.trim(),
      custom: true,
    };
    const next = [template, ...custom];
    setCustom(next);
    window.localStorage.setItem(CUSTOM_KEY, JSON.stringify(next));
    setDraft({ title: "", niche: "", text: "" });
  }

  function removeCustom(id: string) {
    const next = custom.filter((t) => t.id !== id);
    setCustom(next);
    window.localStorage.setItem(CUSTOM_KEY, JSON.stringify(next));
  }

  return (
    <section className="card" aria-label="Biblioteca de mensagens por nicho">
      <div className="card-head">
        <h2>Biblioteca de mensagens</h2>
        <span className="badge">{templates.length} modelo(s)</span>
      </div>
      <div className="form-grid">
        <label className="field">Nicho
          <select value={niche} onChange={(e) => setNiche(e.target.value)}>
            {niches.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label className="field">Personalizar com o lead
          <select value={leadId} onChange={(e) => setLeadId(e.target.value)}>
            <option value="">Sem lead (exemplo)</option>
            {leads.slice(0, 200).map((l) => (
              <option key={l.id} value={l.id}>
                {l.companyName}{l.city ? ` · ${l.city}` : ""}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ul className="message-library-list">
        {templates.map((template) => {
          const text = render(template);
          const wa = lead ? whatsappMessageLink(lead.phone, text) : null;
          return (
            <li key={template.id} className="message-library-item">
              <div className="card-head">
                <strong>{template.title}</strong>
                <span className="badge badge-neutral">
                  {template.niche}{template.custom ? " · seu modelo" : ""}
                </span>
              </div>
              <pre className="markdown-preview">{text}</pre>
              <span className="actions">
                <button type="button" className="btn btn-ghost"
                  onClick={() => void copy(template)}>
                  {copiedId === template.id ? "Copiado" : "Copiar mensagem"}
                </button>
                {wa && (
                  <a className="btn btn-secondary" href={wa}
                    target="_blank" rel="noreferrer">
                    Abrir WhatsApp com a mensagem
                  </a>
                )}
                {template.custom && (
                  <button type="button" className="btn btn-ghost btn-danger"
                    onClick={() => removeCustom(template.id)}>Excluir modelo</button>
                )}
              </span>
            </li>
          );
        })}
      </ul>

      <h3>Salvar modelo seu</h3>
      <p className="note">
        Use {"{empresa}"}, {"{cidade}"}, {"{nicho}"} e {"{assinatura}"} —
        troca sozinho pelo dado real do lead.
      </p>
      <div className="form-grid">
        <label className="field">Título
          <input value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            placeholder="Ex.: Primeiro contato barbearia" />
        </label>
        <label className="field">Nicho
          <input value={draft.niche}
            onChange={(e) => setDraft({ ...draft, niche: e.target.value })}
            placeholder="Ex.: barbearia (vazio = geral)" />
        </label>
      </div>
      <label className="field">Mensagem
        <textarea rows={4} value={draft.text}
          onChange={(e) => setDraft({ ...draft, text: e.target.value })}
          placeholder={"Olá, {empresa}! ...\n\n{assinatura}"} />
      </label>
      <button type="button" className="btn btn-primary"
        disabled={!draft.title.trim() || !draft.text.trim()} onClick={saveCustom}>
        Salvar na biblioteca
      </button>
    </section>
  );
}
