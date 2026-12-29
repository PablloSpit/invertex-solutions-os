"use client";
import { useEffect, useState } from "react";
/** Instalação compacta no fim do menu: só Android (APK) e iOS pelo
    Safari. Só aparece na versão pelo link no navegador; dentro do
    aplicativo instalado fica escondida. */
function isInstalledApp(): boolean {
  if (typeof window === "undefined") return true;
  const ua = navigator.userAgent;
  if (/InVertexApp|Electron/i.test(ua)) return true;
  const params = new URLSearchParams(window.location.search);
  if (params.has("app")) return true;
  if (window.matchMedia("(display-mode: standalone)").matches) return true;
  if ((navigator as { standalone?: boolean }).standalone) return true;
  return false;
}
export function InstallApp() {
  const [open, setOpen] = useState(false);
  const [installed, setInstalled] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setInstalled(isInstalledApp()), 0);
    return () => clearTimeout(timer);
  }, []);
  if (installed) return null;
  return (
    <div className="install-compact" aria-label="Instalar aplicativo">
      <span className="install-compact-label">Instalar:</span>
      <button type="button" onClick={() => setOpen((cur) => !cur)} aria-expanded={open}>Celular</button>
      {open && (
        <div className="install-compact-help">
          <p><a href="/downloads/invertex-android.apk" download><strong>Android — baixar o APK e instalar</strong></a></p>
          <p>No Android use este download direto, não o “Instalar app” do Chrome.</p>
          <p>iPhone/iPad: no Safari, Compartilhar → <strong>Adicionar à Tela de Início</strong>.</p>
        </div>
      )}
    </div>
  );
}
