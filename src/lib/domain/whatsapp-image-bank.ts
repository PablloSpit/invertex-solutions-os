/**
 * Banco de imagens do WhatsApp Auto (30/12/2026, pedido de Pabllo).
 * Regras puras: formatos aceitos, assinatura do arquivo, variáveis da
 * legenda e plano de envio. O banco nasce VAZIO — nada aqui cria
 * imagem, categoria ou texto pronto; o dono adiciona manualmente.
 *
 * Formatos: PNG, JPG/JPEG, WEBP, GIF, AVIF, BMP, HEIC e HEIF, sem
 * limite de dimensões. SVG fica fora por segurança: é código (pode
 * carregar script) e o WhatsApp não o aceita como imagem — exporte
 * como PNG. Limite de bytes é só técnico (armazenamento): 50 MB.
 * No envio, o WhatsApp aceita imagem até 16 MB em JPG/PNG/WEBP;
 * fora disso a cópia enviada é convertida para JPG e o original
 * continua intacto no banco.
 */

export const WHATSAPP_IMAGE_BANK_MAX_BYTES = 50 * 1024 * 1024;
/** Teto do WhatsApp para imagem na conversa (mesmo da fila atual). */
export const WHATSAPP_IMAGE_SEND_MAX_BYTES = 16 * 1024 * 1024;

const IMAGE_TYPES: Record<string, { ext: string; label: string }> = {
  "image/jpeg": { ext: "jpg", label: "JPG" },
  "image/png": { ext: "png", label: "PNG" },
  "image/webp": { ext: "webp", label: "WEBP" },
  "image/gif": { ext: "gif", label: "GIF" },
  "image/avif": { ext: "avif", label: "AVIF" },
  "image/bmp": { ext: "bmp", label: "BMP" },
  "image/x-ms-bmp": { ext: "bmp", label: "BMP" },
  "image/heic": { ext: "heic", label: "HEIC" },
  "image/heif": { ext: "heif", label: "HEIF" },
};
export const WHATSAPP_IMAGE_BANK_MIMES = Object.keys(IMAGE_TYPES);
export const WHATSAPP_IMAGE_BANK_ACCEPT =
  ".png,.jpg,.jpeg,.webp,.gif,.avif,.bmp,.heic,.heif,"
  + WHATSAPP_IMAGE_BANK_MIMES.join(",");

const MIME_ALIASES: Record<string, string> = {
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/x-png": "image/png",
};

/** MIME normalizado do banco de imagens; null = formato fora. */
export function whatsappBankImageMime(
  type: string | null | undefined,
): string | null {
  const mime = (type ?? "").split(";")[0].trim().toLowerCase();
  const normalized = MIME_ALIASES[mime] ?? mime;
  return IMAGE_TYPES[normalized] ? normalized : null;
}

/** Alguns aparelhos não informam o tipo (HEIC no Windows): vale a extensão. */
export function whatsappBankImageMimeFromName(
  name: string | null | undefined,
): string | null {
  const ext = (name ?? "").toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  const byExt: Record<string, string> = {
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
    webp: "image/webp", gif: "image/gif", avif: "image/avif",
    bmp: "image/bmp", heic: "image/heic", heif: "image/heif",
  };
  return ext ? byExt[ext] ?? null : null;
}

export function whatsappBankImageExtension(mime: string): string {
  return IMAGE_TYPES[whatsappBankImageMime(mime) ?? ""]?.ext ?? "img";
}
export function whatsappBankImageLabel(mime: string): string {
  return IMAGE_TYPES[whatsappBankImageMime(mime) ?? ""]?.label
    ?? (mime.split("/")[1] ?? "imagem").toUpperCase();
}

/** Erro curto e claro, ou null se a imagem pode entrar no banco. */
export function whatsappBankImageError(file: {
  size: number; type: string; name?: string;
}): string | null {
  if (!file.size) return "O arquivo está vazio.";
  if (file.size > WHATSAPP_IMAGE_BANK_MAX_BYTES) {
    return "A imagem passa de 50 MB, o limite técnico do "
      + "armazenamento. Reduza o arquivo e tente de novo.";
  }
  const raw = (file.type ?? "").split(";")[0].trim().toLowerCase();
  const byName = whatsappBankImageMimeFromName(file.name);
  if (raw === "image/svg+xml" || /\.svg$/i.test(file.name ?? "")) {
    return "SVG não entra no banco por segurança (pode conter código) "
      + "e o WhatsApp não aceita como imagem. Exporte como PNG.";
  }
  if (whatsappBankImageMime(raw) || (!raw && byName)) return null;
  return "Formato não aceito. Use PNG, JPG, JPEG, WEBP, GIF, AVIF, "
    + "BMP, HEIC ou HEIF.";
}

/**
 * O conteúdo tem que ser mesmo a imagem declarada: arquivo renomeado
 * (ex.: SVG ou HTML como .png) não entra. Assinaturas dos formatos.
 */
export function whatsappBankImageSignatureError(
  head: ArrayLike<number>, mime: string,
): string | null {
  const b = Array.from(head as ArrayLike<number>);
  const ascii = (from: number, to: number) =>
    String.fromCharCode(...b.slice(from, to));
  const starts = (...bytes: number[]) =>
    bytes.every((v, i) => b[i] === v);
  const brand = b.length >= 12 && ascii(4, 8) === "ftyp"
    ? ascii(8, 12) : "";
  const ok = (() => {
    switch (whatsappBankImageMime(mime)) {
      case "image/jpeg": return starts(0xff, 0xd8, 0xff);
      case "image/png":
        return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
      case "image/gif": return /^GIF8[79]a$/.test(ascii(0, 6));
      case "image/webp":
        return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
      case "image/bmp": case "image/x-ms-bmp": return ascii(0, 2) === "BM";
      case "image/avif": return ["avif", "avis"].includes(brand);
      case "image/heic":
        return ["heic", "heix", "hevc", "heim", "heis", "hevm", "hevs"]
          .includes(brand);
      case "image/heif":
        return ["mif1", "mif2", "msf1", "heif", "heic", "heix"]
          .includes(brand);
      default: return false;
    }
  })();
  return ok ? null
    : "O conteúdo do arquivo não é uma imagem desse formato. "
      + "Escolha o arquivo original, sem renomear.";
}

/** Variáveis simples da legenda, trocadas pelos dados da conversa. */
export const WHATSAPP_CAPTION_VARIABLES = [
  { id: "nome", label: "Nome do cliente" },
  { id: "comercio", label: "Nome do comércio" },
  { id: "cidade", label: "Cidade" },
  { id: "telefone", label: "Telefone" },
] as const;
export type WhatsappCaptionVariable =
  typeof WHATSAPP_CAPTION_VARIABLES[number]["id"];
export type WhatsappCaptionValues =
  Partial<Record<WhatsappCaptionVariable, string | null | undefined>>;

const plainKey = (key: string) => key.toLowerCase()
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * Troca {{nome}} ou {nome} (com ou sem acento) pelos dados da
 * conversa. Variável desconhecida ou sem dado fica como está, para o
 * dono ver e adaptar antes de enviar — nunca some em silêncio.
 */
export function renderWhatsappCaption(
  template: string, values: WhatsappCaptionValues,
): string {
  return template.replace(
    /\{\{\s*([^{}]+?)\s*\}\}|\{\s*([^{}]+?)\s*\}/g,
    (match, double: string | undefined, single: string | undefined) => {
      const key = plainKey((double ?? single ?? "").trim());
      const value = (values as Record<string, string | null | undefined>)[key];
      return value && value.trim() ? value.trim() : match;
    });
}

export type WhatsappImageSendPlan =
  | { action: "original"; note: string }
  | { action: "documento"; note: string }
  | { action: "converter"; note: string };

/**
 * Como a imagem sai na conversa sem tocar no original do banco:
 * JPG/PNG/WEBP até 16 MB vai como está; GIF vai como arquivo para
 * não perder a animação; o resto (AVIF/BMP/HEIC/HEIF ou acima de
 * 16 MB) é convertido para JPG só na cópia enviada.
 */
export function whatsappImageSendPlan(
  mime: string, sizeBytes: number,
): WhatsappImageSendPlan {
  const normalized = whatsappBankImageMime(mime) ?? mime;
  if (normalized === "image/gif"
    && sizeBytes <= WHATSAPP_IMAGE_SEND_MAX_BYTES) {
    return { action: "documento",
      note: "GIF vai como arquivo para manter a animação; "
        + "o original fica no banco." };
  }
  if (["image/jpeg", "image/png", "image/webp"].includes(normalized)
    && sizeBytes <= WHATSAPP_IMAGE_SEND_MAX_BYTES) {
    return { action: "original",
      note: "Vai como imagem, no formato original." };
  }
  return { action: "converter",
    note: "Será convertida para JPG só no envio (o WhatsApp não "
      + "aceita esse formato/tamanho como imagem); o original "
      + "continua intacto no banco." };
}

export function whatsappImageSizeLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

/** Categorias já usadas pelo dono, sem repetir, em ordem alfabética. */
export function whatsappImageCategories(
  images: { category: string }[],
): string[] {
  return [...new Set(images.map((i) => i.category.trim())
    .filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
