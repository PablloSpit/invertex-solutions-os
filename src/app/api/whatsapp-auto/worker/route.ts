import { NextResponse } from "next/server";
import {
  authenticateAgent, requireAgentScope,
} from "@/lib/server/agentAuth";
import {
  parseWhatsappWorkerEvent, whatsappSessionExpiresAt,
} from "@/lib/domain/whatsapp-auto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/whatsapp-auto/worker — ponte do worker do WhatsApp Auto.
 * Autenticada pela chave de agente do dono (mesma validação de
 * /api/agent/*, escopo tasks:work): sem chave, 401; dono da sessão e
 * das conversas é sempre o dono da chave, nunca campo do corpo.
 * Eventos: qr, conectado, desconectado, mensagem recebida.
 * Nada aqui envia mensagem: resposta da IA continua piloto sugerida
 * na aba, aprovada pelo dono antes de sair (etapa posterior).
 */
export async function POST(request: Request) {
  const auth = await authenticateAgent(request);
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error }, { status: auth.status });
  }
  const scopeError = requireAgentScope(auth.agent, "tasks:work");
  if (scopeError) {
    return NextResponse.json(
      { ok: false, error: scopeError.error }, { status: scopeError.status });
  }
  const body = await request.json().catch(() => null);
  const now = new Date().toISOString();
  const { event, error } = parseWhatsappWorkerEvent(body, now);
  if (!event) {
    return NextResponse.json(
      { ok: false, error: error ?? "Evento inválido." }, { status: 400 });
  }
  const db = auth.client;
  const owner = auth.agent.profileId;

  async function notify(kind: string, title: string, text: string) {
    await db.from("notifications").insert({
      profile_id: owner, kind, title, body: text,
      link: "/whatsapp-auto",
      event_key: `whatsapp:${kind}:${Date.now()}`,
    }).then(() => undefined, () => undefined);
  }
  async function audit(action: string, detail: string,
    conversationId?: string | null) {
    await db.from("whatsapp_audit").insert({
      owner_profile_id: owner, conversation_id: conversationId ?? null,
      action, detail,
    }).then(() => undefined, () => undefined);
  }

  if (event.type === "qr") {
    const { error: err } = await db.from("whatsapp_sessions").upsert({
      owner_profile_id: owner, status: "aguardando_conexao",
      qr_code: event.qrCode, qr_expires_at: event.qrExpiresAt,
      last_seen_at: now, updated_at: now,
    }, { onConflict: "owner_profile_id" });
    if (err) {
      return NextResponse.json(
        { ok: false, error: "Não deu para gravar o QR agora." },
        { status: 500 });
    }
    return NextResponse.json({ ok: true, status: "aguardando_conexao" });
  }

  if (event.type === "conectado") {
    const { error: err } = await db.from("whatsapp_sessions").upsert({
      owner_profile_id: owner, status: "conectado", phone: event.phone,
      connected_at: now, expires_at: whatsappSessionExpiresAt(now),
      qr_code: null, qr_expires_at: null,
      last_seen_at: now, updated_at: now,
    }, { onConflict: "owner_profile_id" });
    if (err) {
      return NextResponse.json(
        { ok: false, error: "Não deu para gravar a conexão agora." },
        { status: 500 });
    }
    await audit("conectado", `Número ${event.phone} conectado.`);
    await notify("whatsapp_conectado", "WhatsApp conectado",
      "Seu número conectou no WhatsApp Auto. Reconexão em 90 dias.");
    return NextResponse.json({ ok: true, status: "conectado" });
  }

  if (event.type === "desconectado") {
    const { error: err } = await db.from("whatsapp_sessions").upsert({
      owner_profile_id: owner, status: "desconectado",
      qr_code: null, qr_expires_at: null,
      last_seen_at: now, updated_at: now,
    }, { onConflict: "owner_profile_id" });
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
    + "A conversa já está na aba WhatsApp Auto.");
  return NextResponse.json({ ok: true, conversationId, nova });
}
