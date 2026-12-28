import type { SupabaseClient, User } from "@supabase/supabase-js";
import { personDisplayName } from "../domain/partner.ts";

export const accountNames = (user: User) => [
  String(user.user_metadata?.full_name ?? user.user_metadata?.name ?? ""),
  user.email ?? "",
];

/** Troca o nome genérico pelo da conta dona da pessoa. Só leitura. */
export async function withAccountNames<T extends {
  full_name: string; profile_id: string | null;
}>(client: SupabaseClient, rows: T[]): Promise<T[]> {
  if (rows.length === 0) return rows;
  const [{ data: auth }, { data: profiles }] = await Promise.all([
    client.auth.getUser(),
    client.from("profiles").select("id,full_name,email"),
  ]);
  return rows.map((row) => {
    const own = auth.user && row.profile_id === auth.user.id
      ? accountNames(auth.user) : [];
    const profile = (profiles ?? []).find((p) => p.id === row.profile_id);
    return {
      ...row,
      full_name: personDisplayName(
        row.full_name, ...own, profile?.full_name, profile?.email),
    };
  });
}
