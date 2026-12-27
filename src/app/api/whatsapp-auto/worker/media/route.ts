import { NextResponse } from "next/server";
import {
  authenticateAgent, requireAgentScope,
} from "@/lib/server/agentAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Mídia real da conversa: worker baixa do WhatsApp e posta aqui
 * (corpo binário, chave de agente do dono). Grava no bucket
 * PRIVADO whatsapp-media, pasta do dono, e vincula à mensagem
 * pelo external_id. Leitura só por URL assinada do dono (RLS).
 */
const ALLOWED = new Set([
  "audio/ogg", "audio/mpeg", "audio/mp4", "audio/aac", "audio/wav",
  "image/jpeg", "image/png", "image/webp", "image/gif",
  "video/mp4", "video/quicktime", "video/webm",
  "application/pdf", "text/plain", "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);
const EXT: Record<string, string> = {
  "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/mp4": "m4a",
  "audio/aac": "aac", "audio/wav": "wav", "image/jpeg": "jpg",
  "image/png": "png", "image/webp": "webp", "image/gif": "gif",
  "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm",
  "application/pdf": "pdf", "text/plain": "txt",
};

export async function POST(request: Request) {
  const auth = await authenticateAgent(request);
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error }, { status: auth.status });
  }
  const scopeError = requireAgentScope(auth.agent, "tasks:work");
  if (scopeError) {
    return NextResponse.json(
      { ok: false, error: scopeError.error },
      { status: scopeError.status });
  }
  const owner = auth.agent.profileId;
  const externalId = (request.headers.get("x-external-id") ?? "")
    .slice(0, 200);
  const mime = (request.headers.get("content-type") ?? "")
    .split(";")[0].trim().toLowerCase();
  const name = decodeURIComponent(
    request.headers.get("x-media-name") ?? "").slice(0, 200) || null;
  if (!externalId || !ALLOWED.has(mime)) {
    return NextResponse.json(
      { ok: false, error: "Mídia inválida." }, { status: 400 });
  }
  const buffer = Buffer.from(await request.arrayBuffer());
  if (!buffer.length || buffer.length > 16 * 1024 * 1024) {
    return NextResponse.json(
      { ok: false, error: "Mídia grande demais." }, { status: 400 });
  }
  const db = auth.client;
  const { data: message } = await db.from("whatsapp_messages")
    .select("id,media_path")
    .eq("owner_profile_id", owner).eq("external_id", externalId)
    .maybeSingle();
  if (!message) {
    return NextResponse.json(
      { ok: false, error: "Mensagem ainda não sincronizada." },
      { status: 409 });
  }
  if (message.media_path) {
    return NextResponse.json({ ok: true, duplicated: true });
  }
  const safe = externalId.replace(/[^A-Za-z0-9._-]/g, "_");
  const path = `${owner}/${safe}.${EXT[mime] ?? "bin"}`;
  const { error: uploadError } = await db.storage
    .from("whatsapp-media")
    .upload(path, buffer, { contentType: mime, upsert: true });
  if (uploadError) {
    return NextResponse.json(
      { ok: false, error: "Não deu para guardar a mídia agora." },
      { status: 500 });
  }
  const { error } = await db.from("whatsapp_messages").update({
    media_path: path, media_mime: mime,
    media_size: buffer.length, media_name: name,
  }).eq("id", message.id).eq("owner_profile_id", owner);
  if (error) {
    return NextResponse.json(
      { ok: false, error: "Não deu para vincular a mídia agora." },
      { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
