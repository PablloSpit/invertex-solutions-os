"use client";
import {
  WHATSAPP_IMAGE_SEND_MAX_BYTES, whatsappBankImageExtension,
  whatsappBankImageLabel, whatsappBankImageMime, whatsappImageSendPlan,
} from "@/lib/domain/whatsapp-image-bank";

/**
 * Prepara a cópia que sai na conversa. O original do banco nunca é
 * alterado: formato/tamanho que o WhatsApp não aceita como imagem
 * vira JPG aqui, no aparelho de quem envia. Se o aparelho não sabe
 * abrir o formato (ex.: HEIC fora do Safari/iPhone), a imagem vai
 * como arquivo quando cabe — dito na tela, nunca simulado.
 */

export interface PreparedWhatsappImage {
  file: File; converted: boolean; note: string;
}

/** Dimensões para mostrar no banco; null quando o aparelho não abre. */
export async function whatsappImageDimensions(
  file: Blob,
): Promise<{ width: number; height: number } | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size.width > 0 && size.height > 0 ? size : null;
  } catch {
    return null;
  }
}

const MAX_SIDE = 4096;

async function convertToJpeg(blob: Blob, baseName: string):
  Promise<File | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    return null;
  }
  try {
    let scale = Math.min(1,
      MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    for (let round = 0; round < 6; round += 1) {
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      // JPG não tem transparência: fundo branco, nunca preto.
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);
      for (const quality of [0.92, 0.85, 0.78, 0.7]) {
        const out = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", quality));
        if (out && out.size <= WHATSAPP_IMAGE_SEND_MAX_BYTES) {
          return new File([out], `${baseName}.jpg`,
            { type: "image/jpeg" });
        }
      }
      scale *= 0.75;
    }
    return null;
  } finally {
    bitmap.close();
  }
}

export async function prepareWhatsappBankImage(
  blob: Blob,
  image: { title: string; mime: string; size_bytes: number;
    original_name?: string | null },
): Promise<PreparedWhatsappImage | { error: string }> {
  const mime = whatsappBankImageMime(image.mime) ?? image.mime;
  const plan = whatsappImageSendPlan(mime, blob.size);
  const baseName = (image.original_name ?? image.title)
    .replace(/\.[a-z0-9]+$/i, "").slice(0, 80) || "imagem";
  if (plan.action !== "converter") {
    return {
      file: new File([blob],
        `${baseName}.${whatsappBankImageExtension(mime)}`,
        { type: mime }),
      converted: false, note: plan.note,
    };
  }
  const converted = await convertToJpeg(blob, baseName);
  if (converted) {
    return { file: converted, converted: true, note: plan.note };
  }
  // Sem conversão neste aparelho: arquivo original quando cabe na
  // conversa; acima disso, erro claro em vez de envio quebrado.
  if (blob.size <= WHATSAPP_IMAGE_SEND_MAX_BYTES) {
    return {
      file: new File([blob],
        `${baseName}.${whatsappBankImageExtension(mime)}`,
        { type: mime }),
      converted: false,
      note: `Este aparelho não converte ${whatsappBankImageLabel(mime)}; `
        + "a imagem vai como arquivo, com a legenda.",
    };
  }
  return {
    error: `Não deu para converter esta imagem `
      + `(${whatsappBankImageLabel(mime)}) neste aparelho e ela `
      + "passa de 16 MB para ir como arquivo. Envie de um aparelho "
      + "que abra o formato ou cadastre uma versão JPG/PNG.",
  };
}
