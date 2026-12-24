import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/accessGuard";
import {
  caktoIdempotencyKey, caktoStateTransition, decimalToCents,
  identifyCaktoClient, mapCaktoState, normalizeDocument,
} from "@/lib/domain/expansion";
import {
  emitInternalEvent, enqueueJob, sanitizeWebhookPayload,
  verifyCaktoWebhook,
} from "@/lib/server/expansion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Webhook Cakto (docs oficiais consultadas em 24/12/2026):
 * POST { secret, event, data }, headers X-Cakto-Timestamp e
 * X-Cakto-Signature v1=<HMAC-SHA256 de "{timestamp}.{corpo cru}">.
 * Responde rápido (<8s), persiste sem segredo, idempotência única por
 * evento+id oficial, anti-regressão de estado, identificação só por
 * CPF/CNPJ exato, fila não identificado, estorno sem apagar.
 * Sem CAKTO_WEBHOOK_SECRET: rejeita (aguardando configuração, DP-14).
 */
const MAX_BODY_BYTES = 256 * 1024;

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (rawBody.length > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: "Corpo grande demais." },
      { status: 413 });
  }
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." },
      { status: 400 });
  }
  const verification = verifyCaktoWebhook({
    rawBody,
    timestamp: request.headers.get("x-cakto-timestamp"),
    signature: request.headers.get("x-cakto-signature"),
    bodySecret: typeof payload.secret === "string" ? payload.secret : null,
    configuredSecret: process.env.CAKTO_WEBHOOK_SECRET ?? null,
  });
  if (!verification.ok) {
    return NextResponse.json({ ok: false, error: verification.reason },
      { status: 401 });
  }
  const supabase = adminClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Aguardando configuração: service role do servidor." },
      { status: 503 });
  }
  const event = typeof payload.event === "string" ? payload.event : "";
  const dataRaw = payload.data;
  const orders = Array.isArray(dataRaw) ? dataRaw : [dataRaw];
  const results = [];
  for (const raw of orders) {
    const data = (raw && typeof raw === "object")
      ? raw as Record<string, unknown> : {};
    const externalId = typeof data.id === "string" ? data.id
      : event === "checkout_abandonment"
        ? `${String(data.customerEmail ?? "")}:${String(
          (data.offer as Record<string, unknown> | null)?.id ?? "")}:${String(data.createdAt ?? "")}`
        : "";
    if (!event || !externalId) {
      results.push({ ignorado: "evento sem identificador oficial" });
      continue;
    }
    const idempotencyKey = caktoIdempotencyKey(event, externalId);
    const { data: inserted, error } = await supabase.from("webhook_events")
      .insert({
        provider: "cakto", event_type: event, external_id: externalId,
        idempotency_key: idempotencyKey,
        payload: sanitizeWebhookPayload(payload),
        state: "recebido",
      }).select("id").maybeSingle();
    if (error) {
      if (/duplicate|unique/i.test(error.message)) {
        results.push({ duplicado: true, externalId });
        continue;
      }
      return NextResponse.json(
        { ok: false, error: "Falha ao persistir o evento." }, { status: 500 });
    }
    const webhookEventId = String((inserted as { id: string }).id);
    await enqueueJob(supabase, {
      kind: "cakto.processar_evento",
      payload: { webhookEventId }, dedupeKey: `job:${idempotencyKey}`,
    });

    // Processamento imediato leve (fila guarda reprocessamento).
    const customer = (data.customer ?? {}) as Record<string, unknown>;
    const document = typeof customer.docNumber === "string"
      ? customer.docNumber : null;
    const { data: matches } = document
      ? await supabase.from("clients").select("id,document,document_normalized")
        .eq("document_normalized", normalizeDocument(document)).limit(5)
      : { data: [] };
    const identification = identifyCaktoClient({
      document,
      matches: ((matches ?? []) as Record<string, unknown>[]).map((m) => ({
        id: String(m.id),
        document: (m.document_normalized as string | null)
          ?? (m.document as string | null),
      })),
      autoCreateAuthorized: false, // DP-13 desativada
    });
    const state = mapCaktoState(event,
      typeof data.status === "string" ? data.status : null);
    const grossCents = decimalToCents(data.amount) ?? 0;
    const feeCents = decimalToCents(data.fees);
    let paymentId: string | null = null;
    if (state && event !== "checkout_abandonment") {
      const { data: existing } = await supabase.from("expansion_payments")
        .select("id,state").eq("origin", "cakto")
        .eq("external_id", externalId).maybeSingle();
      const current = (existing as { state?: string } | null)?.state ?? null;
      const transition = caktoStateTransition(
        current as Parameters<typeof caktoStateTransition>[0], state);
      if (!existing) {
        const { data: payment } = await supabase.from("expansion_payments")
          .insert({
            client_id: identification.clientId, origin: "cakto",
            external_id: externalId, gross_cents: grossCents,
            fee_cents: feeCents,
            net_cents: feeCents !== null ? grossCents - feeCents : null,
            installments: typeof data.installments === "number"
              ? data.installments : null,
            payment_method: typeof data.paymentMethod === "string"
              ? data.paymentMethod : null,
            state,
            paid_at: typeof data.paidAt === "string" ? data.paidAt : null,
            idempotency_key: idempotencyKey,
          }).select("id").maybeSingle();
        paymentId = (payment as { id?: string } | null)?.id ?? null;
      } else if (transition.apply) {
        paymentId = String((existing as { id: string }).id);
        await supabase.from("expansion_payments").update({
          state, updated_at: new Date().toISOString(),
        }).eq("id", paymentId);
        if (state === "reembolsado" || state === "chargeback") {
          await supabase.from("payment_reversals").insert({
            payment_id: paymentId,
            kind: state === "reembolsado" ? "reembolso" : "chargeback",
            amount_cents: grossCents,
            reason: `Evento Cakto ${event} (original preservado).`,
          });
        }
      } else {
        results.push({ externalId, ignorado: transition.reason });
      }
      if (paymentId) {
        await supabase.from("reconciliations").insert({
          payment_id: paymentId, provider: "cakto", external_id: externalId,
          received_cents: grossCents, fee_cents: feeCents,
          net_cents: feeCents !== null ? grossCents - feeCents : null,
          state: identification.clientId ? "conciliado" : "em_revisao",
          detail: identification.reason,
        });
      }
    }
    if (!identification.clientId && event !== "checkout_abandonment") {
      await supabase.from("cakto_unidentified").insert({
        webhook_event_id: webhookEventId, external_id: externalId,
        document_normalized: document ? normalizeDocument(document) : null,
        customer_name: typeof customer.name === "string" ? customer.name : null,
        customer_email: typeof customer.email === "string" ? customer.email : null,
        customer_phone: typeof customer.phone === "string" ? customer.phone : null,
        product_external_id: typeof (data.product as Record<string, unknown> | null)?.id === "string"
          ? String((data.product as Record<string, unknown>).id) : null,
        amount_cents: grossCents,
      });
    }
    await supabase.from("external_objects").upsert({
      provider: "cakto", object_type: "pedido", external_id: externalId,
      entity_type: paymentId ? "expansion_payment" : null,
      entity_id: paymentId, client_id: identification.clientId,
      snapshot: { evento: event, estado: state },
      last_synced_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }, { onConflict: "provider,object_type,external_id" });
    await supabase.from("webhook_events").update({
      state: "processado", processed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("id", webhookEventId);
    if (state === "confirmado" && identification.clientId) {
      await emitInternalEvent(supabase, {
        type: "pagamento.confirmado", origin: "cakto",
        entityType: "expansion_payment", entityId: paymentId,
        clientId: identification.clientId,
        payload: { externalId, valorCentavos: grossCents },
      });
    }
    results.push({
      externalId, estado: state, identificacao: identification.action,
    });
  }
  return NextResponse.json({ ok: true, resultados: results });
}
