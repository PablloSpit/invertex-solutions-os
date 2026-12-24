import type { SupabaseClient } from "@supabase/supabase-js";
import {
  brandImagePath, validateBrandImageFile, type BrandImageKind,
} from "@/lib/domain/comercio-fideliza";
import { createClient } from "@/lib/supabase/client";

/** Dados do Comércio Fideliza via Supabase real com RLS por tenant. */

export interface MerchantRow {
  id: string; owner_user_id: string | null; legal_name: string | null;
  display_name: string; slug: string; active: boolean; is_test: boolean;
  logo_url: string | null; brand_color?: string | null; deleted_at?: string | null;
  hero_image_url?: string | null; proximity_enabled?: boolean;
  created_at: string;
}
export interface LocationRow {
  id: string; merchant_id: string; name: string; address_line: string | null;
  city: string | null; state: string | null; postal_code: string | null;
  latitude: number | null; longitude: number | null; active: boolean;
}
export interface ProgramRow {
  id: string; merchant_id: string; location_id: string | null; name: string;
  description: string | null; status: string; earning_mode: string;
  points_per_transaction: number; reward_threshold: number;
  reward_title: string | null; reward_description: string | null;
  terms_text: string | null; google_wallet_class_id: string | null;
}
export interface MemberRow {
  id: string; merchant_id: string; program_id: string; customer_name: string;
  customer_phone: string | null; customer_email: string | null; status: string;
  points_balance: number; google_wallet_object_id: string | null;
  enrolled_at: string; deleted_at?: string | null;
}
export interface TransactionRow {
  id: string; merchant_id: string; member_id: string; type: string;
  points_delta: number; balance_after: number; note: string | null;
  created_at: string;
}
export interface MerchantUserRow {
  id: string; merchant_id: string; profile_id: string; role: string; active: boolean;
}
export interface WalletLogRow {
  id: string; merchant_id: string; member_id: string | null; provider: string;
  operation: string; status: string; error_message: string | null; created_at: string;
}
export interface AuditRow {
  id: string; merchant_id: string | null; action: string; entity: string;
  created_at: string;
}
export interface ProfileOption { id: string; full_name: string | null; email: string; role: string }

export interface FidelizaData {
  merchants: MerchantRow[]; locations: LocationRow[]; programs: ProgramRow[];
  members: MemberRow[]; transactions: TransactionRow[];
  merchantUsers: MerchantUserRow[]; walletLogs: WalletLogRow[];
  auditLogs: AuditRow[]; profiles: ProfileOption[];
  myProfileId: string | null; myRole: string | null;
}

const EMPTY: FidelizaData = {
  merchants: [], locations: [], programs: [], members: [], transactions: [],
  merchantUsers: [], walletLogs: [], auditLogs: [], profiles: [],
  myProfileId: null, myRole: null,
};

export function createFidelizaData(client: SupabaseClient | null = createClient()) {
  async function load(): Promise<{ data: FidelizaData; configured: boolean; error?: string }> {
    if (!client) return { data: EMPTY, configured: false };
    const { data: auth } = await client.auth.getUser();
    const tables = await Promise.all([
      client.from("merchants").select("*").order("created_at", { ascending: false }).limit(200),
      client.from("merchant_locations").select("*").limit(500),
      client.from("loyalty_programs").select("*").order("created_at").limit(500),
      client.from("loyalty_members")
        .select("id,merchant_id,program_id,customer_name,customer_phone,customer_email,status,points_balance,google_wallet_object_id,enrolled_at,deleted_at")
        .order("enrolled_at", { ascending: false }).limit(1000),
      client.from("loyalty_transactions").select("*")
        .order("created_at", { ascending: false }).limit(1000),
      client.from("merchant_users").select("*").limit(500),
      client.from("wallet_sync_logs").select("*")
        .order("created_at", { ascending: false }).limit(100),
      client.from("loyalty_audit_logs").select("*")
        .order("created_at", { ascending: false }).limit(100),
      client.from("profiles").select("id,full_name,email,role")
        .eq("status", "active").order("email").limit(200),
    ]);
    if (tables[3].error && /deleted_at/.test(tables[3].error.message)) {
      tables[3] = await client.from("loyalty_members")
        .select("id,merchant_id,program_id,customer_name,customer_phone,customer_email,status,points_balance,google_wallet_object_id,enrolled_at")
        .order("enrolled_at", { ascending: false }).limit(1000) as never;
    }
    const failed = tables.find((t) => t.error);
    if (failed?.error) {
      return { data: EMPTY, configured: true, error: failed.error.message };
    }
    let myRole: string | null = null;
    if (auth.user) {
      const { data: profile } = await client.from("profiles")
        .select("role").eq("id", auth.user.id).maybeSingle();
      myRole = profile?.role ?? null;
    }
    return {
      configured: true,
      data: {
        merchants: ((tables[0].data ?? []) as MerchantRow[]).filter((m) => !m.deleted_at),
        locations: (tables[1].data ?? []) as LocationRow[],
        programs: (tables[2].data ?? []) as ProgramRow[],
        members: ((tables[3].data ?? []) as MemberRow[]).filter((m) => !m.deleted_at),
        transactions: (tables[4].data ?? []) as TransactionRow[],
        merchantUsers: (tables[5].data ?? []) as MerchantUserRow[],
        walletLogs: (tables[6].data ?? []) as WalletLogRow[],
        auditLogs: (tables[7].data ?? []) as AuditRow[],
        profiles: (tables[8].data ?? []) as ProfileOption[],
        myProfileId: auth.user?.id ?? null,
        myRole,
      },
    };
  }

  async function write(
    run: (db: SupabaseClient) => PromiseLike<{ error: { message: string } | null }>,
  ): Promise<{ error?: string }> {
    if (!client) return { error: "Conexão não configurada neste ambiente." };
    const { error } = await run(client);
    return error ? { error: error.message } : {};
  }

  return {
    load,
    createMerchant: (input: {
      displayName: string; legalName?: string; slug: string; isTest: boolean;
      ownerUserId?: string | null;
    }) => write((db) => db.from("merchants").insert({
      display_name: input.displayName, legal_name: input.legalName || null,
      slug: input.slug, is_test: input.isTest,
      owner_user_id: input.ownerUserId ?? null,
    })),
    updateMerchant: (id: string, patch: Record<string, unknown>) =>
      write((db) => db.from("merchants").update(patch).eq("id", id)),
    createLocation: (merchantId: string, input: Record<string, unknown>) =>
      write((db) => db.from("merchant_locations").insert({ merchant_id: merchantId, ...input })),
    updateLocation: (id: string, patch: Record<string, unknown>) =>
      write((db) => db.from("merchant_locations").update(patch).eq("id", id)),
    saveProgram: (id: string | null, input: Record<string, unknown>) =>
      write((db) => id
        ? db.from("loyalty_programs").update(input).eq("id", id)
        : db.from("loyalty_programs").insert(input)),
    /** Upload da imagem da marca para o bucket público (RLS: só dono/super). */
    uploadBrandImage: async (
      merchantId: string, kind: BrandImageKind, file: File,
      dimensions?: { width: number; height: number },
    ): Promise<{ url?: string; error?: string; warning?: string | null }> => {
      if (!client) return { error: "Conexão não configurada neste ambiente." };
      const check = validateBrandImageFile(kind, {
        type: file.type, size: file.size,
        width: dimensions?.width, height: dimensions?.height,
      });
      if (check.error) return { error: check.error };
      const path = brandImagePath(merchantId, kind, file.type, crypto.randomUUID());
      if (!path) return { error: "Não foi possível preparar o envio da imagem." };
      const { error } = await client.storage.from("fideliza-brand")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (error) {
        return { error: /bucket|not found/i.test(error.message)
          ? "Envio de imagem ainda não ativado no servidor. Cole a URL da imagem por enquanto."
          : "Não foi possível enviar a imagem. Tente de novo." };
      }
      const { data } = client.storage.from("fideliza-brand").getPublicUrl(path);
      return { url: data.publicUrl, warning: check.warning };
    },
    setMemberStatus: (id: string, status: string) =>
      write((db) => db.from("loyalty_members").update({ status }).eq("id", id)),
    addMerchantUser: (merchantId: string, profileId: string, role: string) =>
      write((db) => db.from("merchant_users").upsert(
        { merchant_id: merchantId, profile_id: profileId, role, active: true },
        { onConflict: "merchant_id,profile_id" })),
    removeMerchantUser: (id: string) =>
      write((db) => db.from("merchant_users").update({ active: false }).eq("id", id)),
  };
}
