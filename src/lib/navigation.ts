export type NavIcon =
  | "dashboard"
  | "buscar"
  | "nfc-buscar"
  | "otimizacao-buscar"
  | "proximo-lead"
  | "espiao-ticket"
  | "leads"
  | "contratos"
  | "otimizacao-google"
  | "studio"
  | "projetos"
  | "financeiro"
  | "comercio-fideliza"
  | "estoque"
  | "usuarios"
  | "configuracoes";

export type NavItem = {
  href: string; label: string; icon: NavIcon; hint: string; group: string;
  badge?: string;
};

/** Ordem oficial: Dashboard 1º, Buscar 2º. */
export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: "dashboard", hint: "Vendas e caixa", group: "Visão geral" },
  { href: "/buscar", label: "Buscar", icon: "buscar", hint: "Fontes e fila", group: "Prospecção" },
  { href: "/nfc-buscar", label: "NFC Buscar", icon: "nfc-buscar", hint: "Plaquinha de avaliação", group: "Prospecção" },
  { href: "/otimizacao-buscar", label: "Otimização Buscar", icon: "otimizacao-buscar", hint: "Perfil do Google", group: "Prospecção" },
  { href: "/proximo-lead", label: "Próximo Lead", icon: "proximo-lead", hint: "Rota presencial", group: "Prospecção" },
  { href: "/espiao-ticket", label: "Espião Ticket", icon: "espiao-ticket", hint: "Ofertas validadas", group: "Prospecção" },
  { href: "/leads?aba=hoje", label: "Hoje", icon: "leads", hint: "Agenda e follow-ups", group: "Visão geral" },
  { href: "/leads", label: "Leads e CRM", icon: "leads", hint: "Pipeline", group: "Prospecção" },
  { href: "/contratos", label: "Contratos", icon: "contratos", hint: "Markdown", group: "Operação" },
  { href: "/otimizacao-google", label: "Otimização Google", icon: "otimizacao-google", hint: "Perfil da Empresa", group: "Operação" },
  { href: "/studio", label: "Studio", icon: "studio", hint: "Texto Markdown", group: "Operação" },
  { href: "/projetos", label: "Projetos", icon: "projetos", hint: "Entregas", group: "Operação" },
  { href: "/financeiro", label: "Financeiro", icon: "financeiro", hint: "Caixa e metas", group: "Gestão" },
  { href: "/comercio-fideliza", label: "Comércio Fideliza", icon: "comercio-fideliza", hint: "Fidelidade digital", group: "Gestão", badge: "Teste" },
  { href: "/estoque", label: "Estoque", icon: "estoque", hint: "NFC e produtos", group: "Gestão" },
  { href: "/usuarios", label: "Usuários", icon: "usuarios", hint: "Convites e papéis", group: "Gestão" },
  { href: "/configuracoes", label: "Configurações", icon: "configuracoes", hint: "Integrações", group: "Gestão" },
];

/** Grupos da softbar lateral, na ordem de exibição. */
export const NAV_GROUPS: { label: string; items: NavItem[] }[] = ["Visão geral", "Prospecção", "Operação", "Gestão"].map(
  (label) => ({ label, items: NAV_ITEMS.filter((item) => item.group === label) }),
);
