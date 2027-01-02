import { NextResponse } from "next/server";
import {
  authenticateAgent, requireAgentScope,
} from "@/lib/server/agentAuth";
import {
  parseWhatsappSyncBatch, parseWhatsappWorkerEvent,
  whatsappPreview,
  type WhatsappSyncChat, type WhatsappSyncMessage,
} from "@/lib/domain/whatsapp-auto";
import {
  processDueWhatsappSchedules, reanalyzeWhatsappConversations,
  refreshConversationTags,
} from "@/lib/server/whatsappAutoSync";
import { notifyWhatsapp } from "@/lib/server/pushNotifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * /api/whatsapp-auto/worker — ponte do worker do WhatsApp Auto.
 * Autenticada pela chave de agente do dono (mesma validação de
 * /api/agent/*, escopo tasks:work): sem chave, 401; dono da sessão e
 * das conversas é sempre o dono da chave, nunca campo do corpo.
 * POST eventos: qr, conectado, desconectado, mensagem recebida e
 * enviada (confirmação de mensagem aprovada que o worker mandou).
 * GET: mensagens aprovadas do dono aguardando envio pelo worker.
 * Nada aqui envia mensagem: quem envia é o worker, e só o que o
 * dono aprovou na aba (piloto). Emergência bloqueia a aprovação na
 * aba; o que já está aprovado e volta no GET sai pelo worker.
 */

type WorkerAuth = Extract<
  Awaited<ReturnType<typeof authenticateAgent>>, { ok: true }>;

async function authenticateWorker(
  request: Request,
): Promise<{ auth: WorkerAuth } | { response: NextResponse }> {
  const auth = await authenticateAgent(request);
  if (!auth.ok) {
    return {
      response: NextResponse.json(
        { ok: false, error: auth.error }, { status: auth.status }),
    };
  }
  const scopeError = requireAgentScope(auth.agent, "tasks:work");
  if (scopeError) {
    return {
      response: NextResponse.json(
        { ok: false, error: scopeError.error },
        { status: scopeError.status }),
    };
  }
  return { auth };
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Evento "enviada" validado na rota (o domain segue só com os
 * eventos de entrada): id da mensagem aprovada, nada além disso —
 * dono e status são conferidos na gravação, nunca vêm do corpo.
 */
function parseSentEvent(
  body: unknown,
): { messageId: string; externalId: string | null }
  | { error: string } | null {
  if (!body || typeof body !== "object") return null;
  const raw = body as Record<string, unknown>;
  if (raw.type !== "enviada") return null;
  if (typeof raw.messageId !== "string" || !UUID_RE.test(raw.messageId)) {
    return { error: "messageId inválido." };
  }
  return {
    messageId: raw.messageId,
    externalId: typeof raw.externalId === "string"
      && /^[A-Za-z0-9_-]{8,120}$/.test(raw.externalId) ? raw.externalId : null,
  };
}

/** GET — aprovadas do dono da chave aguardando envio (fila do piloto). */
export async function GET(request: Request) {
  const checked = await authenticateWorker(request);
  if ("response" in checked) return checked.response;
  const db = checked.auth.client;
  const owner = checked.auth.agent.profileId;
  // Agendamento vencido entra no poll do worker (060): piloto vira
  // sugerida; fora do piloto só com autorização do cliente.
  await processDueWhatsappSchedules(db, owner)
    .catch(() => undefined);
  const slot = Math.min(10, Math.max(1, Math.round(
    Number(new URL(request.url).searchParams.get("slot")) || 1)));
  // Sinal de vida a cada minuto: a tela sabe se o serviço parou.
  const seenAt = new Date();
  await db.from("whatsapp_sessions")
    .update({ last_seen_at: seenAt.toISOString() })
    .eq("owner_profile_id", owner).eq("slot", slot)
    .or("last_seen_at.is.null,last_seen_at.lt."
      + new Date(seenAt.getTime() - 60_000).toISOString())
    .then(() => undefined, () => undefined);
  const extras = await workerExtras(db, owner, slot);
  // Worker antigo só sabe enviar texto: sem o aviso "midia=1" o arquivo
  // espera na fila em vez de chegar ao cliente como "[imagem]".
  const acceptsMedia = new URL(request.url).searchParams.get("midia") === "1";
  let queue = db.from("whatsapp_messages")
    .select("id,body,conversation_id,kind,media_path,media_mime,media_name,media_size")
    .eq("owner_profile_id", owner).eq("status", "aprovada")
    .eq("direction", "enviada").not("body", "is", null);
  if (!acceptsMedia) queue = queue.is("media_path", null);
  const { data: approved, error } = await queue
    .order("created_at", { ascending: true }).limit(5);
  if (error) {
    return NextResponse.json(
      { ok: false, error: "Não deu para ler a fila aprovada agora." },
      { status: 500 });
  }
  const rows = (approved ?? []).filter(
    (m) => typeof m.body === "string" && m.body.trim());
  if (!rows.length) {
    return NextResponse.json({ ok: true, messages: [], ...extras });
  }
  const { data: conversations, error: convError } = await db
    .from("whatsapp_conversations")
    .select("id,contact_phone,external_jid,is_group")
    .eq("owner_profile_id", owner).eq("is_group", false)
    .in("id", rows.map((m) => m.conversation_id));
  if (convError) {
    return NextResponse.json(
      { ok: false, error: "Não deu para ler a fila aprovada agora." },
      { status: 500 });
  }
  const targetByConversation = new Map(
    (conversations ?? []).map((c) => [c.id as string, {
      telefone: c.contact_phone as string,
      jid: (c.external_jid as string | null) ?? null,
    }]));
  const paths = rows.map((m) => m.media_path as string | null)
    .filter(Boolean) as string[];
  const signedByPath = new Map<string, string>();
  if (paths.length) {
    const { data: signed } = await db.storage.from("whatsapp-media")
      .createSignedUrls(paths, 600);
    for (const item of signed ?? []) {
      if (item.path && item.signedUrl) {
        signedByPath.set(item.path, item.signedUrl);
      }
    }
  }
  const messages = rows.flatMap((m) => {
    const target = targetByConversation.get(m.conversation_id as string);
    if (!target) return [];
    const base = { id: m.id as string, telefone: target.telefone,
      jid: target.jid, corpo: m.body as string };
    if (!m.media_path) return [base];
    // Sem endereço assinado agora, o arquivo tenta de novo no próximo ciclo.
    const url = signedByPath.get(m.media_path as string);
    return url ? [{ ...base, midia: {
      url, tipo: m.kind as string, mime: m.media_mime as string,
      nome: (m.media_name as string | null) ?? null,
      tamanho: (m.media_size as number | null) ?? null,
    } }] : [];
  });
  return NextResponse.json({ ok: true, messages, ...extras });
}

/**
 * Mensagem apagada no WhatsApp: some da conversa e da prévia da lista,
 * sem excluir a linha do banco.
 */
async function hideDeletedMessage(
  db: WorkerAuth["client"], owner: string,
  receipt: { externalId: string; at: string },
) {
  const { data: hidden } = await db.from("whatsapp_messages")
    .update({ deleted_at: receipt.at })
    .eq("owner_profile_id", owner).eq("external_id", receipt.externalId)
    .select("conversation_id,kind,body").maybeSingle();
  if (!hidden) return;
  await db.from("whatsapp_conversations")
    .update({ last_message_preview: "Mensagem apagada" })
    .eq("id", hidden.conversation_id).eq("owner_profile_id", owner)
    .eq("last_message_preview", whatsappPreview(
      hidden.kind as WhatsappSyncMessage["kind"],
      hidden.body as string | null));
}

interface HistoryAnchor {
  jid: string; externalId: string; fromMe: boolean; sentAt: string;
}

/**
 * Conversas com foto, vídeo, áudio ou arquivo ainda sem o conteúdo: a
 * mensagem mais nova de cada uma diz ao serviço de onde pedir o
 * histórico, que volta com a mídia para baixar.
 */
async function missingMediaAnchors(
  db: WorkerAuth["client"], owner: string,
): Promise<HistoryAnchor[]> {
  const { data: missing } = await db.from("whatsapp_messages")
    .select("conversation_id").eq("owner_profile_id", owner)
    .neq("kind", "texto").is("media_path", null)
    .not("external_id", "is", null)
    .order("sent_at", { ascending: false, nullsFirst: false }).limit(1000);
  const ids = [...new Set((missing ?? [])
    .map((m) => m.conversation_id as string))].slice(0, 15);
  if (!ids.length) return [];
  const { data: conversations } = await db.from("whatsapp_conversations")
    .select("id,external_jid").eq("owner_profile_id", owner).in("id", ids);
  const anchors = await Promise.all((conversations ?? []).map(async (c) => {
    if (!c.external_jid) return null;
    const { data: last } = await db.from("whatsapp_messages")
      .select("external_id,direction,sent_at").eq("owner_profile_id", owner)
      .eq("conversation_id", c.id).not("external_id", "is", null)
      .not("sent_at", "is", null)
      .order("sent_at", { ascending: false }).limit(1).maybeSingle();
    return last ? {
      jid: c.external_jid as string, externalId: last.external_id as string,
      fromMe: last.direction === "enviada", sentAt: last.sent_at as string,
    } : null;
  }));
  return anchors.filter((a): a is HistoryAnchor => a !== null);
}

/**
 * Etiquetas aguardando escrita no WhatsApp e pedido de
 * sincronização pendente (060). Antes da migration, devolve vazio
 * sem derrubar a fila de mensagens aprovadas.
 */
async function workerExtras(
  db: WorkerAuth["client"], owner: string, slot = 1,
): Promise<{
  etiquetas: {
    id: string; acao: "adicionar" | "remover"; jid: string;
    labelExternalId: string; labelName: string;
    labelColor: number | null; criarEtiqueta: boolean;
  }[];
  sincronizacao: { id: string; ancoras: HistoryAnchor[] } | null;
  pareamento: { telefone: string } | null;
  proxyUrl: string | null;
  midiasRetry: string[];
}> {
  const etiquetas: {
    id: string; acao: "adicionar" | "remover"; jid: string;
    labelExternalId: string; labelName: string;
    labelColor: number | null; criarEtiqueta: boolean;
  }[] = [];
  let sincronizacao: { id: string; ancoras: HistoryAnchor[] } | null = null;
  let pareamento: { telefone: string } | null = null;
  let proxyUrl: string | null = null;
  let midiasRetry: string[] = [];
  try {
    const { data: px } = await db.from("whatsapp_slot_proxies")
      .select("proxy_type,host,port,username,password")
      .eq("owner_profile_id", owner).eq("slot", slot).maybeSingle();
    if (px?.host) {
      const auth = px.username
        ? `${encodeURIComponent(px.username as string)}${px.password ? `:${encodeURIComponent(px.password as string)}` : ""}@` : "";
      proxyUrl = `${px.proxy_type}://${auth}${px.host}:${px.port}`;
    }
  } catch { proxyUrl = null; }
  try {
    const { data: sess } = await db.from("whatsapp_sessions")
      .select("status,pairing_phone,pairing_requested_at,pairing_code")
      .eq("owner_profile_id", owner).eq("slot", slot).maybeSingle();
    const reqAt = sess?.pairing_requested_at
      ? new Date(sess.pairing_requested_at as string).getTime() : 0;
    if (sess && sess.status !== "conectado" && sess.pairing_phone
      && !sess.pairing_code && Date.now() - reqAt < 10 * 60_000) {
      pareamento = { telefone: sess.pairing_phone as string };
    }
  } catch { pareamento = null; }
  try {
    const { data: pending } = await db
      .from("whatsapp_conversation_labels")
      .select("id,sync_state,conversation_id,label_id")
      .eq("owner_profile_id", owner)
      .in("sync_state", ["pendente_envio", "pendente_remocao"])
      .order("updated_at", { ascending: true }).limit(20);
    if (pending?.length) {
      const [{ data: labels }, { data: convs }] = await Promise.all([
        db.from("whatsapp_labels")
          .select("id,external_id,name,color,origin")
          .eq("owner_profile_id", owner)
          .in("id", pending.map((r) => r.label_id)),
        db.from("whatsapp_conversations")
          .select("id,contact_phone,external_jid,is_group")
          .eq("owner_profile_id", owner).eq("is_group", false)
          .in("id", pending.map((r) => r.conversation_id)),
      ]);
      const labelById = new Map((labels ?? [])
        .map((l) => [l.id as string, l]));
      const convById = new Map((convs ?? [])
        .map((c) => [c.id as string, c]));
      for (const row of pending) {
        const label = labelById.get(row.label_id as string);
        const conv = convById.get(row.conversation_id as string);
        if (!label || !conv) continue;
        const jid = typeof conv.external_jid === "string"
          && conv.external_jid.endsWith("@s.whatsapp.net")
          ? conv.external_jid
          : `${conv.contact_phone}@s.whatsapp.net`;
        etiquetas.push({
          id: row.id as string,
          acao: row.sync_state === "pendente_remocao"
            ? "remover" : "adicionar",
          jid,
          labelExternalId: label.external_id as string,
          labelName: label.name as string,
          labelColor: (label.color as number | null) ?? null,
          // Etiqueta do sistema pode ainda não existir no aparelho:
          // worker cria (addLabel) antes de associar (addChatLabel).
          criarEtiqueta: label.origin === "sistema",
        });
      }
    }
    // Pendente, ou em_execucao travado há 10+ min (worker caiu no
    // meio): volta para a fila em vez de travar o botão para sempre.
    const stale = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { data: sync } = await db.from("whatsapp_sync_requests")
      .select("id").eq("owner_profile_id", owner)
      .or(`status.eq.pendente,and(status.eq.em_execucao,`
        + `updated_at.lt.${stale})`)
      .order("requested_at", { ascending: true }).limit(1)
      .maybeSingle();
    if (sync) {
      sincronizacao = { id: sync.id as string,
        ancoras: await missingMediaAnchors(db, owner).catch(() => []) };
    }
  } catch { /* pré-060: sem extras, fila segue */ }
  try {
    // Botão "tentar de novo" da mídia (070): entrega os external_id
    // ao worker e limpa o pedido; sucesso/erro volta pela rota media.
    const { data: retries } = await db.from("whatsapp_messages")
      .select("id,external_id").eq("owner_profile_id", owner)
      .is("media_path", null).not("media_retry_at", "is", null)
      .not("external_id", "is", null)
      .order("media_retry_at", { ascending: true }).limit(20);
    if (retries?.length) {
      midiasRetry = retries.map((r) => r.external_id as string);
      await db.from("whatsapp_messages")
        .update({ media_retry_at: null })
        .in("id", retries.map((r) => r.id));
    }
  } catch { midiasRetry = []; }
  return { etiquetas, sincronizacao, pareamento, proxyUrl, midiasRetry };
}

export async function POST(request: Request) {
  const checked = await authenticateWorker(request);
  if ("response" in checked) return checked.response;
  const auth = checked.auth;
  const body = await request.json().catch(() => null);
  const now = new Date().toISOString();
  const db = auth.client;
  const owner = auth.agent.profileId;

  async function notify(kind: string, title: string, text: string,
    conversationId?: string | null, authorization = false) {
    await notifyWhatsapp(db, owner, {
      title, body: text, conversationId, authorization,
    }).catch(() => undefined);
  }
  async function audit(action: string, detail: string,
    conversationId?: string | null) {
    await db.from("whatsapp_audit").insert({
      owner_profile_id: owner, conversation_id: conversationId ?? null,
      action, detail,
    }).then(() => undefined, () => undefined);
  }

  // Confirmação de envio: só marca enviada a aprovada do próprio
  // dono. Id de outro dono ou fora de "aprovada" não encontra linha
  // (404 sem revelar de quem é) e nada muda.
  const sent = parseSentEvent(body);
  if (sent) {
    if ("error" in sent) {
      return NextResponse.json(
        { ok: false, error: sent.error }, { status: 400 });
    }
    const { data: updated, error: err } = await db
      .from("whatsapp_messages")
      .update({ status: "enviada" })
      .eq("id", sent.messageId).eq("owner_profile_id", owner)
      .eq("status", "aprovada").eq("direction", "enviada")
      .select("id,conversation_id").maybeSingle();
    if (err) {
      return NextResponse.json(
        { ok: false, error: "Não deu para confirmar o envio agora." },
        { status: 500 });
    }
    if (!updated) {
      return NextResponse.json(
        { ok: false, error: "Mensagem aprovada não encontrada." },
        { status: 404 });
    }
    // Com o id do WhatsApp, recibos e "apagada" chegam nesta mesma linha.
    await db.from("whatsapp_messages").update({
      sent_at: now,
      ...(sent.externalId ? { external_id: sent.externalId } : {}),
    }).eq("id", sent.messageId).eq("owner_profile_id", owner)
      .then(() => undefined, () => undefined);
    await db.from("whatsapp_conversations").update({
      waiting_owner: false, waiting_client: true,
      last_message_at: now, updated_at: now,
    }).eq("id", updated.conversation_id).eq("owner_profile_id", owner);
    await db.from("whatsapp_schedules").update({
      status: "enviado", updated_at: now,
    }).eq("owner_profile_id", owner).eq("message_id", sent.messageId)
      .then(() => undefined, () => undefined);
    await audit("enviada", "Mensagem aprovada enviada pelo worker.",
      updated.conversation_id as string);
    return NextResponse.json(
      { ok: true, status: "enviada", messageId: sent.messageId });
  }


  // Resultado da escrita de etiqueta no WhatsApp (060): só aqui a
  // etiqueta vira "sincronizada" (ou some, na remoção confirmada).
  if ((body as Record<string, unknown> | null)?.type
    === "etiqueta_resultado") {
    const raw = body as Record<string, unknown>;
    if (typeof raw.id !== "string" || !UUID_RE.test(raw.id)
      || typeof raw.ok !== "boolean") {
      return NextResponse.json(
        { ok: false, error: "Resultado de etiqueta inválido." },
        { status: 400 });
    }
    const { data: row } = await db
      .from("whatsapp_conversation_labels")
      .select("id,conversation_id,sync_state")
      .eq("id", raw.id).eq("owner_profile_id", owner).maybeSingle();
    if (!row) {
      return NextResponse.json(
        { ok: false, error: "Etiqueta pendente não encontrada." },
        { status: 404 });
    }
    if (raw.ok && row.sync_state === "pendente_remocao") {
      await db.from("whatsapp_conversation_labels").delete()
        .eq("id", row.id).eq("owner_profile_id", owner);
    } else {
      await db.from("whatsapp_conversation_labels").update({
        // Falhou agora: continua na fila e o serviço tenta de novo.
        sync_state: raw.ok ? "sincronizada" : row.sync_state,
        sync_detail: typeof raw.detail === "string"
          ? raw.detail.slice(0, 300) : null,
        updated_at: now,
      }).eq("id", row.id).eq("owner_profile_id", owner);
    }
    await refreshConversationTags(
      db, owner, row.conversation_id as string)
      .catch(() => undefined);
    return NextResponse.json({ ok: true });
  }

  // Pedido do botão Sincronizar (060): worker avisa início/fim;
  // ao concluir, o servidor reanalisa cada conversa por regras
  // locais (etapa/etiqueta/resumo/vínculo CRM/agendamento).
  if ((body as Record<string, unknown> | null)?.type
    === "sincronizacao_status") {
    const raw = body as Record<string, unknown>;
    if (typeof raw.id !== "string" || !UUID_RE.test(raw.id)
      || !["em_execucao", "concluida", "falhou"]
        .includes(raw.status as string)) {
      return NextResponse.json(
        { ok: false, error: "Status de sincronização inválido." },
        { status: 400 });
    }
    const status = raw.status as string;
    const { data: updated, error: err } = await db
      .from("whatsapp_sync_requests").update({
        status,
        detail: typeof raw.detail === "string"
          ? raw.detail.slice(0, 300) : null,
        started_at: status === "em_execucao" ? now : undefined,
        finished_at: status === "em_execucao" ? undefined : now,
        updated_at: now,
      }).eq("id", raw.id).eq("owner_profile_id", owner)
      .in("status", ["pendente", "em_execucao"])
      .select("id").maybeSingle();
    if (err) {
      return NextResponse.json(
        { ok: false, error: "Não deu para registrar a sincronização." },
        { status: 500 });
    }
    if (!updated) {
      return NextResponse.json(
        { ok: false, error: "Pedido de sincronização não encontrado." },
        { status: 404 });
    }
    let analyzed = 0;
    if (status === "concluida") {
      const result = await reanalyzeWhatsappConversations(db, owner)
        .catch(() => ({ analyzed: 0, updated: 0 }));
      analyzed = result.analyzed;
      await db.from("whatsapp_sync_requests").update({
        conversations_analyzed: analyzed, updated_at: now,
      }).eq("id", raw.id).eq("owner_profile_id", owner);
      await audit("sincronizacao_concluida",
        `${analyzed} conversas reanalisadas por regras locais.`);
    }
    return NextResponse.json({ ok: true, status, analyzed });
  }

  // Painel: lote só de conversas individuais reais. O worker
  // resolve @lid para o número antes de postar, então individual
  // resolvido chega como @s.whatsapp.net e entra; grupo, status,
  // broadcast, newsletter e @lid cru são recusados na validação
  // do lote. Dono é sempre o da chave. Dedupe por telefone/JID
  // e por external_id das mensagens.
  if ((body as Record<string, unknown> | null)?.type === "sincronizar") {
    const { batch, error: batchError } = parseWhatsappSyncBatch(body, now);
    if (!batch) {
      return NextResponse.json(
        { ok: false, error: batchError ?? "Lote inválido." },
        { status: 400 });
    }
    const chatByJid = new Map<string, WhatsappSyncChat>();
    for (const chat of batch.chats) chatByJid.set(chat.jid, chat);
    for (const msg of batch.messages) {
      const chat = chatByJid.get(msg.jid);
      if (chat?.preview) {
        if (!chat.lastMessageAt || msg.sentAt > chat.lastMessageAt) {
          chatByJid.set(msg.jid, { ...chat, lastMessageAt: msg.sentAt,
            preview: whatsappPreview(msg.kind, msg.body) });
        }
      } else if (chat) {
        chatByJid.set(msg.jid, { ...chat, lastMessageAt: msg.sentAt,
          preview: whatsappPreview(msg.kind, msg.body) });
      } else {
        chatByJid.set(msg.jid, {
          jid: msg.jid, phone: msg.phone, name: msg.name,
          isGroup: msg.isGroup, unreadCount: null,
          lastMessageAt: msg.sentAt,
          preview: whatsappPreview(msg.kind, msg.body), avatarUrl: null,
        });
      }
    }
    const chats = [...chatByJid.values()];
    const { data: existingChats, error: chatsErr } = await db
      .from("whatsapp_conversations")
      .select("id,contact_phone,external_jid,contact_name,last_message_at,unread_count")
      .eq("owner_profile_id", owner)
      .in("contact_phone", chats.map((c) => c.phone));
    if (chatsErr) {
      return NextResponse.json(
        { ok: false, error: "Não deu para sincronizar as conversas agora." },
        { status: 500 });
    }
    const idByJid = new Map<string, string>();
    const existingByPhone = new Map<string, NonNullable<
      typeof existingChats>[number]>();
    for (const c of existingChats ?? []) {
      const phone = c.contact_phone as string;
      const current = existingByPhone.get(phone);
      const realJid = typeof c.external_jid === "string"
        && c.external_jid.endsWith("@s.whatsapp.net");
      const currentReal = typeof current?.external_jid === "string"
        && current.external_jid.endsWith("@s.whatsapp.net");
      if (!current || (realJid && !currentReal)) {
        existingByPhone.set(phone, c);
      }
    }
    for (const chat of chats) {
      const existing = existingByPhone.get(chat.phone);
      // Contato sem conversa não cria linha: só entra chat com
      // última mensagem/prévia (mensagem do lote já gera chat
      // com hora acima). Avatar/nome só atualizam conversa real.
      // A hora sozinha não basta: o WhatsApp põe hora também em contato
      // que só recebeu aviso interno. A prévia vem da mensagem real.
      if (!existing && !chat.preview) continue;
      if (!existing) {
        const { data: created, error: err } = await db
          .from("whatsapp_conversations").insert({
            owner_profile_id: owner, contact_phone: chat.phone,
            external_jid: chat.jid, is_group: chat.isGroup,
            contact_name: chat.name,
            unread_count: chat.unreadCount ?? 0,
            avatar_url: chat.avatarUrl,
            last_message_preview: chat.preview,
            last_message_at: chat.lastMessageAt,
            waiting_owner: (chat.unreadCount ?? 0) > 0,
          }).select("id").single();
        if (err || !created) {
          return NextResponse.json(
            { ok: false, error: "Não deu para sincronizar as conversas agora." },
            { status: 500 });
        }
        idByJid.set(chat.jid, created.id as string);
        continue;
      }
      idByJid.set(chat.jid, existing.id as string);
      const newer = !existing.last_message_at
        || (chat.lastMessageAt
          && chat.lastMessageAt >= (existing.last_message_at as string));
      const patch: Record<string, unknown> = {
        external_jid: chat.jid, is_group: chat.isGroup,
        updated_at: now,
      };
      if (chat.name) patch.contact_name = chat.name;
      if (chat.avatarUrl) patch.avatar_url = chat.avatarUrl;
      if (chat.unreadCount !== null) patch.unread_count = chat.unreadCount;
      if (newer && chat.lastMessageAt && chat.preview) {
        patch.last_message_at = chat.lastMessageAt;
        patch.last_message_preview = chat.preview;
      }
      await db.from("whatsapp_conversations").update(patch)
        .eq("id", existing.id).eq("owner_profile_id", owner);
    }

    let inserted = 0;
    let duplicates = 0;
    const externalIds = batch.messages
      .map((m) => m.externalId).filter(Boolean) as string[];
    const known = new Set<string>();
    if (externalIds.length) {
      const { data: found } = await db.from("whatsapp_messages")
        .select("external_id").eq("owner_profile_id", owner)
        .in("external_id", externalIds);
      for (const row of found ?? []) known.add(row.external_id as string);
    }
    const fresh: WhatsappSyncMessage[] = [];
    for (const msg of batch.messages) {
      if (msg.externalId && known.has(msg.externalId)) {
        duplicates += 1;
        continue;
      }
      if (msg.externalId) known.add(msg.externalId);
      fresh.push(msg);
    }
    if (fresh.length) {
      const { error: msgErr } = await db.from("whatsapp_messages")
        .insert(fresh.map((msg) => ({
          owner_profile_id: owner,
          conversation_id: idByJid.get(msg.jid),
          direction: msg.fromMe ? "enviada" : "recebida",
          kind: msg.kind, body: msg.body,
          sender: msg.fromMe ? "humano" : "cliente",
          status: msg.fromMe ? "enviada" : "recebida",
          external_id: msg.externalId,
          sent_at: msg.sentAt, created_at: msg.sentAt,
          participant_name: msg.participantName,
          participant_phone: msg.participantPhone,
        })));
      if (msgErr) {
        return NextResponse.json(
          { ok: false, error: "Não deu para sincronizar as mensagens agora." },
          { status: 500 });
      }
      inserted = fresh.length;
      // Referência do cliente: link enviado por ele cai em
      // Referências do cliente (pendente de aprovação), sem duplicar.
      const refRows = fresh.filter((m) => !m.fromMe && m.body)
        .flatMap((m) => (m.body!.match(/https?:\/\/[^\s]+/g) ?? [])
          .map((url) => ({ source: "whatsapp", title: "Referência enviada no WhatsApp",
            url: url.replace(/[),.]+$/, ""), query: "",
            client_name: m.participantName ?? "", status: "pendente" })));
      if (refRows.length) {
        await db.from("client_references").insert(refRows)
          .then(() => undefined, () => undefined);
      }
      // Prévia/hora da conversa segue a mensagem mais nova do lote.
      const latestByJid = new Map<string, WhatsappSyncMessage>();
      for (const msg of fresh) {
        const current = latestByJid.get(msg.jid);
        if (!current || msg.sentAt >= current.sentAt) {
          latestByJid.set(msg.jid, msg);
        }
      }
      for (const [jid, msg] of latestByJid) {
        await db.from("whatsapp_conversations").update({
          last_message_at: msg.sentAt,
          last_message_preview: whatsappPreview(msg.kind, msg.body),
          waiting_owner: !msg.fromMe,
          waiting_client: msg.fromMe,
          resolved: false, updated_at: now,
          ...(msg.name ? { contact_name: msg.name } : {}),
        }).eq("id", idByJid.get(jid)).eq("owner_profile_id", owner)
          .or(`last_message_at.is.null,last_message_at.lte.${msg.sentAt}`);
      }
      for (const msg of fresh) {
        if (msg.realtime && !msg.fromMe) {
          await notify("whatsapp_interessado", "Mensagem no WhatsApp",
            `${msg.name ?? msg.phone} chamou no seu número. `
            + "Toque para abrir a conversa.",
            idByJid.get(msg.jid) ?? null);
        }
      }
    }
    // Etiquetas do WhatsApp Business (060): definições
    // (labels.edit) e associações por conversa (labels.association).
    // Associação que veio do WhatsApp é sincronizada por definição;
    // remoção vinda do aparelho apaga a linha, salvo escrita nossa
    // ainda pendente (o worker confirma pelo etiqueta_resultado).
    let labelsSynced = 0;
    const labelIdByExternal = new Map<string, string>();
    const touchedConversations = new Set<string>();
    for (const label of batch.labels) {
      if (label.deleted) {
        // Apagada no aparelho: some da tela e das conversas.
        const { data: gone } = await db.from("whatsapp_labels")
          .update({ deleted: true, updated_at: now })
          .eq("owner_profile_id", owner)
          .eq("external_id", label.externalId).select("id").maybeSingle();
        if (gone) {
          const { data: links } = await db
            .from("whatsapp_conversation_labels").delete()
            .eq("owner_profile_id", owner).eq("label_id", gone.id)
            .select("conversation_id");
          for (const link of links ?? []) {
            touchedConversations.add(link.conversation_id as string);
          }
          labelsSynced += 1;
        }
        continue;
      }
      const { data: saved } = await db.from("whatsapp_labels")
        .upsert({
          owner_profile_id: owner, external_id: label.externalId,
          name: label.name, color: label.color,
          predefined_id: label.predefinedId,
          deleted: label.deleted, origin: "whatsapp",
          updated_at: now,
        }, { onConflict: "owner_profile_id,external_id" })
        .select("id").maybeSingle();
      if (saved) {
        labelIdByExternal.set(label.externalId, saved.id as string);
        labelsSynced += 1;
      }
    }
    for (const assoc of batch.labelAssociations) {
      let labelId = labelIdByExternal.get(assoc.labelExternalId);
      if (!labelId) {
        const { data: found } = await db.from("whatsapp_labels")
          .select("id").eq("owner_profile_id", owner)
          .eq("external_id", assoc.labelExternalId).maybeSingle();
        if (found) {
          labelId = found.id as string;
        } else {
          // O vínculo chegou antes da etiqueta: guarda escondida até o
          // nome chegar, em vez de perder o vínculo.
          const { data: hidden } = await db.from("whatsapp_labels").insert({
            owner_profile_id: owner, external_id: assoc.labelExternalId,
            name: "Etiqueta", deleted: true, origin: "whatsapp",
          }).select("id").maybeSingle();
          if (!hidden) continue;
          labelId = hidden.id as string;
        }
        labelIdByExternal.set(assoc.labelExternalId, labelId);
      }
      let conversationId = idByJid.get(assoc.jid);
      if (!conversationId) {
        const { data: foundConv } = await db
          .from("whatsapp_conversations").select("id")
          .eq("owner_profile_id", owner)
          .eq("contact_phone", assoc.phone).maybeSingle();
        if (foundConv) {
          conversationId = foundConv.id as string;
        } else {
          const { data: created } = await db
            .from("whatsapp_conversations").insert({
              owner_profile_id: owner, contact_phone: assoc.phone,
              external_jid: assoc.jid, is_group: false,
            }).select("id").maybeSingle();
          if (!created) continue;
          conversationId = created.id as string;
        }
        idByJid.set(assoc.jid, conversationId);
      }
      if (assoc.action === "add") {
        // Remoção pedida na tela e ainda na fila vence o eco do aparelho.
        const { data: removing } = await db
          .from("whatsapp_conversation_labels").select("id")
          .eq("conversation_id", conversationId).eq("label_id", labelId)
          .eq("sync_state", "pendente_remocao").maybeSingle();
        if (removing) continue;
        await db.from("whatsapp_conversation_labels").upsert({
          owner_profile_id: owner, conversation_id: conversationId,
          label_id: labelId, origin: "whatsapp",
          sync_state: "sincronizada", sync_detail: null,
          updated_at: now,
        }, { onConflict: "conversation_id,label_id" });
      } else {
        await db.from("whatsapp_conversation_labels").delete()
          .eq("owner_profile_id", owner)
          .eq("conversation_id", conversationId)
          .eq("label_id", labelId)
          .neq("sync_state", "pendente_envio");
      }
      touchedConversations.add(conversationId);
      labelsSynced += 1;
    }
    for (const conversationId of touchedConversations) {
      await refreshConversationTags(db, owner, conversationId)
        .catch(() => undefined);
    }
    // Mensagem nova reanalisa a conversa na hora (regras locais):
    // etapa/etiqueta/resumo e agendamento pedido não esperam o
    // botão Sincronizar.
    if (fresh.length) {
      const affected = [...new Set(fresh
        .map((m) => idByJid.get(m.jid)).filter(Boolean))] as string[];
      if (affected.length) {
        await reanalyzeWhatsappConversations(db, owner, affected)
          .catch(() => undefined);
      }
    }
    for (const receipt of batch.receipts) {
      if (receipt.status === "apagada") {
        await hideDeletedMessage(db, owner, receipt);
        continue;
      }
      await db.from("whatsapp_messages").update(
        receipt.status === "lida"
          ? { read_at: receipt.at, delivered_at: receipt.at }
          : { delivered_at: receipt.at })
        .eq("owner_profile_id", owner)
        .eq("external_id", receipt.externalId);
    }
    await db.from("whatsapp_sessions").update({
      last_seen_at: now, updated_at: now,
    }).eq("owner_profile_id", owner);
    return NextResponse.json({
      ok: true, conversas: chats.length, mensagens: inserted,
      duplicadas: duplicates, recibos: batch.receipts.length,
      etiquetas: labelsSynced,
    });
  }

  const { event, error } = parseWhatsappWorkerEvent(body, now);
  if (!event) {
    return NextResponse.json(
      { ok: false, error: error ?? "Evento inválido." }, { status: 400 });
  }

  if (event.type === "qr") {
    const { error: err } = await db.from("whatsapp_sessions").upsert({
      owner_profile_id: owner, slot: event.slot, status: "aguardando_conexao",
      qr_code: event.qrCode, qr_expires_at: event.qrExpiresAt,
      last_seen_at: now, updated_at: now,
    }, { onConflict: "owner_profile_id,slot" });
    if (err) {
      return NextResponse.json(
        { ok: false, error: "Não deu para gravar o QR agora." },
        { status: 500 });
    }
    return NextResponse.json({ ok: true, status: "aguardando_conexao" });
  }

  if (event.type === "pairing_code") {
    const { error: err } = await db.from("whatsapp_sessions").update({
      pairing_code: event.pairingCode,
      pairing_code_expires_at: event.pairingExpiresAt,
      last_seen_at: now, updated_at: now,
    }).eq("owner_profile_id", owner).eq("slot", event.slot);
    if (err) {
      return NextResponse.json(
        { ok: false, error: "Não deu para gravar o código agora." },
        { status: 500 });
    }
    return NextResponse.json({ ok: true, status: "aguardando_conexao" });
  }

  if (event.type === "conectado") {
    const { error: err } = await db.from("whatsapp_sessions").upsert({
      owner_profile_id: owner, slot: event.slot, status: "conectado", phone: event.phone,
      connected_at: now, expires_at: null, // conexão sem prazo
      qr_code: null, qr_expires_at: null,
      last_seen_at: now, updated_at: now,
    }, { onConflict: "owner_profile_id,slot" });
    if (err) {
      return NextResponse.json(
        { ok: false, error: "Não deu para gravar a conexão agora." },
        { status: 500 });
    }
    await db.from("whatsapp_sessions").update({
      pairing_code: null, pairing_code_expires_at: null,
      pairing_phone: null, pairing_requested_at: null,
    }).eq("owner_profile_id", owner).then(() => undefined, () => undefined);
    await audit("conectado", `Número ${event.phone} conectado.`);
    await notify("whatsapp_conectado", "WhatsApp conectado",
      "Seu número conectou no WhatsApp Auto.");
    return NextResponse.json({ ok: true, status: "conectado" });
  }

  if (event.type === "vigia") {
    // Vigia de 30 min do worker: sinal de vida + estado real.
    const current = await db.from("whatsapp_sessions")
      .select("status").eq("owner_profile_id", owner)
      .eq("slot", event.slot).maybeSingle();
    const was = current.data?.status as string | undefined;
    await db.from("whatsapp_sessions").upsert({
      owner_profile_id: owner, slot: event.slot,
      status: event.connected ? "conectado"
        : was === "conectado" ? "desconectado" : (was ?? "aguardando_conexao"),
      last_seen_at: now, updated_at: now,
    }, { onConflict: "owner_profile_id,slot" });
    if (!event.connected && was === "conectado") {
      await audit("desconectado",
        "Vigia: sessão do WhatsApp caiu.");
      await notify("whatsapp_sessao", "Sessão do WhatsApp caiu",
        "A vigia detectou a queda. Abra a aba WhatsApp Auto e "
        + "toque em Reconectar (QR ou código).");
    }
    return NextResponse.json({ ok: true, vigia: true });
  }

  if (event.type === "desconectado") {
    const { error: err } = await db.from("whatsapp_sessions").upsert({
      owner_profile_id: owner, slot: event.slot, status: "desconectado",
      qr_code: null, qr_expires_at: null,
      last_seen_at: now, updated_at: now,
    }, { onConflict: "owner_profile_id,slot" });
    if (err) {
      return NextResponse.json(
        { ok: false, error: "Não deu para gravar a queda agora." },
        { status: 500 });
    }
    await audit("desconectado", "Sessão do WhatsApp caiu.");
    await notify("whatsapp_sessao", "Sessão do WhatsApp caiu",
      "Abra a aba WhatsApp Auto e escaneie o QR de novo. "
      + "As conversas ficam guardadas.");
    return NextResponse.json({ ok: true, status: "desconectado" });
  }

  // Mensagem recebida: conversa do dono, sem duplicar pelo id externo.
  if (event.externalId) {
    const { data: existing } = await db.from("whatsapp_messages")
      .select("id").eq("owner_profile_id", owner)
      .eq("external_id", event.externalId).maybeSingle();
    if (existing) {
      return NextResponse.json({ ok: true, duplicada: true });
    }
  }
  const { data: found } = await db.from("whatsapp_conversations")
    .select("id,contact_name").eq("owner_profile_id", owner)
    .eq("contact_phone", event.phone).maybeSingle();
  let conversationId = found?.id as string | undefined;
  let nova = false;
  if (!conversationId) {
    const { data: created, error: err } = await db
      .from("whatsapp_conversations").insert({
        owner_profile_id: owner, contact_phone: event.phone,
        contact_name: event.name, stage: "novo",
        waiting_owner: true, last_message_at: now,
      }).select("id").single();
    if (err || !created) {
      return NextResponse.json(
        { ok: false, error: "Não deu para gravar a conversa agora." },
        { status: 500 });
    }
    conversationId = created.id as string;
    nova = true;
  }
  const { error: msgErr } = await db.from("whatsapp_messages").insert({
    owner_profile_id: owner, conversation_id: conversationId,
    direction: "recebida", kind: event.kind, body: event.body,
    transcription: event.transcription, sender: "cliente",
    status: "recebida", external_id: event.externalId,
  });
  if (msgErr) {
    return NextResponse.json(
      { ok: false, error: "Não deu para gravar a mensagem agora." },
      { status: 500 });
  }
  await db.from("whatsapp_conversations").update({
    waiting_owner: true, waiting_client: false, resolved: false,
    last_message_at: now, updated_at: now,
    ...(event.name && !found?.contact_name
      ? { contact_name: event.name } : {}),
  }).eq("id", conversationId).eq("owner_profile_id", owner);
  await db.from("whatsapp_sessions").update({
    last_seen_at: now, updated_at: now,
  }).eq("owner_profile_id", owner);
  await audit("mensagem_recebida",
    `${event.name ?? event.phone} chamou no WhatsApp.`, conversationId);
  await notify("whatsapp_interessado",
    nova ? "Novo interessado no WhatsApp" : "Mensagem no WhatsApp",
    `${event.name ?? event.phone} chamou no seu número. `
    + "Toque para abrir a conversa.", conversationId);
  return NextResponse.json({ ok: true, conversationId, nova });
}
