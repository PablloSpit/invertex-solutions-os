/**
 * Assinatura de contrato por link único (pedido do Pabllo em 26/12/2026):
 * o link vale 15 minutos, expira se o cliente não assinar e morre assim
 * que a assinatura é registrada. O download do contrato assinado sai na
 * mesma tela, logo após finalizar — reabrir o link não mostra mais nada.
 */

export const SIGNATURE_LINK_TTL_MINUTES = 15;
export const SIGNATURE_LINK_TTL_MS = SIGNATURE_LINK_TTL_MINUTES * 60_000;

export const SIGNATURE_PRIVACY_VERSION = "2026-12-26";
export const SIGNATURE_PRIVACY_TEXT =
  "Autorizo o tratamento dos meus dados para formalizar este contrato: " +
  "nome, assinatura desenhada, data/hora, IP e navegador ficam registrados " +
  "como evidência do aceite, conforme a política de privacidade e a LGPD.";

export const SIGNATURE_CONTRACT_ACCEPTANCE_TEXT =
  "Li todas as cláusulas acima, estou de acordo com o contrato e aceito " +
  "assiná-lo eletronicamente por este link.";

export type SignatureLinkState = "active" | "expired" | "signed" | "revoked";

export interface SignatureLinkTimes {
  expires_at: string;
  signed_at?: string | null;
  revoked_at?: string | null;
}

export function signatureExpiresAt(createdAt: Date = new Date()): string {
  return new Date(createdAt.getTime() + SIGNATURE_LINK_TTL_MS).toISOString();
}

export function signatureLinkState(
  link: SignatureLinkTimes,
  now: Date = new Date(),
): SignatureLinkState {
  if (link.signed_at) return "signed";
  if (link.revoked_at) return "revoked";
  if (new Date(link.expires_at).getTime() <= now.getTime()) return "expired";
  return "active";
}

export function signatureRemainingSeconds(
  expiresAt: string,
  now: Date = new Date(),
): number {
  return Math.max(
    0,
    Math.ceil((new Date(expiresAt).getTime() - now.getTime()) / 1000),
  );
}

export function formatSignatureCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export interface SignatureAcceptanceInput {
  signerName?: unknown;
  signaturePng?: unknown;
  signatureJpeg?: unknown;
  acceptedContract?: unknown;
  acceptedPrivacy?: unknown;
  /** Campo antigo: valia como aceite único; não substitui as duas caixas. */
  accepted?: unknown;
}

export type SignatureAcceptanceValidation =
  | { ok: true; signerName: string; signaturePng: string; signatureJpeg: string }
  | { ok: false; error: string };

const MAX_SIGNATURE_DATA_URL = 400_000;

export function validateSignatureAcceptance(
  input: SignatureAcceptanceInput,
): SignatureAcceptanceValidation {
  const signerName = typeof input.signerName === "string"
    ? input.signerName.trim()
    : "";
  if (signerName.length < 2 || signerName.length > 120) {
    return { ok: false, error: "Informe seu nome completo para assinar." };
  }
  if (input.acceptedContract !== true) {
    return {
      ok: false,
      error: "Marque a caixa confirmando que leu e aceita o contrato.",
    };
  }
  if (input.acceptedPrivacy !== true) {
    return {
      ok: false,
      error: "Marque a caixa da política de privacidade para finalizar.",
    };
  }
  const signaturePng = typeof input.signaturePng === "string"
    ? input.signaturePng
    : "";
  if (!signaturePng.startsWith("data:image/png;base64,")
      || signaturePng.length > MAX_SIGNATURE_DATA_URL) {
    return { ok: false, error: "Desenhe sua assinatura no quadro." };
  }
  const signatureJpeg = typeof input.signatureJpeg === "string"
    ? input.signatureJpeg
    : "";
  if (!signatureJpeg.startsWith("data:image/jpeg;base64,")
      || signatureJpeg.length > MAX_SIGNATURE_DATA_URL) {
    return { ok: false, error: "Desenhe sua assinatura no quadro." };
  }
  return { ok: true, signerName, signaturePng, signatureJpeg };
}

/** Remove a marcação do Markdown mantendo o texto das cláusulas. */
export function contractMarkdownToPlainLines(markdown: string): string[] {
  return markdown.split(/\r?\n/).map((raw) => {
    let line = raw.trimEnd();
    line = line.replace(/^#{1,6}\s+/, "");
    line = line.replace(/^>\s?/, "");
    line = line.replace(/\*\*([^*]+)\*\*/g, "$1");
    line = line.replace(/__([^_]+)__/g, "$1");
    line = line.replace(/`([^`]+)`/g, "$1");
    return line;
  });
}

export function wrapContractLine(line: string, width = 92): string[] {
  if (!line.trim()) return [""];
  const indent = line.startsWith("- ") ? "  " : "";
  const words = line.split(/\s+/).filter(Boolean);
  const wrapped: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > width && current) {
      wrapped.push(current);
      current = `${indent}${word}`;
    } else {
      current = candidate;
    }
  }
  if (current) wrapped.push(current);
  return wrapped;
}

export function signedContractFileName(companyName?: string | null): string {
  const slug = (companyName ?? "cliente")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "cliente";
  return `contrato-assinado-${slug}.pdf`;
}

/** Dimensões de um JPEG (para embutir a assinatura no PDF sem biblioteca). */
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

export interface SignedContractPdfInput {
  markdown: string;
  companyName?: string | null;
  signerName: string;
  signedAt: string;
  signerIp?: string | null;
  /** JPEG da assinatura desenhada (fundo branco), para embutir no PDF. */
  signatureJpeg?: Uint8Array | null;
}

const toLatin1 = (text: string) => [...text]
  .map((char) => (char.codePointAt(0)! <= 0xff ? char : "?")).join("");
const escapePdfText = (text: string) => toLatin1(text)
  .replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

/**
 * PDF do contrato assinado, gerado sem biblioteca: cláusulas completas,
 * página de assinatura com o desenho embutido e a evidência do aceite
 * (nome, data/hora, IP e as duas caixas marcadas).
 */
export function buildSignedContractPdf(
  input: SignedContractPdfInput,
): Uint8Array {
  const signedAtBr = new Date(input.signedAt).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
  });
  const bodyLines = contractMarkdownToPlainLines(input.markdown)
    .flatMap((line) => wrapContractLine(line));

  const LINES_PER_PAGE = 46;
  const textPages: string[][] = [];
  for (let i = 0; i < bodyLines.length; i += LINES_PER_PAGE) {
    textPages.push(bodyLines.slice(i, i + LINES_PER_PAGE));
  }
  if (!textPages.length) textPages.push([]);

  const jpeg = input.signatureJpeg ?? null;
  const jpegSize = jpeg ? jpegDimensions(jpeg) : null;
  const hasImage = Boolean(jpeg && jpegSize);

  // Objetos: 1 catálogo, 2 páginas, 3 fonte, 4 fonte negrito,
  // 5 imagem (se houver); conteúdo/página a partir daí.
  const firstPageObject = hasImage ? 6 : 5;
  const pageCount = textPages.length + 1; // + página de assinatura
  const objects = new Map<number, Uint8Array>();
  const encode = (text: string) =>
    Uint8Array.from(toLatin1(text), (char) => char.codePointAt(0)! & 0xff);
  const pageIds: number[] = [];

  const header = (page: number) => [
    "0.04 0.09 0.16 rg BT /F2 11 Tf 48 800 Td (INVERTEX SOLUTIONS) Tj ET",
    `0.36 0.42 0.51 rg BT /F1 9 Tf 430 800 Td (Pagina ${page} de ${pageCount}) Tj ET`,
    "0 0.34 1 RG 1.4 w 48 790 m 547 790 l S",
  ].join("\n");

  textPages.forEach((lines, index) => {
    const contentId = firstPageObject + index * 2;
    const pageId = contentId + 1;
    pageIds.push(pageId);
    const stream = [
      header(index + 1),
      "0.04 0.09 0.16 rg BT /F1 10.5 Tf 48 764 Td 15 TL",
      ...lines.map((line) => `(${escapePdfText(line)}) Tj T*`),
      "ET",
    ].join("\n");
    objects.set(contentId, encode(
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`));
    objects.set(pageId, encode(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] `
      + `/Contents ${contentId} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>`));
  });

  // Página de assinatura: desenho + evidência do aceite.
  const signContentId = firstPageObject + textPages.length * 2;
  const signPageId = signContentId + 1;
  pageIds.push(signPageId);
  const evidence = [
    `Assinado por: ${input.signerName}`,
    input.companyName ? `Empresa: ${input.companyName}` : "",
    `Data e hora: ${signedAtBr} (America/Sao_Paulo)`,
    input.signerIp ? `IP registrado: ${input.signerIp}` : "",
    "",
    "Aceites marcados pelo cliente no link de assinatura:",
    `- ${SIGNATURE_CONTRACT_ACCEPTANCE_TEXT}`,
    `- ${SIGNATURE_PRIVACY_TEXT}`,
    "",
    "Registro simples de aceite eletronico por link unico temporario,",
    "com nome, desenho da assinatura, data/hora e IP guardados pelo sistema.",
  ].filter((line, index, all) => line !== "" || all[index - 1] !== "");
  const evidenceLines = evidence.flatMap((line) => wrapContractLine(line, 88));
  const signStream = [
    header(pageCount),
    "0.04 0.09 0.16 rg BT /F2 17 Tf 48 758 Td (Contrato assinado) Tj ET",
    hasImage
      ? "q 360 0 0 130 48 596 cm /Im1 Do Q\n"
        + "0.55 0.62 0.72 RG 0.8 w 48 590 m 408 590 l S"
      : "0.36 0.42 0.51 rg BT /F1 10.5 Tf 48 700 Td "
        + "(Assinatura desenhada registrada no sistema.) Tj ET",
    "0.04 0.09 0.16 rg BT /F1 10.5 Tf 48 556 Td 15 TL",
    ...evidenceLines.map((line) => `(${escapePdfText(line)}) Tj T*`),
    "ET",
  ].join("\n");
  objects.set(signContentId, encode(
    `<< /Length ${signStream.length} >>\nstream\n${signStream}\nendstream`));
  objects.set(signPageId, encode(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] `
    + `/Contents ${signContentId} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> `
    + (hasImage ? "/XObject << /Im1 5 0 R >> " : "")
    + ">> >>"));

  objects.set(1, encode("<< /Type /Catalog /Pages 2 0 R >>"));
  objects.set(2, encode(
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] `
    + `/Count ${pageIds.length} >>`));
  objects.set(3, encode(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"));
  objects.set(4, encode(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"));
  if (hasImage && jpeg && jpegSize) {
    const head = encode(
      `<< /Type /XObject /Subtype /Image /Width ${jpegSize.width} `
      + `/Height ${jpegSize.height} /ColorSpace /DeviceRGB `
      + `/BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
    const tail = encode("\nendstream");
    const image = new Uint8Array(head.length + jpeg.length + tail.length);
    image.set(head, 0);
    image.set(jpeg, head.length);
    image.set(tail, head.length + jpeg.length);
    objects.set(5, image);
  }

  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (bytes: Uint8Array) => {
    chunks.push(bytes);
    length += bytes.length;
  };
  push(encode("%PDF-1.4\n"));
  const maxId = Math.max(...objects.keys());
  for (let id = 1; id <= maxId; id += 1) {
    offsets[id] = length;
    push(encode(`${id} 0 obj\n`));
    push(objects.get(id) ?? encode("<< >>"));
    push(encode("\nendobj\n"));
  }
  const xrefAt = length;
  push(encode(`xref\n0 ${maxId + 1}\n0000000000 65535 f \n`));
  for (let id = 1; id <= maxId; id += 1) {
    push(encode(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`));
  }
  push(encode(
    `trailer\n<< /Size ${maxId + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`));

  const pdf = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    pdf.set(chunk, at);
    at += chunk.length;
  }
  return pdf;
}
