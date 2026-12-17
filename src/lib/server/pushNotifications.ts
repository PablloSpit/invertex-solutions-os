import type { SupabaseClient } from "@supabase/supabase-js";
import {
  leadStatusPayload, offerEscalandoPayload, offerPriceChangedPayload, offerStoppedPayload, pushEventKey, salePayload,
  searchReadyPayload, type PushPayload,
} from "@/lib/domain/notifications";
import { agentServiceClient } from "./agentAuth";
import { sendWebPush, vapidConfigFromEnv, VAPID_ENV_HINT } from "./webPush";

/**
 * Envio de notificações push a partir de fatos do sistema (somente servidor).
 * Nunca derruba a ação principal: sem VAPID, sem service_role ou sem
 * aparelho cadastrado, devolve o motivo e segue. Cada fato notifica uma
 * única vez (push_notification_log.event_key único) — retry não repete.
 */

export interface NotifyResult {
  sent: number;
  skipped?: string;
  error?: string;
}

async function sendToProfiles(
  client: SupabaseClient, profileIds: string[], payload: PushPayload, eventKey: string,
): Promise<NotifyResult> {
  const config = vapidConfigFromEnv();
  if (!config) return { sent: 0, skipped: VAPID_ENV_HINT };
  const targets = [...new Set(profileIds.filter(Boolean))];
  if (!targets.length) return { sent: 0, skipped: "Sem destinatário para notificar." };

  // Reserva o fato antes de enviar: duplicado (retry/clique duplo) não repete.
  const { error: logError } = await client.from("push_notification_log").insert({
    event_key: eventKey, event_type: payload.type,
    title: payload.title, body: payload.body, url: payload.url,
  });
  if (logError) {
    if (logError.code === "23505") return { sent: 0, skipped: "Evento já notificado." };
    return { sent: 0, error: `Registrar notificação falhou: ${logError.message}` };
  }

  const { data: subscriptions, error } = await client
    .from("push_subscriptions")
    .select("id,endpoint,p256dh,auth")
    .in("profile_id", targets);
  if (error) return { sent: 0, error: error.message };
  if (!subscriptions?.length) {
    return { sent: 0, skipped: "Nenhum aparelho com notificações ativadas." };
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
    .update({ sent_count: sent }).eq("event_key", eventKey);
  return { sent };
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
