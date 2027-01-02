import type { SupabaseClient } from "@supabase/supabase-js";
import {
  billingDuePayload, followUpDuePayload, leadStatusPayload, offerEscalandoPayload, offerPriceChangedPayload, offerStoppedPayload, pushEventKey, salePayload,
  pushSilenced, searchReadyPayload, type PushPayload,
} from "@/lib/domain/notifications";
import {
  addDays, billingKindFor, billingServiceLabel, dateInSaoPaulo,
  parseBillingReminderSettings, type BillingService,
} from "@/lib/domain/billing-reminders";
import { agentServiceClient } from "./agentAuth";
import { sendWebPush, vapidConfigFromEnv, VAPID_ENV_HINT } from "./webPush";
import { fcmConfigState, sendFcm } from "./fcm";

/**
 * Envio de notificações push a partir de fatos do sistema (somente servidor).
 * Nunca derruba a ação principal: sem VAPID, sem service_role ou sem
 * aparelho cadastrado, devolve o motivo e segue. Cada fato notifica uma
 * única vez (push_notification_log.event_key único) — retry não repete.
 */

export interface NotifyResult {
  sent: number;
  webSent?: number;
  fcmSent?: number;
  fcmFailed?: number;
  fcmError?: string;
  skipped?: string;
  error?: string;
}

async function sendToProfiles(
  client: SupabaseClient, profileIds: string[], payload: PushPayload, eventKey: string,
): Promise<NotifyResult> {
  const config = vapidConfigFromEnv();
  let targets = [...new Set(profileIds.filter(Boolean))];
  // Pabllo 28/12/2026: os dois sócios recebem tudo. Evento automático
  // sempre inclui os ADM Master ativos, mesmo quando nasce para um dono
  // (busca, WhatsApp, follow-up, cobrança). Aviso manual da Central
  // (tipo "aviso", inclui o teste) respeita o público escolhido na tela.
  if (!payload.manual && !payload.ownerOnly && payload.type !== "aviso") {
    const { data: admins } = await client.from("profiles")
      .select("id").eq("role", "admin_master").eq("status", "active");
    targets = [...new Set([...targets, ...(admins ?? []).map((a) => a.id)])];
  }
  if (!targets.length) return { sent: 0, skipped: "Sem destinatário para notificar." };

  // Reserva o fato antes de enviar: duplicado (retry/clique duplo) não repete.
  const { error: logError } = await client.from("push_notification_log").insert({
    event_key: eventKey, event_type: payload.type,
    title: payload.title, body: payload.body, url: payload.url,
  });
  if (logError) {
    if (logError.code === "23505") return { sent: 0, skipped: "Evento já notificado." };
    // 23514: banco ainda sem a migration 073 (lista antiga de tipos).
    // O registro de deduplicação não pode impedir o aviso de sair.
    if (logError.code !== "23514") {
      return { sent: 0, error: "Não foi possível registrar o aviso no banco. Tente de novo." };
    }
  }

  // Central de notificações interna: o mesmo fato vira aviso persistido
  // por destinatário (event_key único). Antes da migration 033 a coluna
  // não existe e o erro é ignorado — o push segue normalmente.
  await client.from("notifications").insert(targets.map((profileId) => ({
    profile_id: profileId, kind: payload.type, title: payload.title,
    body: payload.body, link: payload.url, event_key: eventKey,
  }))).then(() => undefined, () => undefined);

  // Silêncio 22h–7h (America/Sao_Paulo): o aviso fica na Central/sino,
  // mas não toca no aparelho — exceto venda/pagamento, que sempre toca.
  if (pushSilenced(payload.type, new Date(), payload.manual)) {
    return { sent: 0, webSent: 0, fcmSent: 0, fcmFailed: 0,
      skipped: "Horário de silêncio (22h–7h): aviso guardado na Central." };
  }

  // Firebase (APK): mesmo fato, tokens dos destinatários. Token morto
  // sai do banco. Sem credencial/desativado, nada é simulado.
  let fcmSent = 0;
  let fcmFailed = 0;
  let fcmError: string | undefined;
  const { data: fcmSetting } = await client.from("settings")
    .select("value").eq("key", "fcm_notifications").maybeSingle();
  const fcmEnabled = (fcmSetting?.value as { enabled?: boolean } | null)?.enabled !== false;
  if (fcmConfigState(fcmEnabled).status === "ativo") {
    const { data: fcmDevices } = await client.from("fcm_devices")
      .select("id,token").in("profile_id", targets).eq("enabled", true);
    for (const device of fcmDevices ?? []) {
      const result = await sendFcm(device.token, payload, eventKey);
      if (result.ok) {
        fcmSent += 1;
        await client.from("fcm_devices")
          .update({ last_seen_at: new Date().toISOString() }).eq("id", device.id);
      } else {
        fcmFailed += 1;
        fcmError ??= result.error;
        if (result.gone) {
          await client.from("fcm_devices").delete().eq("id", device.id);
        }
      }
    }
  }

  // Sem VAPID o Web Push não sai, mas o aviso já ficou na central:
  // sino, APK (busca periódica) e Firebase recebem do mesmo jeito.
  if (!config) {
    await client.from("push_notification_log")
      .update({ sent_count: fcmSent }).eq("event_key", eventKey);
    return { sent: fcmSent, webSent: 0, fcmSent, fcmFailed, fcmError,
      skipped: fcmSent ? undefined : (fcmError ?? VAPID_ENV_HINT) };
  }

  const { data: subscriptions, error } = await client
    .from("push_subscriptions")
    .select("id,endpoint,p256dh,auth")
    .in("profile_id", targets);
  if (error) return { sent: fcmSent, webSent: 0, fcmSent, fcmFailed, fcmError,
      error: "Não foi possível ler os aparelhos do navegador." };
  if (!subscriptions?.length) {
    await client.from("push_notification_log")
      .update({ sent_count: fcmSent }).eq("event_key", eventKey);
    return {
      sent: fcmSent, webSent: 0, fcmSent, fcmFailed, fcmError,
      skipped: fcmSent ? undefined
        : (fcmError ?? "Nenhum aparelho com notificações ativadas."),
    };
  }

  let sent = 0;
  for (const sub of subscriptions) {
    const result = await sendWebPush(sub, payload, config);
    if (result.ok) {
      sent += 1;
      await client.from("push_subscriptions")
        .update({ last_success_at: new Date().toISOString(), failure_count: 0 })
        .eq("id", sub.id);
    } else if (result.gone) {
      // Aparelho desinstalou/revogou: assinatura morta sai do banco.
      await client.from("push_subscriptions").delete().eq("id", sub.id);
    } else {
      await client.from("push_subscriptions")
        .update({ failure_count: 1, updated_at: new Date().toISOString() })
        .eq("id", sub.id);
    }
  }
  await client.from("push_notification_log")
    .update({ sent_count: sent + fcmSent }).eq("event_key", eventKey);
  return { sent: sent + fcmSent, webSent: sent, fcmSent, fcmFailed, fcmError };
}

function serviceClientOrSkip(): { client?: SupabaseClient; result?: NotifyResult } {
  const client = agentServiceClient();
  if (!client) {
    return { result: { sent: 0, skipped: "Servidor sem SUPABASE_SERVICE_ROLE_KEY." } };
  }
  return { client };
}

/** Notifica perfis específicos (ex.: dono da busca). */
export async function notifyProfiles(
  profileIds: string[], payload: PushPayload, eventKey = pushEventKey(payload),
): Promise<NotifyResult> {
  const { client, result } = serviceClientOrSkip();
  if (!client) return result as NotifyResult;
  try {
    return await sendToProfiles(client, profileIds, payload, eventKey);
  } catch (error) {
    return { sent: 0, error: error instanceof Error ? error.message : "Falha ao notificar." };
  }
}

/** Notifica todos os ADM Master ativos (Pabllo e Matheus). */
export async function notifyAdminMasters(
  payload: PushPayload, eventKey = pushEventKey(payload),
): Promise<NotifyResult> {
  const { client, result } = serviceClientOrSkip();
  if (!client) return result as NotifyResult;
  try {
    const { data: admins, error } = await client.from("profiles")
      .select("id").eq("role", "admin_master").eq("status", "active");
    if (error) return { sent: 0, error: error.message };
    return await sendToProfiles(client, (admins ?? []).map((a) => a.id), payload, eventKey);
  } catch (error) {
    return { sent: 0, error: error instanceof Error ? error.message : "Falha ao notificar." };
  }
}

/**
 * Venda fechada: lê o contrato real no servidor (nunca confia no texto do
 * navegador) e avisa os ADM Master dizendo quem vendeu.
 */
export async function notifySale(contractId: string): Promise<NotifyResult> {
  const { client, result } = serviceClientOrSkip();
  if (!client) return result as NotifyResult;
  const { data: contract, error } = await client.from("contracts")
    .select("id,total_amount,sold_by,client_id,lead_id")
    .eq("id", contractId).maybeSingle();
  if (error) return { sent: 0, error: error.message };
  if (!contract) return { sent: 0, skipped: "Contrato não encontrado." };

  let sellerName: string | null = null;
  if (contract.sold_by) {
    const { data: person } = await client.from("people")
      .select("full_name").eq("id", contract.sold_by).maybeSingle();
    sellerName = person?.full_name ?? null;
  }
  let companyName: string | null = null;
  if (contract.client_id) {
    const { data: clientRow } = await client.from("clients")
      .select("company_name").eq("id", contract.client_id).maybeSingle();
    companyName = clientRow?.company_name ?? null;
  }
  if (!companyName && contract.lead_id) {
    const { data: lead } = await client.from("leads")
      .select("company_name").eq("id", contract.lead_id).maybeSingle();
    companyName = lead?.company_name ?? null;
  }
  const payload = salePayload({
    contractId: contract.id, sellerName, companyName,
    totalAmount: contract.total_amount,
  });
  return notifyAdminMasters(payload);
}

/** Lead respondeu/interessado: confere o status real antes de avisar. */
export async function notifyLeadStatus(
  leadId: string, status: "respondeu" | "interessado",
): Promise<NotifyResult> {
  const { client, result } = serviceClientOrSkip();
  if (!client) return result as NotifyResult;
  const { data: lead, error } = await client.from("leads")
    .select("id,company_name,status,version").eq("id", leadId).maybeSingle();
  if (error) return { sent: 0, error: error.message };
  if (!lead) return { sent: 0, skipped: "Lead não encontrado." };
  if (lead.status !== status) {
    return { sent: 0, skipped: "Status do lead já mudou; nada a notificar." };
  }
  const payload = leadStatusPayload({ leadId: lead.id, companyName: lead.company_name, status });
  // Versão entra na chave: responder de novo depois de outro status avisa de novo.
  return notifyAdminMasters(payload, pushEventKey(payload, `v${lead.version ?? 0}`));
}

/** Busca pronta: avisa o dono do lote que há leads aguardando aprovação. */
export async function notifySearchReady(batchId: string): Promise<NotifyResult> {
  const { client, result } = serviceClientOrSkip();
  if (!client) return result as NotifyResult;
  const { data: batch, error } = await client.from("search_batches")
    .select("id,status,created_by").eq("id", batchId).maybeSingle();
  if (error) return { sent: 0, error: error.message };
  if (!batch || batch.status !== "aguardando_aprovacao" || !batch.created_by) {
    return { sent: 0, skipped: "Lote não está aguardando aprovação." };
  }
  const { count } = await client.from("leads")
    .select("id", { count: "exact", head: true })
    .eq("search_batch_id", batchId).eq("status", "aguardando_aprovacao");
  const { data: task } = await client.from("search_tasks")
    .select("niche,city").eq("batch_id", batchId).limit(1).maybeSingle();
  const payload = searchReadyPayload({
    batchId, leadCount: count ?? 0, niche: task?.niche, city: task?.city,
  });
  return notifyProfiles([batch.created_by], payload);
}

/**
 * Oferta favorita começou a escalar: avisa quem favoritou (push existente).
 * Só dispara na travessia para 5+ anúncios; a chave do fato inclui a
 * contagem, então escalar de novo depois de cair avisa de novo.
 */
export async function notifyFavoriteEscalando(
  offerId: string, previousAds: number | null, activeAds: number | null,
): Promise<NotifyResult> {
  if ((activeAds ?? 0) < 5 || (previousAds ?? 0) >= 5) {
    return { sent: 0, skipped: "Oferta não cruzou para escalando agora." };
  }
  const { client, result } = serviceClientOrSkip();
  if (!client) return result as NotifyResult;
  const { data: favorites, error } = await client.from("low_ticket_favorites")
    .select("profile_id").eq("offer_id", offerId);
  if (error) return { sent: 0, error: error.message };
  if (!favorites?.length) return { sent: 0, skipped: "Ninguém favoritou esta oferta." };
  const { data: offer } = await client.from("low_ticket_offers")
    .select("name,active_ads").eq("id", offerId).maybeSingle();
  const payload = offerEscalandoPayload({
    offerId, offerName: offer?.name, activeAds: offer?.active_ads ?? activeAds,
  });
  return notifyProfiles(
    favorites.map((f) => f.profile_id), payload,
    pushEventKey(payload, `ads${activeAds}`),
  );
}

/**
 * Mudança de preço em favorita: avisa quem favoritou quando o preço novo
 * conferido difere do anterior (ambos reais). A chave inclui o par
 * anterior→novo, então cada mudança distinta avisa uma vez.
 */
export async function notifyFavoritePriceChanged(
  offerId: string, previousPrice: number | null, price: number | null,
): Promise<NotifyResult> {
  if (previousPrice == null || price == null || previousPrice <= 0 || price <= 0
    || Math.abs(previousPrice - price) < 0.005) {
    return { sent: 0, skipped: "Preço não mudou entre conferências reais." };
  }
  const { client, result } = serviceClientOrSkip();
  if (!client) return result as NotifyResult;
  const { data: favorites, error } = await client.from("low_ticket_favorites")
    .select("profile_id").eq("offer_id", offerId);
  if (error) return { sent: 0, error: error.message };
  if (!favorites?.length) return { sent: 0, skipped: "Ninguém favoritou esta oferta." };
  const { data: offer } = await client.from("low_ticket_offers")
    .select("name").eq("id", offerId).maybeSingle();
  const payload = offerPriceChangedPayload({
    offerId, offerName: offer?.name, previousPrice, price,
  });
  return notifyProfiles(
    favorites.map((f) => f.profile_id), payload,
    pushEventKey(payload, `${previousPrice}->${price}`),
  );
}

/** Alerta de queda: favorita que tinha anúncios e ficou com zero. */
export async function notifyFavoriteStopped(
  offerId: string, previousAds: number | null, activeAds: number | null,
): Promise<NotifyResult> {
  if ((previousAds ?? 0) < 1 || (activeAds ?? 0) !== 0) {
    return { sent: 0, skipped: "Oferta não parou de anunciar agora." };
  }
  const { client, result } = serviceClientOrSkip();
  if (!client) return result as NotifyResult;
  const { data: favorites, error } = await client.from("low_ticket_favorites")
    .select("profile_id").eq("offer_id", offerId);
  if (error) return { sent: 0, error: error.message };
  if (!favorites?.length) return { sent: 0, skipped: "Ninguém favoritou esta oferta." };
  const { data: offer } = await client.from("low_ticket_offers")
    .select("name,last_seen_at").eq("id", offerId).maybeSingle();
  const payload = offerStoppedPayload({ offerId, offerName: offer?.name });
  return notifyProfiles(
    favorites.map((f) => f.profile_id), payload,
    pushEventKey(payload, `parou-${(offer?.last_seen_at ?? "").slice(0, 10)}`),
  );
}

/**
 * Follow-up vencido (Pabllo 2026-12-18): lead enviado sem resposta com
 * next_contact_at vencido gera push perguntando "cliente X respondeu?",
 * com link direto para as opções. Avisa quem chamou (contacted_by),
 * senão quem assumiu (assigned_to), senão os ADM Master. Deduplicação
 * por lead + dia (America/Sao_Paulo): no máximo um aviso por dia por
 * lead, e de novo no dia seguinte se continuar sem marcação. Chamado
 * pelo cron diário das 07h e pela rota de eventos ao abrir o app.
 */
export async function notifyDueFollowUps(now = new Date()): Promise<{
  checked: number; notified: number; sent: number; skipped?: string; error?: string;
}> {
  const { client, result } = serviceClientOrSkip();
  if (!client) return { checked: 0, notified: 0, sent: 0, skipped: result?.skipped };
  try {
    const { data: leads, error } = await client.from("leads")
      .select("id,company_name,attempts,next_contact_at,contacted_by,assigned_to")
      .eq("status", "enviado")
      .not("next_contact_at", "is", null)
      .lte("next_contact_at", now.toISOString())
      .order("next_contact_at", { ascending: true })
      .limit(50);
    if (error) return { checked: 0, notified: 0, sent: 0, error: error.message };
    if (!leads?.length) return { checked: 0, notified: 0, sent: 0, skipped: "Nenhum follow-up vencido." };

    const personIds = [...new Set(leads.flatMap((l) => [l.contacted_by, l.assigned_to]).filter(Boolean))];
    const profileByPerson = new Map<string, string>();
    if (personIds.length) {
      const { data: people } = await client.from("people")
        .select("id,profile_id").in("id", personIds);
      for (const person of people ?? []) {
        if (person.profile_id) profileByPerson.set(person.id, person.profile_id);
      }
    }
    const { data: admins } = await client.from("profiles")
      .select("id").eq("role", "admin_master").eq("status", "active");
    const adminIds = (admins ?? []).map((a) => a.id);
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
    }).format(now);

    let notified = 0;
    let sent = 0;
    for (const lead of leads) {
      const owner = (lead.contacted_by && profileByPerson.get(lead.contacted_by))
        || (lead.assigned_to && profileByPerson.get(lead.assigned_to));
      const payload = followUpDuePayload({
        leadId: lead.id, companyName: lead.company_name, attempts: lead.attempts,
      });
      const result = await sendToProfiles(
        client, owner ? [owner] : adminIds, payload,
        pushEventKey(payload, today),
      );
      if (result.sent > 0) notified += 1;
      sent += result.sent;
    }
    return { checked: leads.length, notified, sent };
  } catch (error) {
    return { checked: 0, notified: 0, sent: 0, error: error instanceof Error ? error.message : "Falha ao avisar follow-ups." };
  }
}

/**
 * Cobrança de mensalidade (26/12/2026): lembrete aberto que vence
 * amanhã, hoje ou já vencido gera push para o dono da venda (celular
 * PWA e desktop/notebook onde o navegador permitiu — mesma assinatura
 * push existente), no máximo 1x por dia por lembrete. Sem dono
 * identificado, avisa os ADM Master. Chamado pelo cron diário das
 * 07h (SP) e pela rota de eventos ao abrir o app. Fail-soft: sem a
 * migration 050, devolve o motivo e não derruba nada.
 */
export async function notifyDueBillingReminders(now = new Date()): Promise<{
  checked: number; notified: number; sent: number; skipped?: string; error?: string;
}> {
  const { client, result } = serviceClientOrSkip();
  if (!client) return { checked: 0, notified: 0, sent: 0, skipped: result?.skipped };
  try {
    const today = dateInSaoPaulo(now.toISOString());
    const tomorrow = addDays(today, 1);
    const { data: reminders, error } = await client
      .from("billing_reminders")
      .select("id,service,status,customer_name,monthly_cents,due_on,seller_profile_id,owner_profile_id")
      .in("status", ["pendente", "cobrado"])
      .lte("due_on", tomorrow)
      .order("due_on", { ascending: true })
      .limit(50);
    if (error) {
      return {
        checked: 0, notified: 0, sent: 0,
        skipped: "Lembretes aguardando a migration 050.",
      };
    }
    if (!reminders?.length) {
      return { checked: 0, notified: 0, sent: 0, skipped: "Nenhuma mensalidade vencendo." };
    }
    const { data: settingsRow } = await client.from("settings")
      .select("value").eq("key", "billing_reminders").maybeSingle();
    const kind = billingKindFor(parseBillingReminderSettings(
      settingsRow?.value).caktoChargesAfter30Days);
    const { data: admins } = await client.from("profiles")
      .select("id").eq("role", "admin_master").eq("status", "active");
    const adminIds = (admins ?? []).map((a) => a.id);

    let notified = 0;
    let sent = 0;
    for (const reminder of reminders) {
      const timing = reminder.due_on === tomorrow ? "amanha" as const
        : reminder.due_on === today ? "hoje" as const : "vencido" as const;
      const payload = billingDuePayload({
        reminderId: reminder.id,
        customerName: reminder.customer_name,
        serviceLabel: billingServiceLabel(reminder.service as BillingService),
        monthlyCents: reminder.monthly_cents,
        dueOn: reminder.due_on, timing, kind,
      });
      const owner = reminder.owner_profile_id ?? reminder.seller_profile_id;
      const result = await sendToProfiles(
        client, owner ? [owner] : adminIds, payload,
        pushEventKey(payload, `${timing}:${today}`),
      );
      if (result.sent > 0) notified += 1;
      sent += result.sent;
    }
    return { checked: reminders.length, notified, sent };
  } catch (error) {
    return { checked: 0, notified: 0, sent: 0, error: error instanceof Error ? error.message : "Falha ao avisar cobranças." };
  }
}

/** WhatsApp IA: aviso no celular; tocar abre direto a conversa.
 * Autorização (aprovar resposta/desconto/promessa) usa tipo próprio. */
export async function notifyWhatsapp(
  client: SupabaseClient, owner: string, input: {
    title: string; body: string; conversationId?: string | null;
    authorization?: boolean;
  },
): Promise<NotifyResult> {
  const url = input.conversationId
    ? `/whatsapp-ia?c=${input.conversationId}` : "/whatsapp-ia";
  return sendToProfiles(client, [owner], {
    type: input.authorization ? "whatsapp_autorizacao" : "whatsapp_ia",
    title: input.title, body: input.body, url,
    tag: input.conversationId
      ? `whatsapp-${input.conversationId}` : "whatsapp-ia",
  }, `whatsapp:${input.authorization ? "autorizacao" : "ia"}:`
    + `${input.conversationId ?? "geral"}:${Date.now()}`);
}
