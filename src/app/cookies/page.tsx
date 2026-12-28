import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Cookies e privacidade",
  description: "Como a InVertex Solutions usa cookies nas páginas públicas.",
};

/**
 * Página pública simples de cookies (LGPD, 28/12/2026). Texto honesto:
 * só cookie essencial de sessão/preferência, nenhum rastreamento.
 */
export default function CookiesPage() {
  return (
    <main
      style={{
        maxWidth: 720, margin: "0 auto", padding: "48px 20px 64px",
        color: "#0A1628", lineHeight: 1.65, fontSize: 16,
      }}
    >
      <h1 style={{ fontSize: 28, marginBottom: 8 }}>Cookies e privacidade</h1>
      <p style={{ color: "#5B6B82", marginTop: 0 }}>
        InVertex Solutions — última atualização em 28 de dezembro de 2026.
      </p>

      <h2 style={{ fontSize: 19, marginTop: 32 }}>O que usamos</h2>
      <p>
        Nossas páginas usam apenas cookies e armazenamento local{" "}
        <strong>essenciais</strong>: manter você conectado com segurança,
        lembrar o aceite deste aviso e guardar preferências da tela, como
        o tema. Não usamos cookies de publicidade, não vendemos dados e
        não rastreamos você em outros sites.
      </p>

      <h2 style={{ fontSize: 19, marginTop: 32 }}>Cartão fidelidade e páginas de comércio</h2>
      <p>
        Ao entrar em um programa de pontos, guardamos os dados que você
        informa (nome e contato) para identificar seu saldo e sua
        recompensa, conforme o consentimento dado no cadastro. Você pode
        pedir a exclusão dos seus dados ao comércio ou pelo contato abaixo.
      </p>

      <h2 style={{ fontSize: 19, marginTop: 32 }}>Como controlar</h2>
      <p>
        Você pode apagar cookies e dados do site nas configurações do seu
        navegador a qualquer momento. Sem os cookies essenciais, o login
        e algumas páginas podem parar de funcionar.
      </p>

      <h2 style={{ fontSize: 19, marginTop: 32 }}>Contato</h2>
      <p>
        Dúvidas sobre privacidade:{" "}
        <a href="mailto:pablocosta.vip@hotmail.com" style={{ color: "#0057FF" }}>
          pablocosta.vip@hotmail.com
        </a>
        .
      </p>
    </main>
  );
}
