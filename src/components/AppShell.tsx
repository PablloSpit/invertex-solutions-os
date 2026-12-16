"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Logo } from "./Logo";
import { MOBILE_NAV, NAV_ITEMS } from "@/lib/navigation";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  async function signOut() {
    const supabase = createClient();
    if (supabase) await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <Link href="/dashboard" className="sidebar-logo" aria-label="InVertex Solutions OS — Dashboard">
          <Logo />
        </Link>
        <nav aria-label="Módulos do sistema">
          <ul className="nav-list">
            {NAV_ITEMS.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className={isActive(item.href) ? "nav-item active" : "nav-item"}
                  aria-current={isActive(item.href) ? "page" : undefined}>
                  <span className="nav-icon" aria-hidden="true">{item.icon}</span>
                  <span className="nav-label">{item.label}</span>
                  <span className="nav-hint">{item.hint}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="sidebar-foot">
          <span className={isSupabaseConfigured ? "status-dot ok" : "status-dot warn"} aria-hidden="true" />
          <span>{isSupabaseConfigured ? "Supabase conectado" : "Fundação local — sem Supabase"}</span>
        </div>
      </aside>

      <div className="shell-main">
        <header className="topbar">
          <Link href="/dashboard" className="topbar-logo" aria-label="InVertex Solutions OS">
            <Logo compact />
          </Link>
          <div className="topbar-status" role="status">
            {isSupabaseConfigured
              ? "Sessão protegida por Supabase Auth"
              : "Ambiente não conectado — nenhum dado real nesta tela"}
          </div>
          <button type="button" className="btn btn-ghost" onClick={signOut}>
            {isSupabaseConfigured ? "Sair" : "Ir para o login"}
          </button>
        </header>
        <main className="content">{children}</main>
      </div>

      <nav className="bottom-nav" aria-label="Navegação principal">
        {MOBILE_NAV.map((item) => (
          <Link key={item.href} href={item.href}
            className={isActive(item.href) ? "bottom-item active" : "bottom-item"}
            aria-current={isActive(item.href) ? "page" : undefined}>
            <span aria-hidden="true">{item.icon}</span>
            <small>{item.label}</small>
          </Link>
        ))}
        <button type="button" className="bottom-item" aria-expanded={moreOpen}
          onClick={() => setMoreOpen((v) => !v)}>
          <span aria-hidden="true">···</span>
          <small>Mais</small>
        </button>
      </nav>

      {moreOpen && (
        <div className="more-sheet" role="dialog" aria-label="Todos os módulos">
          <div className="more-head">
            <strong>Todos os módulos</strong>
            <button type="button" className="btn btn-ghost" onClick={() => setMoreOpen(false)}>Fechar</button>
          </div>
          <ul className="nav-list">
            {NAV_ITEMS.map((item) => (
              <li key={item.href}>
                <Link href={item.href} onClick={() => setMoreOpen(false)}
                  className={isActive(item.href) ? "nav-item active" : "nav-item"}>
                  <span className="nav-icon" aria-hidden="true">{item.icon}</span>
                  <span className="nav-label">{item.label}</span>
                  <span className="nav-hint">{item.hint}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
