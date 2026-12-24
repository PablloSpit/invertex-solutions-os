import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/server/accessGuard";

/**
 * Registro de login/logout em audit_log (Especificação Mestra §4.10).
 * audit_log não aceita insert de sessão (RLS), então usa service_role
 * do servidor quando configurado; sem ele, tenta pela sessão. Nunca
 * derruba o login/logout — retorna se registrou. Sem dado sensível:
 * só ação, método e origem.
 */
export async function auditAuthEvent(
  supabase: SupabaseClient,
  profileId: string | null,
  action: "auth.login" | "auth.logout" | "auth.portal_login" | "auth.portal_logout",
  detail: Record<string, unknown> = {},
): Promise<boolean> {
  return auditEvent(supabase, profileId, action, "auth", profileId, detail);
}

/** Mesmo registro para ação crítica/exportação (check-up, radar...). */
export async function auditEvent(
  supabase: SupabaseClient,
  profileId: string | null,
  action: string,
  entity: string,
  entityId: string | null,
  detail: Record<string, unknown> = {},
): Promise<boolean> {
  const row = {
    actor_profile: profileId,
    action,
    entity,
    entity_id: entityId,
    origin: "app",
    detail,
  };
  try {
    const admin = adminClient();
    if (admin) {
      const { error } = await admin.from("audit_log").insert(row);
      if (!error) return true;
    }
    const { error } = await supabase.from("audit_log").insert(row);
    return !error;
  } catch {
    return false;
  }
}
