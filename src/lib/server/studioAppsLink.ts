import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Apoio de servidor da fábrica de mini apps + link inteligente.
 * Slug único com sufixo numérico e erro honesto quando a migration 042
 * ainda não foi aplicada (nunca finge que salvou).
 */

export const MIGRATION_042_HINT =
  "Mini apps e link inteligente ainda não estão disponíveis neste ambiente (migration 042 pendente).";

export function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "42P01" || error.code === "PGRST205"
    || /does not exist|schema cache/i.test(error.message ?? "");
}

export async function uniqueSlug(
  supabase: SupabaseClient, table: string, base: string,
): Promise<string> {
  let slug = base;
  for (let attempt = 2; attempt <= 60; attempt += 1) {
    const { data } = await supabase.from(table)
      .select("id").eq("slug", slug).maybeSingle();
    if (!data) return slug;
    slug = `${base}-${attempt}`;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export function cleanText(value: unknown, max = 300): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim().slice(0, max);
  return text || null;
}

export function cleanPrice(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number"
    ? value
    : Number(String(value).replace(/[R$\s]/g, "")
      .replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
  return Number.isFinite(parsed) && parsed >= 0
    ? Math.round(parsed * 100) / 100
    : null;
}
