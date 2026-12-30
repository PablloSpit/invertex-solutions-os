import {
  contractRepresentativeName, parseContractBlocks,
} from "./contract-document.ts";
import {
  CONTRACT_LOGO_HEIGHT, CONTRACT_LOGO_WIDTH, contractLogoJpeg,
} from "./contract-logo.ts";

/**
 * PDF do contrato em A4, sem biblioteca: cabeçalho com a logo oficial,
 * cláusulas com título, dados alinhados, página de assinatura e
 * numeração. O mesmo arquivo serve o celular e a impressão.
 */

/** Dimensões de um JPEG (para embutir a imagem no PDF). */
export function jpegDimensions(
  bytes: Uint8Array,
): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1];
    const length = (bytes[offset + 2] << 8) + bytes[offset + 3];
    if (length < 2 || offset + 2 + length > bytes.length) return null;
    // SOF0/SOF1/SOF2 trazem altura e largura.
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = (bytes[offset + 5] << 8) + bytes[offset + 6];
      const width = (bytes[offset + 7] << 8) + bytes[offset + 8];
      return width > 0 && height > 0 ? { width, height } : null;
    }
    offset += 2 + length;
  }
  return null;
}

export interface ContractPdfSignature {
  signerName: string;
  signerDocument?: string | null;
  signerEmail?: string | null;
  signerAddress?: string | null;
  signedAt: string;
  signerIp?: string | null;
  jpeg?: Uint8Array | null;
  /** Textos aceitos nas caixas do link. */
  acceptances?: string[];
}

export interface ContractPdfInput {
  markdown: string;
  companyName?: string | null;
  sellerName?: string | null;
  /** Ausente = contrato ainda não assinado (sai com as linhas em branco). */
  signature?: ContractPdfSignature | null;
}

// Larguras da Helvetica (1/1000 do corpo), do espaço ao til.
const REGULAR = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015,
  667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722,
  667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333,
  556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333,
  500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975,
  722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722,
  667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333,
  556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389,
  556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];

export function textWidth(text: string, size: number, bold = false): number {
  const table = bold ? BOLD : REGULAR;
  let total = 0;
  for (const char of text.normalize("NFD").replace(/[\u0300-\u036f]/g, "")) {
    total += table[char.charCodeAt(0) - 32] ?? (char === "—" ? 1000 : 556);
  }
  return (total * size) / 1000;
}

export function wrapText(text: string, width: number, size: number, bold = false): string[] {
  const out: string[] = [];
  let current = "";
  for (let word of text.split(/\s+/).filter(Boolean)) {
    // Palavra maior que a linha (link longo): quebra no limite.
    while (textWidth(word, size, bold) > width) {
      if (current) { out.push(current); current = ""; }
      let cut = word.length;
      while (cut > 1 && textWidth(word.slice(0, cut), size, bold) > width) cut -= 1;
      out.push(word.slice(0, cut));
      word = word.slice(cut);
    }
    const next = current ? `${current} ${word}` : word;
    if (current && textWidth(next, size, bold) > width) {
      out.push(current);
      current = word;
    } else current = next;
  }
  if (current) out.push(current);
  return out;
}

// Sinais fora do Latin-1 que a codificação WinAnsi do PDF tem.
const WIN_ANSI: Record<string, number> = {
  "€": 0x80, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94,
  "•": 0x95, "–": 0x96, "—": 0x97, "™": 0x99,
};
const toWinAnsi = (text: string) => [...text.normalize("NFC")].map((char) => {
  if (WIN_ANSI[char]) return String.fromCharCode(WIN_ANSI[char]);
  if (char === "\u2212") return "-";
  if (/\s/.test(char)) return " ";
  return char.codePointAt(0)! <= 0xff ? char : "?";
}).join("");
const escapeText = (text: string) => toWinAnsi(text)
  .replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
const encode = (text: string) =>
  Uint8Array.from(text, (char) => char.charCodeAt(0) & 0xff);
const joinBytes = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
};

const INK = "0.04 0.09 0.16 rg";
const BLUE = "0 0.34 1 rg";
const MUTED = "0.36 0.42 0.51 rg";
const LEFT = 52;
const RIGHT = 543;
const WIDTH = RIGHT - LEFT;
const BOTTOM = 66;
const BODY = 10.5;
const LEADING = 15.5;

export function buildContractPdf(rawInput: ContractPdfInput): Uint8Array {
  const input = {
    ...rawInput,
    sellerName: contractRepresentativeName(rawInput.sellerName),
  };
  const blocks = parseContractBlocks(input.markdown);
  const title = blocks.find((block) => block.kind === "title");
  const firstHeading = blocks.findIndex((block) => block.kind === "heading");
  const intro = blocks.slice(0, firstHeading < 0 ? 0 : firstHeading)
    .filter((block) => block.kind === "field");
  const numberField = intro.find((block) => block.kind === "field" && block.label === "Número");
  const inIntro = new Set<unknown>(intro);
  const body = blocks.filter((block) => block !== title && !inIntro.has(block));

  const pages: string[][] = [];
  let ops: string[] = [];
  let y = 0;
  const text = (value: string, x: number, at: number, size: number, bold = false, color = INK) =>
    ops.push(`${color} BT /${bold ? "F2" : "F1"} ${size} Tf ${x.toFixed(2)} ${at.toFixed(2)} Td (${escapeText(value)}) Tj ET`);
  const newPage = () => {
    ops = [];
    pages.push(ops);
    y = 792;
  };
  const room = (height: number) => { if (y - height < BOTTOM) newPage(); };
  const paragraph = (
    value: string, options: {
      x?: number; size?: number; bold?: boolean; color?: string; leading?: number;
    } = {},
  ) => {
    const { x = LEFT, size = BODY, bold = false, color = INK, leading = LEADING } = options;
    for (const line of wrapText(value, RIGHT - x, size, bold)) {
      room(leading);
      y -= leading;
      text(line, x, y, size, bold, color);
    }
  };

  // Primeira página: logo oficial, título e número/data/local.
  newPage();
  const logoWidth = (CONTRACT_LOGO_WIDTH / CONTRACT_LOGO_HEIGHT) * 40;
  ops.push(`q ${logoWidth.toFixed(2)} 0 0 40 ${LEFT} 758 cm /Im1 Do Q`);
  ops.push(`0 0.34 1 RG 1.4 w ${LEFT} 746 m ${RIGHT} 746 l S`);
  y = 734;
  paragraph(title?.kind === "title" ? title.text : "Contrato de prestação de serviços",
    { size: 17, bold: true, leading: 22 });
  y -= 8;
  if (intro.length) {
    const column = WIDTH / intro.length;
    y -= 14;
    intro.forEach((block, index) => {
      if (block.kind !== "field") return;
      text(block.label, LEFT + column * index, y, 9, false, MUTED);
      text(block.text, LEFT + column * index, y - 14, 11, true);
    });
    y -= 22;
  }

  for (const block of body) {
    if (block.kind === "heading") {
      room(58);
      y -= 14;
      paragraph(block.text, { size: 12.5, bold: true, color: BLUE, leading: 17 });
      y -= 3;
    } else if (block.kind === "party") {
      room(40);
      y -= 5;
      paragraph(block.text, { size: 9.5, bold: true, color: MUTED });
    } else if (block.kind === "field") {
      const label = `${block.label}: `;
      const labelWidth = textWidth(label, BODY, true);
      const first = wrapText(block.text, WIDTH - labelWidth, BODY);
      // Rótulo e valor na mesma linha quando cabem; senão, valor embaixo.
      if (first.length === 1) {
        room(LEADING);
        y -= LEADING;
        text(label.trimEnd(), LEFT, y, BODY, true);
        text(block.text, LEFT + labelWidth, y, BODY);
      } else {
        paragraph(label.trimEnd(), { bold: true });
        paragraph(block.text, { x: LEFT + 12 });
      }
    } else if (block.kind === "bullet") {
      const rows = wrapText(block.text, WIDTH - 14, BODY);
      rows.forEach((row, index) => {
        room(LEADING);
        y -= LEADING;
        if (index === 0) text("•", LEFT + 2, y, BODY, false, BLUE);
        text(row, LEFT + 14, y, BODY);
      });
    } else if (block.kind === "text") {
      y -= 3;
      paragraph(block.text);
    } else paragraph(block.text, { bold: true });
  }

  // Assinatura: evidência do aceite ou linhas em branco.
  const signature = input.signature ?? null;
  const jpeg = signature?.jpeg ?? null;
  const jpegSize = jpeg ? jpegDimensions(jpeg) : null;
  if (signature) {
    // Cabe na página atual quando sobra mais da metade; senão, página nova.
    if (y < 480) { newPage(); y = 770; } else y -= 44;
    text("Contrato assinado", LEFT, y, 17, true);
    y -= 16;
    if (jpeg && jpegSize) {
      const scale = Math.min(300 / jpegSize.width, 110 / jpegSize.height);
      const w = jpegSize.width * scale;
      const h = jpegSize.height * scale;
      y -= h;
      ops.push(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${LEFT} ${y.toFixed(2)} cm /Im2 Do Q`);
      y -= 6;
    } else {
      paragraph("Assinatura desenhada registrada no sistema.", { color: MUTED });
      y -= 10;
    }
    ops.push(`0.36 0.42 0.51 RG 0.8 w ${LEFT} ${y.toFixed(2)} m 352 ${y.toFixed(2)} l S`);
    paragraph(signature.signerName, { bold: true, size: 11.5 });
    if (signature.signerDocument) paragraph(`CPF/CNPJ: ${signature.signerDocument}`);
    if (signature.signerEmail) paragraph(`E-mail: ${signature.signerEmail}`);
    if (signature.signerAddress) paragraph(`Endereço: ${signature.signerAddress}`);
    if (input.companyName) paragraph(`CONTRATANTE: ${input.companyName}`);
    y -= 12;
    const when = new Date(signature.signedAt).toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
    });
    paragraph("Registro da assinatura", { bold: true, size: 12.5, color: BLUE });
    paragraph(`Data e hora: ${when} (horário de Brasília)`);
    if (signature.signerIp) paragraph(`IP registrado: ${signature.signerIp}`);
    if (signature.acceptances?.length) {
      y -= 8;
      paragraph("Aceites marcados no link de assinatura:", { bold: true });
      for (const line of signature.acceptances) {
        y -= 4;
        paragraph(line, { x: LEFT + 14 });
      }
    }
    y -= 10;
    paragraph("Aceite eletrônico por link único e temporário, com nome, documento, desenho da "
      + "assinatura, data, hora e IP guardados pelo sistema.", { size: 9, color: MUTED, leading: 13 });
    if (input.sellerName) {
      y -= 12;
      paragraph(`CONTRATADA: InVertex Solutions, representada por ${input.sellerName}.`);
    }
  } else {
    // As linhas de assinatura levam o título junto, nunca soltas na página.
    room(190);
    y -= 14;
    paragraph("Assinaturas", { bold: true, size: 12.5, color: BLUE });
    paragraph(numberField?.kind === "field"
      ? `As partes assinam o contrato ${numberField.text}.`
      : "As partes assinam este contrato.");
    y -= 60;
    const half = (WIDTH - 30) / 2;
    [["CONTRATANTE", input.companyName ?? ""],
      ["CONTRATADA", `InVertex Solutions${input.sellerName ? ` / ${input.sellerName}` : ""}`],
    ].forEach(([role, name], index) => {
      const x = LEFT + index * (half + 30);
      ops.push(`0.36 0.42 0.51 RG 0.8 w ${x} ${y} m ${x + half} ${y} l S`);
      text(role, x, y - 14, 9, true, MUTED);
      wrapText(name, half, BODY).slice(0, 3).forEach((line, row) =>
        text(line, x, y - 28 - row * 13, BODY));
    });
  }

  const footerNumber = numberField?.kind === "field" ? `Contrato ${numberField.text}` : "Contrato";
  pages.forEach((page, index) => {
    ops = page;
    if (index > 0) {
      text("InVertex Solutions", LEFT, 812, 9, true, MUTED);
      ops.push(`0.87 0.9 0.94 RG 0.6 w ${LEFT} 804 m ${RIGHT} 804 l S`);
    }
    text(footerNumber, LEFT, 34, 8.5, false, MUTED);
    const label = `Página ${index + 1} de ${pages.length}`;
    text(label, RIGHT - textWidth(label, 8.5), 34, 8.5, false, MUTED);
  });

  return assemble(pages, contractLogoJpeg(), jpeg && jpegSize ? { bytes: jpeg, ...jpegSize } : null);
}

function assemble(
  pages: string[][], logo: Uint8Array,
  drawing: { bytes: Uint8Array; width: number; height: number } | null,
): Uint8Array {
  // 1 catálogo, 2 páginas, 3 e 4 fontes, 5 logo, 6 assinatura.
  const objects: Uint8Array[] = [];
  const image = (bytes: Uint8Array, width: number, height: number) => joinBytes(
    encode(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} `
      + `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`),
    bytes, encode("\nendstream"));
  const firstPage = 7;
  const kids = pages.map((_, index) => `${firstPage + index * 2} 0 R`);
  objects[1] = encode("<< /Type /Catalog /Pages 2 0 R >>");
  objects[2] = encode(`<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages.length} >>`);
  objects[3] = encode("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objects[4] = encode("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  objects[5] = image(logo, CONTRACT_LOGO_WIDTH, CONTRACT_LOGO_HEIGHT);
  objects[6] = drawing ? image(drawing.bytes, drawing.width, drawing.height) : encode("<< >>");
  pages.forEach((page, index) => {
    const id = firstPage + index * 2;
    const stream = encode(page.join("\n"));
    objects[id] = encode("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
      + `/Contents ${id + 1} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> `
      + `/XObject << /Im1 5 0 R${drawing ? " /Im2 6 0 R" : ""} >> >> >>`);
    objects[id + 1] = joinBytes(
      encode(`<< /Length ${stream.length} >>\nstream\n`), stream, encode("\nendstream"));
  });

  const chunks: Uint8Array[] = [encode("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")];
  let length = chunks[0].length;
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = length;
    const chunk = joinBytes(encode(`${id} 0 obj\n`), objects[id], encode("\nendobj\n"));
    chunks.push(chunk);
    length += chunk.length;
  }
  const xref = offsets.slice(1)
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  chunks.push(encode(`xref\n0 ${objects.length}\n0000000000 65535 f \n${xref}`
    + `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`));
  return joinBytes(...chunks);
}
