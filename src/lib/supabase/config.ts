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
