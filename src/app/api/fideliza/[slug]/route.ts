import { NextResponse } from "next/server";
import {
  CONSENT_VERSION, normalizeEmail, normalizePhone, normalizeSlug,
  validateEnrollment,
} from "@/lib/domain/comercio-fideliza";
import { extractClientIp } from "@/lib/domain/access-guard";
import {
  adminDb, audit, newOpaqueToken, rateLimited, tokenHash,
} from "@/lib/server/comercioFideliza";
import { GoogleWalletProvider } from "@/lib/server/walletProviders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function loadPublicProgram(slug: string) {
  const db = adminDb();
  if (!db) return { error: "Servidor não configurado.", status: 503 as const };
  const { data: merchant } = await db.from("merchants")
    .select("id,display_name,slug,active,is_test")
    .eq("slug", normalizeSlug(slug)).maybeSingle();
  if (!merchant || !merchant.active) {
    return { error: "Comércio não encontrado.", status: 404 as const };
  }
  const { data: program } = await db.from("loyalty_programs")
    .select("id,name,description,earning_mode,points_per_transaction,reward_threshold,reward_title,reward_description,terms_text,google_wallet_class_id")
    .eq("merchant_id", merchant.id).eq("status", "active")
    .order("created_at", { ascending: true }).limit(1).maybeSingle();
  if (!program) {
    return { error: "Este comércio ainda não tem programa ativo.", status: 404 as const };
  }
  return { db, merchant, program };
}

export async function GET(
  _request: Request, { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const loaded = await loadPublicProgram(slug);
  if ("error" in loaded) {
    return NextResponse.json({ ok: false, error: loaded.error }, { status: loaded.status });
  }
  const wallet = new GoogleWalletProvider().validateConfiguration();
  return NextResponse.json({
    ok: true,
    merchant: {
      displayName: loaded.merchant.display_name,
      slug: loaded.merchant.slug,
      isTest: loaded.merchant.is_test,
    },
    program: {
      name: loaded.program.name,
      description: loaded.program.description,
      earningMode: loaded.program.earning_mode,
      pointsPerTransaction: loaded.program.points_per_transaction,
      rewardThreshold: loaded.program.reward_threshold,
      rewardTitle: loaded.program.reward_title,
      rewardDescription: loaded.program.reward_description,
      termsText: loaded.program.terms_text,
    },
    googleWalletConfigured: wallet.configured && wallet.enabled,
  });
}

export async function POST(
  request: Request, { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const ip = extractClientIp(request.headers) ?? "sem-ip";
  if (rateLimited(`fideliza-enroll:${ip}`, 10)) {
    return NextResponse.json(
      { ok: false, error: "Muitas tentativas. Aguarde um minuto." }, { status: 429 });
  }
  const body = await request.json().catch(() => ({})) as {
    name?: string; phone?: string; email?: string; consent?: boolean;
  };
  const invalid = validateEnrollment({
    name: body.name ?? "", phone: body.phone, email: body.email,
    consent: body.consent === true,
  });
  if (invalid) return NextResponse.json({ ok: false, error: invalid }, { status: 400 });

  const loaded = await loadPublicProgram(slug);
  if ("error" in loaded) {
    return NextResponse.json({ ok: false, error: loaded.error }, { status: loaded.status });
  }
  const { db, merchant, program } = loaded;
  const phone = normalizePhone(body.phone ?? "") || null;
  const email = normalizeEmail(body.email ?? "") || null;

  // Mesmo contato no mesmo programa não duplica cadastro.
  let existingQuery = db.from("loyalty_members")
    .select("id,status").eq("merchant_id", merchant.id).eq("program_id", program.id);
  existingQuery = phone
    ? existingQuery.eq("customer_phone", phone)
    : existingQuery.eq("customer_email", email as string);
  const { data: existing } = await existingQuery.maybeSingle();
  if (existing) {
    return NextResponse.json({
      ok: false,
      error: "Este contato já participa do programa. Peça ajuda no caixa para recuperar seu cartão.",
    }, { status: 409 });
  }

  const publicToken = newOpaqueToken();
  const qrToken = newOpaqueToken();
  const { data: member, error } = await db.from("loyalty_members").insert({
    merchant_id: merchant.id,
    program_id: program.id,
    customer_name: (body.name as string).trim(),
    customer_phone: phone,
    customer_email: email,
    consent_accepted_at: new Date().toISOString(),
    consent_version: CONSENT_VERSION,
    wallet_public_token_hash: tokenHash(publicToken),
    wallet_qr_token_hash: tokenHash(qrToken),
  }).select("id,points_balance").single();
  if (error || !member) {
    return NextResponse.json(
      { ok: false, error: "Não foi possível concluir a inscrição." }, { status: 500 });
  }
  await audit(merchant.id, null, "member.enrolled", "loyalty_member", member.id);

  // Google Wallet: só emite com credencial válida e classe criada.
  let saveUrl: string | null = null;
  let walletStatus = "nao_configurado";
  const provider = new GoogleWalletProvider();
  const config = provider.validateConfiguration();
  if (config.configured && config.enabled && program.google_wallet_class_id) {
    const issued = await provider.issueMemberPass({
      classId: program.google_wallet_class_id,
      objectSuffix: `member-${member.id.replace(/-/g, "")}`,
      customerName: (body.name as string).trim(),
      pointsBalance: 0,
      qrToken,
    });
    await db.from("wallet_sync_logs").insert({
      merchant_id: merchant.id, member_id: member.id, provider: "google",
      operation: "issue", status: issued.ok ? "success" : "pending",
      error_message: issued.ok ? null : issued.error.slice(0, 500),
    });
    if (issued.ok && issued.id) {
      saveUrl = issued.saveUrl ?? null;
      walletStatus = "emitido";
      await db.from("loyalty_members")
        .update({ google_wallet_object_id: issued.id }).eq("id", member.id);
    } else {
      walletStatus = "pendente";
    }
  }

  return NextResponse.json({
    ok: true,
    customerName: (body.name as string).trim(),
    pointsBalance: 0,
    // Token puro aparece só nesta resposta (QR individual do cliente).
    qrToken,
    walletStatus,
    saveUrl,
  });
}
