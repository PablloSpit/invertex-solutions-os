/** Contas do editor de vídeo e do motion; a tela só desenha e grava. */
export const VIDEO_FORMATS = {
  "9:16": { label: "Vertical 9:16", width: 720, height: 1280 },
  "1:1": { label: "Quadrado 1:1", width: 1080, height: 1080 },
  "16:9": { label: "Horizontal 16:9", width: 1280, height: 720 },
} as const;
export type VideoFormat = keyof typeof VIDEO_FORMATS;

export const MOTION_LEVELS = { nenhuma: "Nenhuma", discreta: "Discreta", marcante: "Marcante" };
export type MotionLevel = keyof typeof MOTION_LEVELS;

export interface Segment { from: number; to: number }

const PAD = 0.15;
const MIN_SILENCE = 0.6;

/**
 * Trechos com fala. `levels` é o volume de cada janela de `step`
 * segundos. Silêncio curto fica, para o corte não engolir a respiração.
 */
export function speechSegments(
  levels: number[], step: number, start: number, end: number,
): Segment[] {
  const whole = [{ from: start, to: end }];
  const peak = levels.reduce((max, level) => Math.max(max, level), 0);
  if (peak < 0.01) return whole;
  const limit = Math.max(0.008, peak * 0.06);
  const parts: Segment[] = [];
  levels.forEach((level, index) => {
    const at = index * step;
    if (level < limit || at + step <= start || at >= end) return;
    const from = Math.max(start, at - PAD);
    const to = Math.min(end, at + step + PAD);
    const last = parts.at(-1);
    if (last && from - last.to < MIN_SILENCE - 2 * PAD) last.to = to;
    else parts.push({ from, to });
  });
  return parts.length ? parts : whole;
}

export const totalSeconds = (segments: Segment[]) =>
  segments.reduce((sum, segment) => sum + segment.to - segment.from, 0);

export interface CaptionWord { text: string; from: number; to: number }

/** Divide o tempo entre as palavras pelo tamanho de cada uma. */
export function captionWords(text: string, seconds: number): CaptionWord[] {
  const words = text.split(/\s+/).filter(Boolean);
  const weight = (word: string) => word.length + 2 + (/[.!?,;:]$/.test(word) ? 3 : 0);
  const total = words.reduce((sum, word) => sum + weight(word), 0);
  let at = 0;
  return words.map((word) => {
    const from = at;
    at += (weight(word) / total) * seconds;
    return { text: word, from, to: at };
  });
}

/** Até 3 palavras na tela, com a que está sendo dita em destaque. */
export function captionAt(words: CaptionWord[], time: number):
{ words: string[]; active: number } | null {
  const index = words.findIndex((word) => time >= word.from && time < word.to);
  if (index < 0) return null;
  const start = index - (index % 3);
  return { words: words.slice(start, start + 3).map((word) => word.text), active: index - start };
}

/** Entrada de um texto: some o deslocamento e aparece. */
export function entrance(level: MotionLevel, time: number) {
  if (level === "nenhuma") return { alpha: 1, shift: 0, scale: 1 };
  const length = level === "marcante" ? 0.45 : 0.3;
  const progress = Math.min(1, Math.max(0, time / length));
  const eased = 1 - (1 - progress) ** 3;
  return { alpha: eased,
    shift: (1 - eased) * (level === "marcante" ? 0.08 : 0.025),
    scale: level === "marcante" ? 0.9 + eased * 0.1 : 1 };
}

/** Quebra o texto em linhas que cabem na largura medida. */
export function wrapLines(
  text: string, width: number, measure: (line: string) => number,
): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const line = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && measure(line) <= width) lines[lines.length - 1] = line;
    else lines.push(word);
  }
  return lines;
}

/** Recorte central que preenche o quadro sem distorcer a imagem. */
export function coverCrop(
  sourceWidth: number, sourceHeight: number, width: number, height: number,
) {
  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const cropWidth = width / scale;
  const cropHeight = height / scale;
  return { x: (sourceWidth - cropWidth) / 2, y: (sourceHeight - cropHeight) / 2,
    width: cropWidth, height: cropHeight };
}

export const SCENE_SECONDS = 2.4;
