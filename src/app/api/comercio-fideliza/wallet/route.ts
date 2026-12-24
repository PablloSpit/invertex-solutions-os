import { NextResponse } from "next/server";
import { relevantLocations, walletEnvStatus } from "@/lib/domain/comercio-fideliza";
import {
  adminDb, audit, merchantRole, sessionProfile, syncMemberWallet,
} from "@/lib/server/comercioFideliza";
import { AppleWalletProvider, GoogleWalletProvider } from "@/lib/server/walletProviders";
import { createClient } from "@/lib/supabase/server";
import { hasModulePermission, loadSessionProfile } from "@/lib/server/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Status das carteiras sem expor segredo (issuer mascarado). */
export async function GET() {
  const profile = await sessionProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  const supabase = await createClient();
  const session = supabase ? await loadSessionProfile(supabase) : null;
  if (!supabase || !session || !await hasModulePermission(supabase, session, "fideliza", "view")) {
    return NextResponse.json({ ok: false, error: "Sem permissão para ver as carteiras." }, { status: 403 });
  }
  const status = walletEnvStatus(process.env);
  const google = new GoogleWalletProvider().validateConfiguration();
  return NextResponse.json({
    ok: true,
    google: {
      configured: google.configured, enabled: google.enabled,
      issuerMasked: status.issuerMasked, missing: status.missing,
    },
    apple: { configured: false, enabled: false },
    isSuperAdmin: profile.role === "admin_master",
  });
}

/** Ações do super admin: criar classe do programa e retry de sincronização. */
export async function POST(request: Request) {
  const profile = await sessionProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  const db = adminDb();
  if (!db) {
    return NextResponse.json({ ok: false, error: "Servidor não configurado." }, { status: 503 });
  }
  const body = await request.json().catch(() => ({})) as {
    action?: string; programId?: string; memberId?: string;
  };

  if (body.action === "apple-check") {
    if (profile.role !== "admin_master") {
      return NextResponse.json({ ok: false, error: "Sem acesso." }, { status: 403 });
    }
    const result = await new AppleWalletProvider().issueMemberPass();
    return NextResponse.json({ ok: false, error: result.ok ? "" : result.error }, { status: 400 });
  }

  if (body.action === "retry-sync" && body.memberId) {
    const { data: member } = await db.from("loyalty_members")
      .select("merchant_id").eq("id", body.memberId).maybeSingle();
    if (!member) {
      return NextResponse.json({ ok: false, error: "Cliente não encontrado." }, { status: 404 });
    }
    const role = await merchantRole(profile, member.merchant_id);
    if (!role) {
      return NextResponse.json({ ok: false, error: "Sem acesso." }, { status: 403 });
    }
    const walletSync = await syncMemberWallet(body.memberId);
    return NextResponse.json({ ok: true, walletSync });
  }

  // create-class (super admin) e sync-class (dono/super, após salvar
  // personalização ou proximidade): mesma escrita idempotente na classe.
  if ((body.action === "create-class" || body.action === "sync-class") && body.programId) {
    const { data: program } = await db.from("loyalty_programs")
      .select("id,merchant_id,name,reward_title,google_wallet_class_id")
      .eq("id", body.programId).maybeSingle();
    if (!program) {
      return NextResponse.json({ ok: false, error: "Programa não encontrado." }, { status: 404 });
    }
    const role = await merchantRole(profile, program.merchant_id);
    const canSync = role === "super_admin" || role === "merchant_owner";
    if (!canSync || (body.action === "create-class" && role !== "super_admin")) {
      return NextResponse.json(
        { ok: false, error: "Somente a InVertex ou o dono do comércio sincroniza o cartão." },
        { status: 403 });
    }
    // Colunas de personalização (migration 029): se ainda não aplicadas,
    // sincroniza sem elas em vez de quebrar.
    let merchant: Record<string, unknown> | null = null;
    const branded = await db.from("merchants")
      .select("display_name,logo_url,brand_color,hero_image_url,proximity_enabled")
      .eq("id", program.merchant_id).maybeSingle();
    if (!branded.error) {
      merchant = branded.data as Record<string, unknown> | null;
    } else {
      const plain = await db.from("merchants")
        .select("display_name,logo_url").eq("id", program.merchant_id).maybeSingle();
      merchant = plain.data as Record<string, unknown> | null;
    }
    const { data: locations } = await db.from("merchant_locations")
      .select("latitude,longitude,active")
      .eq("merchant_id", program.merchant_id).eq("active", true);
    const provider = new GoogleWalletProvider();
    const result = await provider.createProgramClass({
      merchantName: (merchant?.display_name as string) ?? "Comércio",
      programName: program.name,
      rewardTitle: program.reward_title,
      classSuffix: `program-${program.id.replace(/-/g, "")}`,
      logoUrl: (merchant?.logo_url as string | null) ?? null,
      heroImageUrl: (merchant?.hero_image_url as string | null) ?? null,
      brandColor: (merchant?.brand_color as string | null) ?? null,
      locations: relevantLocations(
        locations ?? [], merchant?.proximity_enabled === true),
    });
    await db.from("wallet_sync_logs").insert({
      merchant_id: program.merchant_id, provider: "google",
      operation: "update", status: result.ok ? "success" : "failed",
      error_message: result.ok ? null : result.error.slice(0, 500),
    });
    if (!result.ok || !result.id) {
      return NextResponse.json(
        { ok: false, error: result.ok ? "Falha ao sincronizar a classe." : result.error },
        { status: 400 });
    }
    await db.from("loyalty_programs")
      .update({ google_wallet_class_id: result.id }).eq("id", program.id);
    await audit(program.merchant_id, profile.id,
      body.action === "create-class" ? "wallet.class_created" : "wallet.class_synced",
      "loyalty_program", program.id, {
        proximityEnabled: merchant?.proximity_enabled === true,
        locations: relevantLocations(locations ?? [], merchant?.proximity_enabled === true).length,
      });
    return NextResponse.json({ ok: true, classId: result.id });
  }

  return NextResponse.json({ ok: false, error: "Ação inválida." }, { status: 400 });
}
