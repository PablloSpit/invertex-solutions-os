export type NavItem = { href: string; label: string; icon: string; hint: string };

/** Ordem oficial: Dashboard 1º, Buscar 2º. */
export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: "◈", hint: "Visão geral" },
  { href: "/buscar", label: "Buscar", icon: "⌕", hint: "Fontes e fila" },
  { href: "/leads", label: "Leads e CRM", icon: "◎", hint: "Pipeline" },
  { href: "/contratos", label: "Contratos", icon: "▤", hint: "Markdown" },
  { href: "/studio", label: "Studio", icon: "✎", hint: "Texto Markdown" },
  { href: "/projetos", label: "Projetos", icon: "▦", hint: "Entregas" },
  { href: "/financeiro", label: "Financeiro", icon: "$", hint: "Caixa e metas" },
  { href: "/estoque", label: "Estoque", icon: "▣", hint: "NFC e produtos" },
  { href: "/usuarios", label: "Usuários", icon: "◉", hint: "Convites e papéis" },
  { href: "/configuracoes", label: "Configurações", icon: "⚙", hint: "Integrações" },
];

export const MOBILE_NAV: NavItem[] = [
  NAV_ITEMS[0],
  NAV_ITEMS[1],
  { href: "/leads", label: "Leads", icon: "◎", hint: "Pipeline" },
  NAV_ITEMS[6],
];
