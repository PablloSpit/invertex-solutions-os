import type { SupabaseClient } from "@supabase/supabase-js";
import {
  canModule, type PermissionAction, type PermissionModule,
  type RolePermissionRow,
} from "@/lib/domain/permissions";
import type { AppRole } from "@/lib/domain/types";

/**
 * Checagem de permissão no servidor (Especificação Mestra §4.8).
 * A fonte é `public.role_permissions` (migration 033); se a tabela ainda
 * não existir no ambiente, vale a matriz padrão do domínio — a checagem
 * continua no servidor, nunca só escondendo botão. admin_master (sócios)
 * sempre passa. As policies RLS usam a mesma tabela via has_permission().
 */

export interface SessionProfile {
  id: string;
  email: string;
  role: AppRole;
  status: string;
}

export async function loadSessionProfile(
  supabase: SupabaseClient,
): Promise<SessionProfile | null> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data: profile } = await supabase.from("profiles")
    .select("id,email,role,status").eq("id", auth.user.id).maybeSingle();
  if (!profile || profile.status !== "active") return null;
  return profile as SessionProfile;
}

export async function loadRoleOverrides(
  supabase: SupabaseClient,
  role: AppRole,
): Promise<RolePermissionRow[] | undefined> {
  if (role === "admin_master") return undefined;
  const { data, error } = await supabase.from("role_permissions")
    .select("role,module,action,allowed").eq("role", role);
  if (error || !data?.length) return undefined;
  return data as RolePermissionRow[];
}

export async function hasModulePermission(
  supabase: SupabaseClient,
  profile: SessionProfile,
  module: PermissionModule,
  action: PermissionAction,
): Promise<boolean> {
  if (profile.role === "admin_master") return true;
  const overrides = await loadRoleOverrides(supabase, profile.role);
  return canModule(profile.role, module, action, overrides);
}
