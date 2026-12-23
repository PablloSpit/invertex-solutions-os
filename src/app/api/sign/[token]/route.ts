import { NextResponse } from "next/server";
import { adminDb, signatureTokenHash } from "@/lib/server/contractSignature";
import { extractClientIp } from "@/lib/domain/access-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function loadSignature(token: string) {
  const db = adminDb();
  if (!db) return { error: "Servidor não configurado.", status: 503 as const };
  const { data, error } = await db.from("contract_signatures")
    .select("id,contract_id,signer_name,signed_at,expires_at")
    .eq("token_hash", signatureTokenHash(token)).maybeSingle();
  if (error) return { error: error.message, status: 500 as const };
  if (!data) return { error: "Link de assinatura inválido.", status: 404 as const };
  if (new Date(data.expires_at).getTime() < Date.now() && !data.signed_at) {
    return { error: "Link de assinatura expirado. Peça um novo.", status: 410 as const };
  }
  const { data: contract } = await db.from("contracts")
    .select("id,total_amount,status,markdown,client_id").eq("id", data.contract_id)
    .maybeSingle();
  let companyName = "";
  if (contract?.client_id) {
    const { data: client } = await db.from("clients").select("company_name")
      .eq("id", contract.client_id).maybeSingle();
    companyName = client?.company_name ?? "";
  }
  return { db, signature: data, contract, companyName };
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const loaded = await loadSignature(token);
  if ("error" in loaded) {
    return NextResponse.json({ ok: false, error: loaded.error }, { status: loaded.status });
  }
  return NextResponse.json({
    ok: true,
    signed: Boolean(loaded.signature.signed_at),
    signerName: loaded.signature.signer_name,
    signedAt: loaded.signature.signed_at,
    companyName: loaded.companyName,
    totalAmount: loaded.contract?.total_amount ?? null,
    markdown: loaded.contract?.markdown ?? null,
  });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const loaded = await loadSignature(token);
  if ("error" in loaded) {
    return NextResponse.json({ ok: false, error: loaded.error }, { status: loaded.status });
  }
  if (loaded.signature.signed_at) {
    return NextResponse.json({ ok: false, error: "Este contrato já foi assinado por este link." }, { status: 409 });
  }
  const body = await request.json().catch(() => ({})) as {
    signerName?: string; signaturePng?: string; accepted?: boolean;
  };
  const signerName = body.signerName?.trim() ?? "";
  if (signerName.length < 2 || body.accepted !== true ||
      !body.signaturePng?.startsWith("data:image/png;base64,") ||
      body.signaturePng.length > 400_000) {
    return NextResponse.json(
      { ok: false, error: "Informe seu nome, desenhe a assinatura e confirme o aceite." },
      { status: 400 });
  }
  const signedAt = new Date().toISOString();
  const { error } = await loaded.db.from("contract_signatures").update({
    signer_name: signerName,
    signature_png: body.signaturePng,
    signed_at: signedAt,
    signer_ip: extractClientIp(request.headers),
    signer_user_agent: request.headers.get("user-agent")?.slice(0, 500) ?? null,
  }).eq("id", loaded.signature.id).is("signed_at", null);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, signedAt });
}
