import { lookup } from "node:dns/promises";
import { connect as tlsConnect } from "node:tls";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isPrivateIp, nextConsecutiveFailures, siteCheckDue, validateMonitorUrl,
} from "@/lib/domain/automations";

/**
 * Monitoramento real de sites (Fase 3, regra I): requisição HTTP(S)
 * de verdade, sem varredura intrusiva. Guarda SSRF própria deste
 * bloco: só http/https, sem credencial na URL, hostname interno e IP
 * privado/metadata bloqueados, DNS resolvido e conferido antes de
 * cada requisição, redirect manual (máx. 5) revalidado a cada salto,
 * timeout total de 10s. Risco residual conhecido: rebinding entre a
 * resolução conferida e a conexão do fetch (TOCTOU) — mitigado pelo
 * bloqueio de hostname/IP e pela revalidação de redirects; pinagem
 * de IP exigiria cliente HTTP próprio e fica registrada como limite.
 */

export interface SiteCheckResult {
  ok: boolean;
  httpStatus: number | null;
  finalUrl: string | null;
  responseMs: number | null;
  sslValid: boolean | null;
  sslExpiresAt: string | null;
  error: string | null;
}

const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 5;

async function assertPublicHost(url: URL): Promise<string | null> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (/^[\d.]+$/.test(host) || host.includes(":")) {
    return isPrivateIp(host) ? "IP privado/local bloqueado." : null;
  }
  let addresses: { address: string }[];
  try {
    addresses = await lookup(host, { all: true, verbatim: true });
  } catch {
    return "Não foi possível resolver o endereço do site.";
  }
  if (!addresses.length) return "Endereço do site não resolvido.";
  if (addresses.some((entry) => isPrivateIp(entry.address))) {
    return "O endereço resolve para IP privado/local e foi bloqueado.";
  }
  return null;
}

interface SslInfo { valid: boolean | null; expiresAt: string | null }

/** Lê o certificado real via TLS (mesmo inválido) para validade/expiração. */
function probeSsl(url: URL, deadline: number): Promise<SslInfo> {
  return new Promise((resolve) => {
    const remaining = deadline - Date.now();
    if (remaining <= 0) { resolve({ valid: null, expiresAt: null }); return; }
    const port = url.port ? Number(url.port) : 443;
    const socket = tlsConnect({
      host: url.hostname, port, servername: url.hostname,
      rejectUnauthorized: false, timeout: remaining,
    });
    const done = (info: SslInfo) => { socket.destroy(); resolve(info); };
    socket.once("secureConnect", () => {
      const cert = socket.getPeerCertificate();
      const expires = cert?.valid_to ? new Date(cert.valid_to) : null;
      done({
        valid: !socket.authorizationError,
        expiresAt: expires && !Number.isNaN(expires.getTime())
          ? expires.toISOString() : null,
      });
    });
    socket.once("timeout", () => done({ valid: null, expiresAt: null }));
    socket.once("error", () => done({ valid: false, expiresAt: null }));
  });
}

export async function checkSite(rawUrl: string): Promise<SiteCheckResult> {
  const started = Date.now();
  const deadline = started + TIMEOUT_MS;
  const fail = (error: string, extra: Partial<SiteCheckResult> = {}): SiteCheckResult => ({
    ok: false, httpStatus: null, finalUrl: null,
    responseMs: Date.now() - started, sslValid: null, sslExpiresAt: null,
    error, ...extra,
  });

  const validated = validateMonitorUrl(rawUrl);
  if (!validated.ok) return fail(validated.error);
  let current = validated.url;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const hostError = await assertPublicHost(current);
    if (hostError) return fail(hostError, { finalUrl: current.toString() });
    const remaining = deadline - Date.now();
    if (remaining <= 0) return fail("Tempo esgotado na verificação (10s).");

    let response: Response;
    try {
      response = await fetch(current, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(remaining),
        headers: { "user-agent": "InVertex-Monitor/1.0 (+verificacao de disponibilidade)" },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Falha de rede.";
      const ssl = current.protocol === "https:"
        ? await probeSsl(current, deadline) : { valid: null, expiresAt: null };
      return fail(`Site não respondeu: ${message}`, {
        finalUrl: current.toString(),
        sslValid: ssl.valid, sslExpiresAt: ssl.expiresAt,
      });
    }
    // Corpo não interessa: cancela para não baixar a página inteira.
    await response.body?.cancel().catch(() => undefined);

    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      if (hop === MAX_REDIRECTS) {
        return fail("Redirecionamentos demais (máximo 5).", {
          httpStatus: response.status, finalUrl: current.toString(),
        });
      }
      let next: URL;
      try {
        next = new URL(location, current);
      } catch {
        return fail("Redirecionamento inválido do site.", {
          httpStatus: response.status, finalUrl: current.toString(),
        });
      }
      const revalidated = validateMonitorUrl(next.toString());
      if (!revalidated.ok) {
        return fail(`Redirecionamento bloqueado: ${revalidated.error}`, {
          httpStatus: response.status, finalUrl: current.toString(),
        });
      }
      current = revalidated.url;
      continue;
    }

    const ssl = current.protocol === "https:"
      ? await probeSsl(current, deadline) : { valid: null, expiresAt: null };
    const ok = response.status >= 200 && response.status < 400;
    return {
      ok,
      httpStatus: response.status,
      finalUrl: current.toString(),
      responseMs: Date.now() - started,
      sslValid: ssl.valid,
      sslExpiresAt: ssl.expiresAt,
      error: ok ? null : `Site respondeu HTTP ${response.status}.`,
    };
  }
  return fail("Redirecionamentos demais (máximo 5).");
}

export interface MonitoredSiteRow {
  id: string;
  name: string;
  url: string;
  client_id: string | null;
  project_id: string | null;
  active: boolean;
  check_interval_minutes: number;
  consecutive_failures: number;
  consecutive_successes?: number;
  last_status: string | null;
  last_http_status: number | null;
  last_checked_at: string | null;
  ssl_expires_at: string | null;
}

export const MONITORED_SITE_COLUMNS =
  "id,name,url,client_id,project_id,active,check_interval_minutes,consecutive_failures,consecutive_successes,last_status,last_http_status,last_checked_at,ssl_expires_at";

export interface SiteCheckRunSummary {
  checked: number;
  ok: number;
  failed: number;
  skippedNotDue: number;
  errors: string[];
  results: { siteId: string; name: string; ok: boolean; httpStatus: number | null; error: string | null }[];
}

/**
 * Verifica os sites ativos vencidos pelo intervalo (ou um site
 * específico com force), grava site_checks e atualiza monitored_sites.
 * A regra I é avaliada depois, pelo motor de automações.
 */
export async function runSiteChecks(
  client: SupabaseClient,
  options: { siteId?: string; force?: boolean; now?: Date } = {},
): Promise<SiteCheckRunSummary> {
  const now = options.now ?? new Date();
  const summary: SiteCheckRunSummary = {
    checked: 0, ok: 0, failed: 0, skippedNotDue: 0, errors: [], results: [],
  };
  let query = client.from("monitored_sites")
    .select(MONITORED_SITE_COLUMNS)
    .is("deleted_at", null)
    .order("last_checked_at", { ascending: true, nullsFirst: true })
    .limit(50);
  if (options.siteId) query = query.eq("id", options.siteId);
  else query = query.eq("active", true);
  const { data, error } = await query;
  if (error) {
    summary.errors.push(error.message);
    return summary;
  }
  const sites = (data ?? []) as unknown as MonitoredSiteRow[];
  for (const site of sites) {
    if (!options.force && !options.siteId && !siteCheckDue(site, now)) {
      summary.skippedNotDue += 1;
      continue;
    }
    const result = await checkSite(site.url);
    const checkedAt = new Date().toISOString();
    const { error: insertError } = await client.from("site_checks").insert({
      monitored_site_id: site.id,
      checked_at: checkedAt,
      ok: result.ok,
      http_status: result.httpStatus,
      final_url: result.finalUrl,
      response_ms: result.responseMs,
      ssl_valid: result.sslValid,
      ssl_expires_at: result.sslExpiresAt,
      error_message: result.error,
    });
    if (insertError) {
      summary.errors.push(`${site.name}: ${insertError.message}`);
      continue;
    }
    const { error: updateError } = await client.from("monitored_sites")
      .update({
        consecutive_failures: nextConsecutiveFailures(site.consecutive_failures, result.ok),
        consecutive_successes: result.ok
          ? (site.consecutive_successes ?? 0) + 1 : 0,
        last_status: result.ok ? "ok" : "falha",
        last_http_status: result.httpStatus,
        last_checked_at: checkedAt,
        ssl_expires_at: result.sslExpiresAt ?? site.ssl_expires_at,
      })
      .eq("id", site.id);
    if (updateError) summary.errors.push(`${site.name}: ${updateError.message}`);
    summary.checked += 1;
    if (result.ok) summary.ok += 1; else summary.failed += 1;
    summary.results.push({
      siteId: site.id, name: site.name, ok: result.ok,
      httpStatus: result.httpStatus, error: result.error,
    });
  }
  return summary;
}
