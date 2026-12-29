import type { SupabaseClient } from "@supabase/supabase-js";
import {
  appBaseUrl, decryptSecret, encryptSecret, vaultConfigured,
} from "@/lib/server/products";

/**
 * Google Connect (Agenda, GA4, Search Console, Ads e Perfil da Empresa).
 * Um único cliente OAuth web da InVertex; cada botão pede só o escopo do
 * produto. Token fica cifrado (AES-256-GCM) em external_connection_secrets,
 * tabela sem policy para usuário. Senha do cliente nunca é pedida.
 */
export const GOOGLE_PROVIDERS = [
  "google_calendar", "google_ga4", "google_search_console",
  "google_ads", "google_business",
] as const;
export type GoogleProvider = typeof GOOGLE_PROVIDERS[number];

export const GOOGLE_PROVIDER_LABELS: Record<GoogleProvider, string> = {
  google_calendar: "Google Agenda",
  google_ga4: "Google Analytics (GA4)",
  google_search_console: "Google Search Console",
  google_ads: "Google Ads",
  google_business: "Perfil da Empresa no Google",
};

const SCOPES: Record<GoogleProvider, string[]> = {
  google_calendar: [
    "https://www.googleapis.com/auth/calendar.readonly",
    "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  ],
  google_ga4: ["https://www.googleapis.com/auth/analytics.readonly"],
  google_search_console: [
    "https://www.googleapis.com/auth/webmasters.readonly",
  ],
  google_ads: ["https://www.googleapis.com/auth/adwords"],
  google_business: ["https://www.googleapis.com/auth/business.manage"],
};

const RESOURCE_PRODUCT: Record<GoogleProvider, string> = {
  google_calendar: "calendar",
  google_ga4: "ga4",
  google_search_console: "search_console",
  google_ads: "google_ads",
  google_business: "business_profile",
};

export interface GoogleConnectConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  adsDeveloperToken: string | null;
}

function env(...names: string[]): string | null {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return null;
}

/**
 * Aceita o cliente unificado GOOGLE_CONNECT_* e, para não quebrar o que
 * já existe, os nomes antigos de Agenda/Perfil como reserva. O ideal é
 * cadastrar só GOOGLE_CONNECT_CLIENT_ID/SECRET (um projeto, um redirect).
 */
export function googleConnectConfig(
  request?: Request,
): GoogleConnectConfig | null {
  const clientId = env("GOOGLE_CONNECT_CLIENT_ID",
    "GOOGLE_CALENDAR_CLIENT_ID", "GOOGLE_BUSINESS_CLIENT_ID");
  const clientSecret = env("GOOGLE_CONNECT_CLIENT_SECRET",
    "GOOGLE_CALENDAR_CLIENT_SECRET", "GOOGLE_BUSINESS_CLIENT_SECRET");
  if (!clientId || !clientSecret || !vaultConfigured()) return null;
  return {
    clientId,
    clientSecret,
    redirectUri: `${appBaseUrl(request)}/api/google-connect/callback`,
    adsDeveloperToken: env("GOOGLE_ADS_DEVELOPER_TOKEN"),
  };
}

export function googleConnectMissing(provider?: GoogleProvider): string[] {
  const missing: string[] = [];
  if (!env("GOOGLE_CONNECT_CLIENT_ID", "GOOGLE_CALENDAR_CLIENT_ID",
    "GOOGLE_BUSINESS_CLIENT_ID")) missing.push("GOOGLE_CONNECT_CLIENT_ID");
  if (!env("GOOGLE_CONNECT_CLIENT_SECRET", "GOOGLE_CALENDAR_CLIENT_SECRET",
    "GOOGLE_BUSINESS_CLIENT_SECRET")) {
    missing.push("GOOGLE_CONNECT_CLIENT_SECRET");
  }
  if (!vaultConfigured()) missing.push("VAULT_ENCRYPTION_KEY");
  // Google Ads: developer token aposentado em 09/2026; o acesso é do
  // projeto Cloud (nível Explorer/Basic), sem chave extra no servidor.
  void provider;
  return missing;
}

export function googleConnectRedirectUri(request?: Request): string {
  return `${appBaseUrl(request)}/api/google-connect/callback`;
}

export function googleConnectAuthUrl(
  config: GoogleConnectConfig, provider: GoogleProvider, state: string,
): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: ["openid", "email", "profile", ...SCOPES[provider]].join(" "),
    access_type: "offline",
    prompt: "consent select_account",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

interface StoredTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  scope: string;
}

async function tokenRequest(
  config: GoogleConnectConfig, body: Record<string, string>,
): Promise<TokenResponse> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      ...body,
    }),
  });
  const payload = await response.json().catch(() => ({})) as TokenResponse;
  if (!response.ok || !payload.access_token) {
    throw new Error(payload.error_description || payload.error
      || "Google recusou a autorização. Confira credencial, redirect e consentimento.");
  }
  return payload;
}

async function readStoredTokens(
  admin: SupabaseClient, connectionId: string,
): Promise<StoredTokens | null> {
  const { data } = await admin.from("external_connection_secrets")
    .select("encrypted_token").eq("connection_id", connectionId).maybeSingle();
  if (!data?.encrypted_token) return null;
  try {
    const parsed = JSON.parse(String(data.encrypted_token)) as {
      ciphertext: string; iv: string; authTag: string;
    };
    return JSON.parse(decryptSecret(parsed)) as StoredTokens;
  } catch {
    return null;
  }
}

async function storeTokens(
  admin: SupabaseClient, connectionId: string,
  tokens: TokenResponse, previous?: StoredTokens | null,
): Promise<StoredTokens> {
  const refreshToken = tokens.refresh_token ?? previous?.refreshToken;
  if (!tokens.access_token || !refreshToken) {
    throw new Error(
      "Google não devolveu refresh token. Autorize de novo aceitando o consentimento completo.");
  }
  const stored: StoredTokens = {
    accessToken: tokens.access_token,
    refreshToken,
    expiresAt: new Date(
      Date.now() + (tokens.expires_in ?? 3600) * 1000).toISOString(),
    scope: tokens.scope ?? previous?.scope ?? "",
  };
  const encrypted = encryptSecret(JSON.stringify(stored));
  const { error } = await admin.from("external_connection_secrets").upsert({
    connection_id: connectionId,
    encrypted_token: JSON.stringify(encrypted),
    expires_at: stored.expiresAt,
    updated_at: new Date().toISOString(),
  }, { onConflict: "connection_id" });
  if (error) throw new Error("Não foi possível guardar a autorização cifrada.");
  return stored;
}

export async function exchangeAndStoreGoogleCode(
  admin: SupabaseClient, config: GoogleConnectConfig,
  connectionId: string, code: string,
): Promise<StoredTokens> {
  const previous = await readStoredTokens(admin, connectionId);
  const tokens = await tokenRequest(config, {
    code, grant_type: "authorization_code",
    redirect_uri: config.redirectUri,
  });
  return storeTokens(admin, connectionId, tokens, previous);
}

export async function validGoogleConnectAccessToken(
  admin: SupabaseClient, config: GoogleConnectConfig, connectionId: string,
): Promise<string> {
  const stored = await readStoredTokens(admin, connectionId);
  if (!stored) throw new Error("Conta Google ainda não autorizada.");
  if (new Date(stored.expiresAt).getTime() > Date.now() + 60_000) {
    return stored.accessToken;
  }
  const tokens = await tokenRequest(config, {
    refresh_token: stored.refreshToken, grant_type: "refresh_token",
  });
  const updated = await storeTokens(admin, connectionId, tokens, stored);
  return updated.accessToken;
}

export async function googleAccountLabel(accessToken: string): Promise<string | null> {
  const response = await fetch(
    "https://openidconnect.googleapis.com/v1/userinfo",
    { headers: { authorization: `Bearer ${accessToken}` } },
  );
  if (!response.ok) return null;
  const payload = await response.json().catch(() => ({})) as {
    email?: string; name?: string;
  };
  return payload.email ?? payload.name ?? null;
}

interface DiscoveredResource { externalId: string; label: string }

async function googleJson<T>(
  url: string, accessToken: string, extraHeaders: Record<string, string> = {},
): Promise<T> {
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${accessToken}`, ...extraHeaders },
  });
  const payload = await response.json().catch(() => ({})) as T & {
    error?: { message?: string; status?: string };
  };
  if (!response.ok) {
    throw new Error(payload.error?.message
      || `Google recusou a leitura (HTTP ${response.status}).`);
  }
  return payload;
}

async function discoverResources(
  provider: GoogleProvider, config: GoogleConnectConfig, accessToken: string,
): Promise<DiscoveredResource[]> {
  if (provider === "google_calendar") {
    const data = await googleJson<{ items?: { id: string; summary?: string }[] }>(
      "https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=250",
      accessToken);
    return (data.items ?? []).map((item) => ({
      externalId: item.id, label: item.summary ?? item.id,
    }));
  }
  if (provider === "google_ga4") {
    const data = await googleJson<{
      accountSummaries?: {
        displayName?: string;
        propertySummaries?: { property: string; displayName?: string }[];
      }[];
    }>("https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200",
    accessToken);
    return (data.accountSummaries ?? []).flatMap((account) =>
      (account.propertySummaries ?? []).map((property) => ({
        externalId: property.property,
        label: [account.displayName, property.displayName]
          .filter(Boolean).join(" · ") || property.property,
      })));
  }
  if (provider === "google_search_console") {
    const data = await googleJson<{ siteEntry?: { siteUrl: string }[] }>(
      "https://www.googleapis.com/webmasters/v3/sites", accessToken);
    return (data.siteEntry ?? []).map((site) => ({
      externalId: site.siteUrl, label: site.siteUrl,
    }));
  }
  if (provider === "google_ads") {
    const data = await googleJson<{ resourceNames?: string[] }>(
      "https://googleads.googleapis.com/v26/customers:listAccessibleCustomers",
      accessToken,
      config.adsDeveloperToken
        ? { "developer-token": config.adsDeveloperToken } : {});
    return (data.resourceNames ?? []).map((name) => ({
      externalId: name.replace("customers/", ""),
      label: `Conta ${name.replace("customers/", "")}`,
    }));
  }
  // Perfil da Empresa: contas -> locais (somente leitura da lista).
  const accounts = await googleJson<{
    accounts?: { name: string; accountName?: string }[];
  }>("https://mybusinessaccountmanagement.googleapis.com/v1/accounts",
  accessToken);
  const resources: DiscoveredResource[] = [];
  for (const account of accounts.accounts ?? []) {
    const locations = await googleJson<{
      locations?: { name: string; title?: string }[];
    }>(`https://mybusinessbusinessinformation.googleapis.com/v1/${account.name}/locations`
      + "?readMask=name,title&pageSize=100", accessToken)
      .catch(() => ({ locations: [] }));
    for (const location of locations.locations ?? []) {
      resources.push({
        externalId: location.name,
        label: location.title ?? account.accountName ?? location.name,
      });
    }
    if (!locations.locations?.length) {
      resources.push({
        externalId: account.name,
        label: account.accountName ?? account.name,
      });
    }
  }
  return resources;
}

/**
 * Sincroniza a conexão: renova token, descobre recursos reais do produto e
 * grava em google_resources. Sem recurso visível = parcial (conta sem
 * acesso àquele produto), nunca sucesso simulado.
 */
export async function syncGoogleConnection(
  admin: SupabaseClient, config: GoogleConnectConfig,
  connection: { id: string; provider: GoogleProvider; created_by?: string | null },
): Promise<{ resources: number; state: string; warning: string | null }> {
  const accessToken = await validGoogleConnectAccessToken(
    admin, config, connection.id);
  let resources: DiscoveredResource[] = [];
  let warning: string | null = null;
  try {
    resources = await discoverResources(connection.provider, config, accessToken);
  } catch (error) {
    warning = error instanceof Error ? error.message : "Falha ao listar recursos.";
  }
  const now = new Date().toISOString();
  if (resources.length) {
    const { error } = await admin.from("google_resources").upsert(
      resources.map((resource) => ({
        connection_id: connection.id,
        product: RESOURCE_PRODUCT[connection.provider],
        external_id: resource.externalId,
        label: resource.label,
        state: "conectado",
        last_collected_at: now,
        last_error: null,
        created_by: connection.created_by ?? null,
        updated_at: now,
      })),
      { onConflict: "connection_id,product,external_id" },
    );
    if (error) throw new Error("Não foi possível gravar os recursos Google.");
  }
  const state = resources.length && !warning ? "conectado" : "parcial";
  await admin.from("external_connections").update({
    state,
    scopes: SCOPES[connection.provider],
    last_synced_at: now,
    last_error: warning
      ?? (resources.length ? null
        : "Conta autorizada, mas nenhum recurso visível neste produto."),
    updated_at: now,
  }).eq("id", connection.id);
  return { resources: resources.length, state, warning };
}

export async function disconnectGoogleConnection(
  admin: SupabaseClient, connectionId: string,
): Promise<void> {
  const stored = await readStoredTokens(admin, connectionId);
  if (stored?.refreshToken) {
    await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: stored.refreshToken }),
    }).catch(() => undefined);
  }
  await admin.from("external_connection_secrets")
    .delete().eq("connection_id", connectionId);
  await admin.from("google_resources")
    .update({ state: "nao_conectado", updated_at: new Date().toISOString() })
    .eq("connection_id", connectionId);
  await admin.from("external_connections").update({
    state: "nao_conectado", last_error: null,
    updated_at: new Date().toISOString(),
  }).eq("id", connectionId);
}
