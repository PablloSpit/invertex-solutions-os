import { createHash, randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  SIGNATURE_LINK_TTL_MINUTES, signatureExpiresAt,
} from "@/lib/domain/contract-signature";
import { refreshContractDocument } from "@/lib/data/contractDocument";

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

/**
 * Gera o link único de assinatura (15 minutos). Gerar um novo revoga os
 * anteriores ainda não assinados do mesmo contrato — só o último link
 * enviado funciona. Contrato cancelado ou já assinado não gera link novo.
 * O link guarda a cópia exata do contrato completo daquele momento: é ela
 * que o cliente lê, assina e baixa.
 */
export async function createSignatureLink(contractId: string, createdBy: string | null) {
  const db = adminDb();
  if (!db) return { error: "Servidor sem chave de serviço configurada." };

  const { data: contract, error: contractError } = await db
    .from("contracts").select("id,status")
    .eq("id", contractId).maybeSingle();
  if (contractError) return { error: contractError.message };
  if (!contract) return { error: "Contrato não encontrado." };
  if (contract.status === "cancelado") {
    return { error: "Contrato cancelado não gera link de assinatura." };
  }

  const { data: signed, error: signedError } = await db
    .from("contract_signatures").select("id")
    .eq("contract_id", contractId).not("signed_at", "is", null)
    .limit(1).maybeSingle();
  if (signedError) return { error: signedError.message };
  if (signed) return { error: "Este contrato já foi assinado." };

  const document = await refreshContractDocument(db, contractId);
  if (document.error !== undefined) return { error: document.error };

  const now = new Date();
  const { error: revokeError } = await db.from("contract_signatures")
    .update({ revoked_at: now.toISOString() })
    .eq("contract_id", contractId)
    .is("signed_at", null).is("revoked_at", null);
  if (revokeError) return { error: revokeError.message };

  const token = randomBytes(32).toString("base64url");
  const expiresAt = signatureExpiresAt(now);
  const { error } = await db.from("contract_signatures").insert({
    contract_id: contractId,
    token_hash: signatureTokenHash(token),
    created_by: createdBy,
    expires_at: expiresAt,
    document_markdown: document.data.markdown,
  });
  if (error) return { error: error.message };
  return { token, expiresAt, ttlMinutes: SIGNATURE_LINK_TTL_MINUTES };
}
