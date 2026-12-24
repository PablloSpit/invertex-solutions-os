import { lookup } from "node:dns/promises";
import { connect as tlsConnect } from "node:tls";
import {
  CHECKUP_METHOD_VERSION, computeCheckupScore, deriveCheckupInsights,
  isBlockedHostname, isPrivateOrReservedIp, normalizeCheckupUrl,
  parseHtmlSignals, type CheckupCheck, type CheckStatus,
} from "@/lib/domain/checkup";

/**
 * Execução real do Check-up no servidor: GET com proteção SSRF (DNS
 * resolvido e validado a cada redirecionamento), timeout, limite de
 * tamanho e User-Agent identificado. Limitação conhecida: entre a
 * validação DNS e a conexão existe janela TOCTOU (rebinding); mitigada
 * pela revalidação a cada salto e pelo bloqueio de host/IP literal.
 */

const USER_AGENT = "InVertexCheckup/1.0 (+diagnostico interno InVertex Solutions)";
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 10_000;
const MAX_HTML_BYTES = 1_000_000;

export interface CheckupRunResult {
  url: string;
  finalUrl: string | null;
  domain: string;
  status: "concluido" | "parcial" | "erro";
  score: number | null;
  scoreMethodVersion: string;
  evaluatedWeight: number;
  totalWeight: number;
  checks: CheckupCheck[];
  strengths: string[];
  problems: string[];
  recommendations: string[];
  errorMessage: string | null;
}

async function assertPublicHost(hostname: string): Promise<void> {
  if (isBlockedHostname(hostname)) {
    throw new Error("Endereço interno ou reservado bloqueado por segurança.");
  }
  const addresses = await lookup(hostname, { all: true, verbatim: true });
  if (!addresses.length) throw new Error("Domínio não resolveu em DNS.");
  for (const { address } of addresses) {
    if (isPrivateOrReservedIp(address)) {
      throw new Error("Domínio resolve para endereço interno ou reservado; bloqueado.");
    }
  }
}

interface FetchedPage {
  finalUrl: string;
  status: number;
  redirects: string[];
  html: string;
  truncated: boolean;
  elapsedMs: number;
  contentType: string;
}

async function readBodyLimited(response: Response, limit: number): Promise<{ text: string; truncated: boolean }> {
  if (!response.body) return { text: "", truncated: false };
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > limit) {
      chunks.push(value.slice(0, value.byteLength - (total - limit)));
      truncated = true;
      await reader.cancel().catch(() => undefined);
      break;
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(chunks.reduce((sum, c) => sum + c.byteLength, 0));
  let offset = 0;
  for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength; }
  return { text: new TextDecoder("utf-8", { fatal: false }).decode(merged), truncated };
}

async function fetchWithValidatedRedirects(startUrl: string): Promise<FetchedPage> {
  const started = Date.now();
  const redirects: string[] = [];
  let current = startUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const parsed = new URL(current);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("Redirecionamento para protocolo não permitido bloqueado.");
    }
    await assertPublicHost(parsed.hostname);
    const response = await fetch(current, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml" },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      await response.body?.cancel().catch(() => undefined);
      if (!location) {
        return {
          finalUrl: current, status: response.status, redirects, html: "",
          truncated: false, elapsedMs: Date.now() - started,
          contentType: response.headers.get("content-type") ?? "",
        };
      }
      if (hop === MAX_REDIRECTS) throw new Error("Redirecionamentos demais (limite de 5).");
      const next = new URL(location, current).toString();
      redirects.push(next);
      current = next;
      continue;
    }
    const { text, truncated } = await readBodyLimited(response, MAX_HTML_BYTES);
    return {
      finalUrl: current, status: response.status, redirects, html: text,
      truncated, elapsedMs: Date.now() - started,
      contentType: response.headers.get("content-type") ?? "",
    };
  }
  throw new Error("Redirecionamentos demais (limite de 5).");
}

async function fetchLight(url: string): Promise<number | null> {
  try {
    let current = url;
    for (let hop = 0; hop <= 2; hop += 1) {
      const parsed = new URL(current);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
      await assertPublicHost(parsed.hostname);
      const response = await fetch(current, {
        redirect: "manual",
        signal: AbortSignal.timeout(5_000),
        headers: { "user-agent": USER_AGENT },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        await response.body?.cancel().catch(() => undefined);
        if (!location || hop === 2) return response.status;
        current = new URL(location, current).toString();
        continue;
      }
      await readBodyLimited(response, 65_536);
      return response.status;
    }
    return null;
  } catch {
    return null;
  }
}

function tlsCertificateExpiry(hostname: string, port: number): Promise<Date | null> {
  return new Promise((resolve) => {
    const socket = tlsConnect(
      { host: hostname, port, servername: hostname, rejectUnauthorized: true, timeout: 5_000 },
      () => {
        const cert = socket.getPeerCertificate();
        socket.end();
        const expiry = cert?.valid_to ? new Date(cert.valid_to) : null;
        resolve(expiry && !Number.isNaN(expiry.getTime()) ? expiry : null);
      },
    );
    socket.on("error", () => resolve(null));
    socket.on("timeout", () => { socket.destroy(); resolve(null); });
  });
}

function check(
  partial: Omit<CheckupCheck, "checkedAt">, checkedAt: string,
): CheckupCheck {
  return { ...partial, checkedAt, earned: Math.round(partial.earned * 100) / 100 };
}

const HTML_LIMITATION = "Leitura do HTML inicial recebido (sem executar JavaScript); conteúdo carregado depois pode não aparecer.";

export async function runCheckup(inputUrl: string): Promise<CheckupRunResult> {
  const normalized = normalizeCheckupUrl(inputUrl);
  if (!normalized.ok) throw new Error(normalized.error);
  const checkedAt = new Date().toISOString();
  const source = "Requisição real do servidor InVertex ao endereço informado";

  let page: FetchedPage;
  try {
    page = await fetchWithValidatedRedirects(normalized.url);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao acessar o site.";
    const checks: CheckupCheck[] = [
      check({
        key: "disponibilidade", label: "Disponibilidade HTTP", status: "problema",
        weight: 20, earned: 0, method: "GET real com até 5 redirecionamentos revalidados",
        source, detail: `Site não respondeu: ${message}`,
        limitation: "Falha pode ser temporária ou bloqueio ao robô identificado; confirmar manualmente.",
      }, checkedAt),
      ...["https_ssl", "tempo_resposta", "title_description", "open_graph", "viewport",
        "acessibilidade", "estrutura", "robots_sitemap"].map((key) => check({
        key, label: key, status: "nao_avaliado" as CheckStatus,
        weight: { https_ssl: 15, tempo_resposta: 10, title_description: 15, open_graph: 10,
          viewport: 10, acessibilidade: 10, estrutura: 5, robots_sitemap: 5 }[key] ?? 0,
        earned: 0, method: "Não avaliado: site inacessível nesta tentativa",
        source, detail: "Sem resposta do site, este item não foi avaliado.",
        limitation: "Repetir o check-up quando o site responder.",
      }, checkedAt)),
    ];
    const score = computeCheckupScore(checks);
    const insights = deriveCheckupInsights(checks);
    return {
      url: normalized.url, finalUrl: null, domain: normalized.domain,
      status: "erro", score: score.score,
      scoreMethodVersion: CHECKUP_METHOD_VERSION,
      evaluatedWeight: score.evaluatedWeight, totalWeight: score.totalWeight,
      checks, ...insights, errorMessage: message,
    };
  }

  const finalParsed = new URL(page.finalUrl);
  const signals = parseHtmlSignals(page.html);
  const checks: CheckupCheck[] = [];

  const availabilityEarned = page.status < 400 ? 20 : page.status < 500 ? 8 : 0;
  checks.push(check({
    key: "disponibilidade", label: "Disponibilidade HTTP",
    status: page.status < 400 ? "ok" : page.status < 500 ? "atencao" : "problema",
    weight: 20, earned: availabilityEarned,
    method: "GET real com até 5 redirecionamentos revalidados",
    source,
    detail: `Status final ${page.status} em ${page.finalUrl}`
      + (page.redirects.length ? ` após ${page.redirects.length} redirecionamento(s): ${page.redirects.join(" → ")}` : " sem redirecionamento")
      + (page.truncated ? ". HTML maior que 1 MB: leitura truncada." : "."),
    limitation: "Uma única requisição; não mede disponibilidade ao longo do tempo.",
  }, checkedAt));

  if (finalParsed.protocol === "https:") {
    const port = finalParsed.port ? Number(finalParsed.port) : 443;
    const expiry = await tlsCertificateExpiry(finalParsed.hostname, port);
    const days = expiry ? Math.floor((expiry.getTime() - Date.now()) / 86_400_000) : null;
    checks.push(check({
      key: "https_ssl", label: "HTTPS e certificado SSL",
      status: days !== null && days <= 14 ? "atencao" : "ok",
      weight: 15, earned: days !== null && days <= 14 ? 10 : days === null ? 12 : 15,
      method: "URL final em HTTPS + validade do certificado via TLS com verificação",
      source,
      detail: expiry
        ? `HTTPS ativo; certificado válido até ${expiry.toLocaleDateString("pt-BR")} (${days} dia(s)).`
        : "HTTPS ativo (conexão verificada); validade do certificado não obtida nesta tentativa.",
      limitation: "Não audita cadeia completa, protocolos antigos nem configuração do servidor.",
    }, checkedAt));
  } else {
    checks.push(check({
      key: "https_ssl", label: "HTTPS e certificado SSL", status: "problema",
      weight: 15, earned: 0,
      method: "URL final em HTTPS + validade do certificado via TLS com verificação",
      source, detail: "URL final sem HTTPS (http): navegador marca como não seguro.",
      limitation: "Verificado só no endereço final acessado.",
    }, checkedAt));
  }

  const timeRatio = page.elapsedMs <= 800 ? 1 : page.elapsedMs <= 2000 ? 0.7
    : page.elapsedMs <= 4000 ? 0.4 : 0.15;
  checks.push(check({
    key: "tempo_resposta", label: "Tempo de resposta",
    status: timeRatio === 1 ? "ok" : timeRatio >= 0.4 ? "atencao" : "problema",
    weight: 10, earned: 10 * timeRatio,
    method: "Tempo até receber o HTML (limite 1 MB), incluindo redirecionamentos",
    source, detail: `Resposta completa em ${page.elapsedMs} ms.`,
    limitation: "Medição única a partir do servidor; não é teste de performance completo (Core Web Vitals pendente de configuração).",
  }, checkedAt));

  const titleLen = signals.title?.length ?? 0;
  const descLen = signals.metaDescription?.length ?? 0;
  const titleEarned = !signals.title ? 0 : titleLen >= 10 && titleLen <= 70 ? 7.5 : 4;
  const descEarned = !signals.metaDescription ? 0 : descLen >= 50 && descLen <= 170 ? 7.5 : 4;
  checks.push(check({
    key: "title_description", label: "Title e meta description",
    status: titleEarned + descEarned === 15 ? "ok"
      : titleEarned + descEarned === 0 ? "problema" : "atencao",
    weight: 15, earned: titleEarned + descEarned,
    method: "Presença e tamanho no HTML (title 10–70, description 50–170 caracteres)",
    source,
    detail: `Title ${signals.title ? `"${signals.title}" (${titleLen} caracteres)` : "ausente no HTML"}; `
      + `description ${signals.metaDescription ? `presente (${descLen} caracteres)` : "ausente no HTML"}.`,
    limitation: HTML_LIMITATION,
  }, checkedAt));

  const ogItems = [
    ["og:title", signals.ogTitle], ["og:description", signals.ogDescription],
    ["og:image", signals.ogImage],
  ] as const;
  const ogPresent = ogItems.filter(([, value]) => value).length;
  checks.push(check({
    key: "open_graph", label: "Open Graph (compartilhamento)",
    status: ogPresent === 3 ? "ok" : ogPresent === 0 ? "problema" : "atencao",
    weight: 10, earned: (10 / 3) * ogPresent,
    method: "og:title, og:description e og:image declarados no HTML",
    source,
    detail: ogPresent
      ? `Declarados: ${ogItems.filter(([, v]) => v).map(([k]) => k).join(", ")}.`
      : "Nenhuma tag Open Graph no HTML: link compartilhado tende a sair sem imagem/texto.",
    limitation: HTML_LIMITATION,
  }, checkedAt));

  checks.push(check({
    key: "viewport", label: "Viewport (mobile)",
    status: !signals.viewport ? "problema"
      : /width\s*=\s*device-width/i.test(signals.viewport) ? "ok" : "atencao",
    weight: 10,
    earned: !signals.viewport ? 0
      : /width\s*=\s*device-width/i.test(signals.viewport) ? 10 : 5,
    method: "Meta viewport no HTML",
    source,
    detail: signals.viewport
      ? `Viewport declarado: ${signals.viewport}.`
      : "Meta viewport ausente no HTML: risco de site encolhido no celular.",
    limitation: "Não testa o layout real em aparelhos.",
  }, checkedAt));

  if (signals.imagesTotal === 0 && signals.controlsTotal === 0) {
    checks.push(check({
      key: "acessibilidade", label: "Acessibilidade básica", status: "nao_avaliado",
      weight: 10, earned: 0,
      method: "Imagens com alt + links/botões com texto acessível no HTML",
      source, detail: "Nenhuma imagem, link ou botão no HTML recebido para avaliar.",
      limitation: HTML_LIMITATION,
    }, checkedAt));
  } else {
    const altRatio = signals.imagesTotal
      ? signals.imagesWithAlt / signals.imagesTotal : 1;
    const controlRatio = signals.controlsTotal
      ? signals.controlsWithText / signals.controlsTotal : 1;
    const earned = 5 * altRatio + 5 * controlRatio;
    checks.push(check({
      key: "acessibilidade", label: "Acessibilidade básica",
      status: earned >= 9 ? "ok" : earned >= 5 ? "atencao" : "problema",
      weight: 10, earned,
      method: "Imagens com alt + links/botões com texto acessível no HTML",
      source,
      detail: `Imagens com alt: ${signals.imagesWithAlt}/${signals.imagesTotal}; `
        + `links/botões com texto acessível: ${signals.controlsWithText}/${signals.controlsTotal}.`,
      limitation: "Checagem básica de marcação; não substitui auditoria de acessibilidade completa.",
    }, checkedAt));
  }

  const h1Earned = signals.h1Count === 1 ? 2 : signals.h1Count > 1 ? 1 : 0;
  const structureEarned = h1Earned + (signals.lang ? 1.5 : 0) + (signals.favicon ? 1.5 : 0);
  checks.push(check({
    key: "estrutura", label: "Estrutura (h1, lang, favicon)",
    status: structureEarned === 5 ? "ok" : structureEarned === 0 ? "problema" : "atencao",
    weight: 5, earned: structureEarned,
    method: "h1 único (2), lang declarado (1,5), favicon declarado (1,5)",
    source,
    detail: `h1: ${signals.h1Count}; lang: ${signals.lang ?? "não declarado"}; `
      + `favicon: ${signals.favicon ? "declarado" : "não declarado no HTML"}.`,
    limitation: HTML_LIMITATION,
  }, checkedAt));

  const origin = finalParsed.origin;
  const [robotsStatus, sitemapStatus] = await Promise.all([
    fetchLight(`${origin}/robots.txt`),
    fetchLight(`${origin}/sitemap.xml`),
  ]);
  const robotsOk = robotsStatus === 200;
  const sitemapOk = sitemapStatus === 200;
  checks.push(check({
    key: "robots_sitemap", label: "robots.txt e sitemap.xml",
    status: robotsOk && sitemapOk ? "ok" : robotsOk || sitemapOk ? "atencao" : "problema",
    weight: 5, earned: (robotsOk ? 2.5 : 0) + (sitemapOk ? 2.5 : 0),
    method: "GET leve em /robots.txt e /sitemap.xml da origem final",
    source,
    detail: `robots.txt: ${robotsStatus ?? "sem resposta"}; sitemap.xml: ${sitemapStatus ?? "sem resposta"}.`,
    limitation: "Sitemap pode existir em outro caminho declarado no robots.txt; aqui só o caminho padrão é testado.",
  }, checkedAt));

  checks.push(check({
    key: "presenca_declarada", label: "Presença declarada no site",
    status: signals.declaredLinks.length ? "ok" : "nao_avaliado",
    weight: 0, earned: 0,
    method: "Links no HTML para Instagram/Facebook/WhatsApp/Google Maps (declarado no site)",
    source,
    detail: signals.declaredLinks.length
      ? `Declarado no site: ${signals.declaredLinks.map((l) => `${l.network} (${l.url})`).join("; ")}.`
      : "Nenhum link de rede social/WhatsApp/Maps declarado no HTML recebido. Isso não prova ausência de perfil.",
    limitation: "Só o que o HTML declara; perfil pode existir sem link no site.",
  }, checkedAt));

  const score = computeCheckupScore(checks);
  const insights = deriveCheckupInsights(checks);
  const hasUnevaluated = checks.some(
    (c) => c.weight > 0 && c.status === "nao_avaliado");
  return {
    url: normalized.url, finalUrl: page.finalUrl, domain: normalized.domain,
    status: score.insufficient || hasUnevaluated ? "parcial" : "concluido",
    score: score.score, scoreMethodVersion: CHECKUP_METHOD_VERSION,
    evaluatedWeight: score.evaluatedWeight, totalWeight: score.totalWeight,
    checks, ...insights, errorMessage: null,
  };
}

/* --------------------------------------------------------- CSV / PDF */

export interface CheckupSnapshotRow {
  id: string;
  url: string;
  final_url: string | null;
  domain: string;
  company_name: string | null;
  status: string;
  score: number | string | null;
  score_method_version: string;
  evaluated_weight: number;
  total_weight: number;
  checks: CheckupCheck[];
  strengths: string[];
  problems: string[];
  recommendations: string[];
  error_message: string | null;
  created_at: string;
}

function csvCell(value: unknown): string {
  const text = String(value ?? "");
  return /[";\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function checkupCsv(row: CheckupSnapshotRow): string {
  const lines: string[] = [
    ["Check-up InVertex Solutions — diagnóstico interno, não é garantia"].join(";"),
    ["Empresa", row.company_name ?? ""].map(csvCell).join(";"),
    ["Site", row.url].map(csvCell).join(";"),
    ["URL final", row.final_url ?? ""].map(csvCell).join(";"),
    ["Domínio", row.domain].map(csvCell).join(";"),
    ["Data", new Date(row.created_at).toLocaleString("pt-BR")].map(csvCell).join(";"),
    ["Score", row.score ?? "dados insuficientes"].map(csvCell).join(";"),
    ["Método", row.score_method_version].map(csvCell).join(";"),
    ["Peso avaliado", `${row.evaluated_weight}/${row.total_weight}`].map(csvCell).join(";"),
    "",
    ["Verificação", "Status", "Pontos", "Peso", "Detalhe", "Método", "Fonte", "Data da verificação", "Limitação"]
      .map(csvCell).join(";"),
    ...row.checks.map((c) => [
      c.label, c.status, c.earned, c.weight, c.detail, c.method, c.source,
      c.checkedAt, c.limitation,
    ].map(csvCell).join(";")),
    "",
    ["Pontos fortes", ...row.strengths].map(csvCell).join(";"),
    ["Problemas", ...row.problems].map(csvCell).join(";"),
    ["Recomendações", ...row.recommendations].map(csvCell).join(";"),
  ];
  return `﻿${lines.join("\r\n")}\r\n`;
}

function wrapLine(text: string, width = 92): string[] {
  const words = text.replace(/\s+/g, " ").split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if ((current + " " + word).trim().length > width && current) {
      lines.push(current);
      current = word;
    } else {
      current = (current + " " + word).trim();
    }
    while (current.length > width) {
      lines.push(current.slice(0, width));
      current = current.slice(width);
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

/** PDF simples e válido, gerado sem biblioteca (Helvetica, WinAnsi). */
export function checkupPdf(row: CheckupSnapshotRow): Buffer {
  const raw: { text: string; size: number; bold?: boolean }[] = [
    { text: "Check-up InVertex Solutions", size: 18, bold: true },
    { text: "Diagnóstico interno — não é garantia de resultado ou posicionamento.", size: 10 },
    { text: "", size: 10 },
    { text: `Empresa: ${row.company_name ?? "não informada"}`, size: 11 },
    { text: `Site: ${row.url}`, size: 11 },
    { text: `URL final: ${row.final_url ?? "sem resposta"}`, size: 11 },
    { text: `Data: ${new Date(row.created_at).toLocaleString("pt-BR")}`, size: 11 },
    {
      text: `Score (método ${row.score_method_version}): `
        + `${row.score ?? "dados insuficientes"}`
        + ` — peso avaliado ${row.evaluated_weight}/${row.total_weight}`,
      size: 12, bold: true,
    },
    { text: "", size: 10 },
    { text: "Verificações", size: 13, bold: true },
  ];
  for (const c of row.checks) {
    raw.push({
      text: `${c.label}: ${c.status} (${c.earned}/${c.weight})`,
      size: 11, bold: true,
    });
    raw.push({ text: c.detail, size: 10 });
    raw.push({ text: `Método: ${c.method} | Fonte: ${c.source} | ${new Date(c.checkedAt).toLocaleString("pt-BR")}`, size: 9 });
    raw.push({ text: `Limitação: ${c.limitation}`, size: 9 });
    raw.push({ text: "", size: 8 });
  }
  const sections: [string, string[]][] = [
    ["Pontos fortes", row.strengths],
    ["Problemas", row.problems],
    ["Recomendações", row.recommendations],
  ];
  for (const [title, items] of sections) {
    raw.push({ text: title, size: 13, bold: true });
    if (!items.length) raw.push({ text: "Nenhum item nesta seção.", size: 10 });
    for (const item of items) raw.push({ text: `- ${item}`, size: 10 });
    raw.push({ text: "", size: 8 });
  }

  const lines: { text: string; size: number; bold?: boolean }[] = [];
  for (const entry of raw) {
    for (const wrapped of wrapLine(entry.text, entry.size >= 13 ? 60 : 92)) {
      lines.push({ ...entry, text: wrapped });
    }
  }
  const perPage = 46;
  const pages: (typeof lines)[] = [];
  for (let i = 0; i < lines.length; i += perPage) pages.push(lines.slice(i, i + perPage));
  if (!pages.length) pages.push([]);

  const escapePdf = (text: string) => text
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "-")
    .replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

  const objects: Buffer[] = [];
  const addObject = (content: string | Buffer) => {
    objects.push(Buffer.isBuffer(content) ? content : Buffer.from(content, "latin1"));
    return objects.length; // número do objeto (1-based)
  };
  // 1 catálogo, 2 páginas, 3 fonte normal, 4 fonte negrito; páginas depois.
  const pageObjectNumbers = pages.map((_, i) => 5 + i * 2);
  addObject("<< /Type /Catalog /Pages 2 0 R >>");
  addObject(`<< /Type /Pages /Kids [${pageObjectNumbers.map((n) => `${n} 0 R`).join(" ")}] /Count ${pages.length} >>`);
  addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  pages.forEach((pageLines, pageIndex) => {
    const contentNumber = 6 + pageIndex * 2;
    addObject(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] `
      + `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentNumber} 0 R >>`,
    );
    let y = 800;
    const ops: string[] = [];
    for (const line of pageLines) {
      y -= line.size + 5;
      if (line.text) {
        ops.push(
          `BT /${line.bold ? "F2" : "F1"} ${line.size} Tf 48 ${y} Td (${escapePdf(line.text)}) Tj ET`,
        );
      }
    }
    const stream = Buffer.from(ops.join("\n"), "latin1");
    addObject(Buffer.concat([
      Buffer.from(`<< /Length ${stream.length} >>\nstream\n`, "latin1"),
      stream,
      Buffer.from("\nendstream", "latin1"),
    ]));
  });

  const chunks: Buffer[] = [Buffer.from("%PDF-1.4\n", "latin1")];
  const offsets: number[] = [];
  let position = chunks[0].length;
  objects.forEach((object, index) => {
    offsets.push(position);
    const header = Buffer.from(`${index + 1} 0 obj\n`, "latin1");
    const footer = Buffer.from("\nendobj\n", "latin1");
    chunks.push(header, object, footer);
    position += header.length + object.length + footer.length;
  });
  const xref = [
    "xref",
    `0 ${objects.length + 1}`,
    "0000000000 65535 f ",
    ...offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n `),
    "trailer",
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    "startxref",
    String(position),
    "%%EOF",
    "",
  ].join("\n");
  chunks.push(Buffer.from(xref, "latin1"));
  return Buffer.concat(chunks);
}
