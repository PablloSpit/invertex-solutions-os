"use client";

/** Última rede de segurança: erro na raiz do layout. Recarrega limpo. */
export default function GlobalError() {
  return (
    <html lang="pt-BR">
      <body style={{
        margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center",
        padding: 24, background: "#fff", color: "#0A1628",
        fontFamily: "system-ui, sans-serif", textAlign: "center",
      }}>
        <div>
          <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>
            A página não carregou
          </h1>
          <p style={{ margin: "0 0 20px", color: "#5B6B82" }}>
            Recarregue para continuar.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              background: "#0057FF", color: "#fff", border: 0, borderRadius: 10,
              padding: "12px 22px", fontWeight: 600, cursor: "pointer", fontSize: 16,
            }}
          >
            Recarregar
          </button>
        </div>
      </body>
    </html>
  );
}
