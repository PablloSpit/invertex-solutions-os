"use client";
import { useEffect, useState } from "react";

/** Modo escuro opcional; claro é o padrão do sistema. */
export function ThemeToggle() {
  const [dark, setDark] = useState(
    () => typeof window !== "undefined" &&
      window.localStorage.getItem("invertex-tema") === "escuro");
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <button type="button" className="theme-toggle"
      aria-label={dark ? "Usar modo claro" : "Usar modo escuro"}
      aria-pressed={dark}
      onClick={() => {
        const next = !dark;
        setDark(next);
        document.documentElement.dataset.theme = next ? "dark" : "light";
        window.localStorage.setItem("invertex-tema", next ? "escuro" : "claro");
      }}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none"
        stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M20 13.5A8.5 8.5 0 1 1 10.5 4a7 7 0 0 0 9.5 9.5z" />
      </svg>
    </button>
  );
}
