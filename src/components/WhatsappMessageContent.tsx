"use client";

import { useRef } from "react";
import type { WhatsappMessageRow } from "@/lib/data/whatsappAuto";
import { whatsappPreview } from "@/lib/domain/whatsapp-auto";


/** Texto com link clicável (abre em nova aba, sem vazar referência). */
export function linkify(text: string) {
  // Pontuação no fim da frase não faz parte do endereço.
  const parts = text.split(
    /((?:https?:\/\/|\bwww\.)[^\s<>"']*[^\s<>"'.,;:!?)\]}])/gi);
  return parts.map((part, i) => i % 2
    ? (
      <a key={i} href={/^www\./i.test(part) ? `https://${part}` : part}
        target="_blank" rel="noreferrer noopener"
        className="wa-link">{part}</a>
    )
    : <span key={i}>{part}</span>);
}

/** Imagem da conversa: toque abre em tela cheia; Esc ou toque fecha. */
function WhatsappImage({ url }: { url: string }) {
  const ref = useRef<HTMLDialogElement | null>(null);
  return (
    <>
      <button type="button" className="wa-media-open"
        aria-label="Ampliar imagem"
        onClick={() => ref.current?.showModal()}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="Imagem da conversa"
          className="wa-media-img" loading="lazy" />
      </button>
      <dialog ref={ref} className="wa-viewer" aria-label="Imagem ampliada"
        onClick={() => ref.current?.close()}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="Imagem da conversa" loading="lazy" />
        <button type="button">Fechar</button>
      </dialog>
    </>
  );
}

/**
 * Conteúdo real da mensagem estilo WhatsApp: áudio com player,
 * imagem de verdade, vídeo, documento para baixar e link clicável.
 * Mídia vem de URL assinada do bucket privado; sem mídia baixada
 * ainda, diz o que é e que falta baixar. O tipo do arquivo manda:
 * vídeo antigo foi gravado como imagem.
 */
export function WhatsappMessageContent(
  { m, onRetryMedia }: {
    m: WhatsappMessageRow;
    onRetryMedia?: (messageId: string) => void;
  },
) {
  const url = m.media_signed_url;
  const caption = m.body && !/^\[(áudio|imagem|documento|vídeo|figurinha|localização|contato|mensagem)\]$/.test(m.body)
    ? m.body : null;
  const mime = m.media_mime ?? "";
  const show = !url || m.kind === "texto" ? null
    : mime.startsWith("video/") ? "video"
      : m.kind === "audio" || mime.startsWith("audio/") ? "audio"
        : m.kind === "imagem" || mime.startsWith("image/") ? "imagem"
          : "documento";
  return (
    <>
      {url && show === "audio" && (
        <audio controls preload="metadata" src={url}
          className="wa-media-audio" />
      )}
      {url && show === "imagem" && (
        <WhatsappImage url={url} />
      )}
      {url && show === "video" && (
        <video controls playsInline preload="metadata" src={url}
          className="wa-media-video" />
      )}
      {url && show === "documento" && (
        <a href={url} target="_blank" rel="noreferrer noopener"
          className="wa-media-doc">
          {m.media_name || "Abrir documento"}
        </a>
      )}
      {!url && m.kind !== "texto" && (
        <div className="wa-media-missing">
          <p>
            {m.media_error
              ?? `${whatsappPreview(m.kind, caption ? null : m.body)}`
                + " ainda baixando do WhatsApp…"}
          </p>
          {onRetryMedia && (
            <button type="button" className="wa-media-retry"
              onClick={() => onRetryMedia(m.id)}>
              Tentar de novo
            </button>
          )}
        </div>
      )}
      {m.kind === "audio" && url && !m.transcription
        && m.transcription_status === "pendente_configuracao" && (
        <p className="wa-transcription-pending">
          Transcrição pendente de configuração
        </p>
      )}
      {m.kind === "texto" && !caption && m.body && !m.transcription && (
        <p>{whatsappPreview(m.kind, m.body)}</p>
      )}
      {caption && <p>{linkify(caption)}</p>}
      {m.kind === "audio" && m.transcription && (
        <p className="wa-transcription">{m.transcription}</p>
      )}
      {m.kind === "texto" && !caption && m.transcription && (
        <p>{linkify(m.transcription)}</p>
      )}
    </>
  );
}
