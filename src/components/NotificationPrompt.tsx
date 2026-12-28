"use client";
import { friendlyError } from "@/lib/domain/display-text";
import { useEffect, useRef, useState } from "react";
import { enablePushNotifications, fetchPushStatus } from "@/lib/client/pushClient";
import { playCashSound, setSaleSoundOn } from "@/lib/client/cashSound";
import {
  NOTIF_PROMPT_ACTIVATED_KEY, NOTIF_PROMPT_SNOOZED_KEY,
  notificationPromptSnoozeUntil, shouldShowNotificationPrompt,
} from "@/lib/domain/notifications";

/**
 * Pop-up pós-login (Pabllo 2026-12-17): instalou/abriu o PWA → primeiro
 * login → depois do login aparece este pop-up para ativar notificações e
 * o som de venda, uma vez por aparelho (vale também no navegador). Se já
 * ativado neste aparelho, não repete; "Depois" lembra de novo em 3 dias.
 * Só botões clicáveis, como no resto do sistema.
 */
export function NotificationPrompt() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const activateRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let deviceRegistered = false;
      try {
        deviceRegistered = (await fetchPushStatus()).deviceRegistered;
      } catch {
        // Sem ler o estado, ainda vale oferecer: ativar confere de novo.
      }
      if (cancelled) return;
      let activatedStored: string | null = null;
      let snoozedUntilStored: string | null = null;
      try {
        activatedStored = window.localStorage.getItem(NOTIF_PROMPT_ACTIVATED_KEY);
        snoozedUntilStored = window.localStorage.getItem(NOTIF_PROMPT_SNOOZED_KEY);
      } catch {
        // Sem storage: mostra nesta sessão, sem quebrar a tela.
      }
      if (deviceRegistered && !activatedStored) {
        try {
          window.localStorage.setItem(NOTIF_PROMPT_ACTIVATED_KEY, String(Date.now()));
        } catch { /* aparelho já ativado: só não repetir */ }
      }
      if (shouldShowNotificationPrompt({
        deviceRegistered, activatedStored, snoozedUntilStored, nowMs: Date.now(),
      })) {
        setOpen(true);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!open) return;
    activateRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [open]);

  async function activate() {
    setBusy(true); setError(null);
    const native = (window as unknown as { InVertexNative?: { requestNotifications?: () => void } }).InVertexNative;
    if (native?.requestNotifications || navigator.userAgent.includes("InVertexApp")) {
      // O app pede a permissão, mas ainda não recebe aviso do sistema:
      // liga o som e diz a verdade, sem marcar o aparelho como ativado.
      try { native?.requestNotifications?.(); } catch { /* permissão nativa pedida pelo app */ }
      setSaleSoundOn(true); await playCashSound(); setBusy(false);
      setError("Som ligado. Para receber avisos neste celular, ative também pelo Chrome.");
      return;
    }
    // Som liga junto e já testa, no mesmo toque que o navegador exige.
    setSaleSoundOn(true);
    try {
      await enablePushNotifications();
      try {
        window.localStorage.setItem(NOTIF_PROMPT_ACTIVATED_KEY, String(Date.now()));
        window.localStorage.removeItem(NOTIF_PROMPT_SNOOZED_KEY);
      } catch { /* ativado no servidor: pop-up não volta pelo registro */ }
      await playCashSound();
      setDone(true);
    } catch (err) {
      await playCashSound();
      setError(err instanceof Error
        ? err.message
        : "Não foi possível ativar as notificações neste aparelho.");
    } finally {
      setBusy(false);
    }
  }

  function snooze() {
    try {
      window.localStorage.setItem(
        NOTIF_PROMPT_SNOOZED_KEY, String(notificationPromptSnoozeUntil(Date.now())),
      );
    } catch { /* sem storage: fecha nesta sessão */ }
    setOpen(false);
  }

  if (!open) return null;
  return (
    <div className="notif-prompt-overlay">
      <div className="notif-prompt" role="dialog" aria-modal="true"
        aria-labelledby="notif-prompt-title">
        <span className="notif-prompt-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
            strokeLinecap="round" strokeLinejoin="round" focusable="false">
            <path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9" />
            <path d="M10 20a2.2 2.2 0 0 0 4 0" />
          </svg>
        </span>
        <h2 id="notif-prompt-title">
          {done ? "Notificações ativadas" : "Ativar notificações e som?"}
        </h2>
        <p>
          {done
            ? "Pronto: este aparelho avisa quando a busca das 07h estiver pronta para aprovar, quando fechar venda (com som de caixa) e quando um lead responder."
            : "Receba no celular o aviso da busca das 07h pronta para aprovar, venda fechada com som de caixa registradora e lead que respondeu. É uma vez só neste aparelho."}
        </p>
        {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
        <div className="notif-prompt-actions">
          {done ? (
            <button type="button" className="btn btn-primary" ref={activateRef}
              onClick={() => setOpen(false)}>
              Entendi
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-primary" ref={activateRef}
                disabled={busy} onClick={() => void activate()}>
                {busy ? "Ativando…" : "Ativar agora"}
              </button>
              <button type="button" className="btn btn-ghost" disabled={busy}
                onClick={snooze}>
                Depois
              </button>
            </>
          )}
        </div>
        {!done && (
          <p className="note">
            Ao tocar em Ativar agora, o aparelho pede a permissão e o som
            de venda toca uma vez para você ouvir.
          </p>
        )}
      </div>
    </div>
  );
}
