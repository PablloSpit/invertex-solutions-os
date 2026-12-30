import { createClient as adminClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  decryptSecret, encryptSecret, vaultConfigured, type EncryptedSecret,
} from "@/lib/server/products";
import { parseSocialHub, type SocialHubConfig } from "@/lib/domain/socialHub";

/**
 * Social Media Hub isolado por sócio.
 * A configuração inteira fica cifrada no servidor, numa chave por dono.
 * A API sempre usa o profile da sessão; nunca aceita owner vindo do navegador.
 */
export function socialAdmin(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return url && key
    ? adminClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
    : null;
}

const configKey = (owner: string) => `social_media_hub:${owner}`;

export async function loadSocialHub(
  db: SupabaseClient, owner: string, ownerEmail: string,
): Promise<SocialHubConfig> {
  const { data, error } = await db.from("settings")
    .select("value").eq("key", configKey(owner)).maybeSingle();
  if (error) throw error;
  if (!data?.value) return parseSocialHub(null, ownerEmail);
  const raw = data.value as { encrypted?: EncryptedSecret };
  if (!raw.encrypted) return parseSocialHub(data.value, ownerEmail);
  return parseSocialHub(JSON.parse(decryptSecret(raw.encrypted)), ownerEmail);
}

export async function saveSocialHub(
  db: SupabaseClient, owner: string, ownerEmail: string, input: unknown,
): Promise<SocialHubConfig> {
  if (!vaultConfigured()) {
    throw new Error("VAULT_ENCRYPTION_KEY não está configurada no servidor.");
  }
  const config = parseSocialHub(input, ownerEmail);
  const isPablo = /pabllo|pablo/i.test(ownerEmail);
  if (!isPablo && config.accounts.some((a) =>
    a.handle.toLowerCase() === "invertexsolutions")) {
    throw new Error("A conta @invertexsolutions fica somente na operação do Pablo.");
  }
  const { error } = await db.from("settings").upsert({
    key: configKey(owner),
    value: { encrypted: encryptSecret(JSON.stringify(config)) },
    updated_by: owner,
  });
  if (error) throw error;
  return config;
}
