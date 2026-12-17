/** Foto do perfil vinda do login Google (Supabase Auth user_metadata). */
export function googleAvatarUrl(
  metadata: Record<string, unknown> | null | undefined,
): string | null {
  if (!metadata) return null;
  for (const key of ["avatar_url", "picture"]) {
    const value = metadata[key];
    if (typeof value === "string" && /^https:\/\//.test(value.trim())) {
      return value.trim();
    }
  }
  return null;
}

export function nameInitials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "").join("") || "IN";
}
