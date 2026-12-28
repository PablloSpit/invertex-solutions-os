"use client";
import { useEffect, useState } from "react";
/** Instalações compactas no fim do menu. Só aparecem na versão pelo link
    no navegador; dentro dos aplicativos instalados (APK, desktop, extensão)
    ficam escondidas. */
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
  const [open, setOpen] = useState<"none" | "celular" | "windows" | "extensao">("none");
  const [installed, setInstalled] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setInstalled(isInstalledApp()), 0);
    return () => clearTimeout(timer);
  }, []);
  if (installed) return null;
  const toggle = (v: typeof open) => setOpen((cur) => (cur === v ? "none" : v));
  return (
    <div className="install-compact" aria-label="Instalar aplicativo">
      <span className="install-compact-label">Instalar:</span>
      <button type="button" onClick={() => toggle("celular")} aria-expanded={open === "celular"}>Celular</button>
      <button type="button" onClick={() => toggle("windows")} aria-expanded={open === "windows"}>Windows</button>
      <button type="button" onClick={() => toggle("extensao")} aria-expanded={open === "extensao"}>Extensão</button>
      {open === "celular" && (
        <div className="install-compact-help">
          <p><a href="/downloads/invertex-android.apk" download><strong>Android — baixar e instalar</strong></a></p>
          <p>iPhone/iPad: no Safari, Compartilhar → <strong>Adicionar à Tela de Início</strong>.</p>
        </div>
      )}
      {open === "windows" && (
        <div className="install-compact-help">
          <p><a href="/downloads/invertex-windows.exe" download><strong>Windows — baixar aplicativo (.exe)</strong></a></p>
          <p>Sistema completo + bolinha WhatsApp IA sobre os programas. Se o Windows avisar
            desenvolvedor não reconhecido: Mais informações → Executar assim mesmo.</p>
        </div>
      )}
      {open === "extensao" && (
        <div className="install-compact-help">
          <p>Só conversas do WhatsApp IA no Chrome:</p>
          <ol>
            <li><a href="/downloads/invertex-whatsapp-extension.zip" download>Baixar a extensão</a> e extrair numa pasta fixa.</li>
            <li>Abrir <code>chrome://extensions</code>, ligar <strong>Modo do desenvolvedor</strong>.</li>
            <li><strong>Carregar sem compactação</strong> e escolher a pasta. Atalho: <strong>Alt+W</strong>.</li>
          </ol>
        </div>
      )}
    </div>
  );
}
