"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { NAV_ITEMS } from "@/lib/navigation";
import type { SearchGroup } from "@/lib/domain/global-search";

/**
 * Busca global do topo: registros reais agrupados (leads, clientes,
 * contratos, projetos, comércios, otimização) via /api/search/global,
 * que respeita permissão e RLS, mais atalho para módulos do menu.
 */
export function GlobalSearch() {
  const [query, setQuery] = useState("");
  const [groups, setGroups] = useState<SearchGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  // Cache curto por termo: repetir a busca não volta ao servidor.
  const cacheRef = useRef(new Map<string, SearchGroup[]>());

  const term = query.trim();
  const moduleMatches = term
    ? NAV_ITEMS.filter((item) =>
        `${item.label} ${item.hint}`.toLowerCase().includes(term.toLowerCase()))
      .slice(0, 4)
    : [];

  useEffect(() => {
    if (term.length < 2) return;
    const cached = cacheRef.current.get(term.toLowerCase());
    if (cached) {
      const timer = setTimeout(() => {
        setGroups(cached); setSearched(true); setLoading(false);
      }, 0);
      return () => clearTimeout(timer);
    }
    const controller = new AbortController();
    const loadingTimer = setTimeout(() => setLoading(true), 120);
    const timer = setTimeout(() => {
      fetch(`/api/search/global?q=${encodeURIComponent(term)}`,
        { signal: controller.signal })
        .then((response) => response.json())
        .then((payload: { ok?: boolean; groups?: SearchGroup[] }) => {
          const next = payload.ok ? payload.groups ?? [] : [];
          cacheRef.current.set(term.toLowerCase(), next);
          setGroups(next);
          setSearched(true);
        })
        .catch((error: unknown) => {
          // Busca cancelada por digitação nova não apaga o resultado atual.
          if ((error as { name?: string })?.name !== "AbortError") {
            setGroups([]);
            setSearched(true);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 160);
    return () => {
      clearTimeout(timer); clearTimeout(loadingTimer); controller.abort();
    };
  }, [term]);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const showPanel = open && term.length >= 2;
  const hasResults = groups.length > 0 || moduleMatches.length > 0;

  return (
    <div className="topbar-search" ref={rootRef}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" aria-hidden="true" focusable="false">
        <circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" />
      </svg>
      <input type="search" value={query}
        onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        placeholder="Empresa, cliente, contrato, projeto ou módulo…"
        aria-label="Busca global por empresa, cliente, contrato, projeto ou módulo" />
      {showPanel && (
        <div className="topbar-search-results" role="listbox" aria-label="Resultados da busca">
          {loading && !hasResults && <p className="search-loading" role="status">Buscando…</p>}
          {!loading && searched && !hasResults && (
            <p className="search-empty">Nada encontrado para “{term}”.</p>
          )}
          {groups.map((group) => (
            <div key={group.entity}>
              <p className="search-group-label">{group.label}</p>
              <ul className="rows">
                {group.items.map((item) => (
                  <li key={`${item.entity}:${item.id}`}>
                    <Link href={item.href}
                      onClick={() => { setQuery(""); setOpen(false); }}>
                      <strong>{item.title}</strong>
                      <small>{item.detail}</small>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {moduleMatches.length > 0 && (
            <div>
              <p className="search-group-label">Módulos</p>
              <ul className="rows">
                {moduleMatches.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href}
                      onClick={() => { setQuery(""); setOpen(false); }}>
                      <strong>{item.label}</strong><small>{item.hint}</small>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
