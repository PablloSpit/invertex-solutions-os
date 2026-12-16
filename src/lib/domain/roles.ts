import { err, ok, type AppRole, type Result } from "./types.ts";

export const ROLE_LABELS: Record<AppRole, string> = {
  admin_master: "ADM Master",
  admin: "Administrador",
  comercial: "Comercial",
  criador_sites: "Criador de sites",
  financeiro: "Financeiro",
  estoque: "Estoque",
  atendimento: "Atendimento",
  somente_leitura: "Somente leitura",
};

export type Permission =
  | "leads.view" | "leads.write" | "search.run" | "batch.approve" | "contracts.write"
  | "studio.write" | "finance.view" | "finance.write" | "inventory.write"
  | "users.manage" | "settings.manage";

const PERMISSIONS: Record<AppRole, Permission[]> = {
  admin_master: ["leads.view","leads.write","search.run","batch.approve","contracts.write","studio.write","finance.view","finance.write","inventory.write","users.manage","settings.manage"],
  admin: ["leads.view","leads.write","search.run","batch.approve","contracts.write","studio.write","finance.view","inventory.write"],
  comercial: ["leads.view","leads.write","search.run","batch.approve","contracts.write"],
  criador_sites: ["leads.view","studio.write"],
  financeiro: ["finance.view","finance.write","leads.view"],
  estoque: ["inventory.write","leads.view"],
  atendimento: ["leads.view","leads.write"],
  somente_leitura: ["leads.view"],
};

export function can(role: AppRole, permission: Permission): boolean {
  return PERMISSIONS[role].includes(permission);
}

export interface Profile { id: string; email: string; role: AppRole; status: "active" | "inactive" | "archived" }

/** Último ADM Master ativo não pode ser removido, desativado nem rebaixado. */
export function guardLastAdminMaster(profiles: Profile[], targetId: string): Result<true> {
  const masters = profiles.filter((p) => p.role === "admin_master" && p.status === "active");
  if (masters.length <= 1 && masters.some((p) => p.id === targetId)) {
    return err("O último ADM Master ativo não pode ser removido ou desativado.");
  }
  return ok(true);
}

export function validateInvite(email: string, role: AppRole, invitedByRole: AppRole): Result<{ email: string; role: AppRole }> {
  if (!can(invitedByRole, "users.manage")) return err("Somente ADM Master convida pessoas e define papéis.");
  const normalized = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) return err("E-mail de convite inválido.");
  return ok({ email: normalized, role });
}
