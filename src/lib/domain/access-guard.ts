/**
 * Segurança de acesso (ordem de Pabllo, 2026-12-17): ninguém cria conta
 * nem entra sem autorização. Cadastro público fechado no Supabase Auth;
 * conta Google/e-mail sem perfil ativo no banco é recusada, a tentativa
 * fica registrada (IP, e-mail tentado, data) e o IP é bloqueado após
 * tentativas repetidas. Perfil ativo (Pabllo/Matheus/convidados) nunca é
 * barrado pelo bloqueio de IP — o bloqueio vale para tentativa não
 * autorizada, para não trancar o dono fora do próprio sistema.
 */

export const MAX_UNAUTHORIZED_ATTEMPTS = 3;
export const ATTEMPT_WINDOW_HOURS = 24;
export const IP_BLOCK_HOURS = 24;

export function normalizeEmail(email: string | null | undefined): string {
  return (email ?? "").trim().toLowerCase();
}

export function isPlausibleEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 254;
}

/** IP real atrás do proxy da Vercel (x-forwarded-for: cliente, proxies…). */
export function extractClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const real = headers.get("x-real-ip")?.trim();
  if (real) return real.slice(0, 64);
  return "desconhecido";
}

/** Autorizado = perfil existe no banco e está ativo. */
export function isAuthorizedProfile(
  profile: { status?: string | null } | null | undefined,
): boolean {
  return profile?.status === "active";
}

export function shouldBlockIp(attemptsInWindow: number): boolean {
  return attemptsInWindow >= MAX_UNAUTHORIZED_ATTEMPTS;
}

export function blockUntilIso(now = new Date()): string {
  return new Date(now.getTime() + IP_BLOCK_HOURS * 3_600_000).toISOString();
}

export function attemptWindowStartIso(now = new Date()): string {
  return new Date(now.getTime() - ATTEMPT_WINDOW_HOURS * 3_600_000).toISOString();
}

export function isBlockActive(
  blockedUntil: string | null | undefined,
  now = new Date(),
): boolean {
  if (!blockedUntil) return false;
  const until = new Date(blockedUntil).getTime();
  return Number.isFinite(until) && until > now.getTime();
}
