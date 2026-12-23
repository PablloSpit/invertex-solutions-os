import { NextResponse } from "next/server";
import { extractMemberToken } from "@/lib/domain/comercio-fideliza";
import { extractClientIp } from "@/lib/domain/access-guard";
import {
  adminDb, merchantRole, rateLimited, sessionProfile, tokenHash,
} from "@/lib/server/comercioFideliza";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Página do cartão (conteúdo do QR): leitura pública mínima para o cliente
 * (comércio, programa, saldo) e, somente com sessão autorizada no comércio,
 * os dados de operação do caixa. O token na URL nunca pontua/resgata:
 * operação continua exigindo login via /api/comercio-fideliza/operations.
 */
export async function GET(
  request: Request, { params }: { params: Promise<{ token: string }> },
) {
  const ip = extractClientIp(request.headers) ?? "sem-ip";
  if (rateLimited(`fideliza-cartao:${ip}`, 30)) {
    return NextResponse.json(
      { ok: false, error: "Muitas consultas seguidas. Aguarde um minuto." },
      { status: 429 });
  }
  const { token: rawToken } = await params;
  const token = extractMemberToken(decodeURIComponent(rawToken));
  if (token.length < 20) {
    return NextResponse.json(
      { ok: false, error: "Cartão não encontrado." }, { status: 404 });
  }
  const db = adminDb();
  if (!db) {
    return NextResponse.json(
      { ok: false, error: "Servidor não configurado." }, { status: 503 });
  }
  const { data: member } = await db.from("loyalty_members")
    .select("id,merchant_id,program_id,customer_name,points_balance,status")
    .eq("wallet_qr_token_hash", tokenHash(token)).maybeSingle();
  if (!member) {
    return NextResponse.json(
      { ok: false, error: "Cartão não encontrado." }, { status: 404 });
  }
  const brandedMerchant = await db.from("merchants")
    .select("display_name,slug,is_test,active,logo_url,brand_color,hero_image_url")
    .eq("id", member.merchant_id).maybeSingle();
  const plainMerchant = brandedMerchant.error
    ? await db.from("merchants").select("display_name,slug,is_test,active,logo_url")
        .eq("id", member.merchant_id).maybeSingle()
    : brandedMerchant;
  const merchant = plainMerchant.data as {
    display_name: string; slug: string; is_test: boolean; active: boolean;
    logo_url: string | null; brand_color?: string | null;
    hero_image_url?: string | null;
  } | null;
  const [{ data: program }] = await Promise.all([
    db.from("loyalty_programs")
      .select("name,earning_mode,points_per_transaction,reward_threshold,reward_title")
      .eq("id", member.program_id).maybeSingle(),
  ]);
  if (!merchant || !merchant.active || !program) {
    return NextResponse.json(
      { ok: false, error: "Cartão não encontrado." }, { status: 404 });
  }

  // Operação só para quem está logado e tem papel neste comércio.
  const profile = await sessionProfile();
  const role = profile ? await merchantRole(profile, member.merchant_id) : null;
  const canOperate = Boolean(role);

  return NextResponse.json({
    ok: true,
    canOperate,
    merchant: {
      displayName: merchant.display_name,
      slug: merchant.slug,
      isTest: merchant.is_test,
      logoUrl: merchant.logo_url ?? null,
      brandColor: merchant.brand_color ?? null,
      heroImageUrl: merchant.hero_image_url ?? null,
    },
    program: {
      name: program.name,
      rewardTitle: program.reward_title,
      rewardThreshold: program.reward_threshold,
    },
    card: {
      // Público: só primeiro nome e saldo. Nome completo só no caixa logado.
      firstName: member.customer_name.trim().split(/\s+/)[0] ?? "",
      pointsBalance: member.points_balance,
      status: member.status,
      ...(canOperate
        ? {
          memberId: member.id,
          customerName: member.customer_name,
          earningMode: program.earning_mode,
          pointsPerTransaction: program.points_per_transaction,
        }
        : {}),
    },
  });
}
