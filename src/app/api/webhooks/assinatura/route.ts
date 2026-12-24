import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/accessGuard";
import { emitInternalEvent } from "@/lib/server/expansion";
import { signatureActivatesContract } from "@/lib/domain/expansion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Webhook do fornecedor de assinatura (adaptador). Fornecedor ainda não
 * definido (DP-11): sem ASSINATURA_WEBHOOK_SECRET, rejeita tudo —
 * aguardando configuração, nunca simula assinatura. Com secret, exige
 * HMAC-SHA256 do corpo cru em x-assinatura-signature (ajustar ao
 * fornecedor escolhido na configuração, com a documentação oficial).
 */
export async function POST(request: Request) {
  const secret = process.env.ASSINATURA_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "Aguardando configuração: fornecedor de assinatura não definido (DP-11)." },
      { status: 503 });
  }
  const rawBody = await request.text();
  if (rawBody.length > 256 * 1024) {
    return NextResponse.json({ ok: false, error: "Corpo grande demais." },
      { status: 413 });
  }
  const signature = request.headers.get("x-assinatura-signature") ?? "";
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(signature.replace(/^sha256=/, ""));
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json(
      { ok: false, error: "Assinatura do webhook inválida." }, { status: 401 });
  }
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." },
      { status: 400 });
  }
  const supabase = adminClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Aguardando configuração: service role." },
      { status: 503 });
  }
  const externalId = typeof payload.id === "string" ? payload.id : "";
  const event = typeof payload.event === "string" ? payload.event : "";
  const idempotencyKey = `assinatura:${event}:${externalId}`;
  const { error } = await supabase.from("webhook_events").insert({
    provider: "assinatura", event_type: event, external_id: externalId,
    idempotency_key: idempotencyKey, payload, state: "recebido",
  });
  if (error && /duplicate|unique/i.test(error.message)) {
    return NextResponse.json({ ok: true, duplicado: true });
  }
  if (error) {
    return NextResponse.json(
      { ok: false, error: "Falha ao persistir o evento." }, { status: 500 });
  }
  const { data: document } = await supabase.from("signature_documents")
    .select("id,contract_id,client_id").eq("external_id", externalId)
    .maybeSingle();
  if (document) {
    const doc = document as Record<string, unknown>;
    await supabase.from("signature_events").insert({
      document_id: doc.id, event, detail: { origem: "webhook" },
    });
    if (event === "assinado" || event === "document.signed") {
      const { data: signers } = await supabase.from("signature_signers")
        .select("state").eq("document_id", doc.id);
      const states = ((signers ?? []) as { state: string }[])
        .map((s) => s.state);
      if (signatureActivatesContract(states)) {
        await supabase.from("signature_documents").update({
          state: "assinado", signed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }).eq("id", doc.id);
        await emitInternalEvent(supabase, {
          type: "contrato.assinado", origin: "assinatura",
          entityType: "signature_document", entityId: String(doc.id),
          clientId: (doc.client_id as string | null) ?? null,
        });
      } else {
        await supabase.from("signature_documents").update({
          state: "parcialmente_assinado",
          updated_at: new Date().toISOString(),
        }).eq("id", doc.id);
      }
    }
  }
  await supabase.from("webhook_events").update({
    state: "processado", processed_at: new Date().toISOString(),
  }).eq("idempotency_key", idempotencyKey);
  return NextResponse.json({ ok: true });
}
