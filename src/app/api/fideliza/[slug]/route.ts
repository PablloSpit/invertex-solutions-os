import { NextResponse } from "next/server";
import {
  CONSENT_VERSION, memberNameMatches, normalizeEmail, normalizePhone,
  normalizeSlug, validateEnrollment,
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
  // Personalização (migration 029) com fallback se ainda não aplicada.
  interface PublicMerchant {
    id: string; display_name: string; slug: string; active: boolean;
    is_test: boolean; logo_url: string | null;
    brand_color?: string | null; hero_image_url?: string | null;
  }
  let merchant: PublicMerchant | null = null;
  const branded = await db.from("merchants")
    .select("id,display_name,slug,active,is_test,logo_url,brand_color,hero_image_url")
    .eq("slug", normalizeSlug(slug)).maybeSingle();
  if (!branded.error) {
    merchant = branded.data as PublicMerchant | null;
  } else {
    const plain = await db.from("merchants")
      .select("id,display_name,slug,active,is_test,logo_url")
      .eq("slug", normalizeSlug(slug)).maybeSingle();
    merchant = plain.data as PublicMerchant | null;
  }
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
      logoUrl: loaded.merchant.logo_url ?? null,
      brandColor: loaded.merchant.brand_color ?? null,
      heroImageUrl: loaded.merchant.hero_image_url ?? null,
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

interface MemberRow {
  id: string;
  status: string;
  customer_name: string;
  points_balance: number;
  google_wallet_object_id: string | null;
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
  const informedName = (body.name as string).trim();

  // Mesmo contato no mesmo programa não duplica cadastro: vira recuperação
  // do cartão existente (novo link de salvamento, saldo preservado).
  const memberSelect = "id,status,customer_name,points_balance,google_wallet_object_id,deleted_at";
  const findBy = async (column: "customer_phone" | "customer_email", value: string) => {
    let result = await db.from("loyalty_members").select(memberSelect)
      .eq("merchant_id", merchant.id).eq("program_id", program.id)
      .eq(column, value).order("enrolled_at", { ascending: false }).limit(1);
    if (result.error) {
      result = await db.from("loyalty_members")
        .select("id,status,customer_name,points_balance,google_wallet_object_id")
        .eq("merchant_id", merchant.id).eq("program_id", program.id)
        .eq(column, value).order("enrolled_at", { ascending: false }).limit(1) as never;
    }
    const row = (result.data?.[0] ?? null) as (MemberRow & { deleted_at?: string | null }) | null;
    // Cliente apagado não é recuperado: pode se inscrever de novo.
    return row && !row.deleted_at ? row : null;
  };
  const byPhone = phone ? await findBy("customer_phone", phone) : null;
  const byEmail = email ? await findBy("customer_email", email) : null;
  if (byPhone && byEmail && byPhone.id !== byEmail.id) {
    return NextResponse.json({
      ok: false,
      error: "Confira o nome e o contato informados e tente de novo.",
    }, { status: 400 });
  }
  const existing = byPhone ?? byEmail;

  const provider = new GoogleWalletProvider();
  const config = provider.validateConfiguration();
  const walletReady = config.configured && config.enabled
    && Boolean(program.google_wallet_class_id);

  if (existing) {
    // Conferência mínima: contato cadastrado + nome igual ao cadastro.
    // Nome que não bate não confirma nem nega cadastro existente.
    if (!memberNameMatches(existing.customer_name, informedName)) {
      return NextResponse.json({
        ok: false,
        error: "Confira o nome e o contato informados e tente de novo. "
          + "Use o mesmo nome e telefone/e-mail do cadastro.",
      }, { status: 400 });
    }
    if (existing.status !== "active") {
      return NextResponse.json({
        ok: false,
        error: "Este cadastro não está ativo. Peça ajuda no caixa.",
      }, { status: 403 });
    }

    let saveUrl: string | null = null;
    let walletStatus = "nao_configurado";
    let qrToken: string | null = null;
    let qrFormat: string | null = null;

    if (existing.google_wallet_object_id && walletReady) {
      // Cartão já emitido: novo link de salvamento do mesmo cartão (mesmo
      // token e saldo), sincroniza o saldo e migra o QR para URL do cartão.
      await provider.updateMemberPass(
        existing.google_wallet_object_id, existing.points_balance);
      const ensured = await provider.ensureMemberPassBarcodeUrl(
        existing.google_wallet_object_id);
      if (ensured.ok) qrFormat = ensured.qrFormat ?? null;
      const save = await provider.buildSaveUrl(existing.google_wallet_object_id);
      if (save.ok && save.saveUrl) {
        saveUrl = save.saveUrl;
        walletStatus = "emitido";
      } else {
        walletStatus = "pendente";
      }
    } else if (!existing.google_wallet_object_id) {
      // Nunca emitiu cartão: rotaciona o QR (o antigo deixa de valer) e
      // emite agora, se a integração estiver pronta; sem integração, o
      // cliente recebe o QR novo para usar no caixa.
      qrToken = newOpaqueToken();
      await db.from("loyalty_members")
        .update({ wallet_qr_token_hash: tokenHash(qrToken) })
        .eq("id", existing.id);
      if (walletReady) {
        const issued = await provider.issueMemberPass({
          classId: program.google_wallet_class_id as string,
          objectSuffix: `member-${existing.id.replace(/-/g, "")}`,
          customerName: existing.customer_name,
          pointsBalance: existing.points_balance,
          qrToken,
        });
        await db.from("wallet_sync_logs").insert({
          merchant_id: merchant.id, member_id: existing.id, provider: "google",
          operation: "issue", status: issued.ok ? "success" : "pending",
          error_message: issued.ok ? null : issued.error.slice(0, 500),
        });
        if (issued.ok && issued.id) {
          saveUrl = issued.saveUrl ?? null;
          qrFormat = issued.qrFormat ?? null;
          walletStatus = "emitido";
          await db.from("loyalty_members")
            .update({ google_wallet_object_id: issued.id }).eq("id", existing.id);
        } else {
          walletStatus = "pendente";
        }
      }
    } else {
      // Cartão emitido, mas integração indisponível agora: não rotaciona o
      // QR (invalidaria o cartão salvo) e explica sem expor detalhe técnico.
      walletStatus = "pendente";
    }

    await audit(merchant.id, null, "member.wallet_recovered", "loyalty_member", existing.id);
    return NextResponse.json({
      ok: true,
      recovered: true,
      customerName: existing.customer_name,
      pointsBalance: existing.points_balance,
      qrToken,
      walletStatus,
      qrFormat,
      saveUrl,
    });
  }

  const publicToken = newOpaqueToken();
  const qrToken = newOpaqueToken();
  const { data: member, error } = await db.from("loyalty_members").insert({
    merchant_id: merchant.id,
    program_id: program.id,
    customer_name: informedName,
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
  let qrFormat: string | null = null;
  if (walletReady) {
    const issued = await provider.issueMemberPass({
      classId: program.google_wallet_class_id as string,
      objectSuffix: `member-${member.id.replace(/-/g, "")}`,
      customerName: informedName,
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
      qrFormat = issued.qrFormat ?? null;
      walletStatus = "emitido";
      await db.from("loyalty_members")
        .update({ google_wallet_object_id: issued.id }).eq("id", member.id);
    } else {
      walletStatus = "pendente";
    }
  }

  return NextResponse.json({
    ok: true,
    recovered: false,
    customerName: informedName,
    pointsBalance: 0,
    // Token puro aparece só nesta resposta (QR individual do cliente).
    qrToken,
    walletStatus,
    qrFormat,
    saveUrl,
  });
}
