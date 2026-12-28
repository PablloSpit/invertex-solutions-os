export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
export const supabasePublicKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
  "";

/** Verdadeiro somente quando URL e chave pública foram configuradas no ambiente. */
export const isSupabaseConfigured = Boolean(
  supabaseUrl && supabasePublicKey && !supabaseUrl.includes("exemplo.supabase.co"),
);

export function appOrigin(): string {
  if (typeof window !== "undefined") return window.location.origin;
  return process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";
}

/**
 * Opções do cookie de sessão (reforço 28/12/2026): Secure explícito em
 * produção (só HTTPS), SameSite=Lax e Path=/.
 * HttpOnly NÃO é ligado de propósito: o cliente de navegador do
 * @supabase/ssr lê a sessão de document.cookie; com HttpOnly o login
 * no navegador/APK quebra. A mitigação do risco de XSS é a CSP +
 * Secure + SameSite. Revisar se um dia a sessão sair do cliente JS.
 */
export const sessionCookieOptions = {
  path: "/",
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  httpOnly: false,
};
