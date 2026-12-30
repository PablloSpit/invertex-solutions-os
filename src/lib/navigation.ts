import type { PermissionModule } from "./domain/permissions.ts";

export type NavIcon =
  | "dashboard"
  | "hoje"
  | "buscar"
  | "nfc-buscar"
  | "otimizacao-buscar"
  | "proximo-lead"
  | "espiao-ticket"
  | "leads"
  | "clientes"
  | "propostas"
  | "contratos"
  | "assinatura-contratos"
  | "links"
  | "cobrancas"
  | "whatsapp-auto"
  | "onboarding"
  | "tarefas"
  | "aprovacoes"
  | "atendimento"
  | "otimizacao-google"
  | "studio"
  | "referencias-cliente"
  | "projetos"
  | "financeiro"
  | "comercio-fideliza"
  | "estoque"
  | "usuarios"
  | "configuracoes"
  | "notificacoes"
  | "auditoria"
  | "radar"
  | "checkup"
  | "relatorios"
  | "automacoes"
  | "intelligence"
  | "diagnostico-novo"
  | "diagnosticos"
  | "diagnostico-modelos"
  | "diagnostico-relatorios"
  | "diagnostico-configuracoes"
  | "marketing"
  | "social-media-hub"
  | "conhecimento"
  | "portal-clientes"
  | "documentos"
  | "nfc-qr"
  | "reviews"
  | "sites-dominios"
  | "pendencias"
  | "solicitacoes"
  | "escopo"
  | "aprovacoes-formais"
  | "orcamentos"
  | "cakto-infinity"
  | "monitor"
  | "google-connect"
  | "regras-automacao"
  | "ai-city";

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
  { href: "/dashboard", label: "Dashboard", icon: "dashboard", hint: "Resumo de vendas", group: "Visão geral", module: "dashboard" },
  { href: "/buscar", label: "Buscar", icon: "buscar", hint: "Fontes e fila", group: "Prospecção", module: "buscar" },
  { href: "/nfc-buscar", label: "NFC Buscar", icon: "nfc-buscar", hint: "Plaquinha de avaliação", group: "Prospecção", module: "buscar" },
  { href: "/otimizacao-buscar", label: "Otimização Buscar", icon: "otimizacao-buscar", hint: "Perfil do Google", group: "Prospecção", module: "buscar" },
  { href: "/proximo-lead", label: "Próximo Lead", icon: "proximo-lead", hint: "Rota presencial", group: "Prospecção", module: "buscar" },
  { href: "/espiao-ticket", label: "Espião Ticket", icon: "espiao-ticket", hint: "Ofertas validadas", group: "Prospecção", module: "espiao_ticket" },
  { href: "/hoje", label: "Hoje", icon: "hoje", hint: "Resumo do dia e follow-ups", group: "Visão geral", module: "leads" },
  { href: "/notificacoes", label: "Notificações", icon: "notificacoes", hint: "Avisos do sistema", group: "Visão geral", module: "notificacoes" },
  { href: "/ai-city", label: "AI City", icon: "ai-city", hint: "Sua empresa em 3D", group: "Visão geral", module: "dashboard" },
  { href: "/leads", label: "Leads e CRM", icon: "leads", hint: "Pipeline", group: "Prospecção", module: "leads" },
  { href: "/clientes", label: "Clientes", icon: "clientes", hint: "Carteira única", group: "Comercial", module: "clientes" },
  { href: "/propostas", label: "Propostas", icon: "propostas", hint: "Propostas comerciais", group: "Comercial", module: "propostas" },
  { href: "/contratos", label: "Contratos", icon: "contratos", hint: "Markdown", group: "Comercial", module: "contratos" },
  { href: "/assinatura-contratos", label: "Assinatura de contratos", icon: "assinatura-contratos", hint: "Link único de 15 min", group: "Comercial", module: "contratos" },
  { href: "/links", label: "Links de pagamento", icon: "links", hint: "Copiar e mandar", group: "Comercial", module: "propostas" },
  { href: "/cobrancas", label: "Cobranças", icon: "cobrancas", hint: "Mensalidade +30 dias", group: "Comercial", module: "financeiro" },
  { href: "/whatsapp-auto", label: "WhatsApp Auto", icon: "whatsapp-auto", hint: "Atendimento no seu número", group: "Comercial", module: "atendimento" },
  { href: "/onboarding", label: "Onboarding", icon: "onboarding", hint: "Coleta e início", group: "Operação", module: "projetos" },
  { href: "/tarefas", label: "Agenda e Tarefas", icon: "tarefas", hint: "Prazos e responsáveis", group: "Operação", module: "tarefas" },
  { href: "/aprovacoes", label: "Aprovações", icon: "aprovacoes", hint: "Entregas em revisão", group: "Operação", module: "projetos" },
  { href: "/atendimento", label: "Atendimento", icon: "atendimento", hint: "Chamados e pós-venda", group: "Operação", module: "atendimento" },
  { href: "/otimizacao-google", label: "Otimização Google", icon: "otimizacao-google", hint: "Perfil da Empresa", group: "Operação", module: "otimizacao_google" },
  { href: "/studio", label: "Studio", icon: "studio", hint: "Sites e projetos", group: "Operação", module: "studio" },
  { href: "/referencias-cliente", label: "Referências de cliente", icon: "referencias-cliente", hint: "Aprovar referências", group: "Operação", module: "studio" },
  { href: "/projetos", label: "Projetos", icon: "projetos", hint: "Entregas", group: "Operação", module: "projetos" },
  { href: "/comercio-fideliza", label: "Comércio Fideliza", icon: "comercio-fideliza", hint: "Fidelidade digital", group: "Produtos", module: "fideliza", badge: "Teste" },
  { href: "/portal-clientes", label: "Portal do Cliente", icon: "portal-clientes", hint: "Acessos e liberações", group: "Produtos", module: "portal" },
  { href: "/documentos", label: "Documentos e Cofre", icon: "documentos", hint: "Arquivos e acessos", group: "Produtos", module: "documentos" },
  { href: "/nfc-qr", label: "NFC e QR Dinâmico", icon: "nfc-qr", hint: "Placas e destinos", group: "Produtos", module: "produtos" },
  { href: "/reviews", label: "Reviews Google", icon: "reviews", hint: "Avaliações autorizadas", group: "Produtos", module: "produtos" },
  { href: "/sites-dominios", label: "Sites e Domínios", icon: "sites-dominios", hint: "Domínios e vencimentos", group: "Produtos", module: "produtos" },
  { href: "/pendencias", label: "Pendências", icon: "pendencias", hint: "O que espera decisão", group: "Operação", module: "solicitacoes" },
  { href: "/solicitacoes", label: "Solicitações", icon: "solicitacoes", hint: "Pedidos e alterações", group: "Operação", module: "solicitacoes" },
  { href: "/escopo", label: "Escopo contratado", icon: "escopo", hint: "Consumo e saldo", group: "Operação", module: "escopo" },
  { href: "/aprovacoes-formais", label: "Aprovações formais", icon: "aprovacoes-formais", hint: "Link e evidência", group: "Operação", module: "solicitacoes" },
  { href: "/orcamentos", label: "Orçamentos", icon: "orcamentos", hint: "Catálogo e cálculo", group: "Comercial", module: "orcamentos" },
  { href: "/quoteflow", label: "QuoteFlow", icon: "orcamentos", hint: "Link de aprovação e follow-up", group: "Comercial", module: "orcamentos" },
  { href: "/cakto-infinity", label: "Cakto e Infinity", icon: "cakto-infinity", hint: "Pagamentos e conciliação", group: "Comercial", module: "financeiro" },
  { href: "/monitor", label: "InVertex Monitor", icon: "monitor", hint: "Incidentes e SSL", group: "Produtos", module: "monitor" },
  { href: "/invertex-ai-hub", label: "InVertex AI Hub", icon: "intelligence", hint: "Provedores e modelos de IA", group: "Inteligência", module: "configuracoes" },
  { href: "/google-connect", label: "Google Connect", icon: "google-connect", hint: "Conexões Google", group: "Inteligência", module: "google_connect" },
  { href: "/regras-automacao", label: "Regras de automação", icon: "regras-automacao", hint: "Regras por evento", group: "Inteligência", module: "automacoes" },
  { href: "/financeiro", label: "Financeiro", icon: "financeiro", hint: "Caixa, parcelas e assinaturas", group: "Gestão", module: "financeiro" },
  { href: "/estoque", label: "Estoque", icon: "estoque", hint: "NFC e produtos", group: "Gestão", module: "estoque" },
  { href: "/radar", label: "Radar", icon: "radar", hint: "Oportunidades explicáveis", group: "Inteligência", module: "radar" },
  { href: "/checkup", label: "Check-up", icon: "checkup", hint: "Diagnóstico e score", group: "Inteligência", module: "checkup" },
  { href: "/relatorios", label: "Relatórios", icon: "relatorios", hint: "Dados e exportação", group: "Inteligência", module: "relatorios" },
  { href: "/automacoes", label: "Automações", icon: "automacoes", hint: "Regras fixas A–I", group: "Inteligência", module: "automacoes" },
  { href: "/intelligence", label: "Intelligence", icon: "intelligence", hint: "Consulta aos dados", group: "Inteligência", module: "intelligence" },
  { href: "/diagnosticos/novo", label: "Novo diagnóstico", icon: "diagnostico-novo", hint: "Diagnóstico Digital", group: "Inteligência", module: "diagnostico" },
  { href: "/diagnosticos", label: "Diagnósticos salvos", icon: "diagnosticos", hint: "Histórico e status", group: "Inteligência", module: "diagnostico" },
  { href: "/diagnosticos/modelos", label: "Modelos de análise", icon: "diagnostico-modelos", hint: "Checklists por canal", group: "Inteligência", module: "diagnostico" },
  { href: "/diagnosticos/relatorios", label: "Biblioteca de relatórios", icon: "diagnostico-relatorios", hint: "PDFs gerados", group: "Inteligência", module: "diagnostico" },
  { href: "/diagnosticos/configuracoes", label: "Configurações do diagnóstico", icon: "diagnostico-configuracoes", hint: "Contatos e score", group: "Inteligência", module: "diagnostico" },
  { href: "/marketing", label: "Marketing", icon: "marketing", hint: "Campanhas e criativos", group: "Inteligência", module: "marketing" },
  { href: "/social-media-hub", label: "Social Media Hub", icon: "social-media-hub", hint: "Instagram, Threads e automações", group: "Inteligência", module: "marketing" },
  { href: "/conhecimento", label: "Conhecimento", icon: "conhecimento", hint: "Procedimentos internos", group: "Inteligência", module: "conhecimento" },
  { href: "/usuarios", label: "Usuários", icon: "usuarios", hint: "Convites e papéis", group: "Administração", module: "usuarios" },
  { href: "/auditoria", label: "Auditoria", icon: "auditoria", hint: "Atividades do sistema", group: "Administração", module: "auditoria" },
  { href: "/configuracoes", label: "Configurações", icon: "configuracoes", hint: "Integrações", group: "Administração", module: "configuracoes" },
];

/** Grupos da sidebar, na ordem de exibição. */
export const NAV_GROUP_ORDER = [
  "Visão geral", "Prospecção", "Comercial", "Operação", "Produtos",
  "Gestão", "Inteligência", "Administração",
] as const;

export const NAV_GROUPS: { label: string; items: NavItem[] }[] =
  NAV_GROUP_ORDER.map((label) => ({
    label, items: NAV_ITEMS.filter((item) => item.group === label),
  })).filter((group) => group.items.length > 0);

/**
 * Item ativo único: vence o href mais longo que casa com a rota
 * (ex.: /diagnosticos/novo não ativa também /diagnosticos).
 */
export function activeNavHref(
  pathname: string, items: NavItem[] = NAV_ITEMS,
): string | null {
  let best: string | null = null;
  for (const item of items) {
    const base = item.href.split("?")[0];
    if (pathname === base || pathname.startsWith(`${base}/`)) {
      if (!best || base.length > best.split("?")[0].length) best = item.href;
    }
  }
  return best;
}
