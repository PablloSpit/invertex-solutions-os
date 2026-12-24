import type { PermissionModule } from "./domain/permissions.ts";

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
  | "configuracoes"
  | "notificacoes"
  | "auditoria";

export type NavItem = {
  href: string; label: string; icon: NavIcon; hint: string; group: string;
  /** Módulo de permissão que libera o item (visualização). */
  module: PermissionModule;
  badge?: string;
};

/**
 * Menu completo reorganizado por áreas (decisão do Pabllo + TXT §3).
 * Dashboard 1º e Buscar 2º na ordem dos itens; nenhum item aponta para
 * página vazia — módulo que não existe fica fora do menu.
 */
export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: "dashboard", hint: "Vendas e caixa", group: "Visão geral", module: "dashboard" },
  { href: "/buscar", label: "Buscar", icon: "buscar", hint: "Fontes e fila", group: "Prospecção", module: "buscar" },
  { href: "/nfc-buscar", label: "NFC Buscar", icon: "nfc-buscar", hint: "Plaquinha de avaliação", group: "Prospecção", module: "buscar" },
  { href: "/otimizacao-buscar", label: "Otimização Buscar", icon: "otimizacao-buscar", hint: "Perfil do Google", group: "Prospecção", module: "buscar" },
  { href: "/proximo-lead", label: "Próximo Lead", icon: "proximo-lead", hint: "Rota presencial", group: "Prospecção", module: "buscar" },
  { href: "/espiao-ticket", label: "Espião Ticket", icon: "espiao-ticket", hint: "Ofertas validadas", group: "Prospecção", module: "espiao_ticket" },
  { href: "/leads?aba=hoje", label: "Hoje", icon: "leads", hint: "Agenda e follow-ups", group: "Visão geral", module: "leads" },
  { href: "/notificacoes", label: "Notificações", icon: "notificacoes", hint: "Avisos do sistema", group: "Visão geral", module: "notificacoes" },
  { href: "/leads", label: "Leads e CRM", icon: "leads", hint: "Pipeline", group: "Prospecção", module: "leads" },
  { href: "/contratos", label: "Contratos", icon: "contratos", hint: "Markdown", group: "Comercial", module: "contratos" },
  { href: "/otimizacao-google", label: "Otimização Google", icon: "otimizacao-google", hint: "Perfil da Empresa", group: "Operação", module: "otimizacao_google" },
  { href: "/studio", label: "Studio", icon: "studio", hint: "Texto Markdown", group: "Operação", module: "studio" },
  { href: "/projetos", label: "Projetos", icon: "projetos", hint: "Entregas", group: "Operação", module: "projetos" },
  { href: "/comercio-fideliza", label: "Comércio Fideliza", icon: "comercio-fideliza", hint: "Fidelidade digital", group: "Produtos", module: "fideliza", badge: "Teste" },
  { href: "/financeiro", label: "Financeiro", icon: "financeiro", hint: "Caixa e metas", group: "Gestão", module: "financeiro" },
  { href: "/estoque", label: "Estoque", icon: "estoque", hint: "NFC e produtos", group: "Gestão", module: "estoque" },
  { href: "/usuarios", label: "Usuários", icon: "usuarios", hint: "Convites e papéis", group: "Administração", module: "usuarios" },
  { href: "/auditoria", label: "Auditoria", icon: "auditoria", hint: "Atividades do sistema", group: "Administração", module: "auditoria" },
  { href: "/configuracoes", label: "Configurações", icon: "configuracoes", hint: "Integrações", group: "Administração", module: "configuracoes" },
];

/** Grupos da sidebar, na ordem de exibição. */
export const NAV_GROUP_ORDER = [
  "Visão geral", "Prospecção", "Comercial", "Operação", "Produtos",
  "Gestão", "Administração",
] as const;

export const NAV_GROUPS: { label: string; items: NavItem[] }[] =
  NAV_GROUP_ORDER.map((label) => ({
    label, items: NAV_ITEMS.filter((item) => item.group === label),
  })).filter((group) => group.items.length > 0);
