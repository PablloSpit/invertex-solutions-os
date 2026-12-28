"use client";
import { useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";

/**
 * Aviso de cookies (LGPD) só nas páginas públicas voltadas ao cliente
 * final: Fideliza, link inteligente, mini app e assinatura/aprovação.
 * O sistema interno não mostra banner — lá o cookie é só o de sessão
 * essencial do login. A escolha fica no aparelho (localStorage), sem
 * rastreamento: não há cookie de publicidade neste sistema.
 */
const PUBLIC_PREFIXES = ["/fideliza/", "/link/", "/app/", "/assinar/", "/aprovacao/"];
const STORAGE_KEY = "invertex-cookie-consent-v1";

export function CookieConsent() {
  const pathname = usePathname() ?? "";
  const [dismissed, setDismissed] = useState(false);
  // Leitura do aceite guardado no aparelho, sem efeito com setState.
  const accepted = useSyncExternalStore(
    () => () => {},
    () => {
      try {
        return Boolean(window.localStorage.getItem(STORAGE_KEY));
      } catch {
        return false;
      }
    },
    () => true, // no servidor não mostra; o cliente decide
  );

  if (dismissed || accepted) return null;
  if (!PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) return null;

  const accept = () => {
    try {
      window.localStorage.setItem(STORAGE_KEY, "aceito");
    } catch { /* segue sem gravar */ }
    setDismissed(true);
  };

  return (
    <div
      role="region"
      aria-label="Aviso de cookies"
      style={{
        position: "fixed", left: 12, right: 12, bottom: 12, zIndex: 9999,
        maxWidth: 560, margin: "0 auto", background: "#0A1628", color: "#fff",
        borderRadius: 14, padding: "14px 16px", display: "flex", gap: 12,
        alignItems: "center", flexWrap: "wrap",
        boxShadow: "0 10px 30px rgba(10,22,40,.35)", fontSize: 14, lineHeight: 1.45,
      }}
    >
      <p style={{ margin: 0, flex: "1 1 260px" }}>
        Usamos apenas cookies essenciais para esta página funcionar, sem
        publicidade nem rastreamento.{" "}
        <a href="/cookies" style={{ color: "#9DB9FF", textDecoration: "underline" }}>
          Saiba mais
        </a>
      </p>
      <button
        type="button"
        onClick={accept}
        style={{
          background: "#0057FF", color: "#fff", border: 0, borderRadius: 10,
          padding: "10px 18px", fontWeight: 600, cursor: "pointer",
        }}
      >
        Entendi
      </button>
    </div>
  );
}
