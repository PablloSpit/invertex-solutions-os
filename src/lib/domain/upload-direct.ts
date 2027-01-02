/**
 * Envio direto ao armazenamento privado. Arquivo grande não passa pelo
 * servidor (limite de poucos MB por requisição): o servidor confere e
 * devolve um endereço de envio de uso único; o aparelho manda o arquivo.
 */
export const MEDIA_MAX_BYTES = 200 * 1024 * 1024;

export interface UploadRequest { name: string; mime: string; size: number }
export interface PreparedUpload { path: string; token: string }

export function parseUploadRequest(body: Record<string, unknown>): UploadRequest {
  return {
    name: String(body.name ?? "").trim(),
    mime: String(body.mime ?? "").trim().toLowerCase(),
    size: Number(body.size ?? 0),
  };
}

/** Motivo da recusa em português, ou null quando pode enviar. */
export function mediaUploadIssue(
  file: UploadRequest, accepted: RegExp, acceptedLabel: string,
): string | null {
  if (!file.name || !Number.isFinite(file.size) || file.size <= 0) {
    return "Escolha um arquivo.";
  }
  if (!accepted.test(file.mime)) {
    return `Formato não aceito. Envie ${acceptedLabel}.`;
  }
  if (file.size > MEDIA_MAX_BYTES) return "Arquivo acima de 200 MB.";
  return null;
}

/** Caminho na pasta do dono, sem caractere que quebre o endereço. */
export function mediaUploadPath(
  folder: string, ownerId: string, name: string, now = Date.now(),
): string {
  const safe = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/\.{2,}/g, ".")
    .slice(-80) || "arquivo";
  return `${folder}/${ownerId}/${now}-${safe}`;
}

/** Erro do armazenamento em português de uso. */
export function uploadErrorMessage(message: string, fileName: string): string {
  if (/exceeded|too large|maximum allowed size|413/i.test(message)) {
    return `${fileName} é grande demais para o armazenamento. Reduza o arquivo e tente de novo.`;
  }
  if (/mime|not supported|invalid.*type/i.test(message)) {
    return `O formato de ${fileName} não é aceito.`;
  }
  return `Não foi possível enviar ${fileName}. Confira a internet e tente de novo.`;
}
