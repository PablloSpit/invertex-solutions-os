"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "./Logo";
import { NAV_GROUPS, type NavIcon } from "@/lib/navigation";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { InstallApp } from "@/components/InstallApp";
import { NotificationPrompt } from "@/components/NotificationPrompt";
import { NotificationBell } from "@/components/NotificationBell";
import { ThemeToggle } from "@/components/ThemeToggle";
import { GuidedTour } from "@/components/GuidedTour";
import { UserAvatar } from "@/components/UserAvatar";
import { googleAvatarUrl } from "@/lib/domain/avatar";

const ICON_PATHS: Record<NavIcon, React.ReactNode> = {
  dashboard: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.8" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.8" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.8" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.8" />
    </>
  ),
  buscar: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 5 5" />
    </>
  ),
  "nfc-buscar": (
    <>
      <path d="M6.5 12a5.5 5.5 0 0 1 11 0" />
      <path d="M9 12a3 3 0 0 1 6 0" />
      <circle cx="12" cy="12" r="1" />
      <path d="M12 15.5V21" />
    </>
  ),
  "otimizacao-buscar": (
    <>
      <path d="M4 15a8 8 0 1 1 16 0" />
      <path d="M12 15l4.5-5" />
      <path d="M3 19h18" />
    </>
  ),
  "proximo-lead": (
    <>
      <path d="M12 21s-6.5-5.1-6.5-10A6.5 6.5 0 0 1 12 4.5 6.5 6.5 0 0 1 18.5 11c0 4.9-6.5 10-6.5 10z" />
      <path d="m9.5 11 2 2 3.5-4" />
    </>
  ),
  "espiao-ticket": (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m15.8 15.8 4.7 4.7" />
      <path d="M8.5 11h5M11 8.5v5" />
    </>
  ),
  leads: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M3 20c.6-3.2 2.9-5 6-5s5.4 1.8 6 5" />
      <path d="M16 5.2a3.5 3.5 0 0 1 0 5.9M17.6 15.4c1.9.7 3 2.3 3.4 4.6" />
    </>
  ),
  contratos: (
    <>
      <path d="M6 3.5h8L19 8v12.5H6z" />
      <path d="M13.5 3.5V8.5H19M9 13h6M9 16.5h6" />
    </>
  ),
  "otimizacao-google": (
    <>
      <path d="M12 21s-6.5-5.1-6.5-10A6.5 6.5 0 0 1 12 4.5 6.5 6.5 0 0 1 18.5 11c0 4.9-6.5 10-6.5 10z" />
      <circle cx="12" cy="11" r="2.4" />
    </>
  ),
  studio: (
    <>
      <path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z" />
      <path d="m14.5 6.5 3 3" />
    </>
  ),
  projetos: (
    <>
      <rect x="3.5" y="4" width="5" height="16" rx="1.6" />
      <rect x="9.5" y="4" width="5" height="10" rx="1.6" />
      <rect x="15.5" y="4" width="5" height="13" rx="1.6" />
    </>
  ),
  financeiro: (
    <>
      <path d="M4 20h16" />
      <path d="M7 20v-6M12 20V9M17 20v-9" />
      <path d="m5 11 5-4 4 2.5L19 5" />
    </>
  ),
  "comercio-fideliza": (
    <>
      <rect x="3" y="6" width="18" height="12" rx="2.5" />
      <path d="M3 10h18M7 15h4" />
    </>
  ),
  estoque: (
    <>
      <path d="m12 3 8.5 4.5v9L12 21l-8.5-4.5v-9z" />
      <path d="m3.5 7.5 8.5 4.5 8.5-4.5M12 12v9" />
    </>
  ),
  usuarios: (
    <>
      <circle cx="10" cy="8" r="3.5" />
      <path d="M4 20c.6-3.2 2.9-5 6-5 1.5 0 2.8.4 3.8 1.2" />
      <path d="M18.5 14v6M15.5 17h6" />
    </>
  ),
  configuracoes: (
    <>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1" />
    </>
  ),
};

function NavIconSvg({ icon }: { icon: NavIcon }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {ICON_PATHS[icon]}
    </svg>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [leadMatchesRaw, setLeadMatches] = useState<{
    id: string; companyName: string; niche: string | null;
    city: string | null; state: string | null;
  }[]>([]);
  const [profile, setProfile] = useState<{ name: string; email: string; avatarUrl: string | null } | null>(null);
  const today = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", day: "2-digit", month: "short", year: "numeric",
  }).format(new Date());
  const leadMatches = query.trim().length < 2 ? [] : leadMatchesRaw;
  const matches = query.trim()
    ? NAV_GROUPS.flatMap((g) => g.items).filter((item) =>
        `${item.label} ${item.hint}`.toLowerCase().includes(query.trim().toLowerCase()))
    : [];

  // Busca rápida no topo: empresa/cidade/nicho abre a ficha do lead.
  useEffect(() => {
    const term = query.trim().replace(/[%_,()]/g, " ").trim();
    if (term.length < 2) return;
    const timer = setTimeout(() => {
      const supabase = createClient();
      if (!supabase) return;
      supabase.from("leads")
        .select("id,company_name,niche,city,state")
        .or(`company_name.ilike.%${term}%,city.ilike.%${term}%,niche.ilike.%${term}%`)
        .order("company_name", { ascending: true }).limit(8)
        .then(({ data, error }) => {
          if (error) { setLeadMatches([]); return; }
          setLeadMatches(((data ?? []) as {
            id: string; company_name: string; niche: string | null;
            city: string | null; state: string | null;
          }[]).map((row) => ({
            id: row.id, companyName: row.company_name, niche: row.niche,
            city: row.city, state: row.state,
          })));
        }, () => setLeadMatches([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => {
      const user = data.user;
      if (!user) return;
      const meta = user.user_metadata ?? {};
      setProfile({
        name: String(meta.full_name ?? meta.name ?? user.email?.split("@")[0] ?? "InVertex"),
        email: user.email ?? "",
        avatarUrl: googleAvatarUrl(meta),
      });
    }).catch(() => undefined);
  }, []);
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [menuOpen]);

  async function signOut() {
    const supabase = createClient();
    if (supabase) await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="shell">
      <div
        className={menuOpen ? "sidebar-overlay visible" : "sidebar-overlay"}
        aria-hidden="true"
      />
      <aside className={menuOpen ? "sidebar open" : "sidebar"} aria-label="Menu lateral">
        <div className="sidebar-head">
          <div className="sidebar-logo" aria-label="InVertex Solutions">
            <Logo />
          </div>
          <button type="button" className="sidebar-close" aria-label="Fechar menu"
            onClick={() => setMenuOpen(false)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" aria-hidden="true" focusable="false">
              <path d="M5 5l14 14M19 5L5 19" />
            </svg>
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Módulos do sistema">
          {NAV_GROUPS.map((group) => (
            <div className="nav-group" key={group.label}>
              <p className="nav-group-label">{group.label}</p>
              <ul className="nav-list">
                {group.items.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} onClick={() => setMenuOpen(false)}
                      className={isActive(item.href) ? "nav-item active" : "nav-item"}
                      aria-current={isActive(item.href) ? "page" : undefined}>
                      <span className="nav-icon"><NavIconSvg icon={item.icon} /></span>
                      <span className="nav-text">
                        <span className="nav-label">{item.label}
                          {item.badge && (
                            <span className="badge badge-warn nav-badge">{item.badge}</span>
                          )}
                        </span>
                        <span className="nav-hint">{item.hint}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          {profile && (
            <div className="sidebar-profile" role="status"
              aria-label={isSupabaseConfigured ? "Online" : "Não conectado"}>
              <span className="sidebar-avatar-wrap">
                <UserAvatar className="sidebar-avatar" name={profile.name}
                  avatarUrl={profile.avatarUrl} />
                <span className={isSupabaseConfigured ? "status-dot ok sidebar-online-dot" : "status-dot warn sidebar-online-dot"}
                  aria-hidden="true" />
              </span>
              <span className="sidebar-profile-text">
                <strong>{profile.name}</strong>
                <small>{isSupabaseConfigured ? "Online" : "Não conectado"}</small>
              </span>
            </div>
          )}
          <button type="button" className="sidebar-signout" onClick={signOut}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
              <path d="M14 4h5a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 19 20h-5" />
              <path d="m10 8-4 4 4 4M6 12h10" />
            </svg>
            <span>{isSupabaseConfigured ? "Sair" : "Ir para o login"}</span>
          </button>
          <InstallApp />
        </div>
      </aside>

      <div className="shell-main">
        <header className="topbar">
          <button type="button" className="menu-button" aria-label="Abrir menu"
            aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" aria-hidden="true" focusable="false">
              <path d="M4 7h16M4 12h16M4 17h10" />
            </svg>
          </button>
          <div className="topbar-logo" aria-label="InVertex Solutions">
            <Logo compact />
          </div>
          <div className="topbar-search">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" aria-hidden="true" focusable="false">
              <circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" />
            </svg>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="Empresa, cidade, nicho ou módulo…"
              aria-label="Busca rápida por empresa, cidade, nicho ou módulo" />
            {(leadMatches.length > 0 || matches.length > 0) && (
              <ul className="topbar-search-results">
                {leadMatches.map((lead) => (
                  <li key={lead.id}>
                    <Link href={`/leads?lead=${lead.id}&acao=ficha`}
                      onClick={() => setQuery("")}>
                      <strong>{lead.companyName}</strong>
                      <small>
                        {[lead.niche, lead.city
                          ? `${lead.city}${lead.state ? `/${lead.state}` : ""}` : null]
                          .filter(Boolean).join(" · ") || "Abrir ficha do lead"}
                      </small>
                    </Link>
                  </li>
                ))}
                {matches.slice(0, 4).map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} onClick={() => setQuery("")}>
                      <strong>{item.label}</strong><small>{item.hint}</small>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="topbar-spacer" />
          <span className="topbar-date">{today}</span>
          <GuidedTour />
          <ThemeToggle />
          <NotificationBell />
          {profile && (
            <span className="topbar-profile" title={profile.email}>
              <UserAvatar name={profile.name} avatarUrl={profile.avatarUrl} />
              <span className="topbar-profile-text">
                <strong>{profile.name}</strong><small>ADM Master</small>
              </span>
            </span>
          )}
          <button type="button" className="btn btn-ghost topbar-signout" onClick={signOut}>
            {isSupabaseConfigured ? "Sair" : "Ir para o login"}
          </button>
        </header>
        <main className="content">{children}</main>
      </div>
      {/* Pós-login: pop-up uma vez por aparelho p/ notificações + som */}
      <NotificationPrompt />
    </div>
  );
}
