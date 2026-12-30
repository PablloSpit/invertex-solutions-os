/**
 * Banco de vídeos do WhatsApp Auto (30/12/2026, pedido de Pabllo).
 * Regras puras: formatos aceitos, assinatura do arquivo e plano de
 * envio. O banco nasce VAZIO — nada aqui cria vídeo, categoria ou
 * texto pronto; o dono adiciona manualmente (ex.: vídeos de sites e
 * da placa NFC configurados para enviar na conversa).
 *
 * Formatos: MP4, MOV, WEBM, MKV, AVI, M4V, 3GP, MPEG, MPG, WMV,
 * FLV, OGV, TS e MTS, sem limite de dimensões nem de duração.
 * Limite de bytes é só técnico (armazenamento): 200 MB por arquivo.
 * No envio, MP4/MOV/3GP até 16 MB vai como vídeo do WhatsApp; os
 * outros formatos e os maiores vão como documento (arquivo) com a
 * legenda. Nunca há conversão simulada: o original sai como está.
 */

export const WHATSAPP_VIDEO_BANK_MAX_BYTES = 200 * 1024 * 1024;
/** Teto do WhatsApp para vídeo na conversa (mesmo da fila atual). */
export const WHATSAPP_VIDEO_SEND_MAX_BYTES = 16 * 1024 * 1024;
/** Documento na conversa: teto técnico igual ao do banco. */
export const WHATSAPP_VIDEO_DOCUMENT_MAX_BYTES =
  WHATSAPP_VIDEO_BANK_MAX_BYTES;

const VIDEO_TYPES: Record<string, { ext: string; label: string }> = {
  "video/mp4": { ext: "mp4", label: "MP4" },
  "video/quicktime": { ext: "mov", label: "MOV" },
  "video/webm": { ext: "webm", label: "WEBM" },
  "video/x-matroska": { ext: "mkv", label: "MKV" },
  "video/x-msvideo": { ext: "avi", label: "AVI" },
  "video/x-m4v": { ext: "m4v", label: "M4V" },
  "video/3gpp": { ext: "3gp", label: "3GP" },
  "video/mpeg": { ext: "mpeg", label: "MPEG" },
  "video/x-ms-wmv": { ext: "wmv", label: "WMV" },
  "video/x-flv": { ext: "flv", label: "FLV" },
  "video/ogg": { ext: "ogv", label: "OGV" },
  "video/mp2t": { ext: "ts", label: "TS" },
};
export const WHATSAPP_VIDEO_BANK_MIMES = Object.keys(VIDEO_TYPES);
export const WHATSAPP_VIDEO_BANK_ACCEPT =
  ".mp4,.mov,.webm,.mkv,.avi,.m4v,.3gp,.mpeg,.mpg,.wmv,.flv,.ogv,"
  + ".ts,.mts," + WHATSAPP_VIDEO_BANK_MIMES.join(",");

/** Sugestões de categoria na tela (datalist): não é seed, nada nasce. */
export const WHATSAPP_VIDEO_CATEGORY_SUGGESTIONS = ["Sites", "NFC"];

const MIME_ALIASES: Record<string, string> = {
  "video/avi": "video/x-msvideo",
  "video/x-mpeg": "video/mpeg",
  "video/mpg": "video/mpeg",
  "video/x-mpg": "video/mpeg",
  "video/3gp": "video/3gpp",
  "video/x-3gp": "video/3gpp",
  "video/mov": "video/quicktime",
  "video/x-quicktime": "video/quicktime",
  "video/matroska": "video/x-matroska",
  "video/x-mkv": "video/x-matroska",
  "application/x-matroska": "video/x-matroska",
  "video/flv": "video/x-flv",
  "video/x-ms-asf": "video/x-ms-wmv",
  "video/mts": "video/mp2t",
  "video/x-mts": "video/mp2t",
  "video/ts": "video/mp2t",
  "video/x-mp4": "video/mp4",
};

const EXT_MIMES: Record<string, string> = {
  mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm",
  mkv: "video/x-matroska", avi: "video/x-msvideo",
  m4v: "video/x-m4v", "3gp": "video/3gpp", mpeg: "video/mpeg",
  mpg: "video/mpeg", wmv: "video/x-ms-wmv", flv: "video/x-flv",
  ogv: "video/ogg", ts: "video/mp2t", mts: "video/mp2t",
};

/** MIME normalizado do banco de vídeos; null = formato fora. */
export function whatsappBankVideoMime(
  type: string | null | undefined,
): string | null {
  const mime = (type ?? "").split(";")[0].trim().toLowerCase();
  const normalized = MIME_ALIASES[mime] ?? mime;
  return VIDEO_TYPES[normalized] ? normalized : null;
}

/** Aparelho sem tipo (MKV/TS no Windows): vale a extensão. */
export function whatsappBankVideoMimeFromName(
  name: string | null | undefined,
): string | null {
  const ext = (name ?? "").toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  return ext ? EXT_MIMES[ext] ?? null : null;
}

/** MIME que vale para o arquivo: tipo declarado ou extensão. */
export function whatsappBankVideoFileMime(file: {
  type: string; name?: string;
}): string | null {
  return whatsappBankVideoMime(file.type)
    ?? whatsappBankVideoMimeFromName(file.name);
}

export function whatsappBankVideoExtension(mime: string): string {
  return VIDEO_TYPES[whatsappBankVideoMime(mime) ?? ""]?.ext ?? "mp4";
}
export function whatsappBankVideoLabel(mime: string): string {
  return VIDEO_TYPES[whatsappBankVideoMime(mime) ?? ""]?.label
    ?? (mime.split("/")[1] ?? "vídeo").toUpperCase();
}

/** Erro curto e claro, ou null se o vídeo pode entrar no banco. */
export function whatsappBankVideoError(file: {
  size: number; type: string; name?: string;
}): string | null {
  if (!file.size) return "O arquivo está vazio.";
  if (file.size > WHATSAPP_VIDEO_BANK_MAX_BYTES) {
    return "O vídeo passa de 200 MB, o limite técnico do "
      + "armazenamento. Reduza o arquivo e tente de novo.";
  }
  if (whatsappBankVideoFileMime(file)) return null;
  return "Formato não aceito. Use MP4, MOV, WEBM, MKV, AVI, M4V, "
    + "3GP, MPEG, MPG, WMV, FLV, OGV, TS ou MTS.";
}

const IMAGE_BRANDS = ["avif", "avis", "heic", "heix", "hevc", "heim",
  "heis", "hevm", "hevs", "mif1", "mif2", "msf1"];

/**
 * O conteúdo tem que ser mesmo o vídeo declarado: arquivo renomeado
 * (ex.: imagem ou HTML como .mp4) não entra. Assinatura de cada
 * contêiner; WEBM/MKV se separam pelo DocType do cabeçalho EBML.
 */
export function whatsappBankVideoSignatureError(
  head: ArrayLike<number>, mime: string,
): string | null {
  const b = Array.from(head as ArrayLike<number>);
  const ascii = (from: number, to: number) =>
    String.fromCharCode(...b.slice(from, to));
  const starts = (...bytes: number[]) =>
    bytes.every((v, i) => b[i] === v);
  const text = ascii(0, Math.min(b.length, 4096)).toLowerCase();
  const brand = b.length >= 12 && ascii(4, 8) === "ftyp"
    ? ascii(8, 12) : "";
  const bmff = brand !== "" && !IMAGE_BRANDS.includes(brand);
  // QuickTime/MP4 antigos começam direto no moov/mdat, sem ftyp.
  const bmffOld = ["moov", "mdat", "free", "skip", "wide", "pnot"]
    .includes(ascii(4, 8));
  const ebml = starts(0x1a, 0x45, 0xdf, 0xa3);
  const tsSync = (offset: number, step: number) =>
    b[offset] === 0x47
    && (b.length <= offset + step || b[offset + step] === 0x47)
    && (b.length <= offset + 2 * step
      || b[offset + 2 * step] === 0x47);
  const ok = (() => {
    switch (whatsappBankVideoMime(mime)) {
      case "video/mp4": case "video/quicktime":
      case "video/x-m4v": case "video/3gpp":
        return bmff || bmffOld;
      case "video/webm":
        return ebml && !text.includes("matroska");
      case "video/x-matroska":
        return ebml && !text.includes("webm");
      case "video/x-msvideo":
        return ascii(0, 4) === "RIFF" && ascii(8, 12) === "AVI ";
      case "video/mpeg":
        return starts(0x00, 0x00, 0x01, 0xba)
          || starts(0x00, 0x00, 0x01, 0xb3);
      case "video/x-ms-wmv":
        return starts(0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11,
          0xa6, 0xd9, 0x00, 0xaa, 0x00, 0x62, 0xce, 0x6c);
      case "video/x-flv":
        return ascii(0, 3) === "FLV" && b[3] === 0x01;
      case "video/ogg":
        return ascii(0, 4) === "OggS"
          && (text.includes("theora")
            || !(text.includes("vorbis") || text.includes("opus")));
      case "video/mp2t":
        // TS: sync a cada 188; MTS/M2TS: carimbo de 4 bytes + 192.
        return tsSync(0, 188) || tsSync(4, 192);
      default: return false;
    }
  })();
  return ok ? null
    : "O conteúdo do arquivo não é um vídeo desse formato. "
      + "Escolha o arquivo original, sem renomear.";
}

export type WhatsappVideoSendPlan =
  | { action: "video"; note: string }
  | { action: "documento"; note: string }
  | { action: "erro"; note: string };

/** Formatos que o WhatsApp toca como vídeo na conversa. */
export const WHATSAPP_VIDEO_NATIVE_MIMES = [
  "video/mp4", "video/quicktime", "video/3gpp",
];

/**
 * Como o vídeo sai na conversa, sem conversão nenhuma: MP4/MOV/3GP
 * até 16 MB vai como vídeo; outro formato ou maior vai como
 * documento (arquivo) com a legenda; acima do teto técnico, erro
 * claro em vez de envio quebrado.
 */
export function whatsappVideoSendPlan(
  mime: string, sizeBytes: number,
): WhatsappVideoSendPlan {
  const normalized = whatsappBankVideoMime(mime) ?? mime;
  if (sizeBytes > WHATSAPP_VIDEO_DOCUMENT_MAX_BYTES) {
    return { action: "erro",
      note: "Este vídeo passa de 200 MB e não pode ser enviado "
        + "pela conversa. Cadastre uma versão menor." };
  }
  if (WHATSAPP_VIDEO_NATIVE_MIMES.includes(normalized)
    && sizeBytes <= WHATSAPP_VIDEO_SEND_MAX_BYTES) {
    return { action: "video",
      note: "Vai como vídeo na conversa, no formato original." };
  }
  return { action: "documento",
    note: WHATSAPP_VIDEO_NATIVE_MIMES.includes(normalized)
      ? "Passa de 16 MB, o limite de vídeo do WhatsApp: vai como "
        + "documento (arquivo) com a legenda, sem conversão."
      : `${whatsappBankVideoLabel(normalized)} não toca como vídeo `
        + "no WhatsApp: vai como documento (arquivo) com a legenda, "
        + "sem conversão. Para tocar na conversa, cadastre em MP4." };
}
