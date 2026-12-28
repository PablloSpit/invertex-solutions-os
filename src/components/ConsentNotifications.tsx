"use client";
import { useEffect, useState } from "react";
import { enablePushNotifications, pushSupport } from "@/lib/client/pushClient";
/** Aviso de cookies/privacidade com Aceitar + ativar notificações e som.
    Vale para desktop, Android e iOS/Safari (iPhone: tela inicial primeiro). */
export function ConsentNotifications() {
  const [showCookies, setShowCookies] = useState(false);
  const [sound, setSound] = useState(true);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setShowCookies(localStorage.getItem("invertex-cookies-aceito") !== "1");
      setSound(localStorage.getItem("invertex-som-notificacao") !== "0");
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);
  function acceptCookies() {
    localStorage.setItem("invertex-cookies-aceito", "1");
    setShowCookies(false);
  }
  function toggleSound() {
    const next = !sound;
    setSound(next);
    localStorage.setItem("invertex-som-notificacao", next ? "1" : "0");
    if (next) playSound();
  }
  function playSound() {
    try {
      const ctx = new AudioContext();
      [880, 1320].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.12, ctx.currentTime + i * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.12 + 0.18);
        osc.connect(gain).connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.12);
        osc.stop(ctx.currentTime + i * 0.12 + 0.2);
      });
    } catch { /* som é opcional */ }
  }
  async function enableNotifications() {
    const support = pushSupport();
    if (!support.supported) { setMessage(support.reason); return; }
    try {
      await enablePushNotifications();
      setMessage("Notificações ativadas neste aparelho.");
      if (sound) playSound();
    } catch {
      setMessage("Não consegui ativar. Confira a permissão de notificações do aparelho e tente de novo.");
    }
  }
  return (
    <>
      <div className="install-app-help">
        <p><button type="button" className="install-app-btn" onClick={enableNotifications}>
          <span>Ativar notificações</span></button></p>
        <p><button type="button" className="install-app-btn" onClick={toggleSound}
          aria-pressed={sound}>
          <span>Som de notificação: {sound ? "ligado" : "desligado"}</span></button></p>
        {message && <p role="status">{message}</p>}
      </div>
      {showCookies && (
        <div className="pwa-update" role="dialog" aria-label="Cookies e privacidade">
          <span>Usamos cookies para manter seu login e melhorar o sistema. Ao continuar, você aceita nossa privacidade.</span>
          <button type="button" className="pwa-update-btn" onClick={acceptCookies}>Aceitar</button>
        </div>
      )}
    </>
  );
}
