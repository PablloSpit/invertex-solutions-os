"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { formatSeconds, useVoiceRecorder } from "@/lib/client/useVoiceRecorder";
import { whatsappFileError } from "@/lib/domain/whatsapp-auto";

/** Prévia do arquivo escolhido: áudio toca, imagem aparece, resto tem nome. */
export function FilePreview({ file }: { file: File }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const next = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  if (url && file.type.startsWith("audio/")) {
    return <audio controls src={url} className="wa-media-audio" />;
  }
  if (url && file.type.startsWith("image/")) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt={file.name} className="wa-attach-img" />;
  }
  if (url && file.type.startsWith("video/")) {
    return <video controls playsInline src={url} className="wa-attach-img" />;
  }
  return <span className="wa-attach-name">{file.name}</span>;
}

/**
 * Resposta da conversa como no WhatsApp: texto, arquivo do aparelho e
 * áudio gravado na hora. O que foi preenchido só some depois de enviado.
 */
export function WhatsappComposer({ busy, onText, onFile, children }: {
  busy: boolean;
  onText: (text: string) => Promise<boolean>;
  onFile: (file: File, caption: string) => Promise<boolean>;
  children?: ReactNode;
}) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const recorder = useVoiceRecorder((recorded) => pick(recorded));

  function pick(next: File) {
    const problem = whatsappFileError(next);
    setError(problem);
    if (!problem) setFile(next);
  }

  async function send() {
    if (busy || (!file && !text.trim())) return;
    const sent = file ? await onFile(file, text.trim()) : await onText(text);
    if (sent) { setText(""); setFile(null); setError(null); }
  }

  const problem = error ?? recorder.error;
  return (
    <div className="wa-composer">
      {problem && <p className="wa-composer-error" role="alert">{problem}</p>}
      {file && (
        <div className="wa-attach">
          <FilePreview file={file} />
          <button type="button" className="wa-composer-text" disabled={busy}
            onClick={() => setFile(null)}>Remover</button>
        </div>
      )}
      <div className="wa-reply">
        {recorder.recording ? (
          <>
            <span className="wa-recording" role="status">
              Gravando {formatSeconds(recorder.seconds)}
            </span>
            <button type="button" className="wa-composer-text"
              onClick={recorder.cancel}>Cancelar</button>
            <button type="button" className="btn btn-primary"
              onClick={recorder.stop}>Concluir</button>
          </>
        ) : (
          <>
            <input ref={inputRef} type="file" hidden
              aria-label="Escolher arquivo"
              onChange={(event) => {
                const next = event.target.files?.[0];
                event.target.value = "";
                if (next) pick(next);
              }} />
            <button type="button" className="wa-composer-icon" disabled={busy}
              aria-label="Enviar arquivo" title="Enviar arquivo"
              onClick={() => inputRef.current?.click()}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20 11.5l-8.3 8.3a5.4 5.4 0 0 1-7.6-7.6l8.6-8.6a3.6 3.6 0 0 1 5.1 5.1l-8.6 8.6a1.8 1.8 0 0 1-2.5-2.5l7.9-7.9" />
              </svg>
            </button>
            <input value={text} aria-label="Responder conversa"
              placeholder={file ? "Legenda" : "Responder como você…"}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  void send();
                }
              }} />
            {!file && !text.trim() && (
              <button type="button" className="wa-composer-icon"
                disabled={busy} aria-label="Gravar áudio" title="Gravar áudio"
                onClick={() => void recorder.start()}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 3.5a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0v-5a3 3 0 0 0-3-3zM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
                </svg>
              </button>
            )}
            {(file || text.trim()) && (
              <button type="button" className="btn btn-primary" disabled={busy}
                onClick={() => void send()}>
                {busy ? "Enviando…" : "Enviar"}
              </button>
            )}
            {children}
          </>
        )}
      </div>
    </div>
  );
}
