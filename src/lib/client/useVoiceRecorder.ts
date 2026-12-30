"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/** Formatos que o WhatsApp toca; o primeiro aceito pelo navegador vale. */
const FORMATS = [
  { type: "audio/ogg;codecs=opus", mime: "audio/ogg", extension: "ogg" },
  { type: "audio/mp4;codecs=mp4a.40.2", mime: "audio/mp4", extension: "m4a" },
];

/** Gravação pelo microfone. O arquivo sai pronto em `onRecorded`. */
export function useVoiceRecorder(
  onRecorded: (file: File, seconds: number) => void,
) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const keepRef = useRef(false);
  const startingRef = useRef(false);
  const aliveRef = useRef(true);
  const callbackRef = useRef(onRecorded);
  useEffect(() => { callbackRef.current = onRecorded; }, [onRecorded]);

  const finish = useCallback((keep: boolean) => {
    keepRef.current = keep;
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; finish(false); };
  }, [finish]);

  useEffect(() => {
    if (!recording) return;
    const startedAt = Date.now();
    const timer = setInterval(
      () => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 250);
    return () => clearInterval(timer);
  }, [recording]);

  const start = useCallback(async () => {
    if (startingRef.current || recorderRef.current) return;
    setError(null);
    const format = typeof MediaRecorder === "undefined" ? undefined
      : FORMATS.find((f) => MediaRecorder.isTypeSupported(f.type));
    if (!format || !navigator.mediaDevices?.getUserMedia) {
      setError("Este aparelho não grava aqui. Envie um áudio já gravado.");
      return;
    }
    startingRef.current = true;
    let stream: MediaStream | null = null;
    try {
      // No APK, pede a permissao nativa antes: sem isso o WebView
      // recusa o microfone mesmo com a permissao liberada.
      const native = (window as unknown as {
        InVertexNative?: { requestAppPermission?: (k: string) => void };
      }).InVertexNative;
      native?.requestAppPermission?.("microfone");
      await new Promise((r) => setTimeout(r, 350));
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // A tela pode ter fechado enquanto o aparelho pedia a permissão.
      if (!aliveRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const tracks = stream.getTracks();
      const recorder = new MediaRecorder(stream, { mimeType: format.type });
      const chunks: Blob[] = [];
      const startedAt = Date.now();
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onstop = () => {
        tracks.forEach((track) => track.stop());
        recorderRef.current = null;
        if (!aliveRef.current) return;
        setRecording(false);
        if (!keepRef.current) return;
        if (!chunks.length) {
          setError("A gravação saiu vazia. Grave de novo.");
          return;
        }
        callbackRef.current(
          new File(chunks, `audio-${startedAt}.${format.extension}`,
            { type: format.mime }),
          Math.max(1, Math.round((Date.now() - startedAt) / 1000)));
      };
      recorderRef.current = recorder;
      keepRef.current = false;
      recorder.start();
      setSeconds(0);
      setRecording(true);
    } catch (err) {
      stream?.getTracks().forEach((track) => track.stop());
      recorderRef.current = null;
      const name = err instanceof Error ? err.name : "";
      setError(name === "NotFoundError"
        ? "Nenhum microfone encontrado neste aparelho."
        : "Microfone bloqueado. Atualize o app para a versão mais nova, permita o microfone nas configurações do aparelho e tente de novo.");
    } finally {
      startingRef.current = false;
    }
  }, []);

  return {
    recording, seconds, error, start,
    stop: () => finish(true), cancel: () => finish(false),
  };
}

export function formatSeconds(total: number): string {
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
