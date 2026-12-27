import { friendlyError } from "@/lib/domain/display-text";
"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type {
  ConciergeConfig, SmartLinkOffer,
} from "@/lib/domain/studio-smart-link";
import { whatsappMessageLink } from "@/lib/domain/messages";
import { Logo } from "@/components/Logo";
import { brl } from "./shared";

interface PublicLink {
  link: {
    businessName: string; niche: string | null; headline: string | null;
    description: string | null; whatsapp: string | null;
    email: string | null; brandColor: string | null; slug: string;
  };
  concierge: ConciergeConfig;
  offers: SmartLinkOffer[];
}

const PUBLIC_CSS = `
.smartlink-public{max-width:560px;margin:0 auto;padding:20px 16px 36px}
.smartlink-public h1{font-size:clamp(24px,6vw,30px);line-height:1.15;margin:8px 0 6px;overflow-wrap:anywhere}
.smartlink-public .lead{font-size:15px;line-height:1.5;margin:0}
.smartlink-public .card{padding:18px;margin:12px 0}
.smartlink-public .field{margin:0 0 12px}
.smartlink-public .sl-submit{width:100%;min-height:52px;font-size:15.5px}
.smartlink-public .alert{padding:12px 14px;font-size:14px;margin:0 0 14px}
.smartlink-public .sl-options{display:grid;gap:8px;margin:10px 0}
.smartlink-public .sl-option{width:100%;text-align:left;min-height:48px}
.smartlink-public .sl-offer-price{font-size:20px;font-weight:700;color:var(--navy)}
@media (max-width:640px){
  .smartlink-public{padding:14px 12px 28px}
  .smartlink-public h1{font-size:23px}
  .smartlink-public .card{padding:14px;border-radius:14px}
  .smartlink-public .field input{padding:11px 12px;min-height:46px}
  .smartlink-public .btn{white-space:normal}
}
`;

/**
 * Página pública do link inteligente: concierge de qualificação por
 * regras, captura virando lead no CRM, vitrine com detalhe e
 * solicitação de agendamento. Cliques viram métrica real.
 */
export function SmartLinkPublicPage({ slug, offerId }: {
  slug: string; offerId?: string;
}) {
  const [data, setData] = useState<PublicLink | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<
    { questionKey: string; optionLabel: string }[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{
    message: string; recommended: { id: string; title: string } | null;
  } | null>(null);
  const [showSchedule, setShowSchedule] = useState(false);
  const [preferredDate, setPreferredDate] = useState("");
  const [preferredTime, setPreferredTime] = useState("");

  useEffect(() => {
    fetch(`/api/link/${encodeURIComponent(slug)}`)
      .then((r) => r.json())
      .then((payload) => {
        if (payload?.ok) setData(payload);
        else setLoadError(payload?.error ?? "Página não encontrada.");
      })
      .catch(() => setLoadError("Não foi possível carregar. Tente de novo."));
  }, [slug]);

  const detailOffer = useMemo(
    () => data?.offers.find((o) => o.id === offerId) ?? null,
    [data, offerId]);

  function trackClick(buttonKey: string, clickedOfferId?: string) {
    void fetch(`/api/link/${encodeURIComponent(slug)}`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "click", buttonKey, offerId: clickedOfferId,
      }),
    }).catch(() => null);
  }

  async function submit(action: "lead" | "agendamento") {
    setBusy(true); setError(null);
    const response = await fetch(`/api/link/${encodeURIComponent(slug)}`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action, name, phone, email, consent, answers,
        preferredDate: preferredDate || undefined,
        preferredTime: preferredTime || undefined,
      }),
    }).catch(() => null);
    const payload = await response?.json().catch(() => null) as {
      ok?: boolean; error?: string; message?: string;
      recommended?: { id: string; title: string } | null;
    } | null;
    setBusy(false);
    if (!payload?.ok) {
      setError(payload?.error ?? "Não foi possível enviar. Tente de novo.");
      return;
    }
    setDone({
      message: payload.message ?? "Recebido.",
      recommended: payload.recommended ?? null,
    });
  }

  if (loadError) {
    return (
      <main className="page smartlink-public">
        <style>{PUBLIC_CSS}</style>
        <section className="empty-state">
          <div className="empty-line" aria-hidden="true" />
          <h1>Página indisponível</h1>
          <p>{loadError}</p>
        </section>
      </main>
    );
  }
  if (!data) {
    return (
      <main className="page smartlink-public">
        <style>{PUBLIC_CSS}</style>
        <p className="loading-note" role="status">Carregando…</p>
      </main>
    );
  }

  const { link, concierge, offers } = data;
  const questions = concierge.enabled ? concierge.questions : [];
  const currentQuestion = questions[step] ?? null;
  const wa = whatsappMessageLink(link.whatsapp,
    `Oi! Vim pelo link de ${link.businessName} e quero saber mais.`);

  const captureForm = (
    <>
      {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
      <label className="field">Seu nome *
        <input value={name} onChange={(e) => setName(e.target.value)}
          placeholder="Nome completo" /></label>
      <label className="field">WhatsApp *
        <input type="tel" value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="(12) 99999-0000" /></label>
      <label className="field">E-mail (opcional)
        <input type="email" value={email}
          onChange={(e) => setEmail(e.target.value)} /></label>
      <label className="check-inline">
        <input type="checkbox" checked={consent}
          onChange={(e) => setConsent(e.target.checked)} />{" "}
        Autorizo {link.businessName} a me chamar no WhatsApp.
      </label>
      {showSchedule && (
        <>
          <label className="field">Data preferida
            <input type="date" value={preferredDate}
              onChange={(e) => setPreferredDate(e.target.value)} /></label>
          <label className="field">Hora preferida
            <input type="time" value={preferredTime}
              onChange={(e) => setPreferredTime(e.target.value)} /></label>
        </>
      )}
      <div className="actions">
        <button type="button" className="btn btn-primary sl-submit"
          disabled={busy}
          onClick={() => void submit(showSchedule ? "agendamento" : "lead")}>
          {busy ? "Enviando…"
            : showSchedule ? "Solicitar agendamento" : "Quero ser chamado"}
        </button>
        <button type="button" className="btn btn-ghost"
          onClick={() => setShowSchedule((v) => !v)}>
          {showSchedule ? "Só deixar meu contato" : "Prefiro agendar um horário"}
        </button>
      </div>
    </>
  );

  return (
    <main className="page smartlink-public">
      <style>{PUBLIC_CSS}</style>
      <header className="page-head">
        <Logo />
        {link.niche && <p className="eyebrow">{link.niche}</p>}
        <h1>{link.headline ?? link.businessName}</h1>
        <p className="lead">
          {link.description ?? `Fale com ${link.businessName} pelo caminho certo.`}
        </p>
      </header>

      {detailOffer ? (
        <section className="card" aria-label={detailOffer.title}>
          <h2>{detailOffer.title}</h2>
          {detailOffer.price !== null && (
            <p className="sl-offer-price">{brl(detailOffer.price)}</p>
          )}
          {detailOffer.description && <p>{detailOffer.description}</p>}
          <div className="actions">
            {detailOffer.ctaUrl ? (
              <a className="btn btn-primary" href={detailOffer.ctaUrl}
                target="_blank" rel="noreferrer"
                onClick={() => trackClick("oferta_cta", detailOffer.id)}>
                {detailOffer.ctaLabel}
              </a>
            ) : wa ? (
              <a className="btn btn-primary" href={wa}
                target="_blank" rel="noreferrer"
                onClick={() => trackClick("oferta_whatsapp", detailOffer.id)}>
                {detailOffer.ctaLabel}
              </a>
            ) : null}
            <Link className="btn btn-ghost" href={`/link/${slug}`}>
              Voltar para a página
            </Link>
          </div>
          <h3>Quer que a gente te chame?</h3>
          {done ? <p role="status">{done.message}</p> : captureForm}
        </section>
      ) : done ? (
        <section className="card" role="status">
          <h2>Pronto</h2>
          <p>{done.message}</p>
          {done.recommended && (
            <p>
              Pelo que você respondeu, comece por:{" "}
              <Link href={`/link/${slug}/${done.recommended.id}`}>
                {done.recommended.title}
              </Link>
            </p>
          )}
          {wa && (
            <a className="btn btn-primary" href={wa} target="_blank"
              rel="noreferrer"
              onClick={() => trackClick("whatsapp_pos_captura")}>
              Chamar no WhatsApp agora
            </a>
          )}
        </section>
      ) : (
        <>
          <section className="card" aria-label="Atendimento rápido">
            <h2>{questions.length ? "Atendimento rápido" : "Deixe seu contato"}</h2>
            {currentQuestion ? (
              <>
                <p className="note">
                  {step === 0 ? concierge.greeting : ""}
                  {` Pergunta ${step + 1} de ${questions.length}`}
                </p>
                <p><strong>{currentQuestion.label}</strong></p>
                <div className="sl-options">
                  {currentQuestion.options.map((option) => (
                    <button key={option.label} type="button"
                      className="btn btn-secondary sl-option"
                      onClick={() => {
                        setAnswers([...answers.filter(
                          (a) => a.questionKey !== currentQuestion.key),
                        {
                          questionKey: currentQuestion.key,
                          optionLabel: option.label,
                        }]);
                        setStep(step + 1);
                      }}>
                      {option.label}
                    </button>
                  ))}
                </div>
                {step > 0 && (
                  <button type="button" className="btn btn-ghost btn-sm"
                    onClick={() => setStep(step - 1)}>Voltar</button>
                )}
              </>
            ) : (
              <>
                {questions.length > 0 && (
                  <p className="note">
                    Entendi. Deixa seu contato que a indicação certa chega
                    pelo WhatsApp.
                  </p>
                )}
                {captureForm}
              </>
            )}
          </section>

          {offers.length > 0 && (
            <section aria-label="Ofertas">
              <h2>Ofertas e serviços</h2>
              {offers.map((offer) => (
                <article key={offer.id} className="card compact-card">
                  <div className="card-head">
                    <h3>{offer.title}</h3>
                    {offer.price !== null && (
                      <span className="sl-offer-price">{brl(offer.price)}</span>
                    )}
                  </div>
                  {offer.description && <p className="note">{offer.description}</p>}
                  <div className="actions">
                    <Link className="btn btn-secondary btn-sm"
                      href={`/link/${slug}/${offer.id}`}
                      onClick={() => trackClick("oferta_detalhe", offer.id)}>
                      Ver detalhes
                    </Link>
                    {offer.ctaUrl && (
                      <a className="btn btn-ghost btn-sm" href={offer.ctaUrl}
                        target="_blank" rel="noreferrer"
                        onClick={() => trackClick("oferta_cta", offer.id)}>
                        {offer.ctaLabel}
                      </a>
                    )}
                  </div>
                </article>
              ))}
            </section>
          )}

          {wa && (
            <div className="actions">
              <a className="btn btn-ghost" href={wa} target="_blank"
                rel="noreferrer" onClick={() => trackClick("whatsapp_direto")}>
                Prefiro chamar direto no WhatsApp
              </a>
            </div>
          )}
        </>
      )}
      <p className="note">
        Página de {link.businessName}. Seus dados vão só para o comércio.
      </p>
    </main>
  );
}
