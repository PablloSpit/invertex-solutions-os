import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import {
  DEFAULT_WHATSAPP_SETTINGS, WHATSAPP_TAG_COLORS,
  WHATSAPP_TAG_LABELS, clampTemperature, normalizeTags,
  normalizeWhatsappScripts, whatsappFileError, whatsappFileExtension,
  whatsappFileKind,
  type WhatsappLabelSyncState, type WhatsappMessageKind,
  type WhatsappMessageStatus, type WhatsappScheduleStatus,
  type WhatsappSender, type WhatsappSessionStatus, type WhatsappSettings,
  type WhatsappStage, type WhatsappSyncRequestStatus,
  type WhatsappTag,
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
  pairing_code: string | null; pairing_code_expires_at: string | null;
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
  media_path?: string | null; media_mime?: string | null;
  media_name?: string | null; media_signed_url?: string | null;
  created_at: string;
}
export interface WhatsappAudioRow {
  id: string; title: string; context: string;
  file_url: string | null; duration_seconds: number | null;
  /** Endereço para ouvir: link antigo ou arquivo assinado do bucket. */
  play_url?: string | null;
  created_at: string;
}
export interface WhatsappLabelRow {
  id: string; external_id: string; name: string;
  color: number | null; deleted: boolean;
  origin: "whatsapp" | "sistema"; system_tag: WhatsappTag | null;
}
export interface WhatsappConversationLabelRow {
  id: string; conversation_id: string; label_id: string;
  origin: string; sync_state: WhatsappLabelSyncState;
}
export interface WhatsappScheduleRow {
  id: string; conversation_id: string; scheduled_for: string;
  message_body: string; status: WhatsappScheduleStatus;
  origin: "regras" | "dono"; client_authorized: boolean;
  authorization_excerpt: string | null; created_at: string;
}
export interface WhatsappSyncRequestRow {
  id: string; status: WhatsappSyncRequestStatus;
  detail: string | null; conversations_analyzed: number;
  requested_at: string; finished_at: string | null;
}
export interface WhatsappAutoData {
  session: WhatsappSessionRow | null;
  settings: WhatsappSettings;
  conversations: WhatsappConversationRow[];
  messages: WhatsappMessageRow[];
  audios: WhatsappAudioRow[];
  labels: WhatsappLabelRow[];
  conversationLabels: WhatsappConversationLabelRow[];
  schedules: WhatsappScheduleRow[];
  syncRequest: WhatsappSyncRequestRow | null;
  /** Migration 060 aplicada (etiquetas/sync/agenda disponíveis). */
  labelsReady: boolean;
  slotSessions: { slot: number; status: string; phone: string | null }[];
  slotOrder: number[];
  slotProxy: { proxyType: string; host: string; port: number; username: string | null; hasPassword: boolean } | null;
}
export const EMPTY_WHATSAPP_AUTO: WhatsappAutoData = {
  session: null, settings: DEFAULT_WHATSAPP_SETTINGS,
  conversations: [], messages: [], audios: [],
  labels: [], conversationLabels: [], schedules: [],
  syncRequest: null, labelsReady: false, slotSessions: [],
  slotOrder: [1,2,3,4,5,6,7,8,9,10], slotProxy: null,
};


export function normalizeSlotOrderValue(raw: unknown): number[] {
  const base = [1,2,3,4,5,6,7,8,9,10];
  if (!Array.isArray(raw)) return base;
  const seen = new Set<number>(); const out: number[] = [];
  for (const v of raw) { const n = Number(v);
    if (n >= 1 && n <= 10 && !seen.has(n)) { seen.add(n); out.push(n); } }
  for (const n of base) if (!seen.has(n)) out.push(n);
  return out;
}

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

  /** Guarda na pasta do dono, no bucket privado. */
  async function uploadFile(
    owner: string, folder: "envio" | "audios", file: File,
  ): Promise<{ path: string } | { error: string }> {
    const problem = whatsappFileError(file);
    if (problem) return { error: problem };
    const path = `${owner}/${folder}/${crypto.randomUUID()}.${whatsappFileExtension(file.type)}`;
    const { error } = await client!.storage.from("whatsapp-media")
      .upload(path, file, { contentType: file.type });
    return error
      ? { error: "O arquivo não foi enviado. Tente de novo." } : { path };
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
    async load(slot = 1): Promise<WhatsappResult<WhatsappAutoData>> {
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
        .select("id,status,phone,connected_at,expires_at,qr_code,qr_expires_at,pairing_code,pairing_code_expires_at,last_seen_at")
        .eq("owner_profile_id", owner).eq("slot", slot).maybeSingle();
      if (session.error) {
        const qrOnly = await client.from("whatsapp_sessions")
          .select("id,status,phone,connected_at,expires_at,qr_code,qr_expires_at,last_seen_at")
          .eq("owner_profile_id", owner).maybeSingle();
        if (!qrOnly.error) {
          session = { ...qrOnly, data: qrOnly.data ? {
            ...qrOnly.data, pairing_code: null,
            pairing_code_expires_at: null } : null } as unknown as typeof session;
        }
      }
      if (session.error) {
        const basic = await client.from("whatsapp_sessions")
          .select("id,status,phone,connected_at,expires_at")
          .eq("owner_profile_id", owner).maybeSingle();
        session = {
          ...basic,
          data: basic.data ? {
            ...basic.data, qr_code: null, qr_expires_at: null,
            pairing_code: null, pairing_code_expires_at: null,
            last_seen_at: null,
          } : null,
        } as typeof session;
      }
      const [settings, conversations, messages, audios] =
        await Promise.all([
          client.from("whatsapp_settings")
            .select("pilot_approval,emergency_paused,delay_seconds,hourly_limit,monthly_ai_cap_cents,tone,scripts,slot_order")
            .eq("owner_profile_id", owner).maybeSingle()
            .then(async (r) => r.error
              ? client.from("whatsapp_settings")
                .select("pilot_approval,emergency_paused,delay_seconds,hourly_limit,monthly_ai_cap_cents,tone,scripts")
                .eq("owner_profile_id", owner).maybeSingle()
              : r),
          // Painel completo (059): todas as conversas por última
          // mensagem. Antes da 059, lê sem as colunas novas.
          client.from("whatsapp_conversations")
            .select("id,contact_name,contact_phone,company_name,city,stage,temperature,tags,human_takeover,resolved,waiting_owner,waiting_client,summary_pain,summary_budget,summary_objection,summary_next_step,lead_id,client_id,external_jid,is_group,unread_count,last_message_preview,avatar_url,last_message_at,closed_at,created_at")
            .eq("owner_profile_id", owner).eq("slot", slot).eq("is_group", false)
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
            .select("id,conversation_id,direction,kind,body,transcription,sender,status,sent_at,participant_name,read_at,delivered_at,media_path,media_mime,media_name,created_at")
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
      // Etiquetas/sincronização/agenda (060): antes da migration a
      // aba segue funcionando e a tela rotula como aguardando 060.
      const [labels, conversationLabels, schedules, syncRequest] =
        await Promise.all([
          client.from("whatsapp_labels")
            .select("id,external_id,name,color,deleted,origin,system_tag")
            .eq("owner_profile_id", owner).eq("deleted", false)
            .order("name").limit(200),
          client.from("whatsapp_conversation_labels")
            .select("id,conversation_id,label_id,origin,sync_state")
            .eq("owner_profile_id", owner).limit(2000),
          client.from("whatsapp_schedules")
            .select("id,conversation_id,scheduled_for,message_body,status,origin,client_authorized,authorization_excerpt,created_at")
            .eq("owner_profile_id", owner)
            .order("scheduled_for", { ascending: true }).limit(200),
          client.from("whatsapp_sync_requests")
            .select("id,status,detail,conversations_analyzed,requested_at,finished_at")
            .eq("owner_profile_id", owner)
            .order("requested_at", { ascending: false }).limit(1)
            .maybeSingle(),
        ]);
      const labelsReady = !labels.error && !conversationLabels.error
        && !schedules.error && !syncRequest.error;
      const slotSessionsRes = await client.from("whatsapp_sessions")
        .select("slot,status,phone").eq("owner_profile_id", owner)
        .order("slot").limit(10);
      const slotSessions = (slotSessionsRes.data ?? []) as { slot: number; status: string; phone: string | null }[];
      const proxyRes = await client.from("whatsapp_slot_proxies")
        .select("proxy_type,host,port,username,password")
        .eq("owner_profile_id", owner).eq("slot", slot).maybeSingle()
        .then((r) => r, () => ({ data: null }));
      const pr = proxyRes.data as { proxy_type: string; host: string; port: number; username: string | null; password: string | null } | null;
      const slotProxy = pr ? { proxyType: pr.proxy_type, host: pr.host, port: pr.port, username: pr.username, hasPassword: Boolean(pr.password) } : null;
      // Apagada no WhatsApp some da conversa. Antes da atualização 067 a
      // consulta falha e nada é escondido.
      const { data: deletedRows } = await client.from("whatsapp_messages")
        .select("id").eq("owner_profile_id", owner)
        .not("deleted_at", "is", null)
        .order("deleted_at", { ascending: false }).limit(1000);
      const deletedIds = new Set(((deletedRows ?? []) as { id: string }[])
        .map((m) => m.id));
      // URL assinada da mídia (bucket privado, só dono via RLS).
      const audioRows = (audios.data ?? []) as WhatsappAudioRow[];
      const isLink = (value: string) => /^https?:\/\//i.test(value);
      const mediaPaths = [...new Set([
        ...((messages.data ?? []) as WhatsappMessageRow[])
          .map((m) => m.media_path),
        ...audioRows.map((a) => a.file_url && !isLink(a.file_url)
          ? a.file_url : null),
      ].filter(Boolean) as string[])];
      const signedByPath = new Map<string, string>();
      if (mediaPaths.length) {
        const { data: signed } = await client.storage
          .from("whatsapp-media")
          .createSignedUrls(mediaPaths, 3600);
        for (const item of signed ?? []) {
          if (item.path && item.signedUrl) {
            signedByPath.set(item.path, item.signedUrl);
          }
        }
      }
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
            WhatsappConversationRow[])
            // Só conversa real: com última mensagem, prévia ou
            // mensagem gravada. Contato sem conversa sai da lista
            // e das contagens.
            .filter((c) => c.last_message_at
              || c.last_message_preview
              || ((messages.data ?? []) as WhatsappMessageRow[])
                .some((m) => m.conversation_id === c.id))
            .map((c) => ({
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
            WhatsappMessageRow[])].filter((m) => !deletedIds.has(m.id))
            .reverse().map((m) => ({
              ...m,
              sent_at: m.sent_at ?? null,
              participant_name: m.participant_name ?? null,
              read_at: m.read_at ?? null,
              delivered_at: m.delivered_at ?? null,
              media_path: m.media_path ?? null,
              media_mime: m.media_mime ?? null,
              media_name: m.media_name ?? null,
              media_signed_url: m.media_path
                ? signedByPath.get(m.media_path) ?? null : null,
            })),
          audios: audioRows.map((a) => ({
            ...a,
            play_url: a.file_url
              ? isLink(a.file_url) ? a.file_url
                : signedByPath.get(a.file_url) ?? null
              : null,
          })),
          labels: labelsReady
            ? (labels.data ?? []) as WhatsappLabelRow[] : [],
          conversationLabels: labelsReady
            ? (conversationLabels.data ?? []) as
              WhatsappConversationLabelRow[] : [],
          schedules: labelsReady
            ? (schedules.data ?? []) as WhatsappScheduleRow[] : [],
          syncRequest: labelsReady
            ? (syncRequest.data as WhatsappSyncRequestRow | null)
              ?? null : null,
          labelsReady, slotSessions, slotProxy,
          slotOrder: normalizeSlotOrderValue(
            (s as { slot_order?: unknown } | null)?.slot_order),
        },
      };
    },

    /** Registra a intenção de conectar; o QR real é do worker. */
    async requestConnection(slot = 1): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      const current = await client.from("whatsapp_sessions")
        .select("status").eq("owner_profile_id", owner).eq("slot", slot).maybeSingle();
      if (current.data?.status === "conectado") return {};
      const { error } = await client.from("whatsapp_sessions").upsert({
        owner_profile_id: owner, slot, status: "aguardando_conexao",
        updated_at: new Date().toISOString(),
      }, { onConflict: "owner_profile_id,slot" });
      if (error) return { error: friendlyError(error.message) };
      await audit(owner, "conexao_solicitada",
        "Aguardando o QR Code do worker.");
      return {};
    },

    /** Pede código de pareamento: worker gera e posta de volta. */
    async requestPairingCode(phone: string, slot = 1): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const digits = phone.replace(/\D/g, "");
      const full = digits.length === 10 || digits.length === 11
        ? `55${digits}` : digits;
      if (full.length < 12 || full.length > 15) {
        return { error: "Digite o número com DDD, ex.: 12 98852-6733." };
      }
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      const current = await client.from("whatsapp_sessions")
        .select("status").eq("owner_profile_id", owner).eq("slot", slot).maybeSingle();
      if (current.data?.status === "conectado") return {};
      const { error } = await client.from("whatsapp_sessions").upsert({
        owner_profile_id: owner, slot, status: "aguardando_conexao",
        pairing_phone: full, pairing_code: null,
        pairing_code_expires_at: null,
        pairing_requested_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, { onConflict: "owner_profile_id,slot" });
      if (error) {
        return { error: /pairing|schema cache/i.test(error.message)
          ? "Código de pareamento aguarda a atualização 062 do banco."
          : friendlyError(error.message) };
      }
      await audit(owner, "pareamento_solicitado",
        "Aguardando o código do worker.");
      return {};
    },

    /** Ordem visual das telinhas por dono (migration 064). */
    async saveSlotOrder(order: number[]): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      const clean = normalizeSlotOrderValue(order);
      const { error } = await client.from("whatsapp_settings")
        .upsert({ owner_profile_id: owner, slot_order: clean,
          updated_at: new Date().toISOString() },
          { onConflict: "owner_profile_id" });
      if (error) return { error: /slot_order|schema cache/i.test(error.message)
        ? "Ordem salva neste aparelho; sincroniza após a atualização 064 do banco."
        : friendlyError(error.message) };
      return {};
    },

    async saveSlotProxy(slot: number, proxy: { proxyType: string; host: string; port: number; username: string; password: string } | null): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      if (!proxy) {
        const { error } = await client.from("whatsapp_slot_proxies").delete()
          .eq("owner_profile_id", owner).eq("slot", slot);
        return error ? { error: friendlyError(error.message) } : {};
      }
      const host = proxy.host.trim();
      if (!host || !(proxy.port >= 1 && proxy.port <= 65535))
        return { error: "Informe endereço e porta válidos do proxy." };
      const row: Record<string, unknown> = {
        owner_profile_id: owner, slot,
        proxy_type: ["http","https","socks5"].includes(proxy.proxyType) ? proxy.proxyType : "http",
        host, port: Math.round(proxy.port),
        username: proxy.username.trim() || null,
        updated_at: new Date().toISOString(),
      };
      if (proxy.password) row.password = proxy.password;
      const { error } = await client.from("whatsapp_slot_proxies")
        .upsert(row, { onConflict: "owner_profile_id,slot" });
      if (error) return { error: /whatsapp_slot_proxies|schema cache/i.test(error.message)
        ? "Proxy aguarda a atualização 065 do banco." : friendlyError(error.message) };
      await audit(owner, "proxy_painel_salvo", `Painel ${slot}: proxy configurado.`);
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
        { onConflict: "owner_profile_id,slot" });
      if (error && /scripts|schema cache/i.test(error.message)) {
        const retry = await client.from("whatsapp_settings")
          .upsert(payload, { onConflict: "owner_profile_id,slot" });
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

    /** Arquivo ou áudio do dono: guarda no bucket e entra na fila. */
    async sendFile(conversationId: string, file: File, caption: string):
      Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      const upload = await uploadFile(owner, "envio", file);
      if ("error" in upload) return { error: upload.error };
      const kind = whatsappFileKind(file.type);
      const { error } = await client.from("whatsapp_messages").insert({
        owner_profile_id: owner, conversation_id: conversationId,
        direction: "enviada", kind,
        body: caption.trim() || `[${kind === "audio" ? "áudio" : kind}]`,
        media_path: upload.path, media_mime: file.type,
        media_size: file.size, media_name: file.name.slice(0, 200),
        sender: "humano", status: "aprovada",
        approved_by: owner, approved_at: new Date().toISOString(),
      });
      if (error) return { error: friendlyError(error.message) };
      await audit(owner, "resposta_manual",
        "Dono enviou arquivo pela conversa.", conversationId);
      return {};
    },

    /** Botão Sincronizar: registra o pedido; worker executa. */
    async requestSync(): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      const { data: open } = await client
        .from("whatsapp_sync_requests").select("id")
        .eq("owner_profile_id", owner)
        .in("status", ["pendente", "em_execucao"]).limit(1)
        .maybeSingle();
      if (open) return {};
      const { error } = await client
        .from("whatsapp_sync_requests")
        .insert({ owner_profile_id: owner });
      if (error) {
        return { error: /whatsapp_sync|relation|schema cache/i
          .test(error.message)
          ? "Sincronização aguarda a atualização 060 do banco."
          : friendlyError(error.message) };
      }
      await audit(owner, "sincronizacao_pedida",
        "Botão Sincronizar acionado na aba/flutuante.");
      return {};
    },

    async cancelSchedule(id: string): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      const { error } = await client.from("whatsapp_schedules")
        .update({ status: "cancelado",
          updated_at: new Date().toISOString() })
        .eq("id", id).eq("owner_profile_id", owner)
        .in("status", ["agendado", "aguardando_aprovacao"]);
      if (error) return { error: friendlyError(error.message) };
      await audit(owner, "agendamento_cancelado",
        "Dono cancelou o agendamento.");
      return {};
    },

    /** Agendamento manual do dono (sem autorização do cliente). */
    async createSchedule(input: {
      conversationId: string; scheduledFor: string; messageBody: string;
    }): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      if (!input.messageBody.trim()) {
        return { error: "Escreva a mensagem combinada." };
      }
      if (new Date(input.scheduledFor).getTime() <= Date.now()) {
        return { error: "Escolha uma data/horário no futuro." };
      }
      const { error } = await client.from("whatsapp_schedules")
        .insert({
          owner_profile_id: owner,
          conversation_id: input.conversationId,
          scheduled_for: input.scheduledFor,
          message_body: input.messageBody.trim(),
          origin: "dono", client_authorized: false,
        });
      if (error) return { error: friendlyError(error.message) };
      await audit(owner, "agendamento_criado",
        "Dono criou agendamento manual.", input.conversationId);
      return {};
    },

    /**
     * Etiqueta oficial do sistema numa conversa: entra na fila de
     * escrita ao WhatsApp (pendente até o worker confirmar).
     */
    async toggleSystemTag(
      conversationId: string, tag: WhatsappTag, apply: boolean,
    ): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      let { data: label } = await client.from("whatsapp_labels")
        .select("id").eq("owner_profile_id", owner)
        .eq("system_tag", tag).maybeSingle();
      if (!label) {
        const byName = await client.from("whatsapp_labels")
          .select("id").eq("owner_profile_id", owner)
          .ilike("name", WHATSAPP_TAG_LABELS[tag])
          .eq("deleted", false).limit(1).maybeSingle();
        label = byName.data;
        if (label) {
          await client.from("whatsapp_labels").update({
            system_tag: tag,
            updated_at: new Date().toISOString(),
          }).eq("id", label.id).eq("owner_profile_id", owner);
        }
      }
      if (!label) {
        const created = await client.from("whatsapp_labels").insert({
          owner_profile_id: owner, external_id: String(Date.now()),
          name: WHATSAPP_TAG_LABELS[tag],
          color: WHATSAPP_TAG_COLORS[tag],
          origin: "sistema", system_tag: tag,
        }).select("id").single();
        if (created.error || !created.data) {
          return { error: /whatsapp_labels|relation|schema cache/i
            .test(created.error?.message ?? "")
            ? "Etiquetas aguardam a atualização 060 do banco."
            : friendlyError(created.error?.message ?? "") };
        }
        label = created.data;
      }
      const now = new Date().toISOString();
      const { error } = apply
        ? await client.from("whatsapp_conversation_labels").upsert({
            owner_profile_id: owner,
            conversation_id: conversationId, label_id: label.id,
            origin: "dono", sync_state: "pendente_envio",
            sync_detail: null, updated_at: now,
          }, { onConflict: "conversation_id,label_id" })
        : await client.from("whatsapp_conversation_labels")
          .update({ sync_state: "pendente_remocao", origin: "dono",
            sync_detail: null, updated_at: now })
          .eq("owner_profile_id", owner)
          .eq("conversation_id", conversationId)
          .eq("label_id", label.id);
      if (error) return { error: friendlyError(error.message) };
      await audit(owner, apply ? "etiqueta_aplicada" : "etiqueta_removida",
        `${WHATSAPP_TAG_LABELS[tag]} (aguardando o worker aplicar `
        + "no WhatsApp).", conversationId);
      return {};
    },

    async addAudio(input: {
      title: string; context: string; file: File | null;
      durationSeconds: number | null;
    }): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      if (!input.title.trim()) return { error: "Dê um título ao áudio." };
      if (!input.file) return { error: "Grave ou escolha o áudio." };
      if (!input.file.type.startsWith("audio/")) {
        return { error: "Escolha um arquivo de áudio." };
      }
      const upload = await uploadFile(owner, "audios", input.file);
      if ("error" in upload) return { error: upload.error };
      const { error } = await client.from("whatsapp_audio_bank").insert({
        owner_profile_id: owner, title: input.title.trim(),
        context: input.context.trim(),
        file_url: upload.path,
        duration_seconds: input.durationSeconds,
      });
      if (error) return { error: friendlyError(error.message) };
      await audit(owner, "audio_cadastrado", input.title.trim());
      return {};
    },
  };
}
