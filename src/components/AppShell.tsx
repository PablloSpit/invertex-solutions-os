"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Logo } from "./Logo";
import { NAV_GROUPS, activeNavHref, type NavIcon } from "@/lib/navigation";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { InstallApp } from "@/components/InstallApp";
import { ConsentNotifications } from "@/components/ConsentNotifications";
import { NotificationPrompt } from "@/components/NotificationPrompt";
import { NotificationBell } from "@/components/NotificationBell";
import { WhatsappFloating } from "@/components/WhatsappFloating";
import { GlobalSearch } from "@/components/GlobalSearch";
import { canModule, type RolePermissionRow } from "@/lib/domain/permissions";
import { ROLE_LABELS } from "@/lib/domain/roles";
import type { AppRole } from "@/lib/domain/types";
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
  hoje: (
    <>
      <rect x="3.5" y="5" width="17" height="16" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
      <circle cx="12" cy="15.5" r="2.6" />
      <path d="M12 13.8v1.7l1.2.8" />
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
  clientes: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="2.5" />
      <circle cx="9" cy="11" r="2.4" />
      <path d="M5.8 17c.5-1.8 1.7-2.7 3.2-2.7s2.7.9 3.2 2.7M15.5 9.5h3M15.5 13h3" />
    </>
  ),
  propostas: (
    <>
      <path d="M6 3.5h8L19 8v12.5H6z" />
      <path d="M13.5 3.5V8.5H19M9 12h6M9 15.5h4" />
      <path d="m15.5 18 1.2 1.2L19 17" />
    </>
  ),
  onboarding: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m8.5 12.2 2.4 2.4 4.6-5" />
    </>
  ),
  tarefas: (
    <>
      <rect x="3.5" y="5" width="17" height="16" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4M7.5 14.5h4M7.5 17.5h7" />
    </>
  ),
  aprovacoes: (
    <>
      <path d="M12 3.5 5 6v5.5c0 4.4 2.9 7.4 7 9 4.1-1.6 7-4.6 7-9V6z" />
      <path d="m9 11.8 2.2 2.2 4-4.4" />
    </>
  ),
  atendimento: (
    <>
      <path d="M4 13a8 8 0 0 1 16 0" />
      <rect x="3" y="13" width="4" height="6" rx="1.8" />
      <rect x="17" y="13" width="4" height="6" rx="1.8" />
      <path d="M19 19a3 3 0 0 1-3 2h-2" />
    </>
  ),
  contratos: (
    <>
      <path d="M6 3.5h8L19 8v12.5H6z" />
      <path d="M13.5 3.5V8.5H19M9 13h6M9 16.5h6" />
    </>
  ),
  "assinatura-contratos": (
    <>
      <path d="M5 3.5h9L19 8v12.5H5z" />
      <path d="M13.5 3.5V8.5H19" />
      <path d="M8 17.5c1.6-2.6 2.8-2.6 3.6-.8.7 1.5 1.8 1.4 3.4-.9" />
      <path d="M8 20h8" />
    </>
  ),
  links: (
    <>
      <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 1 0-6.4-6.4l-1.5 1.5" />
      <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 1 0 6.4 6.4l1.5-1.5" />
    </>
  ),
  cobrancas: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
      <path d="M3.5 9.5h17M8 3v4M16 3v4M12 12.2v4.6M10.2 14.5h3.6" />
    </>
  ),
  "whatsapp-auto": (
    <>
      <path d="M12 3.5a8.5 8.5 0 0 0-7.3 12.8L3.5 20.5l4.3-1.1A8.5 8.5 0 1 0 12 3.5z" />
      <path d="M8.8 9.2c.2 2.9 3.1 5.8 6 6l1.4-1.6-2.6-1.2-1 .9a6.6 6.6 0 0 1-2-2l.9-1-1.2-2.6z" />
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
  "referencias-cliente": (<><rect x="3" y="4" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m4 18 5-5 4 4 3-3 4 4"/></>),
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
  notificacoes: (
    <>
      <path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9" />
      <path d="M10 20a2.2 2.2 0 0 0 4 0" />
    </>
  ),
  auditoria: (
    <>
      <path d="M6 3.5h8L19 8v12.5H6z" />
      <path d="M13.5 3.5V8.5H19" />
      <path d="m9.5 15 2 2 3.5-4" />
    </>
  ),
  radar: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 12 18 6" />
      <circle cx="12" cy="12" r="1" />
    </>
  ),
  checkup: (
    <>
      <path d="M4 12h4l2.5-6 4 12L17 12h3" />
      <path d="M4 20h16" />
    </>
  ),
  relatorios: (
    <>
      <path d="M6 3.5h8L19 8v12.5H6z" />
      <path d="M13.5 3.5V8.5H19M9.5 17v-3M12.5 17V11M15.5 17v-5" />
    </>
  ),
  automacoes: (
    <>
      <circle cx="6" cy="6" r="2.5" />
      <circle cx="18" cy="12" r="2.5" />
      <circle cx="6" cy="18" r="2.5" />
      <path d="M8.2 7.2 15.8 11M8.2 16.8 15.8 13" />
    </>
  ),
  intelligence: (
    <>
      <path d="M12 3.5 14 8l4.5 2-4.5 2-2 4.5L10 12 5.5 10 10 8z" />
      <path d="M18.5 15.5l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z" />
    </>
  ),
  "diagnostico-novo": (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 5 5M10.5 7.5v6M7.5 10.5h6" />
    </>
  ),
  diagnosticos: (
    <>
      <path d="M6 3.5h8L19 8v12.5H6z" />
      <path d="M13.5 3.5V8.5H19M9 13.5h6M9 17h4" />
      <path d="m15.8 15.6 1.4 1.4 2.3-2.6" />
    </>
  ),
  "diagnostico-modelos": (
    <>
      <rect x="4" y="3.5" width="16" height="17" rx="2.5" />
      <path d="m7.5 9 1.4 1.4L11.5 7.8M13.5 9.5h3M7.5 14.5l1.4 1.4 2.6-2.6M13.5 14.5h3" />
    </>
  ),
  "diagnostico-relatorios": (
    <>
      <path d="M5 3.5h11L19.5 7v13.5h-14.5z" />
      <path d="M15.5 3.5V7.5h4M8.5 12.5h7M8.5 16h7" />
    </>
  ),
  "diagnostico-configuracoes": (
    <>
      <path d="M4 8h9M17 8h3M4 16h3M11 16h9" />
      <circle cx="15" cy="8" r="2.2" />
      <circle cx="9" cy="16" r="2.2" />
    </>
  ),
  marketing: (
    <>
      <path d="M4 11v3l11 5V5L4 10z" />
      <path d="M15 8.5a4.5 4.5 0 0 1 0 7M7 14.5V19a1.8 1.8 0 0 0 3.6 0v-3" />
    </>
  ),
  conhecimento: (
    <>
      <path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H20v17.5H7.5A2.5 2.5 0 0 0 5 22z" />
      <path d="M5 19.5V4.5M9 7h7M9 10.5h5" />
    </>
  ),
  "portal-clientes": (
    <>
      <rect x="3.5" y="4" width="17" height="16" rx="2.5" />
      <circle cx="12" cy="10" r="3" />
      <path d="M6.5 20c.8-3 2.8-4.5 5.5-4.5s4.7 1.5 5.5 4.5" />
    </>
  ),
  documentos: (
    <>
      <path d="M6 3.5h8L19 8v12.5H6z" />
      <path d="M13.5 3.5V8.5H19M9.5 14.5h5M12 12v5" />
    </>
  ),
  "nfc-qr": (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
      <path d="M13.5 13.5h3v3h-3zM20.5 13.5v3M13.5 20.5h3M20.5 17.5v3" />
    </>
  ),
  reviews: (
    <>
      <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" />
    </>
  ),
  pendencias: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  solicitacoes: (
    <>
      <path d="M5 4h14v12H9l-4 4z" />
      <path d="M8.5 8.5h7M8.5 12h4" />
    </>
  ),
  escopo: (
    <>
      <path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  "aprovacoes-formais": (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m8.5 12.5 2.5 2.5 4.5-5" />
    </>
  ),
  orcamentos: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M8.5 7.5h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 15.5h.01M12 15.5h.01M15.5 15.5h.01" />
    </>
  ),
  "cakto-infinity": (
    <>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M3 10h18M7 15h4" />
    </>
  ),
  monitor: (
    <>
      <path d="M3 12h4l2.5-6 4 12L16 12h5" />
    </>
  ),
  "google-connect": (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 12h8.5M12 12a3.5 3.5 0 1 1-3.5-3.5" />
    </>
  ),
  "regras-automacao": (
    <>
      <path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5z" />
    </>
  ),
  "sites-dominios": (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5s1.2-6.1 3.6-8.5z" />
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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  // Grupos fechados por padrão (pedido do Pabllo): cada grupo só abre
  // quando ele clica no título do grupo. A preferência salva neste
  // aparelho (grupos que ele abriu) é aplicada logo após a pintura.
  const [closedGroups, setClosedGroups] = useState<Set<string>>(
    () => new Set(NAV_GROUPS.map((group) => group.label)));
  const [role, setRole] = useState<AppRole | null>(null);
  const [overrides, setOverrides] = useState<RolePermissionRow[] | undefined>(undefined);
  const [profile, setProfile] = useState<{ name: string; email: string; avatarUrl: string | null } | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const mainRef = useRef<HTMLDivElement | null>(null);
  const menuPrefsLoaded = useRef(false);

  // Preferências do menu (grupos fechados e menu recolhido) ficam
  // salvas neste aparelho; carrega depois da primeira pintura para
  // não divergir do HTML do servidor.
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const closed = window.localStorage.getItem("invertex-menu-grupos-fechados");
        if (closed) setClosedGroups(new Set(JSON.parse(closed) as string[]));
        if (window.localStorage.getItem("invertex-menu-recolhido") === "1") {
          setSidebarCollapsed(true);
        }
      } catch { /* aparelho sem armazenamento: segue o padrão */ }
      menuPrefsLoaded.current = true;
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    if (!menuPrefsLoaded.current) return;
    try {
      window.localStorage.setItem(
        "invertex-menu-grupos-fechados", JSON.stringify([...closedGroups]));
      window.localStorage.setItem(
        "invertex-menu-recolhido", sidebarCollapsed ? "1" : "0");
    } catch { /* sem armazenamento: preferência só nesta sessão */ }
  }, [closedGroups, sidebarCollapsed]);

  // O conteúdo rola em .shell-main (rolagem própria, separada do
  // menu): ao trocar de tela, volta ao topo como numa página nova.
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  // Item ativo sempre visível na rolagem própria do menu, sem mexer
  // na rolagem do conteúdo.
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>(".nav-item.active");
    if (!nav || !active || active.offsetParent === null) return;
    const navRect = nav.getBoundingClientRect();
    const itemRect = active.getBoundingClientRect();
    if (itemRect.top < navRect.top || itemRect.bottom > navRect.bottom) {
      active.scrollIntoView({ block: "center" });
    }
  }, [pathname, menuOpen, closedGroups]);
  const today = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", day: "2-digit", month: "short", year: "numeric",
  }).format(new Date());
  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    supabase.auth.getUser().then(async ({ data }) => {
      const user = data.user;
      if (!user) return;
      const meta = user.user_metadata ?? {};
      setProfile({
        name: String(meta.full_name ?? meta.name ?? user.email?.split("@")[0] ?? "InVertex"),
        email: user.email ?? "",
        avatarUrl: googleAvatarUrl(meta),
      });
      const { data: profileRow } = await supabase.from("profiles")
        .select("role").eq("id", user.id).maybeSingle();
      if (profileRow?.role) {
        setRole(profileRow.role as AppRole);
        if (profileRow.role !== "admin_master") {
          const { data: rows } = await supabase.from("role_permissions")
            .select("role,module,action,allowed").eq("role", profileRow.role);
          if (rows?.length) setOverrides(rows as RolePermissionRow[]);
        }
      }
    }).catch(() => undefined);
  }, []);
  const activeHref = activeNavHref(pathname ?? "");
  const isActive = (href: string) => href === activeHref;
  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) =>
      !role || canModule(role, item.module, "view", overrides)),
  })).filter((group) => group.items.length > 0);
  const toggleGroup = (label: string) => setClosedGroups((current) => {
    const next = new Set(current);
    if (next.has(label)) next.delete(label); else next.add(label);
    return next;
  });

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
    // Registra o logout na auditoria antes de encerrar a sessão.
    await fetch("/api/auth/logout-audit", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    }).catch(() => undefined);
    const supabase = createClient();
    if (supabase) await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <div className={sidebarCollapsed ? "shell sidebar-collapsed" : "shell"}>
      <div
        className={menuOpen ? "sidebar-overlay visible" : "sidebar-overlay"}
        aria-hidden="true"
        onClick={() => setMenuOpen(false)}
      />
      <aside className={menuOpen ? "sidebar open" : "sidebar"} aria-label="Menu lateral">
        <div className="sidebar-head">
          <div className="sidebar-logo" aria-label="InVertex Solutions">
            <Logo />
          </div>
          <button type="button" className="sidebar-close sidebar-collapse"
            aria-label={sidebarCollapsed ? "Expandir menu" : "Recolher menu"}
            aria-expanded={!sidebarCollapsed}
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
              <path d={sidebarCollapsed ? "m9 5 7 7-7 7" : "m15 5-7 7 7 7"} />
            </svg>
          </button>
          <button type="button" className="sidebar-close" aria-label="Fechar menu"
            onClick={() => setMenuOpen(false)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" aria-hidden="true" focusable="false">
              <path d="M5 5l14 14M19 5L5 19" />
            </svg>
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Módulos do sistema" ref={navRef}>
          {visibleGroups.map((group) => {
            // Fechado por padrão: só abre no clique do Pabllo.
            // No menu minimizado os ícones dos itens aparecem
            // mesmo com o grupo fechado (ver globals.css).
            const closed = closedGroups.has(group.label);
            return (
              <div className={closed ? "nav-group closed" : "nav-group"}
                key={group.label}>
                <button type="button" className="nav-group-toggle"
                  aria-expanded={!closed}
                  onClick={() => toggleGroup(group.label)}>
                  <span>{group.label}</span>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"
                    aria-hidden="true" focusable="false">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
                <ul className="nav-list">
                  {group.items.map((item) => (
                    <li key={item.href}>
                      <Link href={item.href} onClick={() => setMenuOpen(false)}
                        title={item.label}
                        className={isActive(item.href) ? "nav-item active" : "nav-item"}
                        aria-current={isActive(item.href) ? "page" : undefined}>
                        <span className="nav-icon"><NavIconSvg icon={item.icon} /></span>
                        <span className="nav-text">
                          <span className="nav-label"><span className="nav-label-text">{item.label}</span>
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
            );
          })}
        </nav>

        <div className="sidebar-foot">
          {profile && (
            <div className="sidebar-profile" role="status"
              aria-label={isSupabaseConfigured ? "Conectado" : "Não conectado"}>
              <span className="sidebar-avatar-wrap">
                <UserAvatar className="sidebar-avatar" name={profile.name}
                  avatarUrl={profile.avatarUrl} />
                <span className={isSupabaseConfigured ? "status-dot ok sidebar-online-dot" : "status-dot warn sidebar-online-dot"}
                  aria-hidden="true" />
              </span>
              <span className="sidebar-profile-text">
                <strong>{profile.name}</strong>
                <small>{isSupabaseConfigured ? "Conectado" : "Não conectado"}</small>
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
          <ConsentNotifications />
        </div>
      </aside>

      <div className="shell-main" ref={mainRef}>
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
          <GlobalSearch />
          <div className="topbar-spacer" />
          <span className="topbar-date">{today}</span>
          <GuidedTour visibleHrefs={visibleGroups.flatMap((group) =>
            group.items.map((item) => item.href))} />
          <ThemeToggle />
          <NotificationBell />
          {profile && (
            <span className="topbar-profile" title={profile.email}>
              <UserAvatar name={profile.name} avatarUrl={profile.avatarUrl} />
              <span className="topbar-profile-text">
                <strong>{profile.name}</strong><small>{role ? ROLE_LABELS[role] : "InVertex Solutions"}</small>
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
      <WhatsappFloating />
    </div>
  );
}
