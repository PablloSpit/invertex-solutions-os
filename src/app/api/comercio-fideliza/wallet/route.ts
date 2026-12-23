import { NextResponse } from "next/server";
import { walletEnvStatus } from "@/lib/domain/comercio-fideliza";
import {
  adminDb, audit, merchantRole, sessionProfile, syncMemberWallet,
} from "@/lib/server/comercioFideliza";
import { AppleWalletProvider, GoogleWalletProvider } from "@/lib/server/walletProviders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Status das carteiras sem expor segredo (issuer mascarado). */
export async function GET() {
  const profile = await sessionProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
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
  if (profile.role !== "admin_master") {
    return NextResponse.json(
      { ok: false, error: "Somente a InVertex (super admin) ativa a carteira." },
      { status: 403 });
  }
  const db = adminDb();
  if (!db) {
    return NextResponse.json({ ok: false, error: "Servidor não configurado." }, { status: 503 });
  }
  const body = await request.json().catch(() => ({})) as {
    action?: string; programId?: string; memberId?: string;
  };

  if (body.action === "apple-check") {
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

  if (body.action === "create-class" && body.programId) {
    const { data: program } = await db.from("loyalty_programs")
      .select("id,merchant_id,name,reward_title,google_wallet_class_id")
      .eq("id", body.programId).maybeSingle();
    if (!program) {
      return NextResponse.json({ ok: false, error: "Programa não encontrado." }, { status: 404 });
    }
    const [{ data: merchant }, { data: locations }] = await Promise.all([
      db.from("merchants").select("display_name").eq("id", program.merchant_id).maybeSingle(),
      db.from("merchant_locations").select("latitude,longitude")
        .eq("merchant_id", program.merchant_id).eq("active", true),
    ]);
    const provider = new GoogleWalletProvider();
    const result = await provider.createProgramClass({
      merchantName: merchant?.display_name ?? "Comércio",
      programName: program.name,
      rewardTitle: program.reward_title,
      classSuffix: `program-${program.id.replace(/-/g, "")}`,
      locations: (locations ?? [])
        .filter((l) => l.latitude != null && l.longitude != null)
        .map((l) => ({ latitude: Number(l.latitude), longitude: Number(l.longitude) })),
    });
    await db.from("wallet_sync_logs").insert({
      merchant_id: program.merchant_id, provider: "google",
      operation: "issue", status: result.ok ? "success" : "failed",
      error_message: result.ok ? null : result.error.slice(0, 500),
    });
    if (!result.ok || !result.id) {
      return NextResponse.json(
        { ok: false, error: result.ok ? "Falha ao criar a classe." : result.error },
        { status: 400 });
    }
    await db.from("loyalty_programs")
      .update({ google_wallet_class_id: result.id }).eq("id", program.id);
    await audit(program.merchant_id, profile.id, "wallet.class_created",
      "loyalty_program", program.id);
    return NextResponse.json({ ok: true, classId: result.id });
  }

  return NextResponse.json({ ok: false, error: "Ação inválida." }, { status: 400 });
}
