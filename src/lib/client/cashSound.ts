import { SALE_SOUND_PREF_KEY, saleSoundEnabled } from "../domain/notifications.ts";

/**
 * Som de caixa registradora/dinheiro (~1 segundo), gerado com WebAudio —
 * nenhum arquivo externo. Toca quando chega notificação de venda com o
 * aplicativo aberto. Navegador só libera áudio após um toque/clique da
 * pessoa na página; por isso o contexto é "destravado" no primeiro gesto
 * e, se mesmo assim estiver bloqueado, fica em silêncio (sem erro na tela).
 */

let context: AudioContext | null = null;

function audioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext
    ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  context ??= new Ctor();
  return context;
}

/** Destrava o áudio no primeiro gesto (chamar uma vez, ex.: no registro do PWA). */
export function primeCashSound() {
  if (typeof window === "undefined") return;
  const unlock = () => {
    const ctx = audioContext();
    if (ctx && ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  };
  window.addEventListener("pointerdown", unlock, { once: true, passive: true });
  window.addEventListener("keydown", unlock, { once: true });
}

export function isSaleSoundOn(): boolean {
  try {
    return saleSoundEnabled(window.localStorage.getItem(SALE_SOUND_PREF_KEY));
  } catch {
    return true;
  }
}

export function setSaleSoundOn(on: boolean) {
  try {
    window.localStorage.setItem(SALE_SOUND_PREF_KEY, on ? "on" : "off");
  } catch {
    // Sem storage (modo privado): vale só nesta sessão, sem quebrar a tela.
  }
}

function tone(
  ctx: AudioContext, frequency: number, start: number, duration: number,
  type: OscillatorType, peak: number,
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.05);
}

function coinNoise(ctx: AudioContext, start: number, duration: number, peak: number) {
  const samples = Math.floor(ctx.sampleRate * duration);
  const buffer = ctx.createBuffer(1, samples, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < samples; i += 1) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / samples);
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = 5200;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(peak, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start(start);
}

/** "Cha-ching": moedas + sino da caixa, cerca de 1 segundo. */
export async function playCashSound(): Promise<boolean> {
  const ctx = audioContext();
  if (!ctx) return false;
  try {
    if (ctx.state === "suspended") await ctx.resume();
    if (ctx.state !== "running") return false;
  } catch {
    return false;
  }
  const t = ctx.currentTime + 0.02;
  // Moedas caindo (ruído metálico curto, três batidas).
  coinNoise(ctx, t, 0.09, 0.16);
  coinNoise(ctx, t + 0.09, 0.09, 0.13);
  coinNoise(ctx, t + 0.18, 0.12, 0.11);
  // Sino da caixa registradora (duas notas brilhantes).
  tone(ctx, 1567.98, t + 0.16, 0.55, "sine", 0.20); // G6
  tone(ctx, 2093.0, t + 0.28, 0.65, "sine", 0.18); // C7
  tone(ctx, 3135.96, t + 0.28, 0.4, "triangle", 0.06); // harmônico
  // Gaveta abrindo (batida grave curta).
  tone(ctx, 196, t + 0.05, 0.16, "triangle", 0.10);
  return true;
}
