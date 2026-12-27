"use client";
import { friendlyError } from "@/lib/domain/display-text";
import { useCallback, useEffect, useState } from "react";
import {
  disablePushNotifications, enablePushNotifications, fetchPushStatus,
  pushSupport, type PushStatus,
} from "@/lib/client/pushClient";
import { isSaleSoundOn, playCashSound, setSaleSoundOn } from "@/lib/client/cashSound";

/**
 * Configurações → Notificações: ativar/desativar neste aparelho
 * (celular e computador), aparelhos cadastrados e som de venda.
 * A permissão só é pedida ao tocar no botão, como o navegador exige.
 */
export function NotificationsCard() {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [supportReason] = useState<string | null>(() => {
    const support = pushSupport();
    return support.supported ? null : support.reason;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [soundOn, setSoundOn] = useState<boolean>(() => isSaleSoundOn());
  const [isDesktop] = useState<boolean>(() =>
    typeof navigator !== "undefined"
    && !/iphone|ipad|ipod|android/i.test(navigator.userAgent));

  const reload = useCallback(async () => {
    try {
      setStatus(await fetchPushStatus());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível ler as notificações.");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const next = await fetchPushStatus();
        if (!cancelled) setStatus(next);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Não foi possível ler as notificações.");
        }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  async function toggleNotifications() {
    setBusy(true); setError(null); setMessage(null);
    try {
      if (status?.deviceRegistered) {
        await disablePushNotifications();
        setMessage("Notificações desativadas neste aparelho.");
      } else {
        await enablePushNotifications();
        setMessage("Notificações ativadas neste aparelho. Você será avisado de busca pronta, venda fechada, lead que respondeu e cobrança de mensalidade vencendo.");
      }
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível alterar as notificações.");
    } finally {
      setBusy(false);
    }
  }

  function toggleSound() {
    const next = !soundOn;
    setSoundOn(next);
    setSaleSoundOn(next);
    if (next) void playCashSound();
  }

  const active = Boolean(status?.deviceRegistered);
  return (
    <section className="card compact-card">
      <h2>Notificações</h2>
      <p className="note">
        Avisos no celular e no computador/notebook: busca pronta para
        aprovação, venda fechada (dizendo quem vendeu), lead que respondeu
        e cobrança de mensalidade vencendo. Ative em cada aparelho que
        você usa — inclusive neste computador, se estiver nele agora.
      </p>
      {error && <p className="alert alert-error" role="alert">{friendlyError(error)}</p>}
      {message && <p className="alert alert-ok" role="status">{message}</p>}
      {supportReason && <p className="alert alert-warn" role="status">{supportReason}</p>}
      {status && !status.configured && (
        <p className="alert alert-warn" role="status">
          Notificações ainda não configuradas no servidor. Assim que as
          chaves forem colocadas na Vercel, o botão abaixo passa a funcionar
          sem precisar reinstalar o aplicativo.
        </p>
      )}
      {status?.permission === "denied" && !active && (
        <p className="alert alert-warn" role="status">
          A permissão está bloqueada neste navegador. Libere as notificações
          deste site nas configurações do navegador/celular e toque de novo.
        </p>
      )}

      <ul className="rows compact-rows">
        <li className="row">
          <span>Este aparelho</span>
          <span className="badge">{active ? "Ativado" : "Desativado"}</span>
        </li>
        {(status?.devices ?? []).map((device, index) => (
          <li className="row" key={`${device.deviceLabel ?? "aparelho"}-${index}`}>
            <span>{device.deviceLabel ?? "Aparelho"}{device.current ? " (este)" : ""}</span>
            <span className="badge">Recebe avisos</span>
          </li>
        ))}
        <li className="row">
          <span>Som de caixa registradora na venda<small> · com o aplicativo aberto, neste aparelho</small></span>
          <span className="badge">{soundOn ? "Ligado" : "Desligado"}</span>
        </li>
      </ul>

      <div className="actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || Boolean(supportReason) || (status !== null && !status.configured && !active)}
          onClick={() => void toggleNotifications()}
        >
          {busy ? "Aguarde…" : active
            ? "Desativar notificações"
            : isDesktop
              ? "Ativar notificações neste computador"
              : "Ativar notificações neste celular"}
        </button>
        <button type="button" className="btn btn-ghost" onClick={toggleSound}>
          {soundOn ? "Desligar som de venda" : "Ligar som de venda"}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => void playCashSound()}>
          Testar som
        </button>
      </div>
      <p className="note">
        No iPhone, as notificações funcionam com o aplicativo instalado na
        tela inicial (iOS 16.4 ou mais novo). O som toca com o aplicativo
        aberto; com ele fechado, quem apita é o aviso do celular/computador.
      </p>
    </section>
  );
}
