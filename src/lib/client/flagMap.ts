/**
 * Motor do mapa-múndi com bandeiras: desenha em canvas, com zoom, arrasto,
 * nome do país e, de perto, os estados. Contornos do Natural Earth (domínio
 * público) e bandeiras do flag-icons (MIT), servidos de public/maps.
 */
export interface FlagMapPoint {
  key: string;
  lat: number;
  lng: number;
  /** Texto completo mostrado abaixo do mapa. */
  label: string;
  /** Nome curto escrito ao lado do ponto, de perto. */
  city: string;
  total: number;
}

interface Shape {
  code: string;
  name: string;
  region: string;
  /** Caminho e limites de cada grupo de terras; cada grupo leva a bandeira. */
  groups: { path: Path2D; box: Box }[];
  labelX: number;
  labelY: number;
}
type Box = [number, number, number, number];
type RawRing = number[];
type RawCountry = [string, string, number, number, RawRing[][]];
type RawState = [string, string, number, number, RawRing[], string];
interface World { countries: Shape[]; flags: Map<string, HTMLCanvasElement> }
interface States { states: Shape[]; flags: Map<string, HTMLImageElement> }

const UNIT = 20;
const BOUNDS: Box = [-180 * UNIT, -84 * UNIT, 180 * UNIT, 58 * UNIT];
const FLAG_W = 160;
const FLAG_H = 120;
const SPRITE_COLUMNS = 16;
/** A partir daqui (pixels por grau) aparecem os estados. */
const STATE_ZOOM = 8;
const MAX_ZOOM = 90;
/** Em tela estreita, abre nas Américas; na larga cabe o mundo todo. */
const HOME_X = -55 * UNIT;
const NAVY = "#0A1628";
const BLUE = "#0057FF";

function toShape(code: string, name: string, x: number, y: number,
  groups: RawRing[][], region = ""): Shape {
  return {
    code, name, region, labelX: x, labelY: -y,
    groups: groups.map((rings) => {
      const path = new Path2D();
      const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
      for (const ring of rings) {
        let px = 0;
        let py = 0;
        for (let i = 0; i < ring.length; i += 2) {
          px += ring[i];
          py -= ring[i + 1];
          if (i === 0) path.moveTo(px, py);
          else path.lineTo(px, py);
          box[0] = Math.min(box[0], px);
          box[1] = Math.min(box[1], py);
          box[2] = Math.max(box[2], px);
          box[3] = Math.max(box[3], py);
        }
        path.closePath();
      }
      return { path, box };
    }),
  };
}

/** Mantém o mapa no quadro; o que cabe inteiro fica no centro. */
function clampCenter(value: number, half: number, min: number, max: number) {
  if (half * 2 >= max - min) return (min + max) / 2;
  return Math.min(max - half, Math.max(min + half, value));
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Mapa: ${response.status}`);
  return await response.json() as T;
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

let worldPromise: Promise<World> | null = null;
function loadWorld(): Promise<World> {
  worldPromise ??= (async () => {
    const [raw, sprite] = await Promise.all([
      getJson<{ flags: string[]; countries: RawCountry[] }>("/maps/world.json"),
      loadImage("/maps/flags.webp"),
    ]);
    const flags = new Map<string, HTMLCanvasElement>();
    raw.flags.forEach((code, index) => {
      const canvas = document.createElement("canvas");
      canvas.width = FLAG_W;
      canvas.height = FLAG_H;
      canvas.getContext("2d")?.drawImage(sprite,
        (index % SPRITE_COLUMNS) * FLAG_W,
        Math.floor(index / SPRITE_COLUMNS) * FLAG_H,
        FLAG_W, FLAG_H, 0, 0, FLAG_W, FLAG_H);
      flags.set(code, canvas);
    });
    return {
      flags,
      countries: raw.countries.map(([code, name, x, y, groups]) =>
        toShape(code, name, x, y, groups)),
    };
  })().catch((error) => { worldPromise = null; throw error; });
  return worldPromise;
}

let statesPromise: Promise<States> | null = null;
function loadStates(): Promise<States> {
  statesPromise ??= (async () => {
    const raw = await getJson<{
      states: RawState[]; flags: Record<string, string>;
    }>("/maps/states.json");
    const flags = new Map<string, HTMLImageElement>();
    await Promise.all(Object.entries(raw.flags).map(async ([code, svg]) => {
      flags.set(code, await loadImage(
        `data:image/svg+xml,${encodeURIComponent(svg)}`));
    }));
    return {
      flags,
      states: raw.states.map(([code, name, x, y, rings, region]) =>
        toShape(code, name, x, y, [rings], region)),
    };
  })().catch((error) => { statesPromise = null; throw error; });
  return statesPromise;
}

export interface FlagMapOptions {
  onLabel: (label: string | null) => void;
  onReady: () => void;
  onError: () => void;
  /** Complemento do estado, por código ISO (ex.: "BR-SP"). */
  regionNote?: (code: string) => string | null;
}

export class FlagMap {
  private world: World | null = null;
  private detail: States | null = null;
  private points: FlagMapPoint[] = [];
  private width = 0;
  private height = 0;
  private scale = 0;
  private centerX = HOME_X;
  private centerY = -20 * UNIT;
  private frame = 0;
  private hovered: Shape | null = null;
  private hoveredState: Shape | null = null;
  private lastLabel: string | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private travel = 0;
  /** Depois do primeiro toque, o dedo move o mapa em vez da página. */
  private engaged = false;
  private pendingFit = false;
  private observer: ResizeObserver;
  private listeners = new AbortController();
  private font: string;

  constructor(private canvas: HTMLCanvasElement,
    private options: FlagMapOptions) {
    this.font = getComputedStyle(canvas).fontFamily || "sans-serif";
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    this.listen();
    this.resize();
    this.load();
  }

  destroy() {
    this.observer.disconnect();
    this.listeners.abort();
    cancelAnimationFrame(this.frame);
  }

  load() {
    loadWorld().then((world) => {
      if (this.listeners.signal.aborted) return;
      this.world = world;
      this.options.onReady();
      this.draw();
    }, () => {
      if (!this.listeners.signal.aborted) this.options.onError();
    });
  }

  setRegionNote(note: FlagMapOptions["regionNote"]) {
    this.options.regionNote = note;
  }

  /** `fit` enquadra as cidades na primeira vez. */
  setPoints(points: FlagMapPoint[], fit = false) {
    this.points = points;
    if (fit && points.length) { this.pendingFit = true; this.fitPoints(); }
    this.draw();
  }

  zoomBy(factor: number, x = this.width / 2, y = this.height / 2) {
    if (!this.width) return;
    this.engaged = true;
    const [ux, uy] = this.toUnit(x, y);
    this.scale = Math.min(MAX_ZOOM / UNIT,
      Math.max(this.minScale(), this.scale * factor));
    this.centerX = ux - (x - this.width / 2) / this.scale;
    this.centerY = uy - (y - this.height / 2) / this.scale;
    this.update();
  }

  panBy(dx: number, dy: number) {
    if (!this.width) return;
    this.centerX -= dx / this.scale;
    this.centerY -= dy / this.scale;
    this.update();
  }

  reset() {
    this.scale = this.minScale();
    this.centerX = 0;
    this.centerY = -20 * UNIT;
    this.engaged = false;
    this.update();
  }

  // ------------------------------------------------------------- posição
  /** Mundo inteiro visível. */
  private minScale() {
    return Math.min(this.width / (BOUNDS[2] - BOUNDS[0]),
      this.height / (BOUNDS[3] - BOUNDS[1]));
  }

  /** Mapa preenchendo todo o quadro: a vista inicial. */
  private coverScale() {
    return Math.max(this.width / (BOUNDS[2] - BOUNDS[0]),
      this.height / (BOUNDS[3] - BOUNDS[1]));
  }

  private toUnit(x: number, y: number): [number, number] {
    return [this.centerX + (x - this.width / 2) / this.scale,
      this.centerY + (y - this.height / 2) / this.scale];
  }

  private toScreen(ux: number, uy: number): [number, number] {
    return [(ux - this.centerX) * this.scale + this.width / 2,
      (uy - this.centerY) * this.scale + this.height / 2];
  }

  private resize() {
    const { clientWidth, clientHeight } = this.canvas;
    if (!clientWidth || !clientHeight) return;
    const first = !this.width;
    const atCover = Math.abs(this.scale / this.coverScale() - 1) < 0.001;
    this.width = clientWidth;
    this.height = clientHeight;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(clientWidth * ratio);
    this.canvas.height = Math.round(clientHeight * ratio);
    if (first || atCover) this.scale = this.coverScale();
    this.scale = Math.max(this.scale, this.minScale());
    if (this.pendingFit) this.fitPoints();
    this.update();
  }

  private fitPoints() {
    if (!this.width) return;
    this.pendingFit = false;
    const xs = this.points.map((p) => p.lng * UNIT);
    const ys = this.points.map((p) => -p.lat * UNIT);
    const [left, right] = [Math.min(...xs), Math.max(...xs)];
    const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
    // Folga mínima: cidade sozinha ainda mostra o estado em volta.
    const spanX = Math.max(right - left, 14 * UNIT) * 1.35;
    const spanY = Math.max(bottom - top, 10 * UNIT) * 1.35;
    this.scale = Math.max(this.coverScale(),
      Math.min(this.width / spanX, this.height / spanY));
    this.centerX = (left + right) / 2;
    this.centerY = (top + bottom) / 2;
    this.update();
  }

  private update() {
    const halfW = this.width / 2 / this.scale;
    const halfH = this.height / 2 / this.scale;
    this.centerX = clampCenter(this.centerX, halfW, BOUNDS[0], BOUNDS[2]);
    this.centerY = clampCenter(this.centerY, halfH, BOUNDS[1], BOUNDS[3]);
    // Antes do primeiro toque, o dedo na vertical rola a página.
    this.canvas.style.touchAction = this.engaged ? "none" : "pan-y";
    if (this.showsStates() && !this.detail) {
      loadStates().then((detail) => {
        this.detail = detail;
        this.draw();
      }, () => undefined);
    }
    this.draw();
  }

  private showsStates() { return this.scale * UNIT >= STATE_ZOOM; }

  // ------------------------------------------------------------- desenho
  private draw() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.paint();
    });
  }

  private inView(box: Box) {
    const [left, top] = this.toUnit(0, 0);
    const [right, bottom] = this.toUnit(this.width, this.height);
    return box[2] >= left && box[0] <= right
      && box[3] >= top && box[1] <= bottom;
  }

  private paint() {
    const ctx = this.canvas.getContext("2d");
    if (!ctx || !this.width || this.listeners.signal.aborted) return;
    const ratio = this.canvas.width / this.width;
    const k = this.scale * ratio;
    const screen = () => ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    screen();
    ctx.fillStyle = NAVY;
    ctx.fillRect(0, 0, this.width, this.height);
    if (!this.world) return;
    ctx.setTransform(k, 0, 0, k,
      (this.width / 2 - this.centerX * this.scale) * ratio,
      (this.height / 2 - this.centerY * this.scale) * ratio);
    ctx.lineJoin = "round";

    const detail = this.showsStates() ? this.detail : null;
    const line = 1 / this.scale;
    for (const country of this.world.countries) {
      const large = detail?.flags.get(country.code);
      const flag = large ?? this.world.flags.get(country.code);
      const [fw, fh] = large ? [640, 480] : [FLAG_W, FLAG_H];
      for (const { path, box } of country.groups) {
        if (!this.inView(box)) continue;
        const pattern = flag && ctx.createPattern(flag, "repeat");
        if (pattern) {
          pattern.setTransform(new DOMMatrix([
            (box[2] - box[0]) / fw, 0, 0, (box[3] - box[1]) / fh,
            box[0], box[1]]));
          ctx.fillStyle = pattern;
        } else ctx.fillStyle = "#5B6B82";
        ctx.fill(path, "evenodd");
        // De perto, escurece para os nomes dos estados ficarem legíveis.
        if (large) {
          ctx.fillStyle = "rgba(10,22,40,.5)";
          ctx.fill(path, "evenodd");
        }
        ctx.strokeStyle = NAVY;
        ctx.lineWidth = line * 0.8;
        ctx.stroke(path);
      }
    }
    if (detail) {
      ctx.strokeStyle = "rgba(255,255,255,.55)";
      ctx.lineWidth = line * 0.8;
      for (const state of detail.states) {
        const { path, box } = state.groups[0];
        if (this.inView(box)) ctx.stroke(path);
      }
    }
    const marked = detail && this.hoveredState
      ? this.hoveredState : this.hovered;
    if (marked) {
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = line * 2.2;
      for (const { path } of marked.groups) ctx.stroke(path);
    }
    screen();
    const taken = this.paintPoints(ctx);
    this.paintNames(ctx, detail, taken);
  }

  private radius(point: FlagMapPoint) {
    return 5 + Math.min(8, Math.sqrt(point.total) * 1.4);
  }

  private paintPoints(ctx: CanvasRenderingContext2D) {
    const taken: Box[] = [];
    const visible = this.points.map((point) => {
      const [x, y] = this.toScreen(point.lng * UNIT, -point.lat * UNIT);
      return { point, x, y, r: this.radius(point) };
    }).filter(({ x, y }) => x > -20 && y > -20
      && x < this.width + 20 && y < this.height + 20);
    for (const { x, y, r } of [...visible].reverse()) {
      ctx.fillStyle = "rgba(0,87,255,.32)";
      ctx.beginPath();
      ctx.arc(x, y, r + 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = BLUE;
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      taken.push([x - r - 3, y - r - 3, x + r + 3, y + r + 3]);
    }
    if (this.showsStates()) {
      ctx.textAlign = "left";
      for (const { point, x, y, r } of visible) {
        this.write(ctx, point.city, x + r + 6, y, 12, taken);
      }
    }
    return taken;
  }

  /** Escreve só onde há espaço, para um nome nunca cobrir outro. */
  private write(ctx: CanvasRenderingContext2D, text: string,
    x: number, y: number, size: number, taken: Box[], maxWidth = Infinity) {
    ctx.font = `600 ${size}px ${this.font}`;
    const width = ctx.measureText(text).width;
    if (width > maxWidth) return;
    const left = ctx.textAlign === "center" ? x - width / 2 : x;
    const box: Box = [left - 2, y - size / 2 - 2,
      left + width + 2, y + size / 2 + 2];
    if (taken.some((other) => box[0] < other[2] && box[2] > other[0]
      && box[1] < other[3] && box[3] > other[1])) return;
    taken.push(box);
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 3;
    ctx.strokeStyle = NAVY;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = "#fff";
    ctx.fillText(text, x, y);
  }

  private paintNames(ctx: CanvasRenderingContext2D, detail: States | null,
    taken: Box[]) {
    if (!this.world || this.scale <= this.coverScale() * 1.4) return;
    ctx.textAlign = "center";
    const names = (shapes: Shape[], size: number) => {
      for (const shape of shapes) {
        const { box } = shape.groups[0];
        if (!this.inView(box)) continue;
        const [x, y] = this.toScreen(shape.labelX, shape.labelY);
        this.write(ctx, shape.name, x, y, size, taken,
          (box[2] - box[0]) * this.scale * 0.95);
      }
    };
    if (detail) names(detail.states, 12);
    names(detail
      ? this.world.countries.filter((c) => !detail.flags.has(c.code))
      : this.world.countries, 12);
  }

  // ------------------------------------------------------------- toque
  private find(shapes: Shape[], ux: number, uy: number) {
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return null;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return shapes.find((shape) => shape.groups.some(({ path, box }) =>
      ux >= box[0] && ux <= box[2] && uy >= box[1] && uy <= box[3]
      && ctx.isPointInPath(path, ux, uy, "evenodd"))) ?? null;
  }

  private identify(x: number, y: number) {
    if (!this.world) return;
    const [ux, uy] = this.toUnit(x, y);
    const point = this.points.find((item) => {
      const [px, py] = this.toScreen(item.lng * UNIT, -item.lat * UNIT);
      return Math.hypot(px - x, py - y) <= Math.max(12, this.radius(item) + 3);
    });
    const country = this.find(this.world.countries, ux, uy);
    const state = this.showsStates() && this.detail
      ? this.find(this.detail.states, ux, uy) : null;
    const note = state && this.options.regionNote?.(state.region);
    const place = state && country
      ? `${state.name}, ${country.name}` : country?.name ?? null;
    this.label(point?.label ?? (note ? `${place}: ${note}` : place));
    if (country !== this.hovered || state !== this.hoveredState) {
      this.hovered = country;
      this.hoveredState = state;
      this.draw();
    }
  }

  private label(text: string | null) {
    if (text === this.lastLabel) return;
    this.lastLabel = text;
    this.options.onLabel(text);
  }

  private listen() {
    const { signal } = this.listeners;
    const { canvas, pointers } = this;
    const at = (event: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    canvas.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      if (!pointers.size) this.travel = 0;
      pointers.set(event.pointerId, at(event));
      canvas.setPointerCapture(event.pointerId);
    }, { signal });
    canvas.addEventListener("pointermove", (event) => {
      const now = at(event);
      const before = pointers.get(event.pointerId);
      if (!before) {
        if (event.pointerType === "mouse") this.identify(now.x, now.y);
        return;
      }
      const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1];
      pointers.set(event.pointerId, now);
      this.travel += Math.hypot(now.x - before.x, now.y - before.y);
      if (other) {
        const was = Math.hypot(before.x - other.x, before.y - other.y);
        const is = Math.hypot(now.x - other.x, now.y - other.y);
        this.panBy((now.x - before.x) / 2, (now.y - before.y) / 2);
        if (was > 0) {
          this.zoomBy(is / was, (now.x + other.x) / 2, (now.y + other.y) / 2);
        }
      } else if (this.travel > 5) {
        canvas.style.cursor = "grabbing";
        this.panBy(now.x - before.x, now.y - before.y);
      }
    }, { signal });
    const release = (event: PointerEvent) => {
      if (!pointers.delete(event.pointerId)) return;
      canvas.style.cursor = "";
      if (event.type === "pointerup" && !pointers.size && this.travel <= 5) {
        const { x, y } = at(event);
        this.engaged = true;
        this.update();
        this.identify(x, y);
      }
    };
    canvas.addEventListener("pointerup", release, { signal });
    canvas.addEventListener("pointercancel", release, { signal });
    canvas.addEventListener("dblclick", (event) => {
      const { x, y } = at(event);
      this.zoomBy(2, x, y);
    }, { signal });
    // A roda só aproxima depois de clicar no mapa; antes, rola a página.
    canvas.addEventListener("wheel", (event) => {
      if (!event.ctrlKey && document.activeElement !== canvas) return;
      event.preventDefault();
      const { x, y } = at(event);
      this.zoomBy(Math.exp(-event.deltaY * 0.0015), x, y);
    }, { signal, passive: false });
    canvas.addEventListener("keydown", (event) => {
      const step = 60;
      const actions: Record<string, () => void> = {
        "+": () => this.zoomBy(1.6), "=": () => this.zoomBy(1.6),
        "-": () => this.zoomBy(1 / 1.6), "0": () => this.reset(),
        ArrowLeft: () => this.panBy(step, 0),
        ArrowRight: () => this.panBy(-step, 0),
        ArrowUp: () => this.panBy(0, step),
        ArrowDown: () => this.panBy(0, -step),
      };
      const action = actions[event.key];
      if (!action || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      action();
      this.identify(this.width / 2, this.height / 2);
    }, { signal });
  }
}
