"use client";
import { displayLabel } from "@/lib/domain/display-text";
import { useMemo, useState } from "react";
import { Tabs } from "@/components/ui";
import { buildLeadProfile, type PresenceState } from "@/lib/domain/lead-profile";
import type { Lead } from "@/lib/domain/types";
import { buildProposalHtml } from "@/lib/domain/proposal";
import { downloadBlob, LeadMessagePreview, SOURCE_LABELS } from "./shared";
import { makePdf } from "./documentPdf";

const PRESENCE_LABEL: Record<PresenceState, string> = {
  encontrado: "Encontrado",
  nao_encontrado: "Não encontrado",
  sem_registro: "Sem registro",
};

/**
 * Ficha completa do lead (estilo Atlas): nota 0–100 com a conta aberta,
 * por que prospectar, presença online, perguntas, objeções, melhor
 * momento e mensagem pronta. Só dado real registrado; o que não foi
 * registrado aparece como "sem registro", nunca como fato inventado.
 */
export function LeadProfileCard({ lead, senderName }: { lead: Lead; senderName: string }) {
  const profile = useMemo(() => buildLeadProfile(lead), [lead]);
  const [part, setPart] = useState<"resumo" | "motivos" | "conversa" | "mensagem">("resumo");
  const subtitle = [
    lead.niche?.trim() || null,
    lead.city?.trim() ? `${lead.city.trim()}${lead.state ? `/${lead.state}` : ""}` : null,
    SOURCE_LABELS[lead.source] ?? displayLabel(lead.source),
  ].filter(Boolean).join(" · ");

  return (
    <section className="lead-profile" aria-label={`Ficha de ${lead.companyName}`}>
      <Tabs label="Ficha do lead" value={part} onChange={setPart} tabs={[
        { id: "resumo", label: "Resumo" },
        { id: "motivos", label: "Nota e presença" },
        { id: "conversa", label: "Conversa" },
        { id: "mensagem", label: "Mensagem" },
      ]} />
      {part === "resumo" && (
      <>
      <div className="lead-profile-head">
        <div className="lead-profile-title">
          <h3>{lead.companyName}</h3>
          {subtitle && <p className="lead-profile-subtitle">{subtitle}</p>}
          <p className="lead-profile-product">
            Produto ideal: <strong>{profile.productHint}</strong>
          </p>
          <p className="lead-profile-decisor">
            {profile.decisionMaker ? (
              <>Decisor identificado: <strong>{profile.decisionMaker.name}</strong>
                {profile.decisionMaker.role ? ` · ${profile.decisionMaker.role}` : ""}
                {profile.decisionMaker.source ? ` · fonte: ${profile.decisionMaker.source}` : ""}
              </>
            ) : (
              <>Decisor não identificado — perguntar quem decide antes de apresentar.</>
            )}
          </p>
        </div>
        <div className={`lead-score${profile.blocked ? " is-blocked" : ""}`}
          aria-label={`Nota ${profile.score} de 100: ${profile.scoreLabel}`}>
          <span className="lead-score-value">{profile.score}</span>
          <span className="lead-score-max">/100</span>
          <span className="lead-score-label">{profile.scoreLabel}</span>
        </div>
      </div>

      <div className="lead-score-bar" aria-hidden="true">
        <span style={{ width: `${profile.score}%` }} />
      </div>
      <p className="lead-profile-best">
        <strong>Melhor momento: {profile.bestMoment.label}</strong>
        <span>{profile.bestMoment.detail}</span>
      </p>
      </>
      )}

      {part === "motivos" && (
      <>
      <ul className="lead-score-components">
        {profile.components.map((component) => (
          <li key={component.key}>
            <span className="lead-score-component-label">{component.label}</span>
            <span className="lead-score-component-detail">{component.detail}</span>
            <span className="lead-score-component-points">
              {component.points}/{component.max}
            </span>
          </li>
        ))}
      </ul>

      <div className="lead-profile-grid">
        <div className="lead-profile-block">
          <h4>Por que prospectar</h4>
          <ul className="lead-profile-list">
            {profile.whyProspect.map((reason) => <li key={reason}>{reason}</li>)}
          </ul>
        </div>

        <div className="lead-profile-block">
          <h4>Presença online</h4>
          <ul className="lead-presence">
            {profile.presence.map((item) => (
              <li key={item.key}>
                <span className="lead-presence-main">
                  <span className="lead-presence-label">{item.label}</span>
                  <span className="lead-presence-detail">{item.detail}</span>
                </span>
                <span className={`badge ${
                  item.state === "encontrado" ? "badge-ok"
                    : item.state === "nao_encontrado" ? "badge-warn" : "badge-neutral"
                }`}>{PRESENCE_LABEL[item.state]}</span>
                {item.url && (
                  <a className="btn btn-ghost btn-sm" href={item.url}
                    target="_blank" rel="noreferrer">Abrir</a>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
      </>
      )}

      {part === "conversa" && (
      <div className="lead-profile-grid">
        <div className="lead-profile-block">
          <h4>Perguntas para a conversa</h4>
          <ol className="lead-profile-list lead-profile-questions">
            {profile.questions.map((question) => <li key={question}>{question}</li>)}
          </ol>
        </div>

        <div className="lead-profile-block">
          <h4>Objeções prováveis</h4>
          <ul className="lead-profile-objections">
            {profile.objections.map((item) => (
              <li key={item.objection}>
                <strong>{item.objection}</strong>
                <span>{item.answer}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      )}

      {part === "mensagem" && (
      <div className="lead-profile-message">
        <h4>Mensagem pronta (envio manual)</h4>
        <LeadMessagePreview lead={lead} senderName={senderName} />
        <span className="actions">
          <button type="button" className="btn btn-secondary"
            onClick={async () => {
              const text = buildProposalHtml(lead, senderName)
                .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
              const blob = await makePdf({
                title: `Proposta — ${lead.companyName}`,
                subtitle: "InVertex Solutions · Proposta comercial",
                lines: [text],
              });
              downloadBlob("proposta.pdf", blob);
            }}>Baixar proposta PDF</button>
        </span>
      </div>
      )}
    </section>
  );
}
