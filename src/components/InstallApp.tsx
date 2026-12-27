"use client";
import { useState } from "react";
/** Instalar aplicativo (APK Android) + Instalar extensão Chrome com passo a passo.
    PWA removido por decisão do dono; service worker fica só para push. */
export function InstallApp() {
  const [showSteps, setShowSteps] = useState(false);
  const apkUrl = process.env.NEXT_PUBLIC_ANDROID_APK_URL ?? "/downloads/invertex-android.apk";
  const extUrl = process.env.NEXT_PUBLIC_EXTENSION_ZIP_URL ?? "/downloads/invertex-whatsapp-extension.zip";
  return (
    <div className="install-app">
      <a className="install-app-btn" href={apkUrl} download
        title="Instalar aplicativo" aria-label="Instalar aplicativo">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M12 3v11M7.5 10 12 14.5 16.5 10" /><path d="M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13A1.5 1.5 0 0 0 20 19.5V17" /></svg>
        <span>Instalar aplicativo</span>
      </a>
      <button type="button" className="install-app-btn" onClick={() => setShowSteps((v) => !v)}
        title="Instalar extensão" aria-label="Instalar extensão">
        <span>Instalar extensão</span>
      </button>
      {showSteps && (
        <div className="install-app-help">
          <p><strong>Extensão WhatsApp IA no Chrome:</strong></p>
          <ol>
            <li><a href={extUrl} download>Baixar a extensão</a> e extrair o ZIP numa pasta fixa.</li>
            <li>No Chrome, abrir <code>chrome://extensions</code>.</li>
            <li>Ligar o <strong>Modo do desenvolvedor</strong> (canto superior direito).</li>
            <li>Clicar em <strong>Carregar sem compactação</strong> e escolher a pasta extraída.</li>
            <li>Fixar o ícone da InVertex na barra. Atalho do painel: <strong>Alt+W</strong>.</li>
          </ol>
          <p>iPhone/iPad: sem App Store não instala APK. No Safari, toque em Compartilhar e depois em Adicionar à Tela de Início (atalho web, gratuito, responsivo).</p>
          <p>Atualização: fora da Chrome Web Store o Chrome não atualiza sozinho; a extensão avisa com selo “!” e você baixa o ZIP novo aqui e recarrega na mesma tela.</p>
        </div>
      )}
    </div>
  );
}
