/**
 * Check-up de site/domínio (Fase 3) — domínio puro, sem rede.
 *
 * Método v1 (transparente e versionado): pesos somam 100.
 *   disponibilidade 20 · https/ssl 15 · tempo de resposta 10 ·
 *   title/description 15 · Open Graph 10 · viewport 10 ·
 *   acessibilidade básica 10 · estrutura (h1/lang/favicon) 5 ·
 *   robots/sitemap 5 · presença declarada no HTML 0 (informativo).
 * Score = earned / evaluatedWeight * 100 (2 casas). Check
 * `nao_avaliado` sai do denominador; se evaluatedWeight < 50 o score é
 * null ("dados insuficientes") — nunca inventa nota sem evidência.
 * Diagnóstico interno: não é garantia de resultado nem de posicionamento.
 */

export const CHECKUP_METHOD_VERSION = "v1";
export const CHECKUP_MIN_EVALUATED_WEIGHT = 50;

export type CheckStatus = "ok" | "atencao" | "problema" | "nao_avaliado";

export interface CheckupCheck {
  key: string;
  label: string;
  status: CheckStatus;
  weight: number;
  earned: number;
  method: string;
  source: string;
  checkedAt: string;
  detail: string;
  limitation: string;
}

export const CHECKUP_WEIGHTS: { key: string; label: string; weight: number; method: string }[] = [
  { key: "disponibilidade", label: "Disponibilidade HTTP", weight: 20, method: "GET real seguindo até 5 redirecionamentos revalidados; status final 2xx/3xx = cheio, 4xx = parcial, 5xx = zero." },
  { key: "https_ssl", label: "HTTPS e certificado SSL", weight: 15, method: "URL final em HTTPS + validade do certificado via TLS com verificação; vencimento em até 14 dias = parcial." },
  { key: "tempo_resposta", label: "Tempo de resposta", weight: 10, method: "Tempo até o HTML completo (limite 1 MB): até 800 ms cheio, até 2 s 70%, até 4 s 40%, acima 15%." },
  { key: "title_description", label: "Title e meta description", weight: 15, method: "Presença e tamanho no HTML: title 10–70 caracteres, description 50–170; fora da faixa = parcial." },
  { key: "open_graph", label: "Open Graph (compartilhamento)", weight: 10, method: "og:title, og:description e og:image declarados no HTML, um terço cada." },
  { key: "viewport", label: "Viewport (mobile)", weight: 10, method: "Meta viewport presente; com width=device-width = cheio, sem = parcial." },
  { key: "acessibilidade", label: "Acessibilidade básica", weight: 10, method: "Metade: proporção de imagens com atributo alt. Metade: links/botões com texto acessível (texto, aria-label ou title)." },
  { key: "estrutura", label: "Estrutura (h1, lang, favicon)", weight: 5, method: "h1 único = 2, lang declarado = 1,5, favicon declarado = 1,5." },
  { key: "robots_sitemap", label: "robots.txt e sitemap.xml", weight: 5, method: "GET leve em /robots.txt e /sitemap.xml da origem final; acessível (200) = metade cada." },
  { key: "presenca_declarada", label: "Presença declarada no site", weight: 0, method: "Links para Instagram/Facebook/WhatsApp/Google Maps encontrados no HTML. Informativo, sem peso: ausência de link não prova ausência de perfil." },
];

export function checkupTotalWeight(): number {
  return CHECKUP_WEIGHTS.reduce((sum, item) => sum + item.weight, 0);
}

export interface CheckupScore {
  score: number | null;
  evaluatedWeight: number;
  totalWeight: number;
  earned: number;
  insufficient: boolean;
}

export function computeCheckupScore(checks: CheckupCheck[]): CheckupScore {
  const totalWeight = checks.reduce((sum, c) => sum + c.weight, 0);
  const evaluated = checks.filter((c) => c.status !== "nao_avaliado");
  const evaluatedWeight = evaluated.reduce((sum, c) => sum + c.weight, 0);
  const earned = Math.round(
    evaluated.reduce((sum, c) => sum + Math.min(c.earned, c.weight), 0) * 100,
  ) / 100;
  const insufficient = evaluatedWeight < CHECKUP_MIN_EVALUATED_WEIGHT;
  return {
    score: insufficient || evaluatedWeight === 0
      ? null
      : Math.round((earned / evaluatedWeight) * 10000) / 100,
    evaluatedWeight,
    totalWeight,
    earned,
    insufficient,
  };
}

export function deriveCheckupInsights(checks: CheckupCheck[]): {
  strengths: string[]; problems: string[]; recommendations: string[];
} {
  const strengths: string[] = [];
  const problems: string[] = [];
  const recommendations: string[] = [];
  const rec: Record<string, string> = {
    disponibilidade: "Corrigir a disponibilidade do site (status HTTP final) antes de qualquer otimização.",
    https_ssl: "Ativar HTTPS com certificado válido e renovação automática.",
    tempo_resposta: "Reduzir o tempo de resposta: hospedagem, cache e peso da página inicial.",
    title_description: "Escrever title (10–70 caracteres) e meta description (50–170) com serviço e cidade.",
    open_graph: "Adicionar og:title, og:description e og:image para o link compartilhar bem no WhatsApp/redes.",
    viewport: "Adicionar meta viewport com width=device-width para o site abrir certo no celular.",
    acessibilidade: "Adicionar texto alt nas imagens e texto acessível em links/botões.",
    estrutura: "Garantir um único h1, atributo lang e favicon.",
    robots_sitemap: "Publicar robots.txt e sitemap.xml acessíveis na raiz do domínio.",
  };
  for (const check of checks) {
    if (check.weight === 0) continue;
    if (check.status === "ok") strengths.push(`${check.label}: ${check.detail}`);
    if (check.status === "problema" || check.status === "atencao") {
      problems.push(`${check.label}: ${check.detail}`);
      if (rec[check.key]) recommendations.push(rec[check.key]);
    }
  }
  return { strengths, problems, recommendations: [...new Set(recommendations)] };
}

/* ---------------------------------------------------------- URL / SSRF */

const BLOCKED_HOST_SUFFIXES = [".local", ".internal", ".intranet", ".home", ".lan", ".corp"];

export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (!host || host === "localhost" || host.endsWith(".localhost")) return true;
  if (BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;
  if (!host.includes(".") && !host.includes(":")) return true; // nome curto interno
  return isPrivateOrReservedIp(host);
}

/** IP privado/reservado/metadata (v4 e v6, incluindo ::ffff:a.b.c.d). */
export function isPrivateOrReservedIp(ip: string): boolean {
  const value = ip.toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];
  const mapped = value.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateOrReservedIp(mapped[1]);
  if (value.includes(":")) {
    if (value === "::" || value === "::1") return true;
    const head = value.split(":")[0];
    const first = parseInt(head || "0", 16);
    if (Number.isNaN(first)) return true;
    if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 unique-local
    if ((first & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    if (value.startsWith("2001:db8:") || value === "2001:db8::") return true; // documentação
    return false;
  }
  const parts = value.split(".");
  if (parts.length !== 4 || parts.some((p) => !/^\d+$/.test(p))) return false;
  const [a, b] = parts.map(Number);
  if (parts.some((p) => Number(p) > 255)) return true;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local / metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && (b === 168 || b === 0)) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 198 && (b === 18 || b === 51)) return true; // benchmark/documentação
  if (a === 203 && b === 0) return true; // documentação
  if (a >= 224) return true; // multicast/reservado
  return false;
}

export type NormalizedUrl =
  | { ok: true; url: string; domain: string }
  | { ok: false; error: string };

/** Aceita "empresa.com.br" sem esquema; bloqueia SSRF óbvio já na entrada. */
export function normalizeCheckupUrl(input: string): NormalizedUrl {
  const raw = String(input ?? "").trim();
  if (!raw) return { ok: false, error: "Informe o site ou domínio." };
  if (/\s/.test(raw)) return { ok: false, error: "Endereço inválido: contém espaços." };
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { ok: false, error: "Endereço inválido. Exemplo: empresa.com.br" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "Só endereços http ou https são aceitos." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "Endereço com usuário/senha não é aceito." };
  }
  if (isBlockedHostname(parsed.hostname)) {
    return { ok: false, error: "Endereço interno ou reservado bloqueado por segurança." };
  }
  parsed.hash = "";
  return { ok: true, url: parsed.toString(), domain: parsed.hostname.toLowerCase() };
}

/* ------------------------------------------------------------ parse HTML */

export interface HtmlSignals {
  title: string | null;
  metaDescription: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  ogImage: string | null;
  viewport: string | null;
  lang: string | null;
  h1Count: number;
  imagesTotal: number;
  imagesWithAlt: number;
  controlsTotal: number;
  controlsWithText: number;
  favicon: string | null;
  declaredLinks: { network: string; url: string }[];
}

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"').replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)));
}

function attr(tag: string, name: string): string | null {
  const match = tag.match(
    new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"),
  );
  if (!match) return null;
  return decodeEntities(match[1] ?? match[2] ?? match[3] ?? "");
}

function metaContent(html: string, key: string, attrName: "name" | "property"): string | null {
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    if ((attr(match[0], attrName) ?? "").toLowerCase() === key) {
      const content = attr(match[0], "content")?.trim();
      return content ? content : null;
    }
  }
  return null;
}

const DECLARED_NETWORKS: { network: string; pattern: RegExp }[] = [
  { network: "Instagram", pattern: /(?:^|\.)instagram\.com$/i },
  { network: "Facebook", pattern: /(?:^|\.)facebook\.com$/i },
  { network: "WhatsApp", pattern: /(?:^|\.)(?:wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com)$/i },
  { network: "Google Maps", pattern: /(?:^|\.)(?:maps\.google\.[a-z.]+|google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl)$/i },
];

/** Extração por regex do HTML recebido (sem DOM no servidor). */
export function parseHtmlSignals(html: string): HtmlSignals {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? decodeEntities(titleMatch[1].replace(/<[^>]+>/g, "")).trim() || null
    : null;
  const htmlTag = html.match(/<html\b[^>]*>/i)?.[0] ?? "";
  const images = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
  const imagesWithAlt = images.filter((tag) => attr(tag, "alt") !== null).length;

  let controlsTotal = 0;
  let controlsWithText = 0;
  const declared = new Map<string, string>();
  for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    controlsTotal += 1;
    const text = decodeEntities(match[2].replace(/<[^>]+>/g, " ")).trim();
    const label = attr(match[1], "aria-label")?.trim() || attr(match[1], "title")?.trim();
    const imgAlt = match[2].match(/<img\b[^>]*>/i)?.[0];
    if (text || label || (imgAlt && attr(imgAlt, "alt")?.trim())) controlsWithText += 1;
    const href = attr(match[1], "href");
    if (href) {
      try {
        const parsed = new URL(href, "https://placeholder.invalid");
        for (const { network, pattern } of DECLARED_NETWORKS) {
          const hostPath = parsed.pathname.startsWith("/maps")
            ? `${parsed.hostname}/maps` : parsed.hostname;
          if (pattern.test(hostPath) && !declared.has(network)) {
            declared.set(network, href);
          }
        }
      } catch { /* href inválido é ignorado */ }
    }
  }
  for (const match of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)) {
    controlsTotal += 1;
    const text = decodeEntities(match[2].replace(/<[^>]+>/g, " ")).trim();
    if (text || attr(match[1], "aria-label")?.trim() || attr(match[1], "title")?.trim()) {
      controlsWithText += 1;
    }
  }

  let favicon: string | null = null;
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = (attr(match[0], "rel") ?? "").toLowerCase();
    if (rel.split(/\s+/).includes("icon") || rel.includes("apple-touch-icon")) {
      favicon = attr(match[0], "href");
      break;
    }
  }

  return {
    title,
    metaDescription: metaContent(html, "description", "name"),
    ogTitle: metaContent(html, "og:title", "property"),
    ogDescription: metaContent(html, "og:description", "property"),
    ogImage: metaContent(html, "og:image", "property"),
    viewport: metaContent(html, "viewport", "name"),
    lang: attr(htmlTag, "lang")?.trim() || null,
    h1Count: [...html.matchAll(/<h1\b[^>]*>/gi)].length,
    imagesTotal: images.length,
    imagesWithAlt,
    controlsTotal,
    controlsWithText,
    favicon,
    declaredLinks: [...declared].map(([network, url]) => ({ network, url })),
  };
}
