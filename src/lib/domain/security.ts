/**
 * Reforço de segurança (26/12/2026, pedido do Pabllo): cabeçalhos,
 * limite de requisições e varredura local gratuita de upload.
 * Nada aqui promete antivírus de provedor: a varredura é heurística
 * local (assinaturas conhecidas + executável disfarçado + macro),
 * somada à validação de tipo/tamanho/assinatura já existente.
 */

export const SECURITY_HEADERS: { key: string; value: string }[] = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(self), geolocation=(self), payment=(), usb=(), interest-cohort=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      // 'unsafe-inline' em script/style: o Next injeta scripts e estilos
      // inline na hidratação. Remover exige CSP com nonce por requisição
      // no proxy (torna as páginas dinâmicas) — pendência documentada em
      // docs/SEGURANCA-COOKIES-2026-12-28.md, não fazer sem teste no aparelho.
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self' https: wss:",
      "media-src 'self' blob: https:",
      "worker-src 'self' blob:",
      "manifest-src 'self'",
      "object-src 'none'",
      "script-src-attr 'none'",
      "upgrade-insecure-requests",
      "base-uri 'self'",
      "form-action 'self' https:",
      "frame-ancestors 'none'",
    ].join("; "),
  },
];

/* ------------------------------------------------ limite de requisições */

export interface RateRule { limit: number; windowMs: number }

/** Regra por rota: pública e login são as mais apertadas. */
export function rateRuleFor(pathname: string, method: string): RateRule | null {
  if (!pathname.startsWith("/api/")) return null;
  // Webhook/cron/ponte têm segredo próprio e rajada legítima do provedor.
  if (pathname.startsWith("/api/webhooks/") || pathname.startsWith("/api/cron/")
    || pathname.startsWith("/api/agent/")) return null;
  if (pathname === "/api/auth/attempt") return { limit: 10, windowMs: 60_000 };
  const publicApi = ["/api/app/", "/api/link/", "/api/fideliza/", "/api/sign/",
    "/api/aprovacao-publica/", "/api/orcamento-publico/",
    "/api/documents/share-download"]
    .some((p) => pathname.startsWith(p));
  if (publicApi) return { limit: 60, windowMs: 60_000 };
  if (method !== "GET" && method !== "HEAD") {
    return { limit: 240, windowMs: 60_000 };
  }
  return { limit: 600, windowMs: 60_000 };
}

const buckets = new Map<string, number[]>();

/**
 * Janela deslizante em memória (por instância serverless — honesto:
 * reduz abuso e força bruta, não é limite global distribuído).
 * Devolve segundos para tentar de novo, ou 0 se liberado.
 */
export function rateLimitRetryAfter(
  key: string, rule: RateRule, now = Date.now(),
): number {
  const recent = (buckets.get(key) ?? []).filter((t) => now - t < rule.windowMs);
  if (recent.length >= rule.limit) {
    buckets.set(key, recent);
    return Math.max(1, Math.ceil((recent[0] + rule.windowMs - now) / 1000));
  }
  recent.push(now);
  buckets.set(key, recent);
  if (buckets.size > 5000) { // não crescer sem fim
    for (const [k, v] of buckets) {
      if (!v.length || now - v[v.length - 1] > rule.windowMs) buckets.delete(k);
    }
  }
  return 0;
}

/* ------------------------------------------- varredura local de upload */

const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";
const DANGEROUS_EXTENSIONS = new Set([
  "exe", "dll", "com", "scr", "bat", "cmd", "ps1", "vbs", "js", "jse",
  "wsf", "msi", "jar", "sh", "app", "dmg", "hta", "lnk", "reg", "cpl",
  "docm", "xlsm", "pptm", "dotm", "xltm",
]);

export interface ScanResult { ok: boolean; reason: string | null }

/**
 * Varredura gratuita local: arquivo de teste EICAR, executável
 * Windows/Linux disfarçado, script com shebang, macro do Office
 * (vbaProject dentro do ZIP) e extensão dupla perigosa.
 */
export function scanFileBytes(
  name: string, bytes: Uint8Array,
): ScanResult {
  const lower = name.trim().toLowerCase();
  const parts = lower.split(".");
  const extension = parts.length > 1 ? parts[parts.length - 1] : "";
  const previous = parts.length > 2 ? parts[parts.length - 2] : "";
  if (DANGEROUS_EXTENSIONS.has(extension) || DANGEROUS_EXTENSIONS.has(previous)) {
    return { ok: false, reason: "Tipo de arquivo executável/macro não é aceito." };
  }
  const head = bytes.subarray(0, 4096);
  const headText = new TextDecoder("latin1").decode(head);
  if (headText.includes(EICAR)) {
    return { ok: false, reason: "Arquivo de teste de antivírus (EICAR) bloqueado." };
  }
  if (bytes.length >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a) { // MZ
    return { ok: false, reason: "Executável do Windows disfarçado bloqueado." };
  }
  if (bytes.length >= 4 && bytes[0] === 0x7f && bytes[1] === 0x45
    && bytes[2] === 0x4c && bytes[3] === 0x46) { // ELF
    return { ok: false, reason: "Executável disfarçado bloqueado." };
  }
  if (headText.startsWith("#!")) {
    return { ok: false, reason: "Script executável bloqueado." };
  }
  // Macro do Office: o ZIP (docx/xlsx/pptx) carrega vbaProject.bin.
  const scanText = new TextDecoder("latin1").decode(
    bytes.subarray(0, Math.min(bytes.length, 2_000_000)));
  if (scanText.includes("vbaProject") || scanText.includes("EICAR-STANDARD")) {
    return { ok: false, reason: "Documento com macro bloqueado." };
  }
  return { ok: true, reason: null };
}
