"use client";

import type { WhatsappMessageRow } from "@/lib/data/whatsappAuto";

const KIND_LABEL: Record<string, string> = {
  texto: "", audio: "[áudio]", imagem: "[imagem]",
  documento: "[documento]",
};

/** Texto com link clicável (abre em nova aba, sem vazar referência). */
export function linkify(text: string) {
  const parts = text.split(/(https?:\/\/[^\s<>"']+)/g);
  return parts.map((part, i) => /^https?:\/\//.test(part)
    ? (
      <a key={i} href={part} target="_blank" rel="noreferrer noopener"
        className="wa-link">{part}</a>
    )
    : <span key={i}>{part}</span>);
}

/**
 * Conteúdo real da mensagem estilo WhatsApp: áudio com player,
 * imagem de verdade, vídeo, documento para baixar e link clicável.
 * Mídia vem de URL assinada do bucket privado; sem mídia baixada
 * ainda, mostra o rótulo e a transcrição pendente quando houver.
 */
export function WhatsappMessageContent(
  { m }: { m: WhatsappMessageRow },
) {
  const url = m.media_signed_url;
  const caption = m.body && !/^\[(áudio|imagem|documento|vídeo|figurinha|localização|contato|mensagem)\]$/.test(m.body)
    ? m.body : null;
  return (
    <>
      {url && m.kind === "audio" && (
        <audio controls preload="metadata" src={url}
          className="wa-media-audio" />
      )}
      {url && m.kind === "imagem" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="Imagem da conversa"
          className="wa-media-img" loading="lazy" />
      )}
      {url && m.kind === "documento"
        && (m.media_mime ?? "").startsWith("video/") && (
        <video controls preload="metadata" src={url}
          className="wa-media-video" />
      )}
      {url && m.kind === "documento"
        && !(m.media_mime ?? "").startsWith("video/") && (
        <a href={url} target="_blank" rel="noreferrer noopener"
          className="wa-media-doc">
          {m.media_name || "Abrir documento"}
        </a>
      )}
      {!url && m.kind !== "texto" && (
        <p>{KIND_LABEL[m.kind] ?? m.kind}</p>
      )}
      {caption && <p>{linkify(caption)}</p>}
      {m.kind === "audio" && (
        <p className="wa-transcription">
          {m.transcription
            ?? "Transcrição pendente (sem chave de transcrição)."}
        </p>
      )}
      {m.kind === "texto" && !caption && m.transcription && (
        <p>{linkify(m.transcription)}</p>
      )}
    </>
  );
}
