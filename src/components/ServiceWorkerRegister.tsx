"use client";
import { useEffect, useRef, useState } from "react";
import { isSaleSoundOn, playCashSound, primeCashSound } from "@/lib/client/cashSound";

/**
 * PWA sempre atualizado, sem desinstalar/reinstalar:
 * - registra o service worker e procura versão nova ao abrir, ao voltar
 *   para a aba, ao reconectar e a cada 30 minutos;
 * - quando há versão nova esperando, mostra o aviso discreto
 *   "Nova versão disponível — atualizar"; tocar ativa e recarrega 1 vez;
 * - ouve o push com o app aberto: venda toca o som de caixa (se ligado
 *   em Configurações).
 */
export function ServiceWorkerRegister() {
  const [updateReady, setUpdateReady] = useState(false);
  const waitingWorker = useRef<ServiceWorker | null>(null);
  const reloading = useRef(false);

  useEffect(() => {
    primeCashSound();
    if (!("serviceWorker" in navigator)) return;

    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; payload?: { type?: string } } | null;
      if (data?.type === "PUSH_RECEIVED" && (data.payload?.type === "venda" || data.payload?.type === "pagamento_cakto")
        && isSaleSoundOn()) {
        void playCashSound();
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);

    if (process.env.NODE_ENV !== "production") {
      return () => navigator.serviceWorker.removeEventListener("message", onMessage);
    }

    let registration: ServiceWorkerRegistration | null = null;
    let interval: number | undefined;

    const offerUpdate = (worker: ServiceWorker | null) => {
      // Só oferece quando já existe uma versão controlando a página
      // (primeira instalação ativa sozinha, sem aviso).
      if (worker && navigator.serviceWorker.controller) {
        waitingWorker.current = worker;
        setUpdateReady(true);
      }
    };

    const checkForUpdate = () => {
      registration?.update().catch(() => undefined);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") checkForUpdate();
    };
    const onControllerChange = () => {
      if (reloading.current) return;
      reloading.current = true;
      window.location.reload();
    };

    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((reg) => {
        registration = reg;
        offerUpdate(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (installing.state === "installed") offerUpdate(reg.waiting ?? installing);
          });
        });
        checkForUpdate();
        interval = window.setInterval(checkForUpdate, 30 * 60 * 1000);
        document.addEventListener("visibilitychange", onVisible);
        window.addEventListener("online", checkForUpdate);
        navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
      })
      .catch(() => {
        // PWA é progressivo: falha de registro não bloqueia o sistema.
      });

    return () => {
      navigator.serviceWorker.removeEventListener("message", onMessage);
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", checkForUpdate);
      if (interval) window.clearInterval(interval);
    };
  }, []);

  if (!updateReady) return null;
  return (
    <div className="pwa-update" role="status">
      <span>Nova versão disponível</span>
      <button
        type="button"
        className="pwa-update-btn"
        onClick={() => {
          waitingWorker.current?.postMessage({ type: "SKIP_WAITING" });
          setUpdateReady(false);
        }}
      >
        Atualizar
      </button>
      <button
        type="button"
        className="pwa-update-close"
        aria-label="Depois"
        onClick={() => setUpdateReady(false)}
      >
        Depois
      </button>
    </div>
  );
}
