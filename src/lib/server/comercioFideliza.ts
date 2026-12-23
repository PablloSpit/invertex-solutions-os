import { createHash, randomBytes } from "node:crypto";
import { adminDb } from "@/lib/server/contractSignature";
import { createClient } from "@/lib/supabase/server";
import { GoogleWalletProvider } from "@/lib/server/walletProviders";

/** Token opaco de alta entropia; no banco fica só o hash. */
export function newOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}
export function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export { adminDb };

export interface SessionProfile { id: string; email: string; role: string }

/** Perfil ativo da sessão (auth existente, sem login paralelo). */
export async function sessionProfile(): Promise<SessionProfile | null> {
  const supabase = await createClient();
  if (!supabase) return null;
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data } = await supabase.from("profiles")
    .select("id,email,role,status").eq("id", auth.user.id).maybeSingle();
  if (!data || data.status !== "active") return null;
  return { id: data.id, email: data.email, role: data.role };
}

/** Papel no tenant validado no servidor (super_admin = ADM Master). */
export async function merchantRole(
  profile: SessionProfile, merchantId: string,
): Promise<"super_admin" | "merchant_owner" | "merchant_staff" | null> {
  if (profile.role === "admin_master") return "super_admin";
  const db = adminDb();
  if (!db) return null;
  const { data } = await db.from("merchant_users").select("role")
    .eq("merchant_id", merchantId).eq("profile_id", profile.id)
    .eq("active", true).maybeSingle();
  return (data?.role as "merchant_owner" | "merchant_staff" | undefined) ?? null;
}

// Rate limit simples em memória por IP+rota (instância serverless).
const hits = new Map<string, number[]>();
export function rateLimited(key: string, limit: number, windowMs = 60_000): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  return recent.length > limit;
}

/**
 * Sincroniza saldo no Google Wallet sem nunca derrubar o ledger:
 * falha vira wallet_sync_logs pendente para retry manual do super admin.
 */
export async function syncMemberWallet(memberId: string): Promise<string> {
  const db = adminDb();
  if (!db) return "nao_configurado";
  const { data: member } = await db.from("loyalty_members")
    .select("id,merchant_id,points_balance,google_wallet_object_id")
    .eq("id", memberId).maybeSingle();
  if (!member) return "nao_configurado";
  const provider = new GoogleWalletProvider();
  if (!provider.validateConfiguration().configured || !member.google_wallet_object_id) {
    return "nao_configurado";
  }
  const result = await provider.updateMemberPass(
    member.google_wallet_object_id, member.points_balance);
  // Migra o QR legado para URL do cartão (best effort, não derruba o saldo).
  if (result.ok) {
    await provider.ensureMemberPassBarcodeUrl(member.google_wallet_object_id)
      .catch(() => null);
  }
  await db.from("wallet_sync_logs").insert({
    merchant_id: member.merchant_id,
    member_id: member.id,
    provider: "google",
    operation: "update",
    status: result.ok ? "success" : "pending",
    error_message: result.ok ? null : result.error.slice(0, 500),
  });
  return result.ok ? "sincronizado" : "pendente";
}

export async function audit(
  merchantId: string | null, actorId: string | null,
  action: string, entity: string, entityId: string | null,
  detail: Record<string, unknown> = {},
): Promise<void> {
  const db = adminDb();
  if (!db) return;
  await db.from("loyalty_audit_logs").insert({
    merchant_id: merchantId, actor_user_id: actorId,
    action, entity, entity_id: entityId, detail,
  });
}
