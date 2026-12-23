import { NextResponse } from "next/server";
import { extractMemberToken, type TransactionType } from "@/lib/domain/comercio-fideliza";
import { extractClientIp } from "@/lib/domain/access-guard";
import { createClient } from "@/lib/supabase/server";
import {
  adminDb, merchantRole, rateLimited, sessionProfile, syncMemberWallet, tokenHash,
} from "@/lib/server/comercioFideliza";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Caixa: localizar cliente pelo QR/token e registrar pontos/resgate.
 * A transação roda na RPC atômica com a sessão do atendente (RLS/papel
 * validados no banco); idempotência pela referência externa.
 */
export async function POST(request: Request) {
  const profile = await sessionProfile();
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  const ip = extractClientIp(request.headers) ?? "sem-ip";
  if (rateLimited(`fideliza-caixa:${profile.id}:${ip}`, 60)) {
    return NextResponse.json(
      { ok: false, error: "Muitas operações seguidas. Aguarde um minuto." }, { status: 429 });
  }
  const db = adminDb();
  if (!db) {
    return NextResponse.json({ ok: false, error: "Servidor não configurado." }, { status: 503 });
  }
  const body = await request.json().catch(() => ({})) as {
    action?: string; token?: string; memberId?: string;
    type?: TransactionType; points?: number; note?: string;
    externalReference?: string;
  };

  if (body.action === "lookup") {
    const token = extractMemberToken(body.token ?? "");
    if (token.length < 20) {
      return NextResponse.json({ ok: false, error: "Código inválido." }, { status: 400 });
    }
    const { data: member } = await db.from("loyalty_members")
      .select("id,merchant_id,program_id,customer_name,points_balance,status")
      .eq("wallet_qr_token_hash", tokenHash(token)).maybeSingle();
    if (!member) {
      return NextResponse.json({ ok: false, error: "Cliente não encontrado." }, { status: 404 });
    }
    const role = await merchantRole(profile, member.merchant_id);
    if (!role) {
      // Não vaza existência de cliente de outro comércio.
      return NextResponse.json({ ok: false, error: "Cliente não encontrado." }, { status: 404 });
    }
    const [{ data: merchant }, { data: program }] = await Promise.all([
      db.from("merchants").select("display_name,is_test").eq("id", member.merchant_id).maybeSingle(),
      db.from("loyalty_programs")
        .select("name,earning_mode,points_per_transaction,reward_threshold,reward_title")
        .eq("id", member.program_id).maybeSingle(),
    ]);
    return NextResponse.json({
      ok: true,
      member: {
        id: member.id, customerName: member.customer_name,
        pointsBalance: member.points_balance, status: member.status,
        merchantName: merchant?.display_name ?? "", isTest: merchant?.is_test ?? false,
        programName: program?.name ?? "",
        earningMode: program?.earning_mode ?? "visit",
        pointsPerTransaction: program?.points_per_transaction ?? 1,
        rewardThreshold: program?.reward_threshold ?? 10,
        rewardTitle: program?.reward_title ?? null,
      },
    });
  }

  if (body.action === "apply") {
    if (!body.memberId || !body.type || !body.externalReference) {
      return NextResponse.json({ ok: false, error: "Operação incompleta." }, { status: 400 });
    }
    const supabase = await createClient();
    if (!supabase) {
      return NextResponse.json({ ok: false, error: "Servidor não configurado." }, { status: 503 });
    }
    const { data, error } = await supabase.rpc("loyalty_apply_transaction", {
      p_member_id: body.memberId,
      p_type: body.type,
      p_points: Math.trunc(body.points ?? 0),
      p_note: body.note?.slice(0, 300) ?? null,
      p_external_reference: body.externalReference.slice(0, 120),
      p_location_id: null,
    });
    if (error) {
      const message = /Saldo insuficiente|bloqueado|quantidade|Tipo/.test(error.message)
        ? error.message : "Não foi possível registrar a operação.";
      return NextResponse.json({ ok: false, error: message }, { status: 400 });
    }
    const tx = Array.isArray(data) ? data[0] : data;
    const walletSync = await syncMemberWallet(body.memberId);
    return NextResponse.json({
      ok: true,
      transaction: {
        id: tx?.id, type: tx?.type, pointsDelta: tx?.points_delta,
        balanceAfter: tx?.balance_after, createdAt: tx?.created_at,
      },
      walletSync,
    });
  }

  return NextResponse.json({ ok: false, error: "Ação inválida." }, { status: 400 });
}
