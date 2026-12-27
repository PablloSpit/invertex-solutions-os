/**
 * QR Code (byte mode, correção M, versões 1–20) gerado no próprio sistema,
 * sem dependência externa e sem enviar a URL/token para terceiros.
 * Usado no QR imprimível da loja (inscrição), no QR individual do cliente
 * e no QR de conexão do WhatsApp Auto (texto longo, versões maiores).
 */

// Tabelas da especificação QR para nível M.
const ECC_PER_BLOCK_M = [
  0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26,
  30, 22, 22, 24, 24, 28, 28, 26, 26, 26,
];
const NUM_BLOCKS_M = [
  0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5,
  5, 8, 9, 9, 10, 10, 11, 13, 14, 16,
];
const ALIGNMENT_CENTERS: number[][] = [
  [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
  [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
  [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66],
  [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78],
  [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90],
];

function totalCodewords(version: number): number {
  const size = version * 4 + 17;
  let result = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const numAlign = Math.floor(version / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (version >= 7) result -= 36;
  }
  void size;
  return Math.floor(result / 8);
}

function dataCapacityBits(version: number): number {
  return (totalCodewords(version)
    - ECC_PER_BLOCK_M[version] * NUM_BLOCKS_M[version]) * 8;
}

class BitBuffer {
  bits: number[] = [];
  append(value: number, length: number) {
    for (let i = length - 1; i >= 0; i--) this.bits.push((value >>> i) & 1);
  }
  get length() { return this.bits.length; }
}

// GF(256) com polinômio primitivo 0x11D.
const GF_EXP = new Array<number>(512);
const GF_LOG = new Array<number>(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x; GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}
function gfMul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function reedSolomonDivisor(degree: number): number[] {
  const result = new Array<number>(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = gfMul(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = gfMul(root, 0x02);
  }
  return result;
}

function reedSolomonRemainder(data: number[], divisor: number[]): number[] {
  const result = new Array<number>(divisor.length).fill(0);
  for (const byte of data) {
    const factor = byte ^ (result.shift() as number);
    result.push(0);
    divisor.forEach((coef, i) => { result[i] ^= gfMul(coef, factor); });
  }
  return result;
}

function encodeDataCodewords(bytes: number[], version: number): number[] {
  const capacity = dataCapacityBits(version);
  const bb = new BitBuffer();
  bb.append(0b0100, 4); // byte mode
  bb.append(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) bb.append(b, 8);
  bb.append(0, Math.min(4, capacity - bb.length));
  bb.append(0, (8 - (bb.length % 8)) % 8);
  for (let pad = 0xec; bb.length < capacity; pad ^= 0xec ^ 0x11) bb.append(pad, 8);
  const out: number[] = [];
  for (let i = 0; i < bb.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bb.bits[i + j];
    out.push(byte);
  }
  return out;
}

function addEccAndInterleave(data: number[], version: number): number[] {
  const numBlocks = NUM_BLOCKS_M[version];
  const eccPerBlock = ECC_PER_BLOCK_M[version];
  const total = totalCodewords(version);
  const shortBlockLen = Math.floor(total / numBlocks);
  const numShortBlocks = numBlocks - (total % numBlocks);
  const divisor = reedSolomonDivisor(eccPerBlock);
  const blocks: number[][] = [];
  let k = 0;
  for (let i = 0; i < numBlocks; i++) {
    const datLen = shortBlockLen - eccPerBlock + (i >= numShortBlocks ? 1 : 0);
    const block = data.slice(k, k + datLen);
    k += datLen;
    const ecc = reedSolomonRemainder(block, divisor);
    // Bloco curto ganha um byte de enchimento antes do ECC; o interleave pula ele.
    if (i < numShortBlocks) block.push(0);
    blocks.push([...block, ...ecc]);
  }
  const out: number[] = [];
  const maxLen = Math.max(...blocks.map((b) => b.length));
  for (let i = 0; i < maxLen; i++) {
    blocks.forEach((block, j) => {
      if (i !== shortBlockLen - eccPerBlock || j >= numShortBlocks) {
        if (i < block.length) out.push(block[i]);
      }
    });
  }
  return out;
}

type Grid = (boolean | null)[][];

function drawFunctionModules(version: number): { grid: Grid; size: number } {
  const size = version * 4 + 17;
  const grid: Grid = Array.from({ length: size }, () => new Array<boolean | null>(size).fill(null));
  const set = (x: number, y: number, v: boolean) => {
    if (x >= 0 && x < size && y >= 0 && y < size) grid[y][x] = v;
  };
  // Timing
  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  // Finders + separadores
  const finder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, dist !== 2 && dist !== 4);
      }
    }
  };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  // Alignment
  const centers = ALIGNMENT_CENTERS[version];
  for (const cy of centers) {
    for (const cx of centers) {
      const corner = (cx === centers[0] && cy === centers[0])
        || (cx === centers[0] && cy === centers[centers.length - 1])
        || (cx === centers[centers.length - 1] && cy === centers[0]);
      if (corner) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }
  // Reserva formato (preenchido depois da máscara) e dark module
  for (let i = 0; i < 9; i++) {
    if (grid[8][i] === null) grid[8][i] = false;
    if (grid[i][8] === null) grid[i][8] = false;
  }
  for (let i = 0; i < 8; i++) {
    grid[8][size - 1 - i] = false;
    grid[size - 1 - i][8] = false;
  }
  grid[size - 8][8] = true;
  // Informação de versão (7+)
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const bit = ((bits >>> i) & 1) === 1;
      grid[Math.floor(i / 3)][size - 11 + (i % 3)] = bit;
      grid[size - 11 + (i % 3)][Math.floor(i / 3)] = bit;
    }
  }
  return { grid, size };
}

function drawCodewords(grid: Grid, data: number[]): void {
  const size = grid.length;
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (grid[y][x] === null) {
          let bit = false;
          if (i < data.length * 8) bit = ((data[Math.floor(i / 8)] >>> (7 - (i % 8))) & 1) === 1;
          grid[y][x] = bit;
          i++;
        }
      }
    }
  }
}

function applyMask(grid: Grid, isFunction: boolean[][], mask: number): boolean[][] {
  const size = grid.length;
  const out = grid.map((row) => row.map((v) => v === true));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (isFunction[y][x]) continue;
      let invert = false;
      switch (mask) {
        case 0: invert = (x + y) % 2 === 0; break;
        case 1: invert = y % 2 === 0; break;
        case 2: invert = x % 3 === 0; break;
        case 3: invert = (x + y) % 3 === 0; break;
        case 4: invert = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
        case 5: { const p = x * y; invert = p % 2 + p % 3 === 0; break; }
        case 6: { const p = x * y; invert = (p % 2 + p % 3) % 2 === 0; break; }
        case 7: invert = ((x + y) % 2 + (x * y) % 3) % 2 === 0; break;
      }
      if (invert) out[y][x] = !out[y][x];
    }
  }
  return out;
}

function drawFormatBits(modules: boolean[][], mask: number): void {
  const size = modules.length;
  const data = (0b00 << 3) | mask; // nível M = 00
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  const bits = ((data << 10) | rem) ^ 0x5412;
  const get = (i: number) => ((bits >>> i) & 1) === 1;
  // Coordenadas (x, y) da especificação; modules é indexado [y][x].
  for (let i = 0; i <= 5; i++) modules[i][8] = get(i);
  modules[7][8] = get(6);
  modules[8][8] = get(7);
  modules[8][7] = get(8);
  for (let i = 9; i < 15; i++) modules[8][14 - i] = get(i);
  for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = get(i);
  for (let i = 8; i < 15; i++) modules[size - 15 + i][8] = get(i);
  modules[size - 8][8] = true;
}

function penaltyScore(m: boolean[][]): number {
  const size = m.length;
  let score = 0;
  const runHistory = new Array<number>(7).fill(0);
  const finderPenalty = (history: number[]) => {
    const n = history[1];
    const core = n > 0 && history[2] === n && history[3] === n * 3
      && history[4] === n && history[5] === n;
    return (core && history[0] >= n * 4 && history[6] >= n ? 40 : 0)
      + (core && history[6] >= n * 4 && history[0] >= n ? 40 : 0);
  };
  const linePenalty = (line: boolean[]) => {
    let s = 0;
    let runColor = false;
    let run = 0;
    const history = new Array<number>(7).fill(0);
    const pushHistory = (len: number) => {
      if (history[0] === 0) len += size;
      history.pop(); history.unshift(len);
    };
    for (const cell of line) {
      if (cell === runColor) {
        run++;
        if (run === 5) s += 3;
        else if (run > 5) s += 1;
      } else {
        pushHistory(run);
        if (!runColor) s += finderPenalty(history);
        runColor = cell; run = 1;
      }
    }
    if (runColor) { pushHistory(run); s += finderPenalty(history); }
    return s;
  };
  void runHistory;
  for (let y = 0; y < size; y++) score += linePenalty(m[y]);
  for (let x = 0; x < size; x++) score += linePenalty(m.map((row) => row[x]));
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      if (m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) score += 3;
    }
  }
  const dark = m.flat().filter(Boolean).length;
  const total = size * size;
  const k = Math.floor((Math.abs(dark * 20 - total * 10) + total - 1) / total) - 1;
  score += Math.max(0, k) * 10;
  return score;
}

export interface QrMatrix { size: number; modules: boolean[][]; version: number }

/** Matriz do QR (true = módulo escuro). Lança erro se o texto não couber. */
export function qrMatrix(text: string): QrMatrix {
  const bytes = [...new TextEncoder().encode(text)];
  let version = 0;
  for (let v = 1; v <= 20; v++) {
    const needed = 4 + (v <= 9 ? 8 : 16) + bytes.length * 8;
    if (needed <= dataCapacityBits(v)) { version = v; break; }
  }
  if (!version) throw new Error("Texto longo demais para o QR Code.");
  const data = addEccAndInterleave(encodeDataCodewords(bytes, version), version);
  const { grid } = drawFunctionModules(version);
  const isFunction = grid.map((row) => row.map((v) => v !== null));
  drawCodewords(grid, data);
  let best: boolean[][] | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = applyMask(grid, isFunction, mask);
    drawFormatBits(candidate, mask);
    const score = penaltyScore(candidate);
    if (score < bestScore) { bestScore = score; best = candidate; }
  }
  return { size: grid.length, modules: best as boolean[][], version };
}

/** SVG do QR com margem de silêncio, pronto para tela e impressão. */
export function qrSvg(text: string, label: string): string {
  const { size, modules } = qrMatrix(text);
  const quiet = 4;
  const total = size + quiet * 2;
  let path = "";
  modules.forEach((row, y) => row.forEach((dark, x) => {
    if (dark) path += `M${x + quiet} ${y + quiet}h1v1h-1z`;
  }));
  const safeLabel = label.replace(/[<>&"]/g, "");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" role="img" aria-label="${safeLabel}"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${path}" fill="#0a1628"/></svg>`;
}
