import type { SupabaseClient } from "@supabase/supabase-js";
import {
  WHATSAPP_TAG_COLORS, WHATSAPP_TAG_LABELS,
  analyzeWhatsappConversation, detectWhatsappScheduleRequest,
  normalizeTags, whatsappSamePhone, whatsappScheduleDueAction,
  type WhatsappAnalysisContext, type WhatsappTag,
} from "@/lib/domain/whatsapp-auto";
import { notifyWhatsapp } from "./pushNotifications";

/**
 * Servidor do adendo WhatsApp Auto (27/12/2026): etiquetas do
 * WhatsApp Business, reanálise por regras locais rotuladas com
 * cruzamento de contratos/clientes/Cakto já gravados e
 * agendamentos pedidos na conversa. Sem chave de IA: nada
 * generativo é simulado. Escrita de etiqueta só é dada como
 * aplicada após confirmação do worker (sync_state).
 */

type Db = SupabaseClient;

async function notify(db: Db, owner: string, kind: string,
  title: string, text: string, conversationId?: string | null,
  authorization = false) {
  await notifyWhatsapp(db, owner, {
    title, body: text, conversationId, authorization,
  }).catch(() => undefined);
}
async function audit(db: Db, owner: string, action: string,
  detail: string, conversationId?: string | null) {
  await db.from("whatsapp_audit").insert({
    owner_profile_id: owner, conversation_id: conversationId ?? null,
    action, detail,
  }).then(() => undefined, () => undefined);
}

/** Garante a etiqueta oficial do sistema (id externo estável). */
export async function ensureSystemLabel(
  db: Db, owner: string, tag: WhatsappTag,
): Promise<string | null> {
  const { data: existing } = await db.from("whatsapp_labels")
    .select("id").eq("owner_profile_id", owner)
    .eq("system_tag", tag).maybeSingle();
  if (existing) return existing.id as string;
  // Se já existe etiqueta do WhatsApp com o mesmo nome, adota ela
  // em vez de criar duplicada no aparelho do dono.
  const { data: byName } = await db.from("whatsapp_labels")
    .select("id").eq("owner_profile_id", owner)
    .ilike("name", WHATSAPP_TAG_LABELS[tag])
    .eq("deleted", false).limit(1).maybeSingle();
  if (byName) {
    await db.from("whatsapp_labels")
      .update({ system_tag: tag, updated_at: new Date().toISOString() })
      .eq("id", byName.id).eq("owner_profile_id", owner);
    return byName.id as string;
  }
  const { data: created, error } = await db.from("whatsapp_labels")
    .insert({
      owner_profile_id: owner,
      // Id numérico estilo WhatsApp, gerado uma vez e reutilizado
      // em retry da escrita (addLabel com o mesmo id é idempotente).
      external_id: String(Date.now()),
      name: WHATSAPP_TAG_LABELS[tag],
      color: WHATSAPP_TAG_COLORS[tag],
      origin: "sistema", system_tag: tag,
    }).select("id").single();
  if (error || !created) return null;
  return created.id as string;
}

/**
 * Etiqueta do sistema numa conversa: grava pendente_envio para o
 * worker aplicar no WhatsApp e confirmar. Remoção vira
 * pendente_remocao (linha só some após confirmação).
 */
export async function queueSystemTag(
  db: Db, owner: string, conversationId: string,
  tag: WhatsappTag, apply: boolean, origin: "regras" | "dono",
): Promise<void> {
  const labelId = await ensureSystemLabel(db, owner, tag);
  if (!labelId) return;
  const now = new Date().toISOString();
  if (apply) {
    await db.from("whatsapp_conversation_labels").upsert({
      owner_profile_id: owner, conversation_id: conversationId,
      label_id: labelId, origin, sync_state: "pendente_envio",
      sync_detail: null, updated_at: now,
    }, { onConflict: "conversation_id,label_id" });
  } else {
    await db.from("whatsapp_conversation_labels")
      .update({ sync_state: "pendente_remocao", origin,
        sync_detail: null, updated_at: now })
      .eq("owner_profile_id", owner)
      .eq("conversation_id", conversationId).eq("label_id", labelId);
  }
}

/** Espelha as etiquetas oficiais ativas na coluna tags da conversa. */
export async function refreshConversationTags(
  db: Db, owner: string, conversationId: string,
) {
  const { data } = await db.from("whatsapp_conversation_labels")
    .select("sync_state,whatsapp_labels(system_tag)")
    .eq("owner_profile_id", owner)
    .eq("conversation_id", conversationId)
    .neq("sync_state", "pendente_remocao");
  const tags = normalizeTags((data ?? []).map((row) => {
    const label = row.whatsapp_labels as unknown as
      { system_tag: string | null } | null;
    return label?.system_tag ?? "";
  }));
  await db.from("whatsapp_conversations")
    .update({ tags, updated_at: new Date().toISOString() })
    .eq("id", conversationId).eq("owner_profile_id", owner);
  return tags;
}

interface ConversationForAnalysis {
  id: string; contact_phone: string; contact_name: string | null;
  company_name: string | null; stage: string; lead_id: string | null;
  client_id: string | null; human_takeover: boolean;
  resolved: boolean;
}

/**
 * Contexto real já gravado: lead/cliente por telefone (ou vínculo
 * existente), contrato fechado e pagamento Cakto/financeiro
 * confirmado ou pendente do lead/cliente vinculado.
 */
interface CrmCache {
  leads: { id: string; company_name: string | null; phone: string | null }[];
  clients: { id: string; company_name: string | null;
    phone: string | null; lead_id: string | null }[];
}
async function loadCrmCache(db: Db): Promise<CrmCache> {
  const [{ data: leads }, { data: clients }] = await Promise.all([
    db.from("leads").select("id,company_name,phone")
      .not("phone", "is", null).limit(2000),
    db.from("clients").select("id,company_name,phone,lead_id")
      .not("phone", "is", null).limit(2000),
  ]);
  return {
    leads: (leads ?? []) as CrmCache["leads"],
    clients: (clients ?? []) as CrmCache["clients"],
  };
}

async function analysisContext(
  db: Db, conv: ConversationForAnalysis, crm: CrmCache,
): Promise<WhatsappAnalysisContext & {
  leadId: string | null; clientId: string | null;
  companyName: string | null;
}> {
  let leadId = conv.lead_id;
  let clientId = conv.client_id;
  let companyName: string | null = null;
  if (!leadId || !clientId) {
    const lead = crm.leads.find((l) =>
      whatsappSamePhone(l.phone, conv.contact_phone));
    const client = crm.clients.find((c) =>
      whatsappSamePhone(c.phone, conv.contact_phone));
    if (!leadId && lead) {
      leadId = lead.id as string;
      companyName = (lead.company_name as string) ?? null;
    }
    if (!clientId && client) {
      clientId = client.id as string;
      companyName = companyName
        ?? ((client.company_name as string) ?? null);
      if (!leadId && client.lead_id) leadId = client.lead_id as string;
    }
  }
  let contractClosed = false;
  let paymentConfirmed = false;
  let paymentPending = false;
  if (leadId || clientId) {
    const contractQuery = db.from("contracts")
      .select("id,status").eq("status", "fechado").limit(1);
    const { data: contracts } = clientId
      ? await contractQuery.eq("client_id", clientId)
      : await contractQuery.eq("lead_id", leadId as string);
    contractClosed = (contracts ?? []).length > 0;

    const paymentQuery = db.from("expansion_payments")
      .select("state,origin").limit(50);
    const { data: payments } = clientId
      ? await paymentQuery.eq("client_id", clientId)
      : await paymentQuery.eq("lead_id", leadId as string);
    for (const p of payments ?? []) {
      if (p.state === "confirmado") paymentConfirmed = true;
      if (p.state === "pendente"
        || p.state === "aguardando_conferencia") paymentPending = true;
    }
    if (clientId) {
      const { data: charges } = await db.from("charges")
        .select("state").eq("client_id", clientId).limit(50);
      for (const c of charges ?? []) {
        if (c.state === "pendente" || c.state === "vencida"
          || c.state === "parcial") paymentPending = true;
        if (c.state === "paga") paymentConfirmed = true;
      }
      const { data: subs } = await db.from("cakto_subscriptions")
        .select("state").eq("client_id", clientId).limit(20);
      for (const s of subs ?? []) {
        if (s.state === "ativa") paymentConfirmed = true;
        if (s.state === "atrasada") paymentPending = true;
      }
    }
  }
  return {
    leadId, clientId, companyName, contractClosed,
    paymentConfirmed, paymentPending,
    isClient: Boolean(clientId), isLead: Boolean(leadId),
  };
}

/**
 * Reanalisa conversas do dono por regras locais: atualiza etapa,
 * temperatura, resumo (objeção/próximo passo), vínculo CRM e
 * etiquetas do sistema (fila de escrita ao WhatsApp). Conversa
 * pessoal sem vínculo e sem sinal comercial fica como está.
 * Também detecta agendamento pedido nas mensagens recebidas.
 */
export async function reanalyzeWhatsappConversations(
  db: Db, owner: string, conversationIds?: string[],
): Promise<{ analyzed: number; updated: number }> {
  let query = db.from("whatsapp_conversations")
    .select("id,contact_phone,contact_name,company_name,stage,lead_id,client_id,human_takeover,resolved")
    .eq("owner_profile_id", owner).eq("is_group", false)
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .limit(500);
  if (conversationIds?.length) query = query.in("id", conversationIds);
  const { data: conversations, error } = await query;
  if (error || !conversations?.length) {
    return { analyzed: 0, updated: 0 };
  }
  const crm = await loadCrmCache(db);
  let updated = 0;
  for (const raw of conversations) {
    const conv = raw as unknown as ConversationForAnalysis;
    const [{ data: messages }, context] = await Promise.all([
      db.from("whatsapp_messages")
        .select("direction,body,sent_at,created_at,external_id")
        .eq("owner_profile_id", owner)
        .eq("conversation_id", conv.id)
        .order("sent_at", { ascending: false, nullsFirst: false })
        .limit(40),
      analysisContext(db, conv, crm),
    ]);
    const ordered = [...(messages ?? [])].reverse();
    const analysis = analyzeWhatsappConversation(
      ordered.map((m) => ({
        direction: m.direction as "recebida" | "enviada",
        body: m.body as string | null,
      })), context);
    // Agendamento pedido na conversa (mensagem recebida recente).
    for (const m of ordered.slice(-10)) {
      if (m.direction !== "recebida" || !m.body) continue;
      const when = (m.sent_at as string | null)
        ?? (m.created_at as string);
      const request = detectWhatsappScheduleRequest(
        m.body as string, when,
        conv.contact_name ?? conv.company_name);
      if (!request) continue;
      if (new Date(request.scheduledFor).getTime() <= Date.now()) {
        continue;
      }
      const { error: scheduleError } = await db
        .from("whatsapp_schedules").insert({
          owner_profile_id: owner, conversation_id: conv.id,
          scheduled_for: request.scheduledFor,
          message_body: request.messageBody,
          origin: "regras", client_authorized: true,
          authorization_excerpt: request.excerpt,
          source_external_id: (m.external_id as string | null)
            ?? `regras:${conv.id}:${request.scheduledFor}`,
        });
      if (!scheduleError) {
        await audit(db, owner, "agendamento_detectado",
          `Cliente pediu contato: "${request.excerpt}" `
          + `para ${request.scheduledFor}.`, conv.id);
        await notify(db, owner, "whatsapp_agendamento",
          "Agendamento pedido na conversa",
          "O cliente pediu para ser chamado em data/horário "
          + "combinado. Veja na aba WhatsApp Auto.");
      }
    }
    if (!analysis.stage && !context.leadId && !context.clientId) {
      continue;
    }
    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (analysis.stage) {
      patch.stage = analysis.stage;
      patch.temperature = analysis.temperature;
      patch.summary_objection = analysis.objection;
      patch.summary_next_step =
        `${analysis.nextStep} (regras locais: `
        + `${analysis.signals.join("; ") || "sem sinal comercial"})`;
      if (analysis.stage === "fechado") {
        patch.closed_at = new Date().toISOString();
      }
    }
    if (context.leadId && !conv.lead_id) patch.lead_id = context.leadId;
    if (context.clientId && !conv.client_id) {
      patch.client_id = context.clientId;
    }
    if (context.companyName && !conv.company_name) {
      patch.company_name = context.companyName;
    }
    await db.from("whatsapp_conversations").update(patch)
      .eq("id", conv.id).eq("owner_profile_id", owner);
    for (const tag of analysis.tags) {
      await queueSystemTag(db, owner, conv.id, tag, true, "regras");
    }
    await refreshConversationTags(db, owner, conv.id);
    updated += 1;
  }
  return { analyzed: conversations.length, updated };
}

/**
 * Agendamentos vencidos: piloto vira sugerida para aprovação;
 * fora do piloto só dispara com autorização registrada do
 * cliente (entra aprovada na fila do worker); sem autorização
 * ou em emergência, só notifica o dono. Chamado no poll do
 * worker (GET da ponte) — sem worker, nada dispara sozinho.
 */
export async function processDueWhatsappSchedules(
  db: Db, owner: string,
): Promise<{ processed: number }> {
  const now = new Date().toISOString();
  const { data: due, error } = await db.from("whatsapp_schedules")
    .select("id,conversation_id,message_body,client_authorized,authorization_excerpt")
    .eq("owner_profile_id", owner).eq("status", "agendado")
    .lte("scheduled_for", now)
    .order("scheduled_for", { ascending: true }).limit(20);
  if (error || !due?.length) return { processed: 0 };
  const { data: settings } = await db.from("whatsapp_settings")
    .select("pilot_approval,emergency_paused")
    .eq("owner_profile_id", owner).maybeSingle();
  let processed = 0;
  for (const schedule of due) {
    const decision = whatsappScheduleDueAction({
      pilotApproval: settings?.pilot_approval ?? true,
      emergencyPaused: settings?.emergency_paused ?? false,
      clientAuthorized: Boolean(schedule.client_authorized),
    });
    if (decision === "notificar") {
      await db.from("whatsapp_schedules").update({
        status: "notificado", notified_at: now,
        updated_at: now,
      }).eq("id", schedule.id).eq("owner_profile_id", owner)
        .eq("status", "agendado");
      await notify(db, owner, "whatsapp_agendamento",
        "Horário do agendamento chegou",
        "Sem autorização registrada do cliente (ou emergência "
        + "ligada), nenhuma mensagem foi enviada. "
        + "Veja a conversa no WhatsApp IA.",
        schedule.conversation_id as string, true);
      await audit(db, owner, "agendamento_notificado",
        "Horário chegou; só o dono foi avisado.",
        schedule.conversation_id as string);
      processed += 1;
      continue;
    }
    const { data: message, error: messageError } = await db
      .from("whatsapp_messages").insert({
        owner_profile_id: owner,
        conversation_id: schedule.conversation_id,
        direction: "enviada", kind: "texto",
        body: schedule.message_body, sender: "ia",
        status: decision === "sugerir" ? "sugerida" : "aprovada",
        approved_by: decision === "enviar" ? owner : null,
        approved_at: decision === "enviar" ? now : null,
      }).select("id").single();
    if (messageError || !message) continue;
    await db.from("whatsapp_schedules").update({
      status: decision === "sugerir"
        ? "aguardando_aprovacao" : "aprovado",
      message_id: message.id, updated_at: now,
    }).eq("id", schedule.id).eq("owner_profile_id", owner)
      .eq("status", "agendado");
    await notify(db, owner, "whatsapp_agendamento",
      decision === "sugerir"
        ? "Agendamento aguardando sua aprovação"
        : "Agendamento autorizado na fila de envio",
      decision === "sugerir"
        ? "A mensagem combinada está pronta na aba para aprovar."
        : "Cliente autorizou na conversa; a mensagem combinada "
          + "entrou na fila do worker.",
      schedule.conversation_id as string, decision === "sugerir");
    await audit(db, owner,
      decision === "sugerir"
        ? "agendamento_sugerido" : "agendamento_autorizado",
      schedule.authorization_excerpt
        ? `Autorização: "${schedule.authorization_excerpt}"`
        : "Sem trecho de autorização registrado.",
      schedule.conversation_id as string);
    processed += 1;
  }
  return { processed };
}
