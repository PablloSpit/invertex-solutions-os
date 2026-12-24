/**
 * Regras puras da Fase 4 (portal, documentos/cofre, NFC/QR dinâmico,
 * Reviews e sites/domínios). Sem acesso a banco/rede: validação e
 * decisões testáveis isoladas; servidor e RLS repetem as travas que
 * importam (nunca confiar só no navegador).
 */

export const PORTAL_INVITE_DAYS = 7;
export const DOCUMENT_MAX_BYTES = 25 * 1024 * 1024;
export const DOCUMENT_BUCKET = "client-documents";

export const DOCUMENT_MIME_TYPES = [
  "application/pdf",
  "image/png", "image/jpeg", "image/webp",
  "text/plain", "text/csv", "text/markdown",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/zip",
] as const;

const EXTENSION_MIME: Record<string, readonly string[]> = {
  pdf: ["application/pdf"],
  png: ["image/png"],
  jpg: ["image/jpeg"], jpeg: ["image/jpeg"],
  webp: ["image/webp"],
  txt: ["text/plain"], md: ["text/markdown", "text/plain"],
  csv: ["text/csv", "text/plain", "application/vnd.ms-excel"],
  doc: ["application/msword"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  xls: ["application/vnd.ms-excel"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ppt: ["application/vnd.ms-powerpoint"],
  pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  zip: ["application/zip", "application/x-zip-compressed"],
};

export interface FileValidation { ok: boolean; error?: string; extension?: string }

/** Tipo, extensão e tamanho do upload (antivírus não é prometido). */
export function validateDocumentFile(input: {
  name: string; mimeType: string; sizeBytes: number;
}): FileValidation {
  const name = input.name.trim();
  const extension = name.includes(".")
    ? name.split(".").pop()?.toLowerCase() ?? "" : "";
  if (!name || name.length > 180 || /[/\\]/.test(name)) {
    return { ok: false, error: "Nome de arquivo inválido." };
  }
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    return { ok: false, error: "Arquivo vazio." };
  }
  if (input.sizeBytes > DOCUMENT_MAX_BYTES) {
    return { ok: false, error: "Arquivo acima de 25 MB." };
  }
  const allowed = EXTENSION_MIME[extension];
  if (!allowed) {
    return {
      ok: false,
      error: "Tipo não aceito. Use PDF, imagem, texto, planilha, apresentação ou ZIP.",
    };
  }
  const mime = input.mimeType.trim().toLowerCase();
  if (mime && !allowed.includes(mime)
    && !(DOCUMENT_MIME_TYPES as readonly string[]).includes(mime)) {
    return { ok: false, error: "O tipo do arquivo não combina com a extensão." };
  }
  if (mime && !allowed.includes(mime)) {
    return { ok: false, error: "O tipo do arquivo não combina com a extensão." };
  }
  return { ok: true, extension };
}

/**
 * Assinatura (magic bytes) dos formatos binários principais. Texto/CSV
 * não têm assinatura: ficam só na validação de tipo/tamanho, sem fingir
 * varredura de conteúdo nem antivírus.
 */
export function fileSignatureMatches(
  extension: string, bytes: readonly number[],
): boolean {
  const starts = (...prefix: number[]) =>
    prefix.every((value, index) => bytes[index] === value);
  switch (extension.toLowerCase()) {
    case "pdf": return starts(0x25, 0x50, 0x44, 0x46); // %PDF
    case "png": return starts(0x89, 0x50, 0x4e, 0x47);
    case "jpg": case "jpeg": return starts(0xff, 0xd8, 0xff);
    case "webp":
      return starts(0x52, 0x49, 0x46, 0x46)
        && bytes[8] === 0x57 && bytes[9] === 0x45
        && bytes[10] === 0x42 && bytes[11] === 0x50;
    case "zip": case "docx": case "xlsx": case "pptx":
      return starts(0x50, 0x4b, 0x03, 0x04)
        || starts(0x50, 0x4b, 0x05, 0x06)
        || starts(0x50, 0x4b, 0x07, 0x08);
    case "doc": case "xls": case "ppt":
      return starts(0xd0, 0xcf, 0x11, 0xe0);
    default: return true;
  }
}

export function safeFileName(name: string): string {
  const cleaned = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "").slice(0, 120);
  return cleaned || "arquivo";
}

/** Código curto do NFC/QR dinâmico: legível, sem caractere ambíguo. */
export function normalizeDynamicCode(value: string): string {
  return value.trim().toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "").slice(0, 48);
}

export function validateDynamicCode(value: string): string | null {
  const code = normalizeDynamicCode(value);
  if (code.length < 4) return "Código precisa de pelo menos 4 caracteres.";
  if (!/^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(code)) {
    return "Código só aceita letras minúsculas, números e hífen.";
  }
  if (["api", "portal", "login", "admin", "r"].includes(code)) {
    return "Este código é reservado do sistema.";
  }
  return null;
}

/** Destino do redirecionamento: somente https público, sem credencial. */
export function validateDestinationUrl(value: string): {
  ok: boolean; url?: string; error?: string;
} {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return { ok: false, error: "Informe uma URL de destino válida." };
  }
  if (url.protocol !== "https:") {
    return { ok: false, error: "Destino precisa ser https." };
  }
  if (url.username || url.password) {
    return { ok: false, error: "Destino não pode conter usuário ou senha." };
  }
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local")
    || /^(127\.|10\.|192\.168\.|169\.254\.)/.test(host)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) {
    return { ok: false, error: "Destino interno/local não é permitido." };
  }
  return { ok: true, url: url.toString() };
}

export type InviteState = "pending" | "accepted" | "revoked" | "expired";

/** Convite do portal: uso único, expiração e e-mail precisam bater. */
export function inviteClaimError(input: {
  status: string; expiresAt: string; inviteEmail: string;
  sessionEmail: string | null | undefined; now?: Date;
}): string | null {
  if (input.status === "accepted") return "Este convite já foi usado.";
  if (input.status === "revoked") return "Este convite foi revogado.";
  if (input.status !== "pending") return "Convite inválido.";
  const now = input.now ?? new Date();
  if (new Date(input.expiresAt).getTime() <= now.getTime()) {
    return "Este convite expirou. Peça um novo ao administrador.";
  }
  const session = (input.sessionEmail ?? "").trim().toLowerCase();
  if (!session || session !== input.inviteEmail.trim().toLowerCase()) {
    return "Entre com o mesmo e-mail que recebeu o convite.";
  }
  return null;
}

/** Isolamento do portal: registro só aparece se for do mesmo cliente. */
export function portalCanSee(
  portalClientId: string | null | undefined,
  recordClientId: string | null | undefined,
): boolean {
  return Boolean(portalClientId && recordClientId
    && portalClientId === recordClientId);
}

export type DomainExpiryState = "vencido" | "vence_em_breve" | "ok" | "sem_data";

export function domainExpiryState(
  expiresOn: string | null | undefined,
  alertDays = 30,
  today = new Date(),
): { state: DomainExpiryState; daysLeft: number | null } {
  if (!expiresOn) return { state: "sem_data", daysLeft: null };
  const expiry = new Date(`${expiresOn.slice(0, 10)}T12:00:00-03:00`);
  if (Number.isNaN(expiry.getTime())) return { state: "sem_data", daysLeft: null };
  const start = new Date(today);
  start.setHours(12, 0, 0, 0);
  const daysLeft = Math.round((expiry.getTime() - start.getTime()) / 86_400_000);
  if (daysLeft < 0) return { state: "vencido", daysLeft };
  if (daysLeft <= Math.max(0, alertDays)) {
    return { state: "vence_em_breve", daysLeft };
  }
  return { state: "ok", daysLeft };
}

export function normalizeDomain(value: string): string {
  return value.trim().toLowerCase()
    .replace(/^https?:\/\//, "").replace(/\/.*$/, "")
    .replace(/\.$/, "");
}

export function validateDomain(value: string): string | null {
  const domain = normalizeDomain(value);
  if (!/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(domain)) {
    return "Informe um domínio válido, ex.: empresa.com.br.";
  }
  return null;
}

/** Data brasileira dd/mm/aaaa para exibição (entrada continua ISO). */
export function formatDateBR(value: string | null | undefined): string {
  if (!value) return "—";
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (dateOnly) return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit", month: "2-digit", year: "numeric",
  }).format(date);
}

export function formatDateTimeBR(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  }).format(date);
}

export function formatBRL(value: number | string | null | undefined): string {
  const amount = Number(value ?? 0);
  return new Intl.NumberFormat("pt-BR", {
    style: "currency", currency: "BRL",
  }).format(Number.isFinite(amount) ? amount : 0);
}

/** Link de avaliação só https do Google (sem inventar avaliação). */
export function validateReviewLink(value: string): string | null {
  if (!value.trim()) return null;
  const checked = validateDestinationUrl(value);
  if (!checked.ok) return checked.error ?? "Link inválido.";
  const host = new URL(checked.url as string).hostname.toLowerCase();
  const google = host === "g.page" || host.endsWith(".google.com")
    || host === "google.com" || host.endsWith(".google.com.br")
    || host === "maps.app.goo.gl" || host === "goo.gl";
  return google ? null : "Use o link oficial de avaliação do Google.";
}

export const GOOGLE_BUSINESS_SCOPE =
  "https://www.googleapis.com/auth/business.manage";
export const GOOGLE_REVIEWS_API =
  "https://businessprofilereviews.googleapis.com/v1alpha";

export type AccessArea = "publico" | "portal" | "interno";

export function accessAreaForPath(pathname: string): AccessArea {
  if (pathname.startsWith("/r/") || pathname.startsWith("/compartilhado/")
    || pathname === "/portal/login"
    || pathname.startsWith("/portal/convite/")) return "publico";
  if (pathname === "/portal" || pathname.startsWith("/portal/")
    || pathname === "/api/portal" || pathname.startsWith("/api/portal/")) {
    return "portal";
  }
  return "interno";
}

/** Portal ativo nunca abre área interna; interno ativo pode administrar tudo. */
export function canAccessArea(
  input: { internalActive: boolean; portalActive: boolean },
  pathname: string,
): boolean {
  const area = accessAreaForPath(pathname);
  if (area === "publico") return true;
  if (input.internalActive) return true;
  return area === "portal" && input.portalActive;
}

export function isoToBRDate(value: string | null | undefined): string {
  if (!value) return "";
  const [year, month, day] = value.slice(0, 10).split("-");
  return year && month && day ? `${day}/${month}/${year}` : "";
}

export function maskBRDate(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function brDateToIso(value: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return null;
  const [, day, month, year] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCFullYear() !== Number(year)
    || date.getUTCMonth() !== Number(month) - 1
    || date.getUTCDate() !== Number(day)) return null;
  return `${year}-${month}-${day}`;
}
