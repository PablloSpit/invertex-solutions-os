"use client";
import { useState } from "react";

const STEPS = [
  { title: "Hoje", text: "Comece o dia aqui: follow-ups vencidos, meta de 30 contatos por fonte, relatório da semana e conferência com a planilha." },
  { title: "Buscar / Criar lista", text: "Crie lista por nicho e cidade do Brasil inteiro, nota mínima 20, ordenada pela nota. Tudo volta aguardando sua aprovação." },
  { title: "Ficha do lead", text: "Nota 0 a 100, decisor identificado quando registrado, presença online, objeções, mensagem pronta e proposta imprimível." },
  { title: "Modo foco", text: "Um lead por vez, ficha e mensagem na tela, botão Próximo lead. Sem créditos." },
  { title: "Sino de notificações", text: "Lote pronto, lead respondeu, follow-up vencido, lead quente parado e reposição de estoque NFC." },
  { title: "Planilha cérebro", text: "Nota, decisor, lista e meta sincronizam para a planilha CRM pela fila. Nada é apagado." },
];

/** Tour guiado curto do sistema; abre pelo botão ? e lembra se já viu. */
export function GuidedTour() {
  const [open, setOpen] = useState(
    () => typeof window !== "undefined" &&
      window.localStorage.getItem("invertex-tour-visto") !== "1" &&
      window.location.pathname.startsWith("/dashboard"));
  const [step, setStep] = useState(0);
  const close = () => {
    window.localStorage.setItem("invertex-tour-visto", "1");
    setOpen(false);
  };
  return (
    <>
      <button type="button" className="theme-toggle" aria-label="Tour guiado"
        onClick={() => { setStep(0); setOpen(true); }}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none"
          stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M9.5 9.3A2.6 2.6 0 1 1 12 12v1.2" />
          <circle cx="12" cy="17" r="0.6" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <div className="tour-overlay" role="dialog" aria-modal="true"
          aria-label="Tour guiado do sistema">
          <section className="tour-card">
            <span className="badge">Passo {step + 1} de {STEPS.length}</span>
            <h2>{STEPS[step].title}</h2>
            <p>{STEPS[step].text}</p>
            <div className="daily-goal-bar" aria-hidden="true">
              <span style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
            </div>
            <span className="actions">
              <button type="button" className="btn btn-ghost" onClick={close}>
                Pular tour
              </button>
              {step > 0 && (
                <button type="button" className="btn btn-secondary"
                  onClick={() => setStep(step - 1)}>Voltar</button>
              )}
              {step < STEPS.length - 1 ? (
                <button type="button" className="btn btn-primary"
                  onClick={() => setStep(step + 1)}>Próximo</button>
              ) : (
                <button type="button" className="btn btn-primary" onClick={close}>
                  Começar
                </button>
              )}
            </span>
          </section>
        </div>
      )}
    </>
  );
}
