import type { SupabaseClient } from "@supabase/supabase-js";
import {
  decryptSecret, encryptSecret, vaultConfigured, type EncryptedSecret,
} from "@/lib/server/products";

/**
 * Documento privado guardado cifrado em settings. A versão (rev) impede
 * que duas gravações ao mesmo tempo apaguem uma à outra.
 */
export interface SecureDoc<T> { value: T | null; rev: number }

export async function loadSecureDoc<T>(
  db: SupabaseClient, key: string,
): Promise<SecureDoc<T>> {
  const { data, error } = await db.from("settings")
    .select("value").eq("key", key).maybeSingle();
  if (error) throw error;
  const raw = data?.value as { encrypted?: EncryptedSecret; rev?: number } | undefined;
  if (!raw?.encrypted) return { value: null, rev: 0 };
  return {
    value: JSON.parse(decryptSecret(raw.encrypted)) as T, rev: Number(raw.rev ?? 0),
  };
}

export class DocConflictError extends Error {
  constructor() { super("Houve outra alteração agora há pouco. Abra de novo e repita."); }
}

export async function saveSecureDoc<T>(
  db: SupabaseClient, key: string, value: T, rev: number, updatedBy: string | null,
): Promise<number> {
  if (!vaultConfigured()) {
    throw new Error("Falta uma configuração do servidor para salvar. Avise o administrador.");
  }
  const next = rev + 1;
  const row = {
    value: { encrypted: encryptSecret(JSON.stringify(value)), rev: next },
    updated_by: updatedBy,
  };
  if (rev === 0) {
    const { error } = await db.from("settings").insert({ key, ...row });
    if (error) {
      if (/duplicate|unique/i.test(error.message)) throw new DocConflictError();
      throw error;
    }
    return next;
  }
  const { data, error } = await db.from("settings").update(row)
    .eq("key", key).eq("value->>rev", String(rev)).select("key");
  if (error) throw error;
  if (!data?.length) throw new DocConflictError();
  return next;
}

/** Aplica a mudança sobre a versão mais nova; repete uma vez em conflito. */
export async function changeSecureDoc<T, R>(
  db: SupabaseClient, key: string, empty: T, updatedBy: string | null,
  change: (current: T) => R,
): Promise<{ value: T; result: R }> {
  for (let attempt = 0; ; attempt += 1) {
    const doc = await loadSecureDoc<T>(db, key);
    const value = doc.value ?? structuredClone(empty);
    const result = change(value);
    try {
      await saveSecureDoc(db, key, value, doc.rev, updatedBy);
      return { value, result };
    } catch (error) {
      if (!(error instanceof DocConflictError) || attempt >= 2) throw error;
    }
  }
}
