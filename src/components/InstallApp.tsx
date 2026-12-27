"use client";
import { useState } from "react";
/** Baixar aplicativo: celular (Android/iOS), computador (Windows/Mac/Linux)
    e extensão Chrome só WhatsApp IA. Tudo vinculado ao mesmo sistema. */
export function InstallApp() {
  const [open, setOpen] = useState<"none" | "celular" | "computador" | "extensao">("none");
  const toggle = (v: typeof open) => setOpen((cur) => (cur === v ? "none" : v));
  return (
    <div className="install-app">
      <button type="button" className="install-app-btn" title="Instalar aplicativo" aria-label="Instalar aplicativo" onClick={() => toggle("celular")}
        aria-expanded={open === "celular"}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M12 3v11M7.5 10 12 14.5 16.5 10" /><path d="M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13A1.5 1.5 0 0 0 20 19.5V17" /></svg>
        <span>Instalar aplicativo</span>
      </button>
      {open === "celular" && (
        <div className="install-app-help">
          <p><a href="/downloads/invertex-android.apk" download><strong>Android — baixar e instalar</strong></a></p>
          <p>iPhone/iPad (iOS): sem App Store não instala APK. No Safari, toque em
            Compartilhar e depois em <strong>Adicionar à Tela de Início</strong> (gratuito, responsivo).</p>
        </div>
      )}
      <button type="button" className="install-app-btn" onClick={() => toggle("computador")}
        aria-expanded={open === "computador"}>
        <span>Computador</span>
      </button>
      {open === "computador" && (
        <div className="install-app-help">
          <p>Aplicativo InVertex para computador, com bolinha WhatsApp IA sobre os programas:</p>
          <p><a href="/downloads/invertex-windows.exe" download><strong>Windows (.exe)</strong></a></p>
          <p><a href="/downloads/invertex-mac.dmg" download><strong>Mac (.dmg)</strong></a></p>
          <p><a href="/downloads/invertex-linux.AppImage" download><strong>Linux (.AppImage)</strong></a></p>
          <p>Se o download ainda não iniciar, o instalador está sendo gerado e libera em seguida. Atualização automática pelo próprio aplicativo. Se o Windows/Mac avisar que o
            desenvolvedor não é reconhecido, clique em Mais informações e Executar assim mesmo
            (aplicativo ainda sem assinatura paga).</p>
        </div>
      )}
      <button type="button" className="install-app-btn" onClick={() => toggle("extensao")}
        aria-expanded={open === "extensao"}>
        <span>Instalar extensão</span>
      </button>
      {open === "extensao" && (
        <div className="install-app-help">
          <p>Só as conversas do WhatsApp IA: ícone flutuante no Chrome, clicar abre o painel.</p>
          <ol>
            <li><a href="/downloads/invertex-whatsapp-extension.zip" download>Baixar a extensão</a> e extrair o ZIP numa pasta fixa.</li>
            <li>No Chrome, abrir <code>chrome://extensions</code>.</li>
            <li>Ligar o <strong>Modo do desenvolvedor</strong> (canto superior direito).</li>
            <li>Clicar em <strong>Carregar sem compactação</strong> e escolher a pasta extraída.</li>
            <li>Fixar o ícone na barra. Atalho do painel: <strong>Alt+W</strong>.</li>
          </ol>
          <p>Atualização: fora da Chrome Web Store o Chrome não atualiza sozinho; a extensão
            avisa com selo “!” e você baixa o ZIP novo aqui e recarrega na mesma tela.</p>
        </div>
      )}
    </div>
  );
}
