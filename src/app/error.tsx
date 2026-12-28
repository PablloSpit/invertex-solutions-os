"use client";
import { useEffect } from "react";
import { isStaleVersionError, recoverOnce } from "@/components/RecoverFromStaleVersion";

/**
 * Tela de erro do sistema (pt-BR). Se o erro for de versão antiga
 * (deploy novo com o app aberto), limpa o cache e recarrega sozinho
 * uma vez; senão, oferece recarregar manualmente.
 */
export default function ErrorPage({ error }: { error: Error }) {
  useEffect(() => {
    if (isStaleVersionError(error?.message || "")) void recoverOnce();
  }, [error]);

  return (
    <main style={{
      minHeight: "100dvh", display: "grid", placeItems: "center",
      padding: 24, background: "#fff", color: "#0A1628",
      fontFamily: "system-ui, sans-serif", textAlign: "center",
    }}>
      <div>
        <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>
          A página não carregou
        </h1>
        <p style={{ margin: "0 0 20px", color: "#5B6B82" }}>
          Pode ser uma atualização do sistema. Recarregue para continuar.
        </p>
        <button
          type="button"
          onClick={() => { void recoverOnce().then((ok) => { if (!ok) window.location.reload(); }); }}
          style={{
            background: "#0057FF", color: "#fff", border: 0, borderRadius: 10,
            padding: "12px 22px", fontWeight: 600, cursor: "pointer", fontSize: 16,
          }}
        >
          Recarregar
        </button>
      </div>
    </main>
  );
}
