"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { isStaleVersionError, recoverOnce } from "@/components/RecoverFromStaleVersion";
import { Button } from "@/components/ui";

/**
 * Falha dentro de uma aba: o menu continua na tela e a pessoa tenta de
 * novo sem perder o sistema. Erro de versão antiga recarrega uma vez.
 */
export default function AppError({ error, reset }: {
  error: Error; reset: () => void;
}) {
  const path = usePathname();
  useEffect(() => {
    console.error(error);
    if (isStaleVersionError(error?.message || "")) { void recoverOnce(); return; }
    void fetch("/api/saude/erro", { method: "POST", keepalive: true,
      headers: { "content-type": "application/json" }, body: JSON.stringify({ path }),
    }).catch(() => undefined);
  }, [error, path]);
  return (
    <div className="page">
      <section className="empty-state" role="alert">
        <h1>Esta aba não abriu</h1>
        <p>O resto do sistema continua funcionando. Tente abrir de novo.</p>
        <div className="actions">
          <Button onClick={reset}>Tentar de novo</Button>
          {path !== "/dashboard" && <a className="btn btn-ghost" href="/dashboard">Ir para o Dashboard</a>}
        </div>
      </section>
    </div>
  );
}
