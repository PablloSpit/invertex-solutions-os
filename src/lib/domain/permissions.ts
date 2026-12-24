import type { AppRole } from "./types.ts";

/**
 * Permissões granulares por módulo e ação (Especificação Mestra §4).
 *
 * Papéis do TXT mapeados para o enum existente em `profiles.role`:
 * - Sócio/Administrador total -> admin_master (Pablo e Matheus, acesso
 *   total intacto; nunca perde permissão por configuração).
 * - Operação -> admin, criador_sites, estoque, atendimento (recortes).
 * - Comercial -> comercial.
 * - Financeiro -> financeiro.
 * - Leitura -> somente_leitura.
 *
 * A matriz abaixo é o PADRÃO semeado na migration 033 em
 * `public.role_permissions`; o ADM Master pode ajustar por papel na tela
 * Usuários. A validação que vale é a do servidor/banco
 * (`public.has_permission` nas policies RLS + checagem nas rotas de API);
 * esconder botão na tela é só conforto visual.
 */

export const PERMISSION_MODULES = [
  "dashboard", "buscar", "leads", "clientes", "propostas", "contratos", "projetos",
  "tarefas", "atendimento", "studio", "financeiro", "fideliza", "estoque",
  "otimizacao_google",
  "espiao_ticket", "checkup", "diagnostico", "radar", "relatorios", "automacoes",
  "intelligence", "marketing", "conhecimento",
  "portal", "documentos", "produtos",
  "solicitacoes", "escopo", "orcamentos", "monitor", "google_connect",
  "usuarios", "configuracoes", "auditoria", "notificacoes",
] as const;
export type PermissionModule = (typeof PERMISSION_MODULES)[number];

export const MODULE_LABELS: Record<PermissionModule, string> = {
  dashboard: "Dashboard",
  buscar: "Buscar / prospecção",
  leads: "Leads e CRM",
  clientes: "Clientes",
  propostas: "Propostas e orçamentos",
  contratos: "Contratos",
  projetos: "Projetos, onboarding e aprovações",
  tarefas: "Agenda e tarefas",
  atendimento: "Atendimento e pós-venda",
  studio: "Studio",
  financeiro: "Financeiro",
  fideliza: "Comércio Fideliza",
  estoque: "Estoque",
  otimizacao_google: "Otimização Google",
  espiao_ticket: "Espião Ticket",
  checkup: "Check-up e Business Score",
  diagnostico: "Diagnóstico Digital",
  radar: "Radar / Market Intelligence",
  relatorios: "Relatórios",
  automacoes: "Automações",
  intelligence: "InVertex Intelligence",
  marketing: "Marketing e criativos",
  conhecimento: "Base de conhecimento",
  portal: "Portal do Cliente",
  documentos: "Documentos e cofre",
  produtos: "NFC, QR, Reviews, sites e domínios",
  usuarios: "Usuários e convites",
  configuracoes: "Configurações",
  auditoria: "Auditoria / atividades",
  solicitacoes: "Solicitações e aprovações formais",
  escopo: "Escopo contratado",
  orcamentos: "Orçamentos e catálogo",
  monitor: "InVertex Monitor",
  google_connect: "Google Connect",
  notificacoes: "Notificações",
};

export const PERMISSION_ACTIONS = [
  "view", "create", "edit", "delete", "export", "admin",
] as const;
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

export const ACTION_LABELS: Record<PermissionAction, string> = {
  view: "Visualizar",
  create: "Criar",
  edit: "Editar",
  delete: "Excluir",
  export: "Exportar",
  admin: "Administrar",
};

const V = ["view"] as const;
const VE = ["view", "edit"] as const;
const VCE = ["view", "create", "edit"] as const;
const VCEX = ["view", "create", "edit", "export"] as const;
const FULL = ["view", "create", "edit", "delete", "export", "admin"] as const;
const NONE = [] as const;

type ModuleActions = Partial<Record<PermissionModule, readonly PermissionAction[]>>;

/**
 * Padrão por papel. Espelha o comportamento das policies anteriores
 * (leitura ampla do usuário ativo) apenas onde o módulo é operacional;
 * financeiro, usuários, configurações e auditoria continuam restritos.
 */
export const DEFAULT_ROLE_PERMISSIONS: Record<AppRole, ModuleActions> = {
  admin_master: Object.fromEntries(
    PERMISSION_MODULES.map((m) => [m, FULL]),
  ) as ModuleActions,
  admin: {
    dashboard: V, buscar: VCEX, leads: VCEX, clientes: VCE, propostas: VCE, contratos: VCE,
    projetos: VCE, tarefas: VCE, atendimento: VCE, studio: VCE, financeiro: V, fideliza: VE, estoque: VCE,
    otimizacao_google: VCE, espiao_ticket: VCE, checkup: VCEX, diagnostico: VCEX, radar: VCEX,
    relatorios: VCEX, automacoes: VCE, intelligence: V, marketing: VCE,
    conhecimento: VCE, portal: VCE, documentos: VCE, produtos: VCE, usuarios: V,
    configuracoes: V, auditoria: V,
    solicitacoes: VCE, escopo: VCE, orcamentos: VCE, monitor: VCE, google_connect: V,
    notificacoes: VE,
  },
  comercial: {
    dashboard: V, buscar: VCE, leads: VCEX, clientes: VCE, propostas: VCEX, contratos: VCE,
    projetos: VCE, tarefas: VCE, atendimento: VE, studio: V, financeiro: NONE, fideliza: V, estoque: V,
    otimizacao_google: VCE, espiao_ticket: VCE, checkup: VCEX, diagnostico: VCEX, radar: VCE,
    relatorios: ["view", "export"], automacoes: V, intelligence: V,
    marketing: VCE, conhecimento: V, portal: V, documentos: VCE, produtos: VCE, usuarios: NONE,
    configuracoes: NONE, auditoria: NONE,
    solicitacoes: VCE, escopo: V, orcamentos: VCEX, monitor: V, google_connect: V,
    notificacoes: VE,
  },
  criador_sites: {
    dashboard: V, buscar: V, leads: V, clientes: V, propostas: V, contratos: V,
    projetos: VE, tarefas: VE, atendimento: V, studio: VCE, financeiro: NONE, fideliza: V, estoque: V,
    otimizacao_google: VCE, espiao_ticket: VCE, checkup: V, diagnostico: V, radar: V,
    relatorios: V, automacoes: V, intelligence: V, marketing: VE,
    conhecimento: VE, portal: NONE, documentos: VE, produtos: VE, usuarios: NONE,
    configuracoes: NONE, auditoria: NONE,
    solicitacoes: VE, escopo: V, orcamentos: V, monitor: VE, google_connect: V,
    notificacoes: VE,
  },
  financeiro: {
    dashboard: V, buscar: NONE, leads: V, clientes: V, propostas: V, contratos: V,
    projetos: V, tarefas: V, atendimento: NONE, studio: NONE, financeiro: VCEX, fideliza: V, estoque: V,
    otimizacao_google: V, espiao_ticket: V, checkup: V, diagnostico: V, radar: NONE,
    relatorios: VCEX, automacoes: V, intelligence: V, marketing: NONE,
    conhecimento: V, portal: NONE, documentos: V, produtos: V, usuarios: NONE,
    configuracoes: NONE, auditoria: NONE,
    solicitacoes: V, escopo: V, orcamentos: V, monitor: NONE, google_connect: NONE,
    notificacoes: VE,
  },
  estoque: {
    dashboard: V, buscar: NONE, leads: V, clientes: NONE, contratos: NONE,
    projetos: NONE, studio: NONE, financeiro: NONE, fideliza: V,
    estoque: ["view", "create", "edit", "delete", "export"], propostas: NONE, tarefas: V, atendimento: NONE,
    otimizacao_google: NONE, espiao_ticket: V, checkup: NONE, diagnostico: NONE, radar: NONE,
    relatorios: V, automacoes: V, intelligence: NONE, marketing: NONE,
    conhecimento: V, portal: NONE, documentos: NONE, produtos: VCE,
    usuarios: NONE, configuracoes: NONE, auditoria: NONE,
    solicitacoes: NONE, escopo: NONE, orcamentos: NONE, monitor: NONE, google_connect: NONE,
    notificacoes: VE,
  },
  atendimento: {
    dashboard: V, buscar: V, leads: VCE, clientes: VE, propostas: V, contratos: V,
    projetos: V, tarefas: VCE, atendimento: VCEX, studio: NONE, financeiro: NONE, fideliza: VE, estoque: V,
    otimizacao_google: VCE, espiao_ticket: VCE, checkup: V, diagnostico: V, radar: V,
    relatorios: V, automacoes: V, intelligence: V, marketing: V,
    conhecimento: VE, portal: VE, documentos: VE, produtos: V, usuarios: NONE,
    configuracoes: NONE, auditoria: NONE,
    solicitacoes: VCEX, escopo: V, orcamentos: V, monitor: V, google_connect: V,
    notificacoes: VE,
  },
  somente_leitura: {
    dashboard: V, buscar: V, leads: V, clientes: V, propostas: V, contratos: V,
    projetos: V, tarefas: V, atendimento: V, studio: V, financeiro: NONE, fideliza: V, estoque: V,
    otimizacao_google: V, espiao_ticket: V, checkup: V, diagnostico: V, radar: V,
    relatorios: V, automacoes: V, intelligence: V, marketing: V,
    conhecimento: V, portal: NONE, documentos: V, produtos: V, usuarios: NONE,
    configuracoes: NONE, auditoria: NONE,
    solicitacoes: V, escopo: V, orcamentos: V, monitor: V, google_connect: V,
    notificacoes: VE,
  },
};

/** Linha da tabela role_permissions (ou override carregado do banco). */
export interface RolePermissionRow {
  role: AppRole;
  module: string;
  action: string;
  allowed: boolean;
}

/**
 * Pode? admin_master sempre pode (sócios com acesso total intacto).
 * Com overrides do banco, a linha explícita vence o padrão; sem linha,
 * vale o padrão da matriz.
 */
export function canModule(
  role: AppRole,
  module: PermissionModule,
  action: PermissionAction,
  overrides?: RolePermissionRow[],
): boolean {
  if (role === "admin_master") return true;
  const override = overrides?.find(
    (row) => row.role === role && row.module === module && row.action === action,
  );
  if (override) return override.allowed;
  return (DEFAULT_ROLE_PERMISSIONS[role][module] ?? []).includes(action);
}

export function isPermissionModule(value: string): value is PermissionModule {
  return (PERMISSION_MODULES as readonly string[]).includes(value);
}

export function isPermissionAction(value: string): value is PermissionAction {
  return (PERMISSION_ACTIONS as readonly string[]).includes(value);
}

/** Matriz completa achatada, para semear a tabela e montar a tela. */
export function defaultPermissionRows(): RolePermissionRow[] {
  const rows: RolePermissionRow[] = [];
  for (const role of Object.keys(DEFAULT_ROLE_PERMISSIONS) as AppRole[]) {
    for (const mod of PERMISSION_MODULES) {
      for (const action of PERMISSION_ACTIONS) {
        rows.push({
          role, module: mod, action,
          allowed: role === "admin_master"
            || (DEFAULT_ROLE_PERMISSIONS[role][mod] ?? []).includes(action),
        });
      }
    }
  }
  return rows;
}
