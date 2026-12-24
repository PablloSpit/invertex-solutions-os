/**
 * Comércio Fideliza (teste interno) — regras puras.
 * Sem dado inventado: saldo só muda por transação do ledger, carteira sem
 * credencial fica "não configurada" e token de QR é opaco.
 */

export type LoyaltyRole = "super_admin" | "merchant_owner" | "merchant_staff";
export type ProgramStatus = "draft" | "active" | "paused" | "archived";
export type EarningMode = "visit" | "points";
export type TransactionType = "earn" | "redeem" | "adjustment" | "reversal";

export const CONSENT_VERSION = "fideliza-teste-v1";

export function normalizeSlug(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().trim().replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "").slice(0, 60);
}

export function validateSlug(value: string): string | null {
  const slug = normalizeSlug(value);
  if (slug.length < 3) return "O endereço (slug) precisa de pelo menos 3 caracteres.";
  if (["api", "login", "dashboard", "fideliza", "comercio-fideliza", "assinar", "cartao"].includes(slug)) {
    return "Este endereço é reservado pelo sistema. Escolha outro.";
  }
  return null;
}

export function normalizePhone(value: string): string {
  return value.replace(/\D/g, "");
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/** Nome comparável: sem acento/caixa, espaços colapsados. */
export function normalizePersonName(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().trim().replace(/\s+/g, " ");
}

/**
 * Recuperação do cartão: o nome informado precisa bater com o cadastro
 * (nome completo igual, ou primeiro + último nome iguais). Junto do
 * telefone/e-mail já cadastrado, é a conferência mínima para gerar novo
 * link de salvamento sem expor dado de outro cliente.
 */
export function memberNameMatches(registered: string, informed: string): boolean {
  const a = normalizePersonName(registered);
  const b = normalizePersonName(informed);
  if (!a || !b) return false;
  if (a === b) return true;
  const pa = a.split(" ");
  const pb = b.split(" ");
  return pa.length > 1 && pb.length > 1
    && pa[0] === pb[0] && pa[pa.length - 1] === pb[pb.length - 1];
}

export function validateEnrollment(input: {
  name: string; phone?: string; email?: string; consent: boolean;
}): string | null {
  if (input.name.trim().length < 2) return "Informe seu nome.";
  const phone = normalizePhone(input.phone ?? "");
  const email = normalizeEmail(input.email ?? "");
  if (!phone && !email) return "Informe telefone ou e-mail.";
  if (phone && (phone.length < 10 || phone.length > 15)) return "Telefone inválido.";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "E-mail inválido.";
  if (!input.consent) return "É preciso aceitar os termos para participar.";
  return null;
}

export function validateProgram(input: {
  name: string; rewardTitle: string; pointsPerTransaction: number;
  rewardThreshold: number; status: ProgramStatus; earningMode: EarningMode;
}): string | null {
  if (input.name.trim().length < 2) return "Informe o nome do programa.";
  if (!Number.isInteger(input.pointsPerTransaction) || input.pointsPerTransaction < 1) {
    return "Pontos por operação deve ser um inteiro a partir de 1.";
  }
  if (!Number.isInteger(input.rewardThreshold) || input.rewardThreshold < 1) {
    return "A quantidade para recompensa deve ser um inteiro a partir de 1.";
  }
  if (input.status === "active" && input.rewardTitle.trim().length < 2) {
    return "Programa ativo precisa de recompensa definida.";
  }
  return null;
}

/** Delta assinado de uma operação; resgate nunca deixa saldo negativo. */
export function transactionDelta(input: {
  type: TransactionType; points: number; balance: number;
  rewardThreshold?: number;
}): { ok: true; delta: number; balanceAfter: number } | { ok: false; error: string } {
  const points = Math.trunc(input.points);
  if (!Number.isFinite(points) || points === 0) {
    return { ok: false, error: "Informe uma quantidade de pontos diferente de zero." };
  }
  let delta: number;
  if (input.type === "earn") {
    if (points < 0) return { ok: false, error: "Adicionar pontos exige quantidade positiva." };
    delta = points;
  } else if (input.type === "redeem") {
    const cost = Math.abs(points);
    if (input.balance < cost) {
      return { ok: false, error: `Saldo insuficiente: ${input.balance} ponto(s), resgate custa ${cost}.` };
    }
    delta = -cost;
  } else {
    delta = points; // adjustment / reversal: sinal livre, nunca abaixo de zero
  }
  const balanceAfter = input.balance + delta;
  if (balanceAfter < 0) return { ok: false, error: "O saldo não pode ficar negativo." };
  return { ok: true, delta, balanceAfter };
}

export function canRedeem(balance: number, rewardThreshold: number): boolean {
  return rewardThreshold > 0 && balance >= rewardThreshold;
}

/**
 * Regra do programa no caixa: ganhar vale exatamente os pontos por
 * compra/visita configurados; resgatar custa exatamente a meta.
 * Quantidade vinda da tela nunca manda na regra.
 */
export function programOperationPoints(
  program: { earningMode: EarningMode; pointsPerTransaction: number; rewardThreshold: number },
  type: TransactionType,
): number | null {
  if (type === "earn") {
    return program.earningMode === "visit"
      ? 1
      : Math.max(1, Math.trunc(program.pointsPerTransaction) || 1);
  }
  if (type === "redeem") {
    return Math.max(1, Math.trunc(program.rewardThreshold) || 1);
  }
  return null;
}

/** URL pública única: serve para QR impresso e para gravar na placa NFC. */
export function enrollmentUrl(origin: string, slug: string): string {
  return `${origin.replace(/\/$/, "")}/fideliza/${normalizeSlug(slug)}`;
}

/**
 * URL do cartão do cliente: é o conteúdo do QR (Carteira e tela).
 * Escanear com qualquer câmera abre a página do cartão no sistema —
 * nunca um texto cru. O token continua opaco: sem id, contato ou saldo.
 */
export function memberCardUrl(origin: string, token: string): string {
  return `${origin.replace(/\/$/, "")}/fideliza/cartao/${encodeURIComponent(token)}`;
}

/** Conteúdo do QR do cliente: URL do cartão (legado FIDELIZA: sem origem). */
export function memberQrPayload(origin: string, token: string): string {
  return origin ? memberCardUrl(origin, token) : `FIDELIZA:${token}`;
}

/**
 * Aceita o formato novo (URL do cartão), o legado "FIDELIZA:<token>"
 * (cartões já salvos) e o token puro colado no caixa.
 */
export function extractMemberToken(raw: string): string {
  const value = raw.trim();
  if (value.startsWith("FIDELIZA:")) return value.slice("FIDELIZA:".length).trim();
  const match = value.match(/\/fideliza\/cartao\/([^/?#\s]+)/);
  if (match) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch {
      return match[1].trim();
    }
  }
  return value;
}

export interface WalletEnvStatus {
  enabled: boolean;
  configured: boolean;
  issuerMasked: string | null;
  missing: string[];
}

/** Status honesto da carteira a partir das variáveis (sem expor segredo). */
export function walletEnvStatus(env: Record<string, string | undefined>): WalletEnvStatus {
  const required = [
    "GOOGLE_WALLET_ISSUER_ID",
    "GOOGLE_WALLET_SERVICE_ACCOUNT_JSON_BASE64",
    "GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL",
    "GOOGLE_WALLET_PROJECT_ID",
  ];
  const missing = required.filter((key) => !env[key]?.trim());
  const issuer = env.GOOGLE_WALLET_ISSUER_ID?.trim() ?? "";
  return {
    enabled: env.GOOGLE_WALLET_ENABLED?.trim().toLowerCase() === "true",
    configured: missing.length === 0,
    issuerMasked: issuer ? `••••${issuer.slice(-4)}` : null,
    missing,
  };
}

export function loyaltyRoleLabel(role: LoyaltyRole | string): string {
  const labels: Record<string, string> = {
    super_admin: "Administrador geral",
    merchant_owner: "Dono do comércio",
    merchant_staff: "Atendente",
  };
  return labels[role] ?? role;
}

/** Rótulos pt-BR de exibição; os valores internos não mudam. */
export const LOYALTY_PROGRAM_STATUS_LABELS: Record<string, string> = {
  draft: "Rascunho", active: "Ativo", paused: "Pausado", archived: "Arquivado",
};

export const LOYALTY_MEMBER_STATUS_LABELS: Record<string, string> = {
  active: "Ativo", blocked: "Bloqueado", archived: "Arquivado",
};

export const WALLET_PROVIDER_LABELS: Record<string, string> = {
  google: "Google Wallet", apple: "Apple Wallet",
};

export const WALLET_OPERATION_LABELS: Record<string, string> = {
  issue: "emissão do cartão", update: "atualização do cartão",
  create: "criação da classe", sync: "sincronização",
};

export const WALLET_SYNC_STATUS_LABELS: Record<string, string> = {
  success: "concluída", pending: "pendente", failed: "falhou",
};

export function loyaltyLabel(
  labels: Record<string, string>, value: string | null | undefined,
): string {
  return value ? labels[value] ?? value : "";
}

/** Atendente opera caixa; dono configura; super admin vê tudo. */
export function loyaltyCan(role: LoyaltyRole, action:
  "operate" | "configure" | "manage_team" | "audit" | "global"): boolean {
  if (role === "super_admin") return true;
  if (role === "merchant_owner") return action !== "global";
  return action === "operate";
}

/** Personalização do cartão por comércio (layout fixo do Google Wallet). */
export const DEFAULT_BRAND_COLOR = "#0A1628";
export const MAX_RELEVANT_LOCATIONS = 10;

export function normalizeBrandColor(value: string): string | null {
  const v = value.trim();
  return /^#[0-9a-fA-F]{6}$/.test(v) ? v.toUpperCase() : null;
}

export type BrandImageKind = "logo" | "hero";
export const BRAND_IMAGE_SPECS: Record<BrandImageKind, {
  width: number; height: number; maxBytes: number; label: string; hint: string;
}> = {
  logo: { width: 660, height: 660, maxBytes: 2 * 1024 * 1024, label: "Logo",
    hint: "660×660 px (quadrado, margem de 15% nas bordas) · PNG, JPG ou WebP · até 2 MB" },
  hero: { width: 1032, height: 336, maxBytes: 2 * 1024 * 1024, label: "Faixa de imagem da marca",
    hint: "1032×336 px (faixa larga) · PNG, JPG ou WebP · até 2 MB" },
};
export const BRAND_IMAGE_TYPES: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp",
};

/** Valida arquivo de imagem da marca; proporção fora do ideal vira aviso, não bloqueio. */
export function validateBrandImageFile(
  kind: BrandImageKind,
  file: { type: string; size: number; width?: number; height?: number },
): { error: string | null; warning: string | null } {
  const spec = BRAND_IMAGE_SPECS[kind];
  if (!BRAND_IMAGE_TYPES[file.type]) {
    return { error: `${spec.label}: envie PNG, JPG ou WebP.`, warning: null };
  }
  if (!file.size || file.size > spec.maxBytes) {
    return { error: `${spec.label}: arquivo de até 2 MB.`, warning: null };
  }
  let warning: string | null = null;
  if (file.width && file.height) {
    const ratio = file.width / file.height;
    const ideal = spec.width / spec.height;
    if (Math.abs(ratio - ideal) / ideal > 0.25) {
      warning = `${spec.label}: a imagem tem ${file.width}×${file.height} px e o recomendado é `
        + `${spec.width}×${spec.height} px. Ela pode ser cortada no cartão.`;
    } else if (file.width < spec.width / 2 || file.height < spec.height / 2) {
      warning = `${spec.label}: imagem pequena (${file.width}×${file.height} px); `
        + `o recomendado é ${spec.width}×${spec.height} px para não ficar borrada.`;
    }
  }
  return { error: null, warning };
}

/** Caminho seguro no storage: só id do comércio + tipo + aleatório, sem dado pessoal. */
export function brandImagePath(
  merchantId: string, kind: BrandImageKind, contentType: string, random: string,
): string | null {
  const ext = BRAND_IMAGE_TYPES[contentType];
  if (!ext || !/^[0-9a-f-]{36}$/i.test(merchantId)) return null;
  const safe = random.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 40);
  if (!safe) return null;
  return `${merchantId}/${kind}-${safe}.${ext}`;
}

/** Logo/hero por URL: só URL pública https. */
export function validateBrandImageUrl(value: string, label: string): string | null {
  const v = value.trim();
  if (!v) return null;
  let url: URL;
  try { url = new URL(v); } catch { return `${label}: informe uma URL válida.`; }
  if (url.protocol !== "https:") return `${label}: a URL precisa começar com https://`;
  if (v.length > 500) return `${label}: URL longa demais.`;
  return null;
}

export function validateBranding(input: {
  logoUrl: string; heroImageUrl: string; brandColor: string;
}): string | null {
  return validateBrandImageUrl(input.logoUrl, "Logo")
    ?? validateBrandImageUrl(input.heroImageUrl, "Imagem de destaque")
    ?? (input.brandColor.trim() && !normalizeBrandColor(input.brandColor)
      ? "Cor do cartão: use o formato #RRGGBB, ex.: #0A1628." : null);
}

/** Coordenada manual: aceita vírgula decimal, valida faixa. */
export function parseCoordinate(value: string, kind: "lat" | "lng"): number | null {
  const v = value.trim().replace(",", ".");
  if (!v) return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  const limit = kind === "lat" ? 90 : 180;
  return n >= -limit && n <= limit ? n : null;
}

export interface RelevantLocation { latitude: number; longitude: number }

/**
 * Locais relevantes do passe (notificação de proximidade no celular do
 * cliente). Desligado ou sem coordenada = lista vazia (limpa no Google).
 * Limite da API do Google Wallet: 10 locais por classe.
 */
export function relevantLocations(
  locations: { latitude: number | null; longitude: number | null; active?: boolean }[],
  proximityEnabled: boolean,
): RelevantLocation[] {
  if (!proximityEnabled) return [];
  const seen = new Set<string>();
  const out: RelevantLocation[] = [];
  for (const l of locations) {
    if (l.active === false || l.latitude == null || l.longitude == null) continue;
    const latitude = Number(l.latitude);
    const longitude = Number(l.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) continue;
    const key = `${latitude},${longitude}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ latitude, longitude });
    if (out.length >= MAX_RELEVANT_LOCATIONS) break;
  }
  return out;
}
