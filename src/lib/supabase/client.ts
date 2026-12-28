"use client";
import { createBrowserClient } from "@supabase/ssr";
import { isSupabaseConfigured, sessionCookieOptions, supabasePublicKey, supabaseUrl } from "./config";

/** Cliente de navegador. Retorna null quando o ambiente ainda não foi configurado. */
export function createClient() {
  if (!isSupabaseConfigured) return null;
  return createBrowserClient(supabaseUrl, supabasePublicKey, {
    cookieOptions: sessionCookieOptions,
  });
}
