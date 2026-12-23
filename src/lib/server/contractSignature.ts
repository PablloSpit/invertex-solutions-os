import { createHash, randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function signatureTokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function adminDb(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url?.trim() || !key?.trim()) return null;
  return createClient(url.trim(), key.trim(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function createSignatureLink(contractId: string, createdBy: string) {
  const db = adminDb();
  if (!db) return { error: "Servidor sem chave de serviço configurada." };
  const token = randomBytes(32).toString("base64url");
  const { error } = await db.from("contract_signatures").insert({
    contract_id: contractId,
    token_hash: signatureTokenHash(token),
    created_by: createdBy,
  });
  if (error) return { error: error.message };
  return { token };
}
