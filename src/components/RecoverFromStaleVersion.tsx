"use client";
import { useEffect } from "react";

/**
 * Recuperação de versão antiga (28/12/2026): quando um deploy novo sobe
 * com o aplicativo já aberto no celular, a página viva pode pedir um
 * arquivo (chunk) da versão anterior que não existe mais e cair na tela
 * de erro padrão. Aqui a gente detecta esse erro, limpa o cache do
 * service worker e recarrega uma vez para pegar a versão atual.
 * A trava por horário evita loop de recarregamento.
 */
const GUARD_KEY = "invertex-recuperacao-versao";
const GUARD_MS = 60_000;

export function isStaleVersionError(message: string): boolean {
  return /chunk|loading.*(chunk|module|css)|failed to fetch dynamically|importing a module script failed|unable to preload/i
    .test(message);
}

export async function recoverOnce(): Promise<boolean> {
  try {
    const last = Number(window.sessionStorage.getItem(GUARD_KEY) || 0);
    if (Date.now() - last < GUARD_MS) return false;
    window.sessionStorage.setItem(GUARD_KEY, String(Date.now()));
  } catch { /* sem sessionStorage: recarrega mesmo assim */ }
  try {
    if ("caches" in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    }
  } catch { /* cache é best-effort */ }
  window.location.reload();
  return true;
}

export function RecoverFromStaleVersion() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      if (isStaleVersionError(event.message || "")) void recoverOnce();
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason as { message?: string } | undefined;
      if (isStaleVersionError(reason?.message || String(event.reason || ""))) {
        void recoverOnce();
      }
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
