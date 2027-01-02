"use client";
import { useEffect, useRef, useState } from "react";
import { Button, Field, Select, TextInput, Textarea, Toast, useToast } from "@/components/ui";
import {
  captionAt, captionWords, coverCrop, entrance, MOTION_LEVELS, SCENE_SECONDS,
  speechSegments, totalSeconds, VIDEO_FORMATS, wrapLines,
  type MotionLevel, type Segment, type VideoFormat,
} from "@/lib/domain/video-edit";
import { downloadBlob, shareFile, useIsNativeApp } from "./shared";

/**
 * Editor de vídeo e motion: corte, silêncio, gancho, legenda palavra a
 * palavra, chamada final e formato. Tudo acontece no aparelho; o vídeo
 * não é enviado a lugar nenhum e nada é publicado daqui.
 */
const MAX_BYTES = 300 * 1024 * 1024;
const STEP = 0.1;
const END_CARD = 2.2;
const TYPES = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4",
  "video/webm;codecs=vp9,opus", "video/webm"];

interface Edit {
  hook: string; caption: string; cta: string; format: VideoFormat;
  motion: MotionLevel; start: number; end: number; cutSilence: boolean;
}
const EMPTY: Edit = { hook: "", caption: "", cta: "", format: "9:16", motion: "discreta",
  start: 0, end: 0, cutSilence: true };

async function readLevels(file: File): Promise<number[]> {
  const context = new AudioContext();
  try {
    const audio = await context.decodeAudioData(await file.arrayBuffer());
    const samples = audio.getChannelData(0);
    const size = Math.floor(audio.sampleRate * STEP);
    const levels: number[] = [];
    for (let at = 0; at < samples.length; at += size) {
      let sum = 0;
      const until = Math.min(samples.length, at + size);
      for (let i = at; i < until; i += 8) sum += samples[i] * samples[i];
      levels.push(Math.sqrt(sum / Math.max(1, (until - at) / 8)));
    }
    return levels;
  } finally { void context.close(); }
}
const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

function drawText(
  ctx: CanvasRenderingContext2D, text: string, y: number, size: number, time: number,
  level: MotionLevel, color = "#ffffff",
) {
  const { width, height } = ctx.canvas;
  const move = entrance(level, time);
  ctx.save();
  ctx.globalAlpha = move.alpha;
  ctx.translate(width / 2, y + move.shift * height);
  ctx.scale(move.scale, move.scale);
  ctx.font = `800 ${size}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  const lines = wrapLines(text, width * 0.84, (line) => ctx.measureText(line).width);
  lines.forEach((line, index) =>
    ctx.fillText(line, 0, (index - (lines.length - 1) / 2) * size * 1.18));
  ctx.restore();
}

export function VideoEditorPanel() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const logo = useRef<HTMLImageElement>(null);
  const audio = useRef<{ context: AudioContext; out: MediaStreamAudioDestinationNode } | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const [source, setSource] = useState<{ url: string; name: string; seconds: number } | null>(null);
  const [levels, setLevels] = useState<number[] | null>(null);
  const [edit, setEdit] = useState(EMPTY);
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ url: string; blob: Blob } | null>(null);
  const [mode, setMode] = useState<"" | "lendo" | "previa" | "gerando">("");
  const [progress, setProgress] = useState(0);
  const nativeApp = useIsNativeApp();
  const { toast, showToast } = useToast();

  useEffect(() => () => {
    stop.current?.();
    void audio.current?.context.close();
  }, []);
  const sourceUrl = source?.url;
  useEffect(() => () => { if (sourceUrl) URL.revokeObjectURL(sourceUrl); }, [sourceUrl]);
  const resultUrl = result?.url;
  useEffect(() => () => { if (resultUrl) URL.revokeObjectURL(resultUrl); }, [resultUrl]);

  /** Qualquer mudança descarta o arquivo pronto: a próxima é outra versão. */
  const change = (next: Partial<Edit>) => {
    setEdit((current) => ({ ...current, ...next }));
    setResult(null);
  };

  const segments: Segment[] = !source ? []
    : edit.cutSilence && levels
      ? speechSegments(levels, STEP, edit.start, edit.end)
      : [{ from: edit.start, to: edit.end }];
  const scenes = edit.caption.split("\n").map((line) => line.trim()).filter(Boolean);
  const body = source ? totalSeconds(segments) : scenes.length * SCENE_SECONDS;
  const seconds = body + (edit.cta.trim() || !source ? END_CARD : 0);

  async function pick(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("video/")) { showToast("Escolha um arquivo de vídeo.", "error"); return; }
    if (file.size > MAX_BYTES) { showToast("Vídeo muito grande. O limite é 300 MB.", "error"); return; }
    setMode("lendo"); setResult(null); setLevels(null);
    const url = URL.createObjectURL(file);
    try {
      const length = await new Promise<number>((resolve, reject) => {
        const probe = document.createElement("video");
        probe.preload = "metadata";
        probe.onloadedmetadata = () => resolve(probe.duration);
        probe.onerror = () => reject(new Error());
        probe.src = url;
      });
      if (!Number.isFinite(length) || length <= 0) throw new Error();
      setSource({ url, name: file.name, seconds: length });
      setEdit((current) => ({ ...current, start: 0, end: length }));
      try { setLevels(await readLevels(file)); }
      catch { showToast("Este vídeo não tem áudio que dê para cortar sozinho."); }
    } catch {
      URL.revokeObjectURL(url);
      showToast("Este aparelho não abre esse vídeo. Tente em MP4.", "error");
    } finally { setMode(""); }
  }

  /** Um quadro do vídeo final no tempo `time`. */
  function draw(time: number, words: ReturnType<typeof captionWords>) {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const { width, height } = ctx.canvas;
    const base = Math.min(width, height);
    const player = video.current;
    ctx.fillStyle = "#0A1628";
    ctx.fillRect(0, 0, width, height);
    if (time >= body) {
      const mark = logo.current;
      if (mark?.complete && mark.naturalWidth) {
        const size = base * 0.3;
        ctx.save();
        ctx.globalAlpha = entrance(edit.motion, time - body).alpha;
        ctx.drawImage(mark, (width - size) / 2, height * 0.32 - size / 2, size,
          size * mark.naturalHeight / mark.naturalWidth);
        ctx.restore();
      }
      drawText(ctx, edit.cta, height * 0.62, base * 0.075, time - body - 0.15, edit.motion);
      return;
    }
    if (source && player?.videoWidth) {
      const crop = coverCrop(player.videoWidth, player.videoHeight, width, height);
      ctx.drawImage(player, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height);
      if (edit.hook.trim() && time < 3) {
        ctx.fillStyle = "rgba(10,22,40,.55)";
        ctx.fillRect(0, height * 0.1, width, height * 0.2);
        drawText(ctx, edit.hook, height * 0.2, base * 0.07, time, edit.motion);
      }
      const caption = captionAt(words, time);
      if (caption) {
        const size = base * 0.075;
        ctx.font = `800 ${size}px system-ui, sans-serif`;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.lineJoin = "round";
        ctx.lineWidth = size * 0.22;
        ctx.strokeStyle = "#0A1628";
        const gap = size * 0.3;
        const widths = caption.words.map((word) => ctx.measureText(word).width);
        const full = widths.reduce((sum, w) => sum + w, 0) + gap * (widths.length - 1);
        const fit = Math.min(1, (width * 0.9) / full);
        ctx.save();
        ctx.translate(width / 2, height * 0.74);
        ctx.scale(fit, fit);
        let x = -full / 2;
        caption.words.forEach((word, index) => {
          ctx.strokeText(word, x, 0);
          ctx.fillStyle = index === caption.active ? "#6AA3FF" : "#ffffff";
          ctx.fillText(word, x, 0);
          x += widths[index] + gap;
        });
        ctx.restore();
      }
      return;
    }
    const index = Math.min(scenes.length - 1, Math.floor(time / SCENE_SECONDS));
    const local = time - index * SCENE_SECONDS;
    ctx.fillStyle = "#0057FF";
    const bar = entrance(edit.motion === "nenhuma" ? "nenhuma" : "discreta", local).alpha;
    ctx.fillRect(width * 0.08, height * 0.9, width * 0.84 * ((index + bar) / scenes.length), base * 0.012);
    if (index === 0 && edit.hook.trim()) {
      drawText(ctx, edit.hook, height * 0.3, base * 0.055, local, edit.motion, "#B9D2FF");
    }
    drawText(ctx, scenes[index] ?? "", height * 0.5, base * 0.1, local, edit.motion);
  }

  /** Toca a montagem do começo ao fim; `record` guarda o arquivo. */
  async function play(record: boolean) {
    const board = canvas.current;
    if (!board || mode) return;
    if (!source && !scenes.length) {
      showToast("Escolha um vídeo ou escreva as frases do motion.", "error"); return;
    }
    const type = TYPES.find((entry) =>
      typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(entry));
    if (record && !type) { showToast("Este aparelho não gera vídeo. Use o Chrome atualizado.", "error"); return; }
    const size = VIDEO_FORMATS[edit.format];
    board.width = size.width;
    board.height = size.height;
    setMode(record ? "gerando" : "previa"); setProgress(0);
    if (record) setResult(null);
    const words = source ? captionWords(edit.caption, body) : [];
    const player = video.current;
    let frame = 0;
    let cancelled = false;
    let recorder: MediaRecorder | null = null;
    const chunks: Blob[] = [];
    let wake = () => undefined as void;
    stop.current = () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      player?.pause();
      wake();
    };
    try {
      const stream = board.captureStream(30);
      if (source && player) {
        if (!audio.current) {
          const context = new AudioContext();
          const out = context.createMediaStreamDestination();
          const node = context.createMediaElementSource(player);
          node.connect(out);
          node.connect(context.destination);
          audio.current = { context, out };
        }
        await audio.current.context.resume();
        for (const track of audio.current.out.stream.getAudioTracks()) stream.addTrack(track);
      }
      const seek = (at: number) => new Promise<void>((resolve) => {
        wake = resolve;
        if (!player || Math.abs(player.currentTime - at) < 0.02) { resolve(); return; }
        player.addEventListener("seeked", () => resolve(), { once: true });
        player.currentTime = at;
      });
      if (source) await seek(segments[0].from);
      draw(0, words);
      if (record) {
        recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6_000_000 });
        recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
        recorder.start(1000);
      }
      let done = 0;
      const until = (at: () => number, limit: number, offset: number) =>
        new Promise<void>((resolve) => {
          wake = resolve;
          const tick = () => {
            if (cancelled) { resolve(); return; }
            const now = at();
            draw(Math.min(offset + now, offset + limit), words);
            setProgress(Math.min(1, (offset + now) / seconds));
            if (now >= limit || (source && offset < body && player?.ended)) { resolve(); return; }
            frame = requestAnimationFrame(tick);
          };
          tick();
        });
      const timer = (from = performance.now()) => () => (performance.now() - from) / 1000;
      if (source && player) {
        for (const segment of segments) {
          if (cancelled) break;
          // Durante o salto a gravação espera, para o corte sair limpo.
          if (done > 0) {
            player.pause();
            if (recorder?.state === "recording") recorder.pause();
            await seek(segment.from);
            if (recorder?.state === "paused") recorder.resume();
          }
          await player.play();
          await until(() => player.currentTime - segment.from, segment.to - segment.from, done);
          done += segment.to - segment.from;
        }
        player.pause();
      } else await until(timer(), body, 0);
      if (!cancelled && seconds > body) await until(timer(), seconds - body, body);
      if (recorder) {
        const file = recorder;
        await new Promise<void>((resolve) => {
          file.onstop = () => resolve();
          file.stop();
        });
        if (!cancelled) {
          const blob = new Blob(chunks, { type: (type ?? "video/webm").split(";")[0] });
          setResult({ blob, url: URL.createObjectURL(blob) });
          setVersion((current) => current + 1);
          showToast("Vídeo pronto. Assista antes de usar.");
        }
      }
    } catch {
      if (!cancelled) showToast("Não foi possível montar o vídeo. Tente de novo.", "error");
    } finally {
      cancelAnimationFrame(frame);
      player?.pause();
      stop.current = null;
      setMode("");
    }
  }

  const name = `invertex-${source ? "video" : "motion"}-v${version}.${
    result?.blob.type.includes("mp4") ? "mp4" : "webm"}`;
  const busy = mode !== "";
  const size = VIDEO_FORMATS[edit.format];
  return (
    <div className="video-desk">
      <Toast message={toast?.message ?? null} tone={toast?.tone} />
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <video ref={video} src={source?.url} playsInline preload="auto" hidden />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={logo} src="/brand/icon-dark.png" alt="" hidden />

      <section className="card video-stage">
        {result ? (
          // eslint-disable-next-line jsx-a11y/media-has-caption
          <video src={result.url} controls playsInline style={{ aspectRatio: `${size.width}/${size.height}` }} />
        ) : (
          <canvas ref={canvas} width={size.width} height={size.height}
            role="img" aria-label="Prévia do vídeo" />
        )}
        {busy && mode !== "lendo" && (
          <progress value={progress} max={1} aria-label="Andamento" />
        )}
        <div className="actions">
          {mode === "previa" || mode === "gerando" ? (
            <Button variant="secondary" onClick={() => stop.current?.()}>Parar</Button>
          ) : result ? (
            <>
              <Button onClick={() => void downloadBlob(name, result.blob)}>Baixar</Button>
              {nativeApp && (
                <Button variant="secondary" onClick={() =>
                  void shareFile(name, result.blob, "Vídeo InVertex Solutions")}>Compartilhar</Button>
              )}
              <Button variant="ghost" onClick={() => setResult(null)}>Continuar editando</Button>
            </>
          ) : (
            <>
              <Button variant="secondary" disabled={busy} onClick={() => void play(false)}>Ver prévia</Button>
              <Button disabled={busy} onClick={() => void play(true)}>Gerar vídeo</Button>
            </>
          )}
        </div>
        {mode === "gerando" && <p role="status">Deixe esta tela aberta até terminar.</p>}
      </section>

      <section className="card">
        <Field label="Vídeo gravado">
          <input type="file" accept="video/*" disabled={busy}
            onChange={(e) => void pick(e.target.files?.[0])} />
        </Field>
        {source && (
          <>
            <p className="note">{source.name}, {clock(source.seconds)}. Final com {clock(seconds)}.</p>
            <div className="form-grid">
              <Field label={`Começa em ${clock(edit.start)}`}>
                <input type="range" className="desk-range" min={0} max={source.seconds} step={0.1}
                  value={edit.start} disabled={busy} onChange={(e) => change({
                    start: Math.min(Number(e.target.value), edit.end - 0.5) })} />
              </Field>
              <Field label={`Termina em ${clock(edit.end)}`}>
                <input type="range" className="desk-range" min={0} max={source.seconds} step={0.1}
                  value={edit.end} disabled={busy} onChange={(e) => change({
                    end: Math.max(Number(e.target.value), edit.start + 0.5) })} />
              </Field>
            </div>
            <label className="check-inline">
              <input type="checkbox" checked={edit.cutSilence && levels !== null}
                disabled={busy || levels === null}
                onChange={(e) => change({ cutSilence: e.target.checked })} /> Cortar silêncios
            </label>
            <div className="actions">
              <Button size="sm" variant="ghost" disabled={busy}
                onClick={() => { setSource(null); setLevels(null); setResult(null); }}>
                Tirar vídeo</Button>
            </div>
          </>
        )}
        <div className="form-grid">
          <Field label="Formato">
            <Select value={edit.format} disabled={busy}
              onChange={(e) => change({ format: e.target.value as VideoFormat })}>
              {Object.entries(VIDEO_FORMATS).map(([id, format]) => (
                <option key={id} value={id}>{format.label}</option>
              ))}
            </Select>
          </Field>
          <Field label="Animação">
            <Select value={edit.motion} disabled={busy}
              onChange={(e) => change({ motion: e.target.value as MotionLevel })}>
              {Object.entries(MOTION_LEVELS).map(([id, label]) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Gancho">
          <TextInput value={edit.hook} maxLength={70} disabled={busy}
            onChange={(e) => change({ hook: e.target.value })} />
        </Field>
        <Field label={source ? "Legenda falada" : "Frases do motion, uma por linha"}>
          <Textarea rows={6} value={edit.caption} maxLength={4000} disabled={busy}
            onChange={(e) => change({ caption: e.target.value })} />
        </Field>
        <Field label="Chamada final">
          <TextInput value={edit.cta} maxLength={60} disabled={busy}
            onChange={(e) => change({ cta: e.target.value })} />
        </Field>
      </section>
    </div>
  );
}
