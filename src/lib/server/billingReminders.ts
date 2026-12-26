import type { SupabaseClient } from "@supabase/supabase-js";
import {
  addDays, billingIdentityKey, billingSourceKey, dateInSaoPaulo,
  firstDueOn, monthlyCentsForService, paymentLinkKeyForService,
  type BillingService,
} from "@/lib/domain/billing-reminders";
import { parsePricingSettings } from "@/lib/domain/pricing";

/**
 * Lembrete de cobrança a partir do webhook Cakto (26/12/2026):
 * entrada/instalação ou assinatura confirmada agenda a mensalidade
 * para 30 dias depois; renovação confirmada baixa o lembrete vencido
 * e agenda o próximo ciclo; cancelamento cancela os futuros.
 * Fail-soft: migration 050 pendente nunca derruba o webhook.
 */
export async function syncBillingReminderFromCakto(
  supabase: SupabaseClient,
  input: {
    service: BillingService;
    action: "confirmado" | "cancelado";
    originKind: "entrada" | "assinatura" | "renovacao";
    paidAt: string | null;
    clientId: string | null;
    leadId: string | null;
    contractId: string | null;
    subscriptionExternalId: string | null;
    seller: string | null;
    sellerProfileId: string | null;
    customerName: string | null;
    customerPhone: string | null;
    customerEmail: string | null;
    customerDocument: string | null;
  },
): Promise<string> {
  try {
    const identityKey = billingIdentityKey({
      clientId: input.clientId, leadId: input.leadId,
      document: input.customerDocument, email: input.customerEmail,
      phone: input.customerPhone, name: input.customerName,
    });
    const today = dateInSaoPaulo(new Date().toISOString());
    const soldOn = input.paidAt ? dateInSaoPaulo(input.paidAt) : today;

    const { data: existing, error } = await supabase
      .from("billing_reminders")
      .select("id,status,due_on,cycle,source_key")
      .eq("service", input.service)
      .like("source_key", `%:${identityKey}:%`)
      .order("due_on", { ascending: true })
      .limit(50);
    if (error) return "aguardando migration 050";
    const rows = (existing ?? []) as {
      id: string; status: string; due_on: string; cycle: number;
    }[];
    const open = rows.filter(
      (r) => r.status === "pendente" || r.status === "cobrado");

    if (input.action === "cancelado") {
      if (open.length === 0) return "sem lembrete aberto";
      await supabase.from("billing_reminders").update({
        status: "cancelado", cancelled_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).in("id", open.map((r) => r.id));
      return "lembretes futuros cancelados";
    }

    // Renovação/mensalidade paga: baixa o lembrete já vencido (ou que
    // vence em até 3 dias) para não cobrar quem já pagou.
    const dueLimit = addDays(soldOn, 3);
    const payable = open.filter((r) => r.due_on <= dueLimit);
    if (input.originKind === "renovacao" && payable.length > 0) {
      await supabase.from("billing_reminders").update({
        status: "pago", paid_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).in("id", payable.map((r) => r.id));
    }

    const dueOn = firstDueOn(soldOn);
    // Já existe lembrete aberto perto deste vencimento (entrada +
    // assinatura no mesmo dia, ou ciclo criado na tela): não duplica.
    const near = open.some(
      (r) => r.due_on >= addDays(dueOn, -7) && r.due_on <= addDays(dueOn, 7)
        && !(input.originKind === "renovacao" && r.due_on <= dueLimit));
    if (near) return "lembrete já existia";

    const { data: pricingRow } = await supabase.from("settings")
      .select("value").eq("key", "pricing").maybeSingle();
    const monthlyCents = monthlyCentsForService(
      input.service, parsePricingSettings(pricingRow?.value));
    const cycle = rows.reduce((max, r) => Math.max(max, r.cycle), 0) + 1;
    const { error: insertError } = await supabase
      .from("billing_reminders").insert({
        service: input.service, status: "pendente", origin: "cakto",
        origin_kind: input.originKind,
        client_id: input.clientId, lead_id: input.leadId,
        contract_id: input.contractId,
        subscription_external_id: input.subscriptionExternalId,
        seller: input.seller, seller_profile_id: input.sellerProfileId,
        owner_profile_id: input.sellerProfileId,
        customer_name: input.customerName,
        customer_phone: input.customerPhone,
        customer_email: input.customerEmail,
        monthly_cents: monthlyCents, currency: "BRL",
        payment_link_key: paymentLinkKeyForService(input.service),
        sold_on: soldOn, due_on: dueOn, cycle,
        source_key: billingSourceKey({
          seller: input.seller, service: input.service,
          identityKey, dueOn,
        }),
      });
    if (insertError) {
      return /duplicate|unique/i.test(insertError.message)
        ? "lembrete já existia" : "falha ao criar lembrete";
    }
    return `lembrete criado para ${dueOn}`;
  } catch {
    return "falha ao criar lembrete";
  }
}
