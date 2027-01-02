import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import { adminDb, signatureTokenHash } from "@/lib/server/contractSignature";
import { extractClientIp } from "@/lib/domain/access-guard";
import {
  SIGNATURE_CONTRACT_ACCEPTANCE_TEXT, SIGNATURE_LINK_TTL_MINUTES,
  SIGNATURE_PRIVACY_TEXT, SIGNATURE_PRIVACY_VERSION,
  buildSignedContractPdf, jpegDimensions, signatureLinkState,
  signedContractFileName, validateSignatureAcceptance,
} from "@/lib/domain/contract-signature";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Link único de assinatura: vale 15 minutos, expira sem assinar e morre
 * após assinar (reabrir não mostra o contrato de novo). O PDF assinado
 * sai na resposta do POST, para o cliente baixar na mesma tela.
 */
async function loadSignature(token: string) {
  const db = adminDb();
  if (!db) return { error: "Servidor não configurado.", status: 503 as const, code: "unconfigured" };
  const { data, error } = await db.from("contract_signatures")
    .select("id,contract_id,signer_name,signed_at,expires_at,revoked_at,document_markdown")
    .eq("token_hash", signatureTokenHash(token)).maybeSingle();
  if (error) return { error: friendlyError(error.message), status: 500 as const, code: "error" };
  if (!data) {
    return { error: "Link de assinatura inválido.", status: 404 as const, code: "invalid" };
  }
  const state = signatureLinkState(data);
  if (state === "signed") {
    return {
      error: "Este link já foi usado e o contrato já foi assinado. "
        + "Ele não abre mais; peça uma cópia a quem te enviou, se precisar.",
      status: 410 as const, code: "signed",
    };
  }
  if (state === "revoked") {
    return {
      error: "Este link foi substituído por um novo. Use o link mais recente "
        + "que você recebeu.",
      status: 410 as const, code: "revoked",
    };
  }
  if (state === "expired") {
    return {
      error: `Este link expirou (validade de ${SIGNATURE_LINK_TTL_MINUTES} minutos). `
        + "Peça um novo link para assinar.",
      status: 410 as const, code: "expired",
    };
  }
  const { data: contract } = await db.from("contracts")
    .select("id,total_amount,currency,status,markdown,client_id,services,items,domain_years,payment_method,payment_link,installments,deadline,city,created_at").eq("id", data.contract_id)
    .maybeSingle();
  // Vale a cópia guardada neste link; link antigo usa o texto do contrato.
  const markdown = String(data.document_markdown || contract?.markdown || "").trim();
  if (!contract || !markdown) {
    return {
      error: "As cláusulas deste contrato ainda não estão disponíveis. "
        + "Avise quem te enviou o link.",
      status: 409 as const, code: "no_clauses",
    };
  }
  let companyName = "";
  if (contract.client_id) {
    const { data: client } = await db.from("clients").select("company_name")
      .eq("id", contract.client_id).maybeSingle();
    companyName = client?.company_name ?? "";
  }
  return { db, signature: data, contract, companyName, markdown };
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const loaded = await loadSignature(token);
  if ("error" in loaded) {
    return NextResponse.json(
      { ok: false, error: loaded.error, code: loaded.code },
      { status: loaded.status });
  }
  return NextResponse.json({
    ok: true,
    companyName: loaded.companyName,
    totalAmount: loaded.contract.total_amount ?? null,
    markdown: loaded.markdown,
    expiresAt: loaded.signature.expires_at,
    serverNow: new Date().toISOString(),
    ttlMinutes: SIGNATURE_LINK_TTL_MINUTES,
    contractAcceptanceText: SIGNATURE_CONTRACT_ACCEPTANCE_TEXT,
    privacyText: SIGNATURE_PRIVACY_TEXT,
    privacyVersion: SIGNATURE_PRIVACY_VERSION,
  });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const loaded = await loadSignature(token);
  if ("error" in loaded) {
    return NextResponse.json(
      { ok: false, error: loaded.error, code: loaded.code },
      { status: loaded.status });
  }
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const valid = validateSignatureAcceptance(body);
  if (!valid.ok) {
    return NextResponse.json({ ok: false, error: valid.error }, { status: 400 });
  }
  const jpegBase64 = valid.signatureJpeg.slice("data:image/jpeg;base64,".length);
  const jpegBytes = Buffer.from(jpegBase64, "base64");
  if (!jpegDimensions(jpegBytes)) {
    return NextResponse.json(
      { ok: false, error: "Desenhe sua assinatura no quadro." }, { status: 400 });
  }

  const signedAt = new Date().toISOString();
  const signerIp = extractClientIp(request.headers);
  // Atualização atômica: só assina se o link continuar ativo neste instante
  // (não assinado, não revogado e dentro dos 15 minutos).
  const { data: updated, error } = await loaded.db
    .from("contract_signatures").update({
      signer_name: valid.signerName,
      signer_document: valid.signerDocument,
      signer_email: valid.signerEmail, signer_phone: valid.signerPhone,
      signer_address: valid.signerAddress, signer_city: valid.signerCity,
      signer_state: valid.signerState, signer_postal_code: valid.signerPostalCode,
      document_markdown: loaded.markdown,
      signature_png: valid.signaturePng,
      signed_at: signedAt,
      accepted_contract_at: signedAt,
      accepted_privacy_at: signedAt,
      privacy_version: SIGNATURE_PRIVACY_VERSION,
      signer_ip: signerIp,
      signer_user_agent: request.headers.get("user-agent")?.slice(0, 500) ?? null,
    })
    .eq("id", loaded.signature.id)
    .is("signed_at", null)
    .is("revoked_at", null)
    .gt("expires_at", signedAt)
    .select("id");
  if (error) return NextResponse.json({ ok: false, error: friendlyError(error.message) }, { status: 500 });
  if (!updated?.length) {
    return NextResponse.json({
      ok: false, code: "expired",
      error: "Este link não está mais ativo. Peça um novo link para assinar.",
    }, { status: 410 });
  }

  const identification = [
    "", "## Identificação do assinante",
    `- Nome: ${valid.signerName}`, `- CPF/CNPJ: ${valid.signerDocument}`,
    `- E-mail: ${valid.signerEmail}`, `- Telefone/WhatsApp: ${valid.signerPhone}`,
    `- Endereço: ${valid.signerAddress}`, `- Cidade/UF: ${valid.signerCity}/${valid.signerState}`,
    valid.signerPostalCode ? `- CEP: ${valid.signerPostalCode}` : "",
    "- Pagamento vinculado ao mesmo CPF/CNPJ informado neste formulário.",
  ].filter(Boolean).join("\n");
  const completeMarkdown = `${loaded.markdown}\n${identification}`;
  // Assinado: contrato completo salvo, fechado e liberado no portal.
  await loaded.db.from("contracts")
    .update({
      markdown: completeMarkdown, portal_visible: true,
      status: "fechado", city: valid.signerCity,
    })
    .eq("id", loaded.contract.id);
  const { data: existingDoc } = await loaded.db.from("documents")
    .select("id").eq("contract_id", loaded.contract.id)
    .eq("category", "contrato").is("deleted_at", null).maybeSingle();
  if (existingDoc) {
    await loaded.db.from("documents")
      .update({ description: completeMarkdown, updated_at: signedAt })
      .eq("id", existingDoc.id);
  } else {
    await loaded.db.from("documents").insert({
      client_id: loaded.contract.client_id,
      contract_id: loaded.contract.id,
      title: `Contrato assinado — ${loaded.companyName}`.slice(0, 180),
      category: "contrato", sensitivity: "restrito",
      portal_visible: false, description: completeMarkdown,
    });
  }
  if (loaded.contract.client_id) {
    await loaded.db.from("clients").update({
      email: valid.signerEmail, phone: valid.signerPhone,
      city: valid.signerCity, state: valid.signerState,
    }).eq("id", loaded.contract.client_id);
  }
  const pdf = buildSignedContractPdf({
    markdown: completeMarkdown,
    companyName: loaded.companyName,
    signerName: valid.signerName,
    signerDocument: valid.signerDocument,
    signerEmail: valid.signerEmail,
    signerAddress: `${valid.signerAddress}, ${valid.signerCity}/${valid.signerState}`,
    signedAt,
    signerIp,
    signatureJpeg: jpegBytes,
  });
  return NextResponse.json({
    ok: true,
    signedAt,
    signerName: valid.signerName,
    downloadFileName: signedContractFileName(loaded.companyName),
    downloadPdfBase64: Buffer.from(pdf).toString("base64"),
  });
}
