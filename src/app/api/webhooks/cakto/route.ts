import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/accessGuard";
import {
  caktoEventResumable, caktoIdempotencyKey, caktoStateTransition,
  normalizeDocument, postgrestQuoted,
} from "@/lib/domain/expansion";
import {
  caktoAlertForState, caktoSellerLabel, caktoServiceForProduct,
  isMakersService, parseCaktoSellers,
  classifyCaktoEvent, convertCentsToBrl, formatCaktoAmount,
  matchCaktoCandidate, normalizeEmail, parseCaktoOrder,
  resolveCaktoSeller, type CaktoSellerKey,
} from "@/lib/domain/cakto";
import { caktoPaymentAlertPayload } from "@/lib/domain/notifications";
import {
  emitInternalEvent, sanitizeWebhookPayload,
} from "@/lib/server/expansion";
import { verifyCaktoWebhookMulti } from "@/lib/server/caktoWebhook";
import { getExchangeQuote } from "@/lib/server/exchangeRates";
import { notifyAdminMasters } from "@/lib/server/pushNotifications";
import {
  officialProductForCakto, officialProductLabel,
} from "@/lib/domain/pricing";
import { syncBillingReminderFromCakto } from "@/lib/server/billingReminders";
import { provisionPortalAccess } from "@/lib/server/portalAccess";
import { buildReferenceSearches } from "@/lib/domain/client-references";
import { makersByServiceId, makersPackage } from "@/lib/domain/makers";
import { syncMakersClientFromCakto } from "@/lib/server/socialHub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Webhook Cakto (docs oficiais consultadas em 24/12/2026):
 * POST { secret, event, data }, headers X-Cakto-Timestamp e
 * X-Cakto-Signature v1=<HMAC-SHA256 de "{timestamp}.{corpo cru}">.
 * Responde rápido (<8s), persiste sem segredo, idempotência única por
 * evento+id oficial, anti-regressão de estado, identificação só por
 * CPF/CNPJ exato, fila não identificado, estorno sem apagar.
 * Moeda original (BRL/USD) + equivalente em BRL pela cotação real do
 * evento (migration 045); recusado/chargeback/reembolso alertam os
 * sócios (notificação interna + push, uma vez por evento).
 * Sem CAKTO_WEBHOOK_SECRET: rejeita (aguardando configuração, DP-14).
 */
const MAX_BODY_BYTES = 256 * 1024;

/** Tempo em que um evento ainda pode estar rodando em outra chamada. */
const RETRY_AFTER_MS = 60_000;

/**
 * Evento repetido: já processado é duplicado; parado no meio (queda do
 * servidor) volta a ser processado com o mesmo registro. Ainda em curso
 * devolve "ocupado" para a Cakto tentar de novo, sem perder a venda.
 */
async function reclaimWebhookEvent(
  supabase: NonNullable<ReturnType<typeof adminClient>>, idempotencyKey: string,
): Promise<{ status: "processado" } | { status: "ocupado" }
  | { status: "retomar"; id: string }> {
  const { data } = await supabase.from("webhook_events")
    .select("id,state,attempts,updated_at")
    .eq("idempotency_key", idempotencyKey).maybeSingle();
  const row = data as {
    id: string; state: string; attempts: number | null; updated_at: string;
  } | null;
  if (!row) return { status: "ocupado" };
  if (!caktoEventResumable(row.state)) return { status: "processado" };
  if (Date.now() - Date.parse(row.updated_at) < RETRY_AFTER_MS) {
    return { status: "ocupado" };
  }
  // Só uma chamada assume: a condição no updated_at evita corrida.
  const { data: claimed } = await supabase.from("webhook_events").update({
    state: "processando", attempts: (row.attempts ?? 0) + 1,
    updated_at: new Date().toISOString(),
  }).eq("id", row.id).eq("updated_at", row.updated_at).select("id");
  return claimed?.length
    ? { status: "retomar", id: row.id } : { status: "ocupado" };
}

/**
 * IDs de produto por conta: variáveis sem sufixo são da conta do
 * Pabllo (já existiam); sufixo _MATHEUS é da conta do Matheus.
 */
function productIdsForSeller(seller: CaktoSellerKey) {
  const suffix = seller === "matheus" ? "_MATHEUS" : "";
  return {
    site_brl: process.env[`CAKTO_PRODUCT_SITE_BRL${suffix}_ID`],
    site_usd: process.env[`CAKTO_PRODUCT_SITE_USD${suffix}_ID`],
    otimizacao_google: process.env[`CAKTO_PRODUCT_OTIMIZACAO${suffix}_ID`],
    fideliza: process.env[`CAKTO_PRODUCT_FIDELIZA${suffix}_ID`],
    placa_nfc: process.env[`CAKTO_PRODUCT_PLACA_NFC${suffix}_ID`],
    // Makers: CAKTO_PRODUCT_MAKERS_CAPTACAO_ID / _CONTEUDO_ID /
    // _COMPLETO_ID; Matheus aceita _MATHEUS antes ou depois do _ID.
    // Sem variável, vale o ID real já gravado (conta do Pabllo);
    // variável na Vercel, quando existir, vence.
    makers_captacao: process.env[`CAKTO_PRODUCT_MAKERS_CAPTACAO${suffix}_ID`]
      ?? process.env[`CAKTO_PRODUCT_MAKERS_CAPTACAO_ID${suffix}`]
      ?? (seller === "pabllo"
        ? makersPackage("makers-captacao").caktoProductId : undefined),
    makers_conteudo: process.env[`CAKTO_PRODUCT_MAKERS_CONTEUDO${suffix}_ID`]
      ?? process.env[`CAKTO_PRODUCT_MAKERS_CONTEUDO_ID${suffix}`]
      ?? (seller === "pabllo"
        ? makersPackage("makers-conteudo").caktoProductId : undefined),
    makers_completo: process.env[`CAKTO_PRODUCT_MAKERS_COMPLETO${suffix}_ID`]
      ?? process.env[`CAKTO_PRODUCT_MAKERS_COMPLETO_ID${suffix}`]
      ?? (seller === "pabllo"
        ? makersPackage("makers-completo").caktoProductId : undefined),
  };
}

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
  // Cada sócio tem a própria Cakto e o próprio secret: quem validou
  // identifica o dono da venda. CAKTO_WEBHOOK_SECRET é o do Pabllo
  // (já existia); CAKTO_WEBHOOK_SECRET_MATHEUS é o do Matheus.
  const verification = verifyCaktoWebhookMulti({
    rawBody,
    timestamp: request.headers.get("x-cakto-timestamp"),
    signature: request.headers.get("x-cakto-signature"),
    bodySecret: typeof payload.secret === "string" ? payload.secret : null,
    secrets: [
      { seller: "pabllo" as const, secret: process.env.CAKTO_WEBHOOK_SECRET },
      { seller: "matheus" as const, secret: process.env.CAKTO_WEBHOOK_SECRET_MATHEUS },
    ],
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
    const order = parseCaktoOrder(event, raw);
    const externalId = order.externalId;
    if (!event || !externalId) {
      results.push({ ignorado: "evento sem identificador oficial" });
      continue;
    }
    const sellerResolution = resolveCaktoSeller({
      secretSeller: verification.seller,
      productExternalId: order.productExternalId,
      productIdsBySeller: {
        pabllo: Object.values(productIdsForSeller("pabllo")),
        matheus: Object.values(productIdsForSeller("matheus")),
      },
    });
    const seller = sellerResolution.seller;
    // IDs externos podem repetir entre contas: o do Matheus ganha
    // prefixo nas chaves únicas; o do Pabllo mantém o formato antigo
    // para não duplicar evento já processado.
    const scopedExternalId = seller === "matheus"
      ? `matheus:${externalId}` : externalId;
    const idempotencyKey = seller === "matheus"
      ? `cakto:matheus:${event}:${externalId}`
      : caktoIdempotencyKey(event, externalId);
    let { data: inserted, error } = await supabase.from("webhook_events")
      .insert({
        provider: "cakto", event_type: event, external_id: externalId,
        idempotency_key: idempotencyKey,
        payload: sanitizeWebhookPayload(payload),
        state: "recebido", seller,
      }).select("id").maybeSingle();
    let resumed = false;
    const duplicate = (message: string) => /duplicate|unique/i.test(message);
    if (error && !duplicate(error.message) && /seller|column/.test(error.message)) {
      // Migration 049 ainda não aplicada: grava sem o dono.
      const retry = await supabase.from("webhook_events").insert({
        provider: "cakto", event_type: event, external_id: externalId,
        idempotency_key: idempotencyKey,
        payload: sanitizeWebhookPayload(payload), state: "recebido",
      }).select("id").maybeSingle();
      if (!retry.error && retry.data) {
        inserted = retry.data;
        error = null;
      } else {
        error = retry.error ?? error;
      }
    }
    if (error && duplicate(error.message)) {
      const claim = await reclaimWebhookEvent(supabase, idempotencyKey);
      if (claim.status === "processado") {
        results.push({ duplicado: true, externalId });
        continue;
      }
      if (claim.status === "ocupado") {
        return NextResponse.json(
          { ok: false, error: "Evento ainda em processamento. Tente de novo." },
          { status: 503, headers: { "retry-after": "60" } });
      }
      inserted = { id: claim.id };
      resumed = true;
    } else if (error) {
      return NextResponse.json(
        { ok: false, error: "Falha ao persistir o evento." }, { status: 500 });
    }
    const webhookEventId = String((inserted as { id: string }).id);
    // Perfil do sócio dono da conta (e-mail configurado na Vercel);
    // sem configuração, seller textual já identifica o dono.
    let sellerProfileId: string | null = null;
    const sellerEmail = seller === "matheus"
      ? process.env.CAKTO_SELLER_MATHEUS_EMAIL
      : seller === "pabllo" ? process.env.CAKTO_SELLER_PABLLO_EMAIL : null;
    if (sellerEmail) {
      const { data: sellerProfile } = await supabase.from("profiles")
        .select("id").ilike("email", sellerEmail.trim()).maybeSingle();
      sellerProfileId = (sellerProfile as { id?: string } | null)?.id ?? null;
    }
    let sellerProfileEmail = sellerEmail?.trim() ?? null;
    if (seller && !sellerProfileId) {
      // Reforço: settings.cakto_sellers guarda profile/e-mail de cada
      // sócio; sem isso o cliente Makers não teria Hub para ligar.
      const { data: sellersRow } = await supabase.from("settings")
        .select("value").eq("key", "cakto_sellers").maybeSingle();
      const identity = parseCaktoSellers(
        (sellersRow as { value?: unknown } | null)?.value)[seller];
      sellerProfileId = identity.profileId;
      sellerProfileEmail = identity.email ?? sellerProfileEmail;
      if (!sellerProfileId && identity.email) {
        const { data: sellerProfile } = await supabase.from("profiles")
          .select("id").ilike("email", identity.email).maybeSingle();
        sellerProfileId = (sellerProfile as { id?: string } | null)?.id ?? null;
      }
    }

    // Processamento imediato; se cair no meio, o reenvio da Cakto retoma.
    // Vínculo sem duplicar: CPF/CNPJ exato, depois e-mail exato, depois
    // nome completo exato — sempre único; ambíguo cai na fila manual.
    const customer = order.customer;
    const document = customer.document;
    const buyer = {
      document, email: customer.email, name: customer.name,
    };
    const clientQuery = () => supabase.from("clients")
      .select("id,lead_id,company_name,legal_name,contact_name,document,document_normalized,email,phone")
      .limit(20);
    let { data: clientRows } = document
      ? await clientQuery().eq("document_normalized", normalizeDocument(document))
      : { data: [] };
    if (!clientRows?.length && customer.email) {
      ({ data: clientRows } = await clientQuery()
        .ilike("email", normalizeEmail(customer.email)));
    }
    if (!clientRows?.length && customer.name) {
      // Entre aspas: vírgula ou parêntese no nome não vira outro filtro.
      const name = postgrestQuoted(customer.name);
      ({ data: clientRows } = await clientQuery().or(
        `contact_name.ilike.${name},legal_name.ilike.${name},company_name.ilike.${name}`));
    }
    const clientMatch = matchCaktoCandidate(buyer,
      ((clientRows ?? []) as Record<string, unknown>[]).map((m) => ({
        id: String(m.id),
        document: (m.document_normalized as string | null)
          ?? (m.document as string | null),
        email: m.email as string | null,
        names: [m.contact_name, m.legal_name, m.company_name] as
          (string | null)[],
      })), normalizeDocument);
    const matchedClient = clientMatch.id
      ? ((clientRows ?? []) as Record<string, unknown>[])
        .find((m) => String(m.id) === clientMatch.id) : null;
    let leadId = (matchedClient?.lead_id as string | null) ?? null;
    let leadMatchReason = "";
    if (!leadId && (customer.email || customer.name)) {
      const leadQuery = supabase.from("leads")
        .select("id,company_name,email,status").limit(20);
      const { data: leadRows } = customer.email
        ? await leadQuery.ilike("email", normalizeEmail(customer.email))
        : await leadQuery.ilike("company_name", customer.name as string);
      const leadMatch = matchCaktoCandidate(buyer,
        ((leadRows ?? []) as Record<string, unknown>[]).map((m) => ({
          id: String(m.id), email: m.email as string | null,
          names: [m.company_name as string | null],
        })), normalizeDocument);
      leadId = leadMatch.id;
      leadMatchReason = leadMatch.reason;
    }
    // Contrato existente do cliente/lead (mais recente, não cancelado).
    let contractId: string | null = null;
    let contractClientId: string | null = null;
    if (clientMatch.id || leadId) {
      const contractQuery = supabase.from("contracts").select("id,client_id")
        .neq("status", "cancelado")
        .order("created_at", { ascending: false }).limit(1);
      const { data: contractRows } = clientMatch.id
        ? await contractQuery.eq("client_id", clientMatch.id)
        : await contractQuery.eq("lead_id", leadId as string);
      const contractRow = (contractRows ?? [])[0] as
        { id?: string; client_id?: string | null } | undefined;
      contractId = contractRow?.id ?? null;
      contractClientId = contractRow?.client_id ?? null;
    }
    const identification = {
      clientId: clientMatch.id,
      action: clientMatch.id ? "vincular" : "fila_nao_identificado",
      reason: clientMatch.id
        ? `${clientMatch.reason}${leadId ? " Lead ligado." : ""}`
          + `${contractId ? " Contrato ligado." : ""}`
        : leadId ? `Lead ligado (${leadMatchReason}) Cliente em conciliação.`
          : clientMatch.reason,
    };
    const officialProduct = officialProductForCakto({
      productExternalId: order.productExternalId,
      productName: order.productName,
      currency: order.currency,
      grossCents: order.grossCents,
      configured: productIdsForSeller(seller ?? "pabllo"),
    });
    const classification = classifyCaktoEvent(event, order.status);
    const state = classification.state;
    const grossCents = order.grossCents;
    const feeCents = order.feeCents;
    const netCents = feeCents !== null ? grossCents - feeCents : null;
    // Cotação real do evento (BRL = 1); sem cotação, equivalente fica null.
    const quote = order.currency === "BRL"
      ? { rateBrl: 1, source: "registros", quotedAt: new Date().toISOString() }
      : await getExchangeQuote(order.currency).catch(() => null);
    const rateBrl = quote?.rateBrl ?? null;
    const money = {
      currency: order.currency,
      gross_brl_cents: convertCentsToBrl(grossCents, rateBrl),
      fee_brl_cents: convertCentsToBrl(feeCents, rateBrl),
      net_brl_cents: convertCentsToBrl(netCents, rateBrl),
      exchange_rate_brl: rateBrl,
      exchange_source: quote?.source ?? null,
      exchange_quoted_at: quote?.quotedAt ?? null,
      product_external_id: order.productExternalId,
      offer_external_id: order.offerExternalId,
      // Produto oficial (site BRL/USD, Otimização, Fideliza, placa NFC)
      // por ID configurado/conhecido ou nome; Financeiro/Dashboard e
      // planilhas leem daqui. Sem match, null — nada presumido.
      official_product: officialProduct?.id ?? null,
      product_name: order.productName,
      // Dono da venda: conta Cakto de origem (migration 049).
      seller, seller_profile_id: sellerProfileId,
      sale_country_code: order.countryCode,
      sale_city: order.city, sale_state: order.state,
    };
    let paymentId: string | null = null;
    let stateApplied = false;
    if (state && classification.category !== "abandono") {
      // Mesmo external_id pode existir nas duas contas: busca pelo dono.
      let existingQuery = supabase.from("expansion_payments")
        .select("id,state").eq("origin", "cakto")
        .eq("external_id", externalId);
      if (seller) existingQuery = existingQuery.eq("seller", seller);
      const existingResult = await existingQuery.maybeSingle();
      let existing = existingResult.data;
      const existingError = existingResult.error;
      if (existingError && /seller|column/.test(existingError.message)) {
        ({ data: existing } = await supabase.from("expansion_payments")
          .select("id,state").eq("origin", "cakto")
          .eq("external_id", externalId).maybeSingle());
      }
      const current = (existing as { state?: string } | null)?.state ?? null;
      const transition = caktoStateTransition(
        current as Parameters<typeof caktoStateTransition>[0], state);
      if (!existing) {
        const base = {
          client_id: identification.clientId, lead_id: leadId,
          contract_id: contractId, origin: "cakto",
          external_id: externalId, gross_cents: grossCents,
          fee_cents: feeCents, net_cents: netCents,
          installments: order.installments,
          payment_method: order.paymentMethod,
          state, paid_at: order.paidAt,
          idempotency_key: idempotencyKey,
        };
        const insertedPayment = await supabase
          .from("expansion_payments").insert({ ...base, ...money })
          .select("id").maybeSingle();
        let payment = insertedPayment.data;
        if (insertedPayment.error
          && /currency|_brl_cents|exchange_|lead_id|official_product|product_name|seller|sale_|column/.test(
            insertedPayment.error.message)) {
          // Migrations 045/046 ainda não aplicadas: não perde o pagamento.
          const { lead_id: _lead, ...legacyBase } = base;
          void _lead;
          payment = (await supabase.from("expansion_payments")
            .insert(legacyBase).select("id").maybeSingle()).data;
        }
        paymentId = (payment as { id?: string } | null)?.id ?? null;
        stateApplied = Boolean(paymentId);
      } else if (transition.apply || (resumed && current === state)) {
        paymentId = String((existing as { id: string }).id);
        stateApplied = true;
        const { error: updateError } = await supabase
          .from("expansion_payments").update({
            state, ...money, gross_cents: grossCents,
            fee_cents: feeCents, net_cents: netCents,
            paid_at: order.paidAt,
            updated_at: new Date().toISOString(),
          }).eq("id", paymentId);
        if (updateError) {
          await supabase.from("expansion_payments").update({
            state, updated_at: new Date().toISOString(),
          }).eq("id", paymentId);
        }
        const { data: reversed } = resumed
          ? await supabase.from("payment_reversals").select("id")
            .eq("payment_id", paymentId).limit(1)
          : { data: [] };
        if ((state === "reembolsado" || state === "chargeback")
          && !reversed?.length) {
          const reversal = {
            payment_id: paymentId,
            kind: state === "reembolsado" ? "reembolso" : "chargeback",
            amount_cents: grossCents,
            reason: `Evento Cakto ${event} (original preservado).`,
          };
          const { error: reversalError } = await supabase
            .from("payment_reversals").insert({
              ...reversal, currency: order.currency,
              amount_brl_cents: money.gross_brl_cents,
            });
          if (reversalError) {
            await supabase.from("payment_reversals").insert(reversal);
          }
        }
      } else {
        results.push({ externalId, ignorado: transition.reason });
      }
      const { data: reconciled } = resumed && paymentId
        ? await supabase.from("reconciliations").select("id")
          .eq("payment_id", paymentId).limit(1)
        : { data: [] };
      if (paymentId && stateApplied && !reconciled?.length) {
        const reconciliation = {
          payment_id: paymentId, provider: "cakto", external_id: externalId,
          received_cents: grossCents, fee_cents: feeCents,
          net_cents: netCents,
          state: identification.clientId ? "conciliado" : "em_revisao",
          detail: identification.reason,
        };
        const { error: reconciliationError } = await supabase
          .from("reconciliations")
          .insert({ ...reconciliation, currency: order.currency });
        if (reconciliationError) {
          await supabase.from("reconciliations").insert(reconciliation);
        }
      }
    }
    const { data: queued } = resumed
      ? await supabase.from("cakto_unidentified").select("id")
        .eq("webhook_event_id", webhookEventId).limit(1)
      : { data: [] };
    if (!identification.clientId && !leadId && !queued?.length
      && classification.category !== "abandono") {
      const unidentified = {
        webhook_event_id: webhookEventId, external_id: externalId,
        document_normalized: document ? normalizeDocument(document) : null,
        customer_name: customer.name, customer_email: customer.email,
        customer_phone: customer.phone,
        product_external_id: order.productExternalId,
        amount_cents: grossCents,
      };
      const { error: unidentifiedError } = await supabase
        .from("cakto_unidentified")
        .insert({
          ...unidentified, currency: order.currency,
          seller, seller_profile_id: sellerProfileId,
        });
      if (unidentifiedError) {
        await supabase.from("cakto_unidentified").insert(unidentified);
      }
    }
    await supabase.from("external_objects").upsert({
      provider: "cakto", object_type: "pedido", external_id: scopedExternalId,
      entity_type: paymentId ? "expansion_payment" : null,
      entity_id: paymentId, client_id: identification.clientId,
      snapshot: {
        evento: event, estado: state, moeda: order.currency,
        valorCentavos: grossCents, valorBrlCentavos: money.gross_brl_cents,
        produto: order.productExternalId, oferta: order.offerExternalId,
        socio: seller, socioNome: caktoSellerLabel(seller),
        paisOrigem: order.countryCode, cidadeOrigem: order.city,
      },
      last_synced_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }, { onConflict: "provider,object_type,external_id" });
    if (stateApplied && state) {
      await emitInternalEvent(supabase, {
        type: `pagamento.${state}`, origin: "cakto",
        entityType: "expansion_payment", entityId: paymentId,
        clientId: identification.clientId,
        payload: {
          externalId, moeda: order.currency, valorCentavos: grossCents,
          valorBrlCentavos: money.gross_brl_cents,
          produto: officialProduct?.id ?? null, socio: seller,
          produtoNome: officialProductLabel(officialProduct, order.productName),
        },
      });
      const alert = caktoAlertForState(state, classification.category);
      if (alert) {
        // Uma vez por evento (chave única no log de push/notificações).
        await notifyAdminMasters(caktoPaymentAlertPayload({
          externalId, title: alert.title,
          amountLabel: `${caktoSellerLabel(seller)} · `
            + `${officialProductLabel(officialProduct, order.productName)} · `
            + formatCaktoAmount(grossCents, order.currency),
        }), `cakto:${seller ?? "sem-dono"}:${event}:${externalId}`)
          .catch(() => undefined);
      }
    }
    // Venda aprovada ligada ao lead: lead vira fechado (sem duplicar).
    if (stateApplied && state === "confirmado" && leadId) {
      await supabase.from("leads").update({
        status: "fechado", updated_at: new Date().toISOString(),
      }).eq("id", leadId)
        .not("status", "in", "(bloqueado,nunca_abordar,fechado)");
    }
    // Assinatura mensal (Otimização Google / Fideliza, BRL): o evento
    // liga, atrasa, pausa ou cancela o serviço no sistema.
    const sellerProductIds = productIdsForSeller(seller ?? "pabllo");
    const service = caktoServiceForProduct({
      productExternalId: order.productExternalId,
      productName: order.productName,
      grossCents: order.grossCents,
      configured: {
        otimizacao_google: sellerProductIds.otimizacao_google,
        fideliza: sellerProductIds.fideliza,
        makers_captacao: sellerProductIds.makers_captacao,
        makers_conteudo: sellerProductIds.makers_conteudo,
        makers_completo: sellerProductIds.makers_completo,
      },
    });
    const subscriptionAction = classification.subscription
      ?? (service && state === "confirmado" ? "ativar" : null);
    if (service && subscriptionAction) {
      const subState = subscriptionAction === "ativar" ? "ativa"
        : subscriptionAction === "atrasar" ? "atrasada"
          : subscriptionAction === "pausar" ? "pausada" : "cancelada";
      let merchantId: string | null = null;
      let projectId: string | null = null;
      if (service === "otimizacao_google" && (identification.clientId || leadId)) {
        const projectQuery = supabase.from("otimizacao_google_projects")
          .select("id").order("created_at", { ascending: false }).limit(1);
        const { data: projects } = identification.clientId
          ? await projectQuery.eq("client_id", identification.clientId)
          : await projectQuery.eq("lead_id", leadId as string);
        projectId = ((projects ?? [])[0] as { id?: string } | undefined)
          ?.id ?? null;
        if (projectId) {
          await supabase.from("otimizacao_google_projects").update({
            monthly_plan_status: subState === "ativa" ? "ativo"
              : subState === "cancelada" ? "cancelado" : "pausado",
            payment_status: subState === "ativa" ? "pago"
              : subState === "atrasada" ? "vencido" : "pendente",
            monthly_amount: grossCents / 100,
            updated_at: new Date().toISOString(),
          }).eq("id", projectId);
        }
      }
      if (service === "fideliza" && identification.clientId) {
        const { data: merchants } = await supabase.from("merchants")
          .select("id").eq("client_id", identification.clientId).limit(2);
        if ((merchants ?? []).length === 1) {
          merchantId = String((merchants as { id: string }[])[0].id);
          const active = subState === "ativa";
          await supabase.from("merchants").update({
            active, subscription_status: subState,
            updated_at: new Date().toISOString(),
          }).eq("id", merchantId);
          await supabase.from("loyalty_programs").update({
            status: active ? "active" : "paused",
            updated_at: new Date().toISOString(),
          }).eq("merchant_id", merchantId)
            .in("status", active ? ["paused"] : ["active"]);
        }
      }
      const linked = Boolean(projectId || merchantId
        || identification.clientId || leadId);
      const subscriptionExternalId = order.subscriptionExternalId
        ? (seller === "matheus"
          ? `matheus:${order.subscriptionExternalId}`
          : order.subscriptionExternalId)
        : `produto:${order.productExternalId ?? service}:`
          + `${identification.clientId ?? leadId ?? scopedExternalId}`;
      const subscriptionRow = {
        external_id: subscriptionExternalId,
        service, product_external_id: order.productExternalId,
        offer_external_id: order.offerExternalId,
        client_id: identification.clientId, lead_id: leadId,
        contract_id: contractId, merchant_id: merchantId,
        otimizacao_project_id: projectId,
        currency: order.currency, amount_cents: grossCents,
        // Entrada/mensalidade oficiais do produto (migration 047);
        // upsert sem as colunas ainda aplicadas falha em silêncio e o
        // próximo evento regrava — serviço já foi ligado acima.
        setup_cents: officialProduct?.setupCents ?? null,
        monthly_cents: officialProduct?.monthlyCents ?? null,
        state: linked ? subState : "aguardando_vinculo",
        seller, seller_profile_id: sellerProfileId,
        last_event: event, last_event_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      const subUpsert = await supabase.from("cakto_subscriptions")
        .upsert(subscriptionRow, { onConflict: "external_id" });
      if (subUpsert.error
        && /seller|setup_cents|monthly_cents|column/.test(subUpsert.error.message)) {
        // Migrations 047/049 pendentes: grava o essencial sem o dono.
        const {
          seller: _s, seller_profile_id: _sp,
          setup_cents: _setup, monthly_cents: _monthly, ...legacySub
        } = subscriptionRow;
        void _s; void _sp; void _setup; void _monthly;
        const legacyUpsert = await supabase.from("cakto_subscriptions")
          .upsert(legacySub, { onConflict: "external_id" });
        if (legacyUpsert.error && isMakersService(service)) {
          // Migration 086 pendente (constraint sem Makers): grava a
          // assinatura sem o serviço; o próximo evento, já com a
          // migration, regrava o mesmo external_id completo.
          await supabase.from("cakto_subscriptions")
            .upsert({ ...legacySub, service: null },
              { onConflict: "external_id" })
            .then(() => undefined, () => undefined);
        }
      } else if (subUpsert.error && isMakersService(service)) {
        await supabase.from("cakto_subscriptions")
          .upsert({ ...subscriptionRow, service: null },
            { onConflict: "external_id" })
          .then(() => undefined, () => undefined);
      }
      // Planilha financeira: aba Assinaturas reflete entrada/mensalidade/
      // estado (worker cria aba e cabeçalhos novos no fim, sem apagar).
      await supabase.rpc("enqueue_sheet_sync", {
        p_entity: "cakto_subscription",
        p_entity_id: subscriptionExternalId,
        p_destination: "financeiro",
        p_payload: { external_id: subscriptionExternalId },
        p_idempotency_key:
          `cakto_subscription:${scopedExternalId}:${event}`,
      }).then(() => undefined, () => undefined);
      // Cliente Makers no Hub do sócio dono da venda (sem duplicar).
      const makersPkg = makersByServiceId(service);
      if (makersPkg && sellerProfileId) {
        await syncMakersClientFromCakto(supabase, {
          ownerId: sellerProfileId,
          ownerEmail: sellerProfileEmail ?? "",
          packageId: makersPkg.id,
          action: subscriptionAction,
          subscriptionExternalId,
          crmClientId: identification.clientId ?? contractClientId,
          businessName: (matchedClient?.company_name as string | null)
            ?? customer.name,
          contactName: (matchedClient?.contact_name as string | null)
            ?? customer.name,
          email: customer.email
            ?? (matchedClient?.email as string | null) ?? null,
          whatsapp: customer.phone
            ?? (matchedClient?.phone as string | null) ?? null,
        }).catch(() => undefined);
      }
    }
    // Lembrete de cobrança da mensalidade (migration 050): entrada/
    // assinatura confirmada agenda +30 dias; renovação baixa o vencido
    // e agenda o próximo; cancelamento cancela os futuros. Fail-soft.
    let lembrete: string | null = null;
    // Makers é assinatura mensal pura na Cakto: sem lembrete de
    // cobrança (a Cakto já cobra o ciclo; lembrete duplicaria).
    if ((service === "otimizacao_google" || service === "fideliza")
      && stateApplied
      && (state === "confirmado" || subscriptionAction === "cancelar")) {
      const productNameNorm = (order.productName ?? "")
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      const originKind = /entrada|instala/.test(productNameNorm)
        ? "entrada" as const
        : /renew|renova/.test(`${event} ${order.status ?? ""}`.toLowerCase())
          ? "renovacao" as const : "assinatura" as const;
      lembrete = await syncBillingReminderFromCakto(supabase, {
        service,
        action: subscriptionAction === "cancelar" ? "cancelado" : "confirmado",
        originKind,
        paidAt: order.paidAt,
        clientId: identification.clientId, leadId, contractId,
        subscriptionExternalId: order.subscriptionExternalId
          ? (seller === "matheus"
            ? `matheus:${order.subscriptionExternalId}`
            : order.subscriptionExternalId)
          : null,
        seller, sellerProfileId,
        customerName: customer.name
          ?? (matchedClient?.contact_name as string | null)
          ?? (matchedClient?.company_name as string | null) ?? null,
        customerPhone: customer.phone
          ?? (matchedClient?.phone as string | null) ?? null,
        customerEmail: customer.email
          ?? (matchedClient?.email as string | null) ?? null,
        customerDocument: document,
      });
    }

    // Portal do Cliente automático (26/12/2026): pagamento confirmado
    // e cliente identificado geram o acesso com o e-mail da compra
    // (link único + senha provisória + troca obrigatória). Renovação
    // não reseta quem já entrou; sem cliente identificado, nada é
    // criado (fila manual, DP-13). Fail-soft: nunca derruba o webhook.
    let portal: string | null = null;
    const portalClientId = identification.clientId ?? contractClientId;
    if (stateApplied && state === "confirmado" && portalClientId) {
      try {
        const provisioned = await provisionPortalAccess(supabase, {
          clientId: portalClientId,
          email: customer.email
            ?? (matchedClient?.email as string | null) ?? null,
          displayName: customer.name
            ?? (matchedClient?.contact_name as string | null) ?? null,
          origin: "cakto",
          contractId,
          request,
        });
        portal = provisioned.status === "criado"
          ? `acesso gerado${provisioned.emailSent ? " e e-mail enviado" : " (e-mail não saiu)"}`
          : provisioned.reason;
      } catch {
        portal = "falha ao gerar acesso ao portal";
      }
    }
    if (stateApplied && state === "confirmado" && portalClientId) {
      try {
        const name = customer.name ?? (matchedClient?.company_name as string | null) ?? "Cliente";
        const { data: nicheLead } = leadId
          ? await supabase.from("leads").select("niche")
            .eq("id", leadId).maybeSingle()
          : { data: null };
        const items = buildReferenceSearches(String(nicheLead?.niche ?? ""), "").map(i => ({...i, client_id: portalClientId, client_name: name, status: "pendente"}));
        await supabase.from("client_references").upsert(items, { onConflict: "client_id,source,url", ignoreDuplicates: true });
        await notifyAdminMasters({
          type: "aviso", title: "Referências buscadas",
          body: `Referências de ${name} aguardando aprovação.`,
          url: "/referencias-cliente", tag: `referencias:${portalClientId}`,
        }, `referencias:${portalClientId}`);
      } catch {}
    }
    // Só agora: evento que caiu antes daqui é retomado no reenvio.
    await supabase.from("webhook_events").update({
      state: "processado", processed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("id", webhookEventId);
    results.push({
      externalId, estado: state, portal, categoria: classification.category,
      lembrete,
      moeda: order.currency, identificacao: identification.action,
      cliente: identification.clientId, lead: leadId, contrato: contractId,
      socio: seller, socioNome: caktoSellerLabel(seller),
        paisOrigem: order.countryCode, cidadeOrigem: order.city,
    });
  }
  return NextResponse.json({ ok: true, resultados: results });
}
