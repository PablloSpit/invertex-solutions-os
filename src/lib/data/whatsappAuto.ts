import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import {
  DEFAULT_WHATSAPP_SETTINGS, clampTemperature, normalizeTags,
  normalizeWhatsappScripts,
  type WhatsappMessageKind, type WhatsappMessageStatus,
  type WhatsappSender, type WhatsappSessionStatus, type WhatsappSettings,
  type WhatsappStage, type WhatsappTag,
} from "@/lib/domain/whatsapp-auto";

/**
 * Dados da Aba WhatsApp Auto (Fase 1). Tudo no Supabase real com RLS
 * por dono: cada sócio só lê e grava o que é dele. Sem migration 056
 * aplicada, a leitura devolve erro curto em português e a tela mostra
 * estado honesto — nenhum dado fictício, nenhuma conexão simulada.
 */

export interface WhatsappResult<T> {
  data: T; configured: boolean; error?: string;
}
const NOT_CONFIGURED =
  "Conexão não configurada neste ambiente: nada foi lido nem salvo.";
const NOT_READY =
  "A aba ainda não foi liberada no banco. Aplique a atualização 056 e recarregue.";

function friendlyError(message: string): string {
  if (/whatsapp_|relation|does not exist|schema cache/i.test(message)) {
    return NOT_READY;
  }
  return "Não deu para concluir agora. Tente de novo.";
}

export interface WhatsappSessionRow {
  id: string; status: WhatsappSessionStatus; phone: string | null;
  connected_at: string | null; expires_at: string | null;
  qr_code: string | null; qr_expires_at: string | null;
  last_seen_at: string | null;
}
export interface WhatsappConversationRow {
  id: string; contact_name: string | null; contact_phone: string;
  company_name: string | null; city: string | null;
  stage: WhatsappStage; temperature: number; tags: WhatsappTag[];
  human_takeover: boolean; resolved: boolean;
  waiting_owner: boolean; waiting_client: boolean;
  summary_pain: string | null; summary_budget: string | null;
  summary_objection: string | null; summary_next_step: string | null;
  lead_id: string | null; client_id: string | null;
  external_jid: string | null; is_group: boolean;
  unread_count: number; last_message_preview: string | null;
  avatar_url: string | null;
  last_message_at: string | null; closed_at: string | null;
  created_at: string;
}
export interface WhatsappMessageRow {
  id: string; conversation_id: string;
  direction: "recebida" | "enviada"; kind: WhatsappMessageKind;
  body: string | null; transcription: string | null;
  sender: WhatsappSender; status: WhatsappMessageStatus;
  sent_at: string | null; participant_name: string | null;
  read_at: string | null; delivered_at: string | null;
  created_at: string;
}
export interface WhatsappAudioRow {
  id: string; title: string; context: string;
  file_url: string | null; duration_seconds: number | null;
  created_at: string;
}
export interface WhatsappAutoData {
  session: WhatsappSessionRow | null;
  settings: WhatsappSettings;
  conversations: WhatsappConversationRow[];
  messages: WhatsappMessageRow[];
  audios: WhatsappAudioRow[];
}
export const EMPTY_WHATSAPP_AUTO: WhatsappAutoData = {
  session: null, settings: DEFAULT_WHATSAPP_SETTINGS,
  conversations: [], messages: [], audios: [],
};


/** Painel sem grupo/@lid e sem duplicada por telefone (fica a mais recente). */
export function dedupeWhatsappConversations(
  rows: WhatsappConversationRow[],
): WhatsappConversationRow[] {
  const byPhone = new Map<string, WhatsappConversationRow>();
  for (const c of rows) {
    if (c.is_group) continue;
    if (c.external_jid && !c.external_jid.endsWith("@s.whatsapp.net")) {
      continue;
    }
    const phone = c.contact_phone.replace(/\D/g, "");
    if (!phone) continue;
    const current = byPhone.get(phone);
    const when = c.last_message_at ?? c.created_at;
    const currentWhen = current?.last_message_at ?? current?.created_at;
    if (!current || (when && (!currentWhen || when > currentWhen))) {
      byPhone.set(phone, c);
    }
  }
  return [...byPhone.values()].sort((a, b) =>
    (b.last_message_at ?? b.created_at)
      .localeCompare(a.last_message_at ?? a.created_at));
}

export function createWhatsappAutoData(
  client: SupabaseClient | null = createClient(),
) {
  async function ownerId(): Promise<string | null> {
    if (!client) return null;
    const { data } = await client.auth.getUser();
    return data.user?.id ?? null;
  }

  async function audit(
    owner: string, action: string, detail: string,
    conversationId?: string | null,
  ) {
    if (!client) return;
    await client.from("whatsapp_audit").insert({
      owner_profile_id: owner, conversation_id: conversationId ?? null,
      action, detail,
    });
  }

  return {
    async load(): Promise<WhatsappResult<WhatsappAutoData>> {
      if (!client) {
        return { data: EMPTY_WHATSAPP_AUTO, configured: false };
      }
      const owner = await ownerId();
      if (!owner) {
        return {
          data: EMPTY_WHATSAPP_AUTO, configured: true,
          error: "Sessão expirada. Entre de novo.",
        };
      }
      // QR na aba (migration 057). Antes dela, lê sem as colunas do QR
      // em vez de derrubar a aba inteira.
      let session = await client.from("whatsapp_sessions")
        .select("id,status,phone,connected_at,expires_at,qr_code,qr_expires_at,last_seen_at")
        .eq("owner_profile_id", owner).maybeSingle();
      if (session.error) {
        const basic = await client.from("whatsapp_sessions")
          .select("id,status,phone,connected_at,expires_at")
          .eq("owner_profile_id", owner).maybeSingle();
        session = {
          ...basic,
          data: basic.data ? {
            ...basic.data, qr_code: null, qr_expires_at: null,
            last_seen_at: null,
          } : null,
        } as typeof session;
      }
      const [settings, conversations, messages, audios] =
        await Promise.all([
          client.from("whatsapp_settings")
            .select("pilot_approval,emergency_paused,delay_seconds,hourly_limit,monthly_ai_cap_cents,tone,scripts")
            .eq("owner_profile_id", owner).maybeSingle()
            .then(async (r) => r.error
              ? client.from("whatsapp_settings")
                .select("pilot_approval,emergency_paused,delay_seconds,hourly_limit,monthly_ai_cap_cents,tone")
                .eq("owner_profile_id", owner).maybeSingle()
              : r),
          // Painel completo (059): todas as conversas por última
          // mensagem. Antes da 059, lê sem as colunas novas.
          client.from("whatsapp_conversations")
            .select("id,contact_name,contact_phone,company_name,city,stage,temperature,tags,human_takeover,resolved,waiting_owner,waiting_client,summary_pain,summary_budget,summary_objection,summary_next_step,lead_id,client_id,external_jid,is_group,unread_count,last_message_preview,avatar_url,last_message_at,closed_at,created_at")
            .eq("owner_profile_id", owner).eq("is_group", false)
            .order("last_message_at", { ascending: false, nullsFirst: false })
            .limit(500)
            .then(async (r) => r.error
              ? client.from("whatsapp_conversations")
                .select("id,contact_name,contact_phone,company_name,city,stage,temperature,tags,human_takeover,resolved,waiting_owner,waiting_client,summary_pain,summary_budget,summary_objection,summary_next_step,lead_id,client_id,last_message_at,closed_at,created_at")
                .eq("owner_profile_id", owner)
                .order("last_message_at",
                  { ascending: false, nullsFirst: false })
                .limit(500)
              : r),
          client.from("whatsapp_messages")
            .select("id,conversation_id,direction,kind,body,transcription,sender,status,sent_at,participant_name,read_at,delivered_at,created_at")
            .eq("owner_profile_id", owner)
            .order("sent_at", { ascending: false, nullsFirst: false })
            .limit(3000)
            .then(async (r) => r.error
              ? client.from("whatsapp_messages")
                .select("id,conversation_id,direction,kind,body,transcription,sender,status,created_at")
                .eq("owner_profile_id", owner)
                .order("created_at", { ascending: false }).limit(3000)
              : r),
          client.from("whatsapp_audio_bank")
            .select("id,title,context,file_url,duration_seconds,created_at")
            .eq("owner_profile_id", owner)
            .order("created_at", { ascending: false }).limit(200),
        ]);
      const failed = [session, settings, conversations, messages, audios]
        .find((r) => r.error);
      if (failed?.error) {
        return {
          data: EMPTY_WHATSAPP_AUTO, configured: true,
          error: friendlyError(failed.error.message),
        };
      }
      const s = settings.data;
      return {
        configured: true,
        data: {
          session: (session.data as WhatsappSessionRow | null) ?? null,
          settings: s ? {
            pilotApproval: s.pilot_approval,
            emergencyPaused: s.emergency_paused,
            delaySeconds: s.delay_seconds,
            hourlyLimit: s.hourly_limit,
            monthlyAiCapCents: s.monthly_ai_cap_cents,
            tone: s.tone ?? "",
            scripts: normalizeWhatsappScripts(
              (s as { scripts?: unknown }).scripts),
          } : DEFAULT_WHATSAPP_SETTINGS,
          // Só individual real, sem duplicar por telefone: grupo e
          // @lid antigos somem da aba mesmo antes da limpeza no banco.
          conversations: dedupeWhatsappConversations(
            ((conversations.data ?? []) as
            WhatsappConversationRow[]).map((c) => ({
              ...c,
              external_jid: c.external_jid ?? null,
              is_group: c.is_group ?? false,
              unread_count: c.unread_count ?? 0,
              last_message_preview: c.last_message_preview ?? null,
              avatar_url: c.avatar_url ?? null,
              temperature: clampTemperature(c.temperature),
              tags: normalizeTags(c.tags),
            }))),
          messages: [...((messages.data ?? []) as
            WhatsappMessageRow[])].reverse().map((m) => ({
              ...m,
              sent_at: m.sent_at ?? null,
              participant_name: m.participant_name ?? null,
              read_at: m.read_at ?? null,
              delivered_at: m.delivered_at ?? null,
            })),
          audios: (audios.data ?? []) as WhatsappAudioRow[],
        },
      };
    },

    /** Registra a intenção de conectar; o QR real é do worker. */
    async requestConnection(): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      const current = await client.from("whatsapp_sessions")
        .select("status").eq("owner_profile_id", owner).maybeSingle();
      if (current.data?.status === "conectado") return {};
      const { error } = await client.from("whatsapp_sessions").upsert({
        owner_profile_id: owner, status: "aguardando_conexao",
        updated_at: new Date().toISOString(),
      }, { onConflict: "owner_profile_id" });
      if (error) return { error: friendlyError(error.message) };
      await audit(owner, "conexao_solicitada",
        "Aguardando o QR Code do worker.");
      return {};
    },

    async saveSettings(
      settings: WhatsappSettings,
    ): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      const payload = {
        owner_profile_id: owner,
        pilot_approval: settings.pilotApproval,
        emergency_paused: settings.emergencyPaused,
        delay_seconds: Math.min(3600, Math.max(0,
          Math.round(settings.delaySeconds) || 0)),
        hourly_limit: Math.min(1000, Math.max(1,
          Math.round(settings.hourlyLimit) || 1)),
        monthly_ai_cap_cents: settings.monthlyAiCapCents,
        tone: settings.tone.trim(),
        updated_at: new Date().toISOString(),
      };
      let { error } = await client.from("whatsapp_settings").upsert(
        { ...payload, scripts: settings.scripts ?? {} },
        { onConflict: "owner_profile_id" });
      if (error && /scripts|schema cache/i.test(error.message)) {
        const retry = await client.from("whatsapp_settings")
          .upsert(payload, { onConflict: "owner_profile_id" });
        if (!retry.error) {
          return { error: "Configurações salvas, mas os scripts "
            + "aguardam a atualização 058 do banco." };
        }
        error = retry.error;
      }
      if (error) return { error: friendlyError(error.message) };
      await audit(owner, "configuracao_salva",
        settings.emergencyPaused ? "Emergência: tudo pausado."
          : settings.pilotApproval ? "Piloto com aprovação prévia."
            : "Resposta automática liberada.");
      return {};
    },

    async updateConversation(
      id: string,
      patch: Partial<Pick<WhatsappConversationRow,
        "human_takeover" | "resolved" | "stage" | "temperature" | "tags">>,
    ): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      const { error } = await client.from("whatsapp_conversations")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("id", id).eq("owner_profile_id", owner);
      if (error) return { error: friendlyError(error.message) };
      await audit(owner, "conversa_atualizada",
        JSON.stringify(patch), id);
      return {};
    },

    /** Decisão do piloto sobre a resposta sugerida. */
    async decideSuggestion(
      messageId: string, conversationId: string,
      decision: "aprovada" | "recusada", editedBody?: string,
    ): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      const patch: Record<string, unknown> = {
        status: decision,
        approved_by: decision === "aprovada" ? owner : null,
        approved_at: decision === "aprovada"
          ? new Date().toISOString() : null,
      };
      if (editedBody !== undefined) patch.body = editedBody;
      const { error } = await client.from("whatsapp_messages")
        .update(patch).eq("id", messageId)
        .eq("owner_profile_id", owner).eq("status", "sugerida");
      if (error) return { error: friendlyError(error.message) };
      await audit(owner, `sugestao_${decision}`,
        editedBody !== undefined ? "Aprovada com edição do dono."
          : `Resposta ${decision} pelo dono.`, conversationId);
      return {};
    },

    /** Resposta manual do dono: entra aprovada para o worker enviar. */
    async sendManual(conversationId: string, body: string):
      Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      if (!body.trim()) return { error: "Escreva a mensagem." };
      const { error } = await client.from("whatsapp_messages").insert({
        owner_profile_id: owner, conversation_id: conversationId,
        direction: "enviada", kind: "texto", body: body.trim(),
        sender: "humano", status: "aprovada",
        approved_by: owner, approved_at: new Date().toISOString(),
      });
      if (error) return { error: friendlyError(error.message) };
      await audit(owner, "resposta_manual",
        "Dono respondeu pela aba.", conversationId);
      return {};
    },

    async addAudio(input: {
      title: string; context: string; fileUrl: string;
    }): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      if (!input.title.trim()) return { error: "Dê um título ao áudio." };
      const { error } = await client.from("whatsapp_audio_bank").insert({
        owner_profile_id: owner, title: input.title.trim(),
        context: input.context.trim(),
        file_url: input.fileUrl.trim() || null,
      });
      if (error) return { error: friendlyError(error.message) };
      await audit(owner, "audio_cadastrado", input.title.trim());
      return {};
    },
  };
}
