import { createClient as createAdminClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseUrl } from "@/lib/supabase/config";
import {
  attemptWindowStartIso, blockUntilIso, isAuthorizedProfile, normalizeEmail,
  shouldBlockIp,
} from "@/lib/domain/access-guard";

/**
 * Guarda de acesso no servidor: perfil ativo ou recusa registrada.
 * Registro/bloqueio usam service_role (somente servidor). Sem a chave, a
 * recusa continua valendo (fail-closed para não autorizado), só o registro
 * fica indisponível — nunca libera acesso por falta de configuração.
 */

export function adminClient(): SupabaseClient | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!key || !supabaseUrl) return null;
  return createAdminClient(supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface AccessCheck {
  authorized: boolean;
  profile: { id: string; email: string; role: string; status: string } | null;
}

/**
 * Confere o perfil no banco. Convite pendente válido para o e-mail ativa o
 * perfil na entrada (mesma regra do trigger de novo usuário), para quem foi
 * convidado depois de já ter conta não ficar trancado.
 */
export async function checkAccess(
  sessionClient: SupabaseClient,
  user: { id: string; email?: string | null },
): Promise<AccessCheck> {
  const { data: profile } = await sessionClient
    .from("profiles").select("id,email,role,status")
    .eq("id", user.id).maybeSingle();
  if (isAuthorizedProfile(profile)) {
    return { authorized: true, profile: profile as AccessCheck["profile"] };
  }

  const admin = adminClient();
  const email = normalizeEmail(user.email ?? profile?.email);
  if (admin && email) {
    const { data: invite } = await admin
      .from("user_invites").select("id,role")
      .ilike("email", email).eq("status", "pending")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (invite) {
      const { data: activated } = await admin
        .from("profiles")
        .upsert({
          id: user.id, email, role: invite.role, status: "active",
        }, { onConflict: "id" })
        .select("id,email,role,status").single();
      if (activated) {
        await admin.from("user_invites")
          .update({ status: "accepted", accepted_at: new Date().toISOString() })
          .eq("id", invite.id);
        return { authorized: true, profile: activated as AccessCheck["profile"] };
      }
    }
  }
  return { authorized: false, profile: (profile as AccessCheck["profile"]) ?? null };
}

export interface AttemptResult {
  recorded: boolean;
  attemptsInWindow: number;
  ipBlocked: boolean;
}

/** Registra a tentativa e bloqueia o IP ao atingir o limite em 24h. */
export async function recordUnauthorizedAttempt(input: {
  ip: string;
  email?: string | null;
  method: "google" | "email" | "sessao";
  reason: "nao_autorizado" | "inativo" | "ip_bloqueado" | "sem_convite";
  userAgent?: string | null;
}): Promise<AttemptResult> {
  const admin = adminClient();
  if (!admin) return { recorded: false, attemptsInWindow: 0, ipBlocked: false };

  await admin.from("auth_attempts").insert({
    ip: input.ip,
    email: normalizeEmail(input.email) || null,
    method: input.method,
    reason: input.reason,
    user_agent: input.userAgent?.slice(0, 300) ?? null,
  });

  const { count } = await admin
    .from("auth_attempts")
    .select("id", { count: "exact", head: true })
    .eq("ip", input.ip)
    .gte("created_at", attemptWindowStartIso());
  const attemptsInWindow = count ?? 0;

  let ipBlocked = false;
  if (shouldBlockIp(attemptsInWindow)) {
    const { error } = await admin.from("blocked_ips").upsert({
      ip: input.ip,
      reason: "tentativas_repetidas",
      attempts_count: attemptsInWindow,
      blocked_until: blockUntilIso(),
      unblocked_by: null,
      unblocked_at: null,
    }, { onConflict: "ip" });
    ipBlocked = !error;
  }
  return { recorded: true, attemptsInWindow, ipBlocked };
}

/** IP está bloqueado agora? (vale para tentativa não autorizada) */
export async function isIpBlocked(ip: string): Promise<boolean> {
  const admin = adminClient();
  if (!admin) return false;
  const { data } = await admin
    .from("blocked_ips").select("blocked_until").eq("ip", ip).maybeSingle();
  if (!data?.blocked_until) return false;
  return new Date(data.blocked_until).getTime() > Date.now();
}
