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
import { ConfirmHost } from "@/components/ui/confirm";
import { googleAvatarUrl } from "@/lib/domain/avatar";
import { ANDROID_APP_VERSION } from "@/lib/appVersion";

const ICON_PATHS: Record<NavIcon, React.ReactNode> = {
  dashboard: (
    <>
      <rect x="3.5" y="3.5" width="7" height="10" rx="1.6" />
      <rect x="13.5" y="3.5" width="7" height="5.5" rx="1.6" />
      <rect x="3.5" y="16.5" width="7" height="4" rx="1.6" />
      <rect x="13.5" y="12" width="7" height="8.5" rx="1.6" />
    </>
  ),
  hoje: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6" />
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
      <circle cx="5.8" cy="18.2" r="2.3" />
      <circle cx="18.2" cy="5.8" r="2.3" />
      <path d="M8.1 18.2h7a3.1 3.1 0 0 0 0-6.2H8.9a3.1 3.1 0 0 1 0-6.2h7" />
    </>
  ),
  "espiao-ticket": (
    <>
      <path d="M3.5 6.5h17v3.2a2.3 2.3 0 0 0 0 4.6v3.2h-17v-3.2a2.3 2.3 0 0 0 0-4.6z" />
      <path d="M8 12s1.5-2.4 4-2.4 4 2.4 4 2.4-1.5 2.4-4 2.4S8 12 8 12z" />
      <circle cx="12" cy="12" r=".7" />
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
      <path d="M20.5 3.5 14.2 20.5 10.4 13.6 3.5 9.8z" />
      <path d="M20.5 3.5 10.4 13.6" />
    </>
  ),
  onboarding: (
    <>
      <path d="M5.5 21V3.5" />
      <path d="M5.5 4.5h13l-3 4.2 3 4.3h-13" />
    </>
  ),
  tarefas: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M3.5 9.8h17M8 3v4M16 3v4" />
      <path d="m8.8 15 2.2 2.2 4.2-4.4" />
    </>
  ),
  aprovacoes: (
    <>
      <path d="M9.6 13.5c0-2.2-1.7-3-1.7-5.6a4.1 4.1 0 0 1 8.2 0c0 2.6-1.7 3.4-1.7 5.6" />
      <path d="M6.8 13.5h10.4a2 2 0 0 1 2 2v1.7H4.8v-1.7a2 2 0 0 1 2-2zM4.8 20.5h14.4" />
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
      <path d="M3.5 20.5h17" />
      <path d="M4.5 16.2c3.6-2.6 6.4-7.4 6.2-10.4-.1-1.9-2-1.9-2.6.2-.9 3.2 0 10.3 2.2 10.3 1.7 0 2.2-3.5 3.6-3.5 1.2 0 .5 3 2 3 1 0 1.3-1.1 2-1.1.8 0 .9 1.1 2.6 1.1" />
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
      <path d="M5.5 3.5h13v17l-2.2-1.5-2.15 1.5L12 19l-2.15 1.5L7.7 19l-2.2 1.5z" />
      <path d="M9 8h6M9 11.5h6M9 15h3" />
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
      <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3" />
      <path d="M4 7.5V17a2.5 2.5 0 0 0 2.5 2.5h14V8h-14" />
      <circle cx="16.5" cy="13.8" r="1.1" />
    </>
  ),
  "comercio-fideliza": (
    <>
      <path d="M4.5 11.5h15v9h-15zM3.5 7.5h17v4h-17zM12 7.5v13" />
      <path d="M12 7.5C11.5 4.8 10 3.3 8.3 3.5 6 3.8 6.5 7.5 12 7.5zM12 7.5c.5-2.7 2-4.2 3.7-4 2.3.3 1.8 4-3.7 4z" />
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
      <path d="M10.0 5.7L10.3 3.4L13.7 3.4L14.0 5.7L15.1 6.2L16.9 4.7L19.3 7.1L17.8 8.9L18.3 10.0L20.6 10.3L20.6 13.7L18.3 14.0L17.8 15.1L19.3 16.9L16.9 19.3L15.1 17.8L14.0 18.3L13.7 20.6L10.3 20.6L10.0 18.3L8.9 17.8L7.1 19.3L4.7 16.9L6.2 15.1L5.7 14.0L3.4 13.7L3.4 10.3L5.7 10.0L6.2 8.9L4.7 7.1L7.1 4.7L8.9 6.2z" />
      <circle cx="12" cy="12" r="3" />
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
      <path d="M4 5.5h13M4 10h6M4 14.5h4.5M4 19h5" />
      <circle cx="15" cy="14.3" r="4" />
      <path d="m18 17.3 2.7 2.7" />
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
      <path d="M5.5 3.5V8.5a4.7 4.7 0 0 0 9.4 0V3.5" />
      <path d="M10.2 13.2v2.5a4.3 4.3 0 0 0 8.6 0V14" />
      <circle cx="18.8" cy="11.8" r="2.2" />
    </>
  ),
  relatorios: (
    <>
      <path d="M10.5 4.5a8 8 0 1 0 9 9h-9z" />
      <path d="M14.5 3.5a7 7 0 0 1 6 6h-6z" />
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
      <path d="M3.5 4.5h17V16h-8.3L7.5 20.5V16h-4z" />
      <path d="M8.3 12.7v-2.2M12 12.7V7.5M15.7 12.7V9.3" />
    </>
  ),
  "diagnostico-novo": (
    <>
      <path d="M9 5H5.5v15.5h13V5H15" />
      <path d="M9 3.5h6v3H9zM12 10.5v6M9 13.5h6" />
    </>
  ),
  diagnosticos: (
    <>
      <path d="M9 5H5.5v15.5h13V5H15" />
      <path d="M9 3.5h6v3H9zM8 14h1.8l1.5-3.5 2 6 1.2-2.5H16" />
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
      <path d="M6 3.5h8L19 8v12.5H6z" />
      <path d="M13.5 3.5v5H19M8.8 16.8l2.5-3 2 1.7 2.7-3.5" />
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
      <circle cx="8" cy="15.8" r="4.3" />
      <path d="m11.1 12.7 8.9-8.9M16.6 7.2l2.7 2.7M13.8 10l1.9 1.9" />
    </>
  ),
  documentos: (
    <>
      <rect x="3.5" y="4" width="17" height="14.5" rx="2.3" />
      <circle cx="12" cy="11.2" r="3.3" />
      <path d="M12 7.9v1.5M12 13v1.5M8.7 11.2h1.5M13.8 11.2h1.5M7 18.5v2M17 18.5v2" />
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
      <path d="M6.5 3.5h11M6.5 20.5h11" />
      <path d="M8 3.5c0 4.7 4 5 4 8.5s-4 3.8-4 8.5M16 3.5c0 4.7-4 5-4 8.5s4 3.8 4 8.5" />
    </>
  ),
  solicitacoes: (
    <>
      <path d="M3.5 13.5 6.3 5h11.4l2.8 8.5V19h-17z" />
      <path d="M3.5 13.5h5l1.3 2.5h4.4l1.3-2.5h5" />
    </>
  ),
  escopo: (
    <>
      <path d="M3.5 8h17v8.5h-17z" />
      <path d="M7 8v3M10.3 8v4.8M13.7 8v3M17 8v4.8" />
    </>
  ),
  "aprovacoes-formais": (
    <>
      <circle cx="12" cy="9" r="5.5" />
      <path d="m9.7 9.2 1.6 1.6 3-3.2" />
      <path d="M8.6 13.8 7 21l5-2.6L17 21l-1.6-7.2" />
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
      <rect x="3" y="4.5" width="18" height="12.5" rx="2.2" />
      <path d="M6.5 11.2h2.3l1.7-3.2 2.7 5.5 1.5-2.3h2.8M9 20.5h6" />
    </>
  ),
  "google-connect": (
    <>
      <path d="M9 3.5v4M15 3.5v4M6.5 7.5h11v3.3a5.5 5.5 0 0 1-11 0zM12 16.3v4.2" />
    </>
  ),
  "regras-automacao": (
    <>
      <path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5z" />
    </>
  ),
  "ai-city": (
    <>
      <path d="M4 20V6.5l6-2V20M14 20V4.5l6 2V20M10 9h4M2.5 20h19" />
      <path d="M7 9.5v.01M7 13.5v.01M17 10.5v.01M17 14.5v.01" />
    </>
  ),
  "integracoes-ia": (
    <>
      <path d="M9 2.5v5M15 2.5v5M6 7.5h12v3a6 6 0 0 1-12 0zM12 16.5V21" />
      <path d="M18.5 3.5l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z" />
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
  if (icon === "whatsapp-auto") {
    // Marca oficial: a imagem do WhatsApp, nunca um desenho parecido.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src="/brand/whatsapp.png?v=4" alt="" width={22} height={22} />;
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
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
  // Grupos fechados por padrão, exceto "Visão geral" (30/12/2026:
  // AI City e Integrações IA precisam aparecer ao abrir o app).
  // Os demais só abrem no clique do título do grupo.
  const [closedGroups, setClosedGroups] = useState<Set<string>>(
    () => new Set(NAV_GROUPS.map((group) => group.label)
      .filter((label) => label !== "Visão geral")));
  const [role, setRole] = useState<AppRole | null>(null);
  const [overrides, setOverrides] = useState<RolePermissionRow[] | undefined>(undefined);
  const [profile, setProfile] = useState<{ name: string; email: string; avatarUrl: string | null } | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const mainRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLElement | null>(null);

  // Overscroll elástico (Pabllo, 29/12/2026): ao passar do fim (ou do
  // topo) da página arrastando, o conteúdo acompanha com resistência e
  // volta suave ao soltar. Só transform (GPU), sem perder qualidade e
  // sem brigar com a rolagem normal nem com cliques.
  useEffect(() => {
    const scroller = mainRef.current;
    const content = contentRef.current;
    if (!scroller || !content) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let startY = 0;
    let startX = 0;
    let offset = 0;
    let raf = 0;
    const apply = () => {
      raf = 0;
      content.style.transform = offset
        ? `translate3d(0, ${offset.toFixed(1)}px, 0)` : "";
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(apply); };
    const release = () => {
      if (!offset) return;
      offset = 0;
      content.style.transition =
        "transform .45s cubic-bezier(.22,1.36,.36,1)";
      schedule();
      window.setTimeout(() => { content.style.transition = ""; }, 480);
    };
    const onStart = (event: TouchEvent) => {
      startY = event.touches[0]?.clientY ?? 0;
      startX = event.touches[0]?.clientX ?? 0;
      content.style.transition = "";
    };
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch) return;
      const dy = touch.clientY - startY;
      const dx = touch.clientX - startX;
      if (Math.abs(dx) > Math.abs(dy)) return;
      const maxScroll = scroller.scrollHeight - scroller.clientHeight;
      const atTop = scroller.scrollTop <= 0 && dy > 0;
      const atBottom = scroller.scrollTop >= maxScroll - 1 && dy < 0;
      if (!atTop && !atBottom) {
        if (offset) { offset = 0; schedule(); }
        return;
      }
      // Resistência progressiva: teto de 72px, fluido em qualquer aparelho.
      const pull = Math.abs(dy);
      const damped = 72 * (1 - Math.exp(-pull / 140));
      offset = atTop ? damped : -damped;
      event.preventDefault();
      schedule();
    };
    scroller.addEventListener("touchstart", onStart, { passive: true });
    scroller.addEventListener("touchmove", onMove, { passive: false });
    scroller.addEventListener("touchend", release, { passive: true });
    scroller.addEventListener("touchcancel", release, { passive: true });
    return () => {
      scroller.removeEventListener("touchstart", onStart);
      scroller.removeEventListener("touchmove", onMove);
      scroller.removeEventListener("touchend", release);
      scroller.removeEventListener("touchcancel", release);
      if (raf) cancelAnimationFrame(raf);
      content.style.transform = "";
      content.style.transition = "";
    };
  }, []);
  const menuPrefsLoaded = useRef(false);

  // Preferências do menu (grupos fechados e menu recolhido) ficam
  // salvas neste aparelho; carrega depois da primeira pintura para
  // não divergir do HTML do servidor.
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const closed = window.localStorage.getItem("invertex-menu-grupos-fechados");
        if (closed) {
          const saved = new Set(JSON.parse(closed) as string[]);
          // Migração única: força "Visão geral" aberto uma vez para
          // AI City/Integrações IA aparecerem; depois vale a escolha dele.
          if (!window.localStorage.getItem("invertex-menu-visao-geral-aberta-v1")) {
            saved.delete("Visão geral");
            window.localStorage.setItem("invertex-menu-visao-geral-aberta-v1", "1");
          }
          setClosedGroups(saved);
        }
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
          <p className="sidebar-version"
            title={`InVertex Solutions · App Android ${ANDROID_APP_VERSION.officialVersionName}`}>
            <span className="sidebar-version-full">
              InVertex Solutions · App Android v{ANDROID_APP_VERSION.officialVersionName}
            </span>
            <span className="sidebar-version-short">
              v{ANDROID_APP_VERSION.officialVersionName}
            </span>
          </p>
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
        <main className="content" ref={contentRef}>{children}</main>
      </div>
      {/* Pós-login: pop-up uma vez por aparelho p/ notificações + som */}
      <NotificationPrompt />
      <ConfirmHost />
      <WhatsappFloating />
    </div>
  );
}
