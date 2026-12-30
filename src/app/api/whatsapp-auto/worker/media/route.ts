import { NextResponse } from "next/server";
import { whatsappFileExtension } from "@/lib/domain/whatsapp-auto";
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
 * Arquivo acima de 4 MB não passa pela Vercel: o worker pede um
 * endereço de envio ("preparar"), manda direto ao bucket e confirma
 * ("concluir").
 */
const ALLOWED = new Set([
  "audio/ogg", "audio/mpeg", "audio/mp4", "audio/aac", "audio/wav",
  "image/jpeg", "image/png", "image/webp", "image/gif",
  "image/avif", "image/bmp", "image/x-ms-bmp",
  "image/heic", "image/heif",
  "video/mp4", "video/quicktime", "video/webm",
  "video/x-matroska", "video/x-msvideo", "video/x-m4v",
  "video/3gpp", "video/mpeg", "video/x-ms-wmv",
  "video/x-flv", "video/ogg", "video/mp2t",
  "application/pdf", "text/plain", "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "audio/x-m4a", "text/csv", "application/zip",
  "application/x-zip-compressed", "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
]);
const MAX_BYTES = 16 * 1024 * 1024;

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
  const contentType = (request.headers.get("content-type") ?? "")
    .split(";")[0].trim().toLowerCase();
  const direct = contentType === "application/json"
    ? await request.json().catch(() => null) as
      Record<string, unknown> | null : null;
  const text = (value: unknown) => typeof value === "string" ? value : "";
  const externalId = (direct ? text(direct.externalId)
    : request.headers.get("x-external-id") ?? "").slice(0, 200);
  const mime = direct
    ? text(direct.mime).split(";")[0].trim().toLowerCase() : contentType;
  const name = (direct ? text(direct.name) : decodeURIComponent(
    request.headers.get("x-media-name") ?? "")).slice(0, 200) || null;
  // Registro de erro/transcrição do worker (070): não carrega arquivo,
  // só o estado da mensagem. Sem a migration, o update falha e o
  // worker segue tentando baixar — nunca finge que registrou.
  if (direct && (direct.etapa === "erro" || direct.etapa === "transcricao")) {
    if (!externalId) {
      return NextResponse.json(
        { ok: false, error: "Mídia inválida." }, { status: 400 });
    }
    const patch = direct.etapa === "erro"
      ? {
        media_error: text(direct.erro).slice(0, 200)
          || "Não deu para baixar a mídia.",
        media_attempts: Math.min(99, Math.max(0,
          Math.round(Number(direct.tentativas) || 0))),
      }
      : {
        transcription: text(direct.transcricao).slice(0, 8000) || null,
        transcription_status: ["transcrita", "pendente_configuracao",
          "erro", "pendente"].includes(text(direct.estado))
          ? text(direct.estado) : "erro",
      };
    const { error } = await auth.client.from("whatsapp_messages")
      .update(patch).eq("owner_profile_id", owner)
      .eq("external_id", externalId);
    return error
      ? NextResponse.json({ ok: false, error: "Não registrou." },
        { status: 500 })
      : NextResponse.json({ ok: true });
  }
  if (!externalId || !ALLOWED.has(mime)) {
    return NextResponse.json(
      { ok: false, error: "Mídia inválida." }, { status: 400 });
  }
  const buffer = direct ? null : Buffer.from(await request.arrayBuffer());
  const size = buffer ? buffer.length : Number(direct?.size);
  if (!Number.isInteger(size) || size <= 0 || size > MAX_BYTES) {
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
  const file = `${safe}.${whatsappFileExtension(mime) ?? "bin"}`;
  const path = `${owner}/${file}`;
  const bucket = db.storage.from("whatsapp-media");
  const notStored = () => NextResponse.json(
    { ok: false, error: "Não deu para guardar a mídia agora." },
    { status: 500 });
  if (direct?.etapa === "preparar") {
    const { data: signed } = await bucket
      .createSignedUploadUrl(path, { upsert: true });
    return signed
      ? NextResponse.json({ ok: true, uploadUrl: signed.signedUrl })
      : notStored();
  }
  if (buffer) {
    const { error: uploadError } = await bucket
      .upload(path, buffer, { contentType: mime, upsert: true });
    if (uploadError) return notStored();
  } else {
    // Só vincula o que realmente chegou ao bucket.
    const { data: stored } = await bucket.list(owner, { search: file });
    if (!stored?.some((item) => item.name === file)) return notStored();
  }
  const { error } = await db.from("whatsapp_messages").update({
    media_path: path, media_mime: mime,
    media_size: size, media_name: name,
    media_error: null, media_retry_at: null,
  }).eq("id", message.id).eq("owner_profile_id", owner);
  if (error) {
    // Antes da migration 070 as colunas novas não existem: vincula
    // só o essencial em vez de perder a mídia já guardada.
    const { error: retryError } = await db.from("whatsapp_messages")
      .update({ media_path: path, media_mime: mime,
        media_size: size, media_name: name })
      .eq("id", message.id).eq("owner_profile_id", owner);
    if (retryError) {
      return NextResponse.json(
        { ok: false, error: "Não deu para vincular a mídia agora." },
        { status: 500 });
    }
  }
  return NextResponse.json({ ok: true });
}
