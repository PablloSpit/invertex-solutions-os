import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { ensureWhatsappSystemLabel } from "@/lib/data/whatsappLabels";
import {
  DEFAULT_WHATSAPP_SETTINGS, WHATSAPP_NOTICE_BODY,
  WHATSAPP_TAG_LABELS, clampTemperature, isWhatsappNotice, normalizeTags,
  isWhatsappDemoAudio, normalizeWhatsappScripts, whatsappFileError, whatsappFileExtension,
  whatsappFileKind, whatsappPreview,
  type WhatsappLabelSyncState, type WhatsappMessageKind,
  type WhatsappMessageStatus, type WhatsappScheduleStatus,
  type WhatsappSender, type WhatsappSessionStatus, type WhatsappSettings,
  type WhatsappStage, type WhatsappSyncRequestStatus,
  type WhatsappTag,
} from "@/lib/domain/whatsapp-auto";
import {
  whatsappBankImageError, whatsappBankImageExtension,
  whatsappBankImageMime, whatsappBankImageMimeFromName,
  whatsappBankImageSignatureError,
} from "@/lib/domain/whatsapp-image-bank";
import { prepareWhatsappBankImage } from "@/lib/client/whatsappImageSend";
import {
  whatsappBankVideoError, whatsappBankVideoExtension,
  whatsappBankVideoFileMime, whatsappBankVideoSignatureError,
  whatsappVideoSendPlan,
} from "@/lib/domain/whatsapp-video-bank";
import {
  DEFAULT_WHATSAPP_AI_COMMAND, normalizeWhatsappAiCommand,
  type WhatsappAiCommandConfig, type WhatsappMediaKind,
} from "@/lib/domain/whatsapp-ai-command";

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
  slot?: number | null;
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
  media_error?: string | null; transcription_status?: string | null;
  created_at: string;
}
export interface WhatsappAudioRow {
  id: string; title: string; context: string;
  file_url: string | null; duration_seconds: number | null;
  /** Endereço para ouvir: link antigo ou arquivo assinado do bucket. */
  play_url?: string | null;
  created_at: string;
}
export interface WhatsappImageRow {
  id: string; title: string; category: string;
  caption_template: string; file_path: string; mime: string;
  size_bytes: number; original_name: string | null;
  width: number | null; height: number | null;
  /** Prévia assinada do bucket privado (só o dono, via RLS). */
  preview_url?: string | null;
  created_at: string; updated_at: string;
}
export interface WhatsappVideoRow {
  id: string; title: string; category: string;
  caption_template: string; file_path: string; mime: string;
  size_bytes: number; original_name: string | null;
  width: number | null; height: number | null;
  duration_seconds: number | null;
  /** Prévia assinada do bucket privado (só o dono, via RLS). */
  preview_url?: string | null;
  created_at: string; updated_at: string;
}
export interface WhatsappMediaUsageRow {
  id: string; conversation_id: string | null;
  media_kind: WhatsappMediaKind; media_id: string | null;
  media_title: string; sent_by: "manual" | "ia";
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
  images: WhatsappImageRow[];
  videos: WhatsappVideoRow[];
  /** Migration 085 aplicada (bancos de imagens/vídeos disponíveis). */
  imagesReady: boolean;
  videosReady: boolean;
  /** Uso de mídia por conversa (anti-rajada/cooldown/não repetir). */
  mediaUsage: WhatsappMediaUsageRow[];
  /** IA comandante + regras de mídia do dono (banco, por sócio). */
  aiCommand: WhatsappAiCommandConfig;
  aiCommandReady: boolean;
  labels: WhatsappLabelRow[];
  conversationLabels: WhatsappConversationLabelRow[];
  schedules: WhatsappScheduleRow[];
  syncRequest: WhatsappSyncRequestRow | null;
  /** Migration 060 aplicada (etiquetas/sync/agenda disponíveis). */
  labelsReady: boolean;
  slotSessions: { slot: number; status: string; phone: string | null }[];
  /** Recebidas registradas por telinha (contagem real no banco). */
  receivedBySlot: Record<number, number>;
  slotOrder: number[];
  slotProxy: { proxyType: string; host: string; port: number; username: string | null; hasPassword: boolean } | null;
}
export const EMPTY_WHATSAPP_AUTO: WhatsappAutoData = {
  session: null, settings: DEFAULT_WHATSAPP_SETTINGS,
  conversations: [], messages: [], audios: [],
  images: [], videos: [], imagesReady: false, videosReady: false,
  mediaUsage: [], aiCommand: DEFAULT_WHATSAPP_AI_COMMAND,
  aiCommandReady: false,
  labels: [], conversationLabels: [], schedules: [],
  syncRequest: null, labelsReady: false, slotSessions: [],
  slotOrder: [1,2,3,4,5,6,7,8,9,10], slotProxy: null,
  receivedBySlot: {},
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
    // @lid é conversa individual nova do WhatsApp: manter. Só grupo sai.
    if (c.external_jid?.endsWith("@g.us")) continue;
    const phone = c.contact_phone.replace(/\D/g, "")
      || (c.external_jid ?? "").replace(/\D/g, "");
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

/** Deixa de fora o aviso interno do WhatsApp gravado como mensagem. */
const REAL_MESSAGE = `body.is.null,body.neq."${WHATSAPP_NOTICE_BODY}"`;
const MESSAGE_COLUMNS = "id,conversation_id,direction,kind,body,transcription,sender,status,sent_at,participant_name,read_at,delivered_at,media_path,media_mime,media_name,media_error,transcription_status,created_at";

/** Etiqueta marcada na conversa; na fila de envio já conta como marcada. */
export function whatsappHasTag(
  data: Pick<WhatsappAutoData, "labels" | "conversationLabels">,
  conversation: Pick<WhatsappConversationRow, "id" | "tags">,
  tag: WhatsappTag,
): boolean {
  const label = data.labels.find((l) => l.system_tag === tag);
  const link = label && data.conversationLabels.find((cl) =>
    cl.conversation_id === conversation.id && cl.label_id === label.id);
  return link ? link.sync_state !== "pendente_remocao"
    : conversation.tags.includes(tag);
}

/** Etiquetas do próprio dono no WhatsApp Business, marcadas ou não. */
export function whatsappOwnLabels(
  data: Pick<WhatsappAutoData, "labels" | "conversationLabels">,
  conversationId: string,
): { label: WhatsappLabelRow; active: boolean }[] {
  return data.labels.filter((l) => !l.system_tag).map((label) => ({
    label,
    active: data.conversationLabels.some((cl) => cl.label_id === label.id
      && cl.conversation_id === conversationId
      && cl.sync_state !== "pendente_remocao"),
  }));
}

export function createWhatsappAutoData(
  client: SupabaseClient | null = createClient(),
) {
  // O endereço da mídia vale 1 hora e é reaproveitado: trocar a cada
  // atualização da tela faria o áudio e o vídeo voltarem ao começo.
  const signedMedia = new Map<string, { url: string; until: number }>();
  async function signMedia(paths: string[]) {
    const now = Date.now();
    const missing = paths.filter((p) =>
      (signedMedia.get(p)?.until ?? 0) < now);
    if (!client || !missing.length) return;
    const { data } = await client.storage.from("whatsapp-media")
      .createSignedUrls(missing, 3600);
    for (const item of data ?? []) {
      if (item.path && item.signedUrl) {
        signedMedia.set(item.path,
          { url: item.signedUrl, until: now + 50 * 60_000 });
      }
    }
  }

  // Última mensagem real de cada conversa; null = só avisos internos.
  // Guardada com a hora para reconferir só a conversa que mudou.
  const lastReal = new Map<string,
    { at: string | null; preview: string | null }>();
  async function keepRealConversations(
    owner: string, rows: WhatsappConversationRow[],
    recent: WhatsappMessageRow[],
  ): Promise<WhatsappConversationRow[]> {
    const doubtful = rows.filter((c) =>
      isWhatsappNotice("texto", c.last_message_preview));
    // `recent` vem da mais nova para a mais antiga.
    for (const c of doubtful) {
      const last = recent.find((m) => m.conversation_id === c.id);
      if (last) {
        lastReal.set(c.id, { at: c.last_message_at,
          preview: whatsappPreview(last.kind, last.body) });
      }
    }
    let unknown = doubtful.filter((c) => {
      const known = lastReal.get(c.id);
      return !known || (known.preview === null
        && known.at !== c.last_message_at);
    });
    // Cada volta resolve ao menos uma conversa; o resto não tem mensagem.
    while (client && unknown.length) {
      const { data: found, error } = await client.from("whatsapp_messages")
        .select("conversation_id,kind,body").eq("owner_profile_id", owner)
        .in("conversation_id", unknown.map((c) => c.id)).or(REAL_MESSAGE)
        .order("sent_at", { ascending: false, nullsFirst: false })
        .limit(1000);
      if (error) break;
      const latest = new Map<string, string>();
      for (const m of (found ?? []) as Pick<WhatsappMessageRow,
        "conversation_id" | "kind" | "body">[]) {
        if (!latest.has(m.conversation_id)) {
          latest.set(m.conversation_id, whatsappPreview(m.kind, m.body));
        }
      }
      const complete = (found ?? []).length < 1000;
      for (const c of unknown) {
        const preview = latest.get(c.id) ?? null;
        if (preview !== null || complete) {
          lastReal.set(c.id, { at: c.last_message_at, preview });
        }
      }
      unknown = complete ? [] : unknown.filter((c) => !latest.has(c.id));
    }
    return rows.flatMap((c) => {
      if (!doubtful.includes(c)) return [c];
      const preview = lastReal.get(c.id)?.preview ?? null;
      if (preview !== null) return [{ ...c, last_message_preview: preview }];
      // Mensagem nova no celular sem linha localizada: mostrar, não esconder.
      return (c.unread_count ?? 0) > 0
        ? [{ ...c, last_message_preview: "Mensagem nova" }] : [];
    });
  }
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

  /** Imagem do banco: valida formato/assinatura e guarda o original. */
  async function uploadBankImage(
    owner: string, file: File,
  ): Promise<{ path: string; mime: string } | { error: string }> {
    const problem = whatsappBankImageError(file);
    if (problem) return { error: problem };
    const mime = whatsappBankImageMime(file.type)
      ?? whatsappBankImageMimeFromName(file.name);
    if (!mime) return { error: "Formato não aceito. Use PNG, JPG, "
      + "JPEG, WEBP, GIF, AVIF, BMP, HEIC ou HEIF." };
    const head = new Uint8Array(
      await file.slice(0, 32).arrayBuffer());
    const signature = whatsappBankImageSignatureError(head, mime);
    if (signature) return { error: signature };
    const path = `${owner}/imagens/${crypto.randomUUID()}.${
      whatsappBankImageExtension(mime)}`;
    const { error } = await client!.storage.from("whatsapp-media")
      .upload(path, file, { contentType: mime });
    return error
      ? { error: "A imagem não foi enviada. Tente de novo." }
      : { path, mime };
  }

  /** Vídeo do banco: valida formato/assinatura e guarda o original. */
  async function uploadBankVideo(
    owner: string, file: File,
  ): Promise<{ path: string; mime: string } | { error: string }> {
    const problem = whatsappBankVideoError(file);
    if (problem) return { error: problem };
    const mime = whatsappBankVideoFileMime(file);
    if (!mime) return { error: "Formato não aceito. Use MP4, MOV, "
      + "WEBM, MKV, AVI, M4V, 3GP, MPEG, MPG, WMV, FLV, OGV, TS "
      + "ou MTS." };
    const head = new Uint8Array(
      await file.slice(0, 8192).arrayBuffer());
    const signature = whatsappBankVideoSignatureError(head, mime);
    if (signature) return { error: signature };
    const path = `${owner}/videos/${crypto.randomUUID()}.`
      + whatsappBankVideoExtension(mime);
    const { error } = await client!.storage.from("whatsapp-media")
      .upload(path, file, { contentType: mime });
    return error
      ? { error: "O vídeo não foi enviado. Tente de novo; arquivo "
          + "grande depende da rede." }
      : { path, mime };
  }

  /** Registro de uso: anti-rajada, cooldown e não repetir (085). */
  async function recordMediaUsage(
    owner: string, conversationId: string, kind: WhatsappMediaKind,
    mediaId: string, title: string,
  ) {
    await client!.from("whatsapp_media_usage").insert({
      owner_profile_id: owner, conversation_id: conversationId,
      media_kind: kind, media_id: mediaId,
      media_title: title.slice(0, 200), sent_by: "manual",
    }).then(() => undefined, () => undefined);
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

  /** Arquivo na fila aprovada da conversa (worker envia e confirma). */
  async function queueFile(
    owner: string, conversationId: string, file: File,
    caption: string, auditDetail: string,
  ): Promise<{ error?: string }> {
    const upload = await uploadFile(owner, "envio", file);
    if ("error" in upload) return { error: upload.error };
    const kind = whatsappFileKind(file.type);
    const { error } = await client!.from("whatsapp_messages").insert({
      owner_profile_id: owner, conversation_id: conversationId,
      direction: "enviada", kind,
      body: caption.trim() || `[${kind === "audio" ? "áudio" : kind}]`,
      media_path: upload.path, media_mime: file.type,
      media_size: file.size, media_name: file.name.slice(0, 200),
      sender: "humano", status: "aprovada",
      approved_by: owner, approved_at: new Date().toISOString(),
    });
    if (error) return { error: friendlyError(error.message) };
    await audit(owner, "resposta_manual", auditDetail, conversationId);
    return {};
  }

  return {
    async load(slot = 1, openId: string | null = null):
      Promise<WhatsappResult<WhatsappAutoData>> {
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
      const [settings, conversations, messages, audios, opened] =
        await Promise.all([
          // ai_command (085) e slot_order (064): antes das
          // migrations lê sem as colunas novas, config nasce manual.
          client.from("whatsapp_settings")
            .select("pilot_approval,emergency_paused,delay_seconds,hourly_limit,monthly_ai_cap_cents,tone,scripts,slot_order,ai_command")
            .eq("owner_profile_id", owner).maybeSingle()
            .then(async (r) => r.error
              ? client.from("whatsapp_settings")
                .select("pilot_approval,emergency_paused,delay_seconds,hourly_limit,monthly_ai_cap_cents,tone,scripts,slot_order")
                .eq("owner_profile_id", owner).maybeSingle()
                .then(async (r2) => r2.error
                  ? client.from("whatsapp_settings")
                    .select("pilot_approval,emergency_paused,delay_seconds,hourly_limit,monthly_ai_cap_cents,tone,scripts")
                    .eq("owner_profile_id", owner).maybeSingle()
                  : r2)
              : r),
          // Painel completo (059): todas as conversas por última
          // mensagem. Antes da 059, lê sem as colunas novas.
          client.from("whatsapp_conversations")
            .select("id,contact_name,contact_phone,company_name,city,stage,temperature,tags,human_takeover,resolved,waiting_owner,waiting_client,summary_pain,summary_budget,summary_objection,summary_next_step,lead_id,client_id,external_jid,is_group,unread_count,last_message_preview,avatar_url,last_message_at,closed_at,slot,created_at")
            .eq("owner_profile_id", owner)
            .or(`slot.eq.${slot},slot.is.null`)
            .or("is_group.eq.false,is_group.is.null")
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
            .select(MESSAGE_COLUMNS)
            .eq("owner_profile_id", owner).or(REAL_MESSAGE)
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
          // A lista geral só traz as mensagens mais novas de todos; a
          // conversa aberta traz as dela, mesmo antigas.
          openId ? client.from("whatsapp_messages").select(MESSAGE_COLUMNS)
            .eq("owner_profile_id", owner).eq("conversation_id", openId)
            .or(REAL_MESSAGE)
            .order("sent_at", { ascending: false, nullsFirst: false })
            .limit(500) : null,
        ]);
      const recentMessages = (messages.data ?? []) as WhatsappMessageRow[];
      const messageTime = (m: WhatsappMessageRow) =>
        new Date(m.sent_at ?? m.created_at).getTime();
      const messageRows = [...new Map([...recentMessages,
        ...((opened?.data ?? []) as WhatsappMessageRow[])]
        .map((m) => [m.id, m])).values()]
        .sort((a, b) => messageTime(a) - messageTime(b));
      // Etiquetas/sincronização/agenda (060): antes da migration a
      // aba segue funcionando e a tela rotula como aguardando 060.
      const [labels, conversationLabels, schedules, syncRequest,
        images, videos, mediaUsage] =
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
          // Banco de imagens (085): antes da migration a aba segue
          // funcionando e a tela rotula como aguardando 085.
          client.from("whatsapp_image_bank")
            .select("id,title,category,caption_template,file_path,mime,size_bytes,original_name,width,height,created_at,updated_at")
            .eq("owner_profile_id", owner)
            .order("created_at", { ascending: false }).limit(500),
          // Banco de vídeos e uso de mídia (085): só do dono.
          client.from("whatsapp_video_bank")
            .select("id,title,category,caption_template,file_path,mime,size_bytes,original_name,width,height,duration_seconds,created_at,updated_at")
            .eq("owner_profile_id", owner)
            .order("created_at", { ascending: false }).limit(500),
          client.from("whatsapp_media_usage")
            .select("id,conversation_id,media_kind,media_id,media_title,sent_by,created_at")
            .eq("owner_profile_id", owner)
            .order("created_at", { ascending: false }).limit(1000),
        ]);
      const imagesReady = !images.error;
      const imageRows = imagesReady
        ? (images.data ?? []) as WhatsappImageRow[] : [];
      const videosReady = !videos.error;
      const videoRows = videosReady
        ? (videos.data ?? []) as WhatsappVideoRow[] : [];
      const mediaUsageRows = !mediaUsage.error
        ? (mediaUsage.data ?? []) as WhatsappMediaUsageRow[] : [];
      const labelsReady = !labels.error && !conversationLabels.error
        && !schedules.error && !syncRequest.error;
      const slotSessionsRes = await client.from("whatsapp_sessions")
        .select("slot,status,phone").eq("owner_profile_id", owner)
        .order("slot").limit(10);
      const slotSessions = (slotSessionsRes.data ?? []) as { slot: number; status: string; phone: string | null }[];
      // Contagem de recebidas por número/telinha: conversas de todos
      // os painéis + contagem exata no banco, sem estimativa.
      const receivedBySlot: Record<number, number> = {};
      const allConvs = await client.from("whatsapp_conversations")
        .select("id,slot").eq("owner_profile_id", owner)
        .or("is_group.eq.false,is_group.is.null").limit(5000)
        .then((r) => r, () => ({ data: null }));
      const idsBySlot = new Map<number, string[]>();
      for (const row of (allConvs.data ?? []) as { id: string; slot: number | null }[]) {
        const slotNo = row.slot ?? 1;
        idsBySlot.set(slotNo, [...(idsBySlot.get(slotNo) ?? []), row.id]);
      }
      await Promise.all([...idsBySlot.entries()].map(async ([slotNo, ids]) => {
        let total = 0;
        for (let i = 0; i < ids.length; i += 200) {
          const { count } = await client.from("whatsapp_messages")
            .select("id", { count: "exact", head: true })
            .eq("owner_profile_id", owner).eq("direction", "recebida")
            .in("conversation_id", ids.slice(i, i + 200));
          total += count ?? 0;
        }
        receivedBySlot[slotNo] = total;
      }));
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
      const allAudioRows = (audios.data ?? []) as WhatsappAudioRow[];
      const demoAudios = allAudioRows.filter((a) =>
        isWhatsappDemoAudio(a.title, a.context));
      if (demoAudios.length) {
        await client.from("whatsapp_audio_bank").delete()
          .eq("owner_profile_id", owner)
          .in("id", demoAudios.map((a) => a.id));
      }
      const audioRows = allAudioRows.filter((a) =>
        !isWhatsappDemoAudio(a.title, a.context));
      const isLink = (value: string) => /^https?:\/\//i.test(value);
      const mediaPaths = [...new Set([
        ...messageRows.map((m) => m.media_path),
        ...audioRows.map((a) => a.file_url && !isLink(a.file_url)
          ? a.file_url : null),
        ...imageRows.map((i) => i.file_path),
        ...videoRows.map((v) => v.file_path),
      ].filter(Boolean) as string[])];
      await signMedia(mediaPaths);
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
          // Só conversa com mensagem de verdade: contato salvo que só
          // recebeu aviso interno sai da lista e das contagens.
          conversations: dedupeWhatsappConversations(
            (await keepRealConversations(owner, (conversations.data ?? []) as
            WhatsappConversationRow[], recentMessages))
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
          messages: messageRows.filter((m) => !deletedIds.has(m.id))
            .map((m) => ({
              ...m,
              sent_at: m.sent_at ?? null,
              participant_name: m.participant_name ?? null,
              read_at: m.read_at ?? null,
              delivered_at: m.delivered_at ?? null,
              media_path: m.media_path ?? null,
              media_mime: m.media_mime ?? null,
              media_name: m.media_name ?? null,
              media_signed_url: m.media_path
                ? signedMedia.get(m.media_path)?.url ?? null : null,
              media_error: m.media_error ?? null,
              transcription_status: m.transcription_status ?? null,
            })),
          audios: audioRows.map((a) => ({
            ...a,
            play_url: a.file_url
              ? isLink(a.file_url) ? a.file_url
                : signedMedia.get(a.file_url)?.url ?? null
              : null,
          })),
          images: imageRows.map((i) => ({
            ...i,
            preview_url: signedMedia.get(i.file_path)?.url ?? null,
          })),
          videos: videoRows.map((v) => ({
            ...v,
            preview_url: signedMedia.get(v.file_path)?.url ?? null,
          })),
          imagesReady, videosReady,
          mediaUsage: mediaUsageRows,
          aiCommand: normalizeWhatsappAiCommand(
            (s as { ai_command?: unknown } | null)?.ai_command),
          aiCommandReady: videosReady || Boolean(s
            && "ai_command" in (s as Record<string, unknown>)),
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
          labelsReady, slotSessions, slotProxy, receivedBySlot,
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
        { ...payload, scripts: normalizeWhatsappScripts(settings.scripts) },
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

    /** Arquivo ou áudio do dono: guarda no bucket e entra na fila. */
    async sendFile(conversationId: string, file: File, caption: string):
      Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      return queueFile(owner, conversationId, file, caption,
        "Dono enviou arquivo pela conversa.");
    },

    /**
     * Imagem do banco na conversa real: baixa o original, converte a
     * cópia quando o WhatsApp exige (original intacto) e entra na
     * mesma fila aprovada do arquivo manual — worker envia/confirma.
     */
    async sendBankImage(
      conversationId: string, image: WhatsappImageRow, caption: string,
    ): Promise<{ error?: string; converted?: boolean; note?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      const { data: blob, error: downloadError } = await client.storage
        .from("whatsapp-media").download(image.file_path);
      if (downloadError || !blob) {
        return { error: "Não deu para abrir a imagem do banco. "
          + "Tente de novo." };
      }
      const prepared = await prepareWhatsappBankImage(blob, image);
      if ("error" in prepared) return { error: prepared.error };
      const sent = await queueFile(owner, conversationId,
        prepared.file, caption,
        `Dono enviou imagem do banco: ${image.title}.`);
      if (!sent.error) {
        await recordMediaUsage(owner, conversationId, "imagem",
          image.id, image.title);
      }
      return sent.error ? sent
        : { converted: prepared.converted, note: prepared.note };
    },

    /**
     * Vídeo do banco na conversa real, pela mesma fila aprovada:
     * MP4/MOV/3GP até 16 MB sai como vídeo; outro formato ou maior
     * sai como documento com a legenda, sem conversão. A cópia de
     * envio é feita no bucket (sem baixar 200 MB no aparelho) e o
     * original do banco fica intacto.
     */
    async sendBankVideo(
      conversationId: string, video: WhatsappVideoRow,
      caption: string,
    ): Promise<{ error?: string; note?: string;
      asDocument?: boolean }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      const plan = whatsappVideoSendPlan(video.mime, video.size_bytes);
      if (plan.action === "erro") return { error: plan.note };
      const copyPath = `${owner}/envio/${crypto.randomUUID()}.`
        + whatsappBankVideoExtension(video.mime);
      const { error: copyError } = await client.storage
        .from("whatsapp-media").copy(video.file_path, copyPath);
      if (copyError) {
        return { error: "Não deu para preparar o vídeo do banco. "
          + "Tente de novo." };
      }
      const { error } = await client.from("whatsapp_messages").insert({
        owner_profile_id: owner, conversation_id: conversationId,
        direction: "enviada", kind: "documento",
        body: caption.trim()
          || (plan.action === "video" ? "[vídeo]" : "[documento]"),
        media_path: copyPath, media_mime: video.mime,
        media_size: video.size_bytes,
        media_name: (video.original_name
          ?? `${video.title}.${whatsappBankVideoExtension(video.mime)}`)
          .slice(0, 200),
        sender: "humano", status: "aprovada",
        approved_by: owner, approved_at: new Date().toISOString(),
      });
      if (error) {
        await client.storage.from("whatsapp-media").remove([copyPath]);
        return { error: friendlyError(error.message) };
      }
      await recordMediaUsage(owner, conversationId, "video",
        video.id, video.title);
      await audit(owner, "resposta_manual",
        `Dono enviou vídeo do banco: ${video.title}.`, conversationId);
      return { note: plan.note,
        asDocument: plan.action === "documento" };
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

    /** Botão "tentar de novo" da mídia que não baixou (070). */
    async requestMediaRetry(messageId: string):
      Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      const { error } = await client.from("whatsapp_messages")
        .update({ media_retry_at: new Date().toISOString(),
          media_error: null })
        .eq("id", messageId).eq("owner_profile_id", owner)
        .is("media_path", null);
      if (error) {
        return { error: /media_retry|schema cache/i.test(error.message)
          ? "Tentativa de novo aguarda a atualização 070 do banco."
          : friendlyError(error.message) };
      }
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
     * `tag` também aceita { labelId } de uma etiqueta do próprio dono.
     */
    async toggleSystemTag(
      conversationId: string, tag: WhatsappTag | { labelId: string },
      apply: boolean,
    ): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      const { id: labelId, error: labelError } = typeof tag === "string"
        ? await ensureWhatsappSystemLabel(client, owner, tag, true)
        : { id: tag.labelId, error: undefined };
      if (!labelId) {
        return { error: /whatsapp_labels|relation|schema cache/i
          .test(labelError ?? "")
          ? "Etiquetas aguardam a atualização 060 do banco."
          : friendlyError(labelError ?? "") };
      }
      const now = new Date().toISOString();
      const label = { id: labelId };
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
        `${typeof tag === "string" ? WHATSAPP_TAG_LABELS[tag]
          : "Etiqueta do WhatsApp"} (aguardando o worker aplicar `
        + "no WhatsApp).", conversationId);
      return {};
    },

    async deleteAudio(id: string): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      const { error } = await client.from("whatsapp_audio_bank").delete()
        .eq("id", id).eq("owner_profile_id", owner);
      return error ? { error: friendlyError(error.message) } : {};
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
    /** Banco de imagens: nasce vazio; dono adiciona manualmente. */
    async addImage(input: {
      title: string; category: string; captionTemplate: string;
      file: File | null; width: number | null; height: number | null;
    }): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      if (!input.title.trim()) return { error: "Dê um título à imagem." };
      if (!input.file) return { error: "Escolha a imagem." };
      const upload = await uploadBankImage(owner, input.file);
      if ("error" in upload) return { error: upload.error };
      const { error } = await client.from("whatsapp_image_bank").insert({
        owner_profile_id: owner, title: input.title.trim().slice(0, 200),
        category: input.category.trim().slice(0, 80),
        caption_template: input.captionTemplate.slice(0, 4000),
        file_path: upload.path, mime: upload.mime,
        size_bytes: input.file.size,
        original_name: input.file.name.slice(0, 200),
        width: input.width, height: input.height,
      });
      if (error) {
        await client.storage.from("whatsapp-media")
          .remove([upload.path]);
        return { error: /whatsapp_image_bank|relation|schema cache/i
          .test(error.message)
          ? "Banco de imagens aguarda a atualização 085 do banco."
          : friendlyError(error.message) };
      }
      await audit(owner, "imagem_cadastrada", input.title.trim());
      return {};
    },

    async updateImage(id: string, input: {
      title: string; category: string; captionTemplate: string;
      file: File | null; width: number | null; height: number | null;
      currentPath: string;
    }): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      if (!input.title.trim()) return { error: "Dê um título à imagem." };
      let uploaded: { path: string; mime: string } | null = null;
      if (input.file) {
        const upload = await uploadBankImage(owner, input.file);
        if ("error" in upload) return { error: upload.error };
        uploaded = upload;
      }
      const patch: Record<string, unknown> = {
        title: input.title.trim().slice(0, 200),
        category: input.category.trim().slice(0, 80),
        caption_template: input.captionTemplate.slice(0, 4000),
        updated_at: new Date().toISOString(),
      };
      if (uploaded && input.file) {
        patch.file_path = uploaded.path;
        patch.mime = uploaded.mime;
        patch.size_bytes = input.file.size;
        patch.original_name = input.file.name.slice(0, 200);
        patch.width = input.width;
        patch.height = input.height;
      }
      const { error } = await client.from("whatsapp_image_bank")
        .update(patch).eq("id", id).eq("owner_profile_id", owner);
      if (error) {
        if (uploaded) {
          await client.storage.from("whatsapp-media")
            .remove([uploaded.path]);
        }
        return { error: friendlyError(error.message) };
      }
      // Arquivo antigo sai só depois de a troca estar salva.
      if (uploaded && input.currentPath !== uploaded.path) {
        await client.storage.from("whatsapp-media")
          .remove([input.currentPath]);
      }
      await audit(owner, "imagem_editada", input.title.trim());
      return {};
    },

    async deleteImage(id: string, filePath: string):
      Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      const { error } = await client.from("whatsapp_image_bank").delete()
        .eq("id", id).eq("owner_profile_id", owner);
      if (error) return { error: friendlyError(error.message) };
      await client.storage.from("whatsapp-media").remove([filePath]);
      await audit(owner, "imagem_excluida", "Imagem removida do banco.");
      return {};
    },

    /** Banco de vídeos: nasce vazio; dono adiciona manualmente. */
    async addVideo(input: {
      title: string; category: string; captionTemplate: string;
      file: File | null; width: number | null; height: number | null;
      durationSeconds: number | null;
    }): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      if (!input.title.trim()) return { error: "Dê um título ao vídeo." };
      if (!input.file) return { error: "Escolha o vídeo." };
      const upload = await uploadBankVideo(owner, input.file);
      if ("error" in upload) return { error: upload.error };
      const { error } = await client.from("whatsapp_video_bank").insert({
        owner_profile_id: owner, title: input.title.trim().slice(0, 200),
        category: input.category.trim().slice(0, 80),
        caption_template: input.captionTemplate.slice(0, 4000),
        file_path: upload.path, mime: upload.mime,
        size_bytes: input.file.size,
        original_name: input.file.name.slice(0, 200),
        width: input.width, height: input.height,
        duration_seconds: input.durationSeconds,
      });
      if (error) {
        await client.storage.from("whatsapp-media")
          .remove([upload.path]);
        return { error: /whatsapp_video_bank|relation|schema cache/i
          .test(error.message)
          ? "Banco de vídeos aguarda a atualização 085 do banco."
          : friendlyError(error.message) };
      }
      await audit(owner, "video_cadastrado", input.title.trim());
      return {};
    },

    async updateVideo(id: string, input: {
      title: string; category: string; captionTemplate: string;
      file: File | null; width: number | null; height: number | null;
      durationSeconds: number | null; currentPath: string;
    }): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      if (!input.title.trim()) return { error: "Dê um título ao vídeo." };
      let uploaded: { path: string; mime: string } | null = null;
      if (input.file) {
        const upload = await uploadBankVideo(owner, input.file);
        if ("error" in upload) return { error: upload.error };
        uploaded = upload;
      }
      const patch: Record<string, unknown> = {
        title: input.title.trim().slice(0, 200),
        category: input.category.trim().slice(0, 80),
        caption_template: input.captionTemplate.slice(0, 4000),
        updated_at: new Date().toISOString(),
      };
      if (uploaded && input.file) {
        patch.file_path = uploaded.path;
        patch.mime = uploaded.mime;
        patch.size_bytes = input.file.size;
        patch.original_name = input.file.name.slice(0, 200);
        patch.width = input.width;
        patch.height = input.height;
        patch.duration_seconds = input.durationSeconds;
      }
      const { error } = await client.from("whatsapp_video_bank")
        .update(patch).eq("id", id).eq("owner_profile_id", owner);
      if (error) {
        if (uploaded) {
          await client.storage.from("whatsapp-media")
            .remove([uploaded.path]);
        }
        return { error: friendlyError(error.message) };
      }
      if (uploaded && input.currentPath !== uploaded.path) {
        await client.storage.from("whatsapp-media")
          .remove([input.currentPath]);
      }
      await audit(owner, "video_editado", input.title.trim());
      return {};
    },

    async deleteVideo(id: string, filePath: string):
      Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      const { error } = await client.from("whatsapp_video_bank").delete()
        .eq("id", id).eq("owner_profile_id", owner);
      if (error) return { error: friendlyError(error.message) };
      await client.storage.from("whatsapp-media").remove([filePath]);
      await audit(owner, "video_excluido", "Vídeo removido do banco.");
      return {};
    },

    /**
     * IA comandante + regras de mídia do dono, salvas no banco
     * (whatsapp_settings.ai_command, RLS do dono). Recarregar
     * mantém; nada em localStorage. Escolher IA não conecta nada
     * e nenhuma regra envia mídia sem aprovação.
     */
    async saveAiCommand(
      config: WhatsappAiCommandConfig,
    ): Promise<{ error?: string }> {
      if (!client) return { error: NOT_CONFIGURED };
      const owner = await ownerId();
      if (!owner) return { error: "Sessão expirada. Entre de novo." };
      const clean = normalizeWhatsappAiCommand(config);
      const { error } = await client.from("whatsapp_settings").upsert({
        owner_profile_id: owner, ai_command: clean,
        updated_at: new Date().toISOString(),
      }, { onConflict: "owner_profile_id" });
      if (error) {
        return { error: /ai_command|schema cache/i.test(error.message)
          ? "Configuração da IA aguarda a atualização 085 do banco."
          : friendlyError(error.message) };
      }
      await audit(owner, "ia_comandante_salva",
        `Comandante: ${clean.commander}.`);
      return {};
    },

  };
}
