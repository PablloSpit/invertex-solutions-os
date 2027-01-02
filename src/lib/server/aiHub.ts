import { createClient as adminClient, type SupabaseClient } from "@supabase/supabase-js";
import { encryptSecret, decryptSecret, vaultConfigured, type EncryptedSecret } from "@/lib/server/products";
import {
  parseAiHub,
  applyRecommendations,
  bestFreeModels,
  isAgentRef,
  isFreeHubModel,
  isFreeTierModel,
  skipsWholeProvider,
  modelRef,
  normalizeModelId,
  providerCatalogUrl,
  resolveProviderBaseUrl,
  type AiHubConfig,
  type AiHubModel,
} from "@/lib/domain/aiHub";

export type HubDb = SupabaseClient;
type RawRecord = Record<string, unknown>;
const asRecord = (v: unknown): RawRecord =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as RawRecord) : {};

export function aiAdmin() {
  const u = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return u && k ? adminClient(u, k, { auth: { persistSession: false } }) : null;
}

export async function loadHub(db: HubDb) {
  const { data } = await db.from("settings").select("value").eq("key", "ai_hub").maybeSingle();
  // Finalidades vazias já abrem com agentes + melhores grátis selecionados.
  return applyRecommendations(parseAiHub(data?.value));
}

export async function saveHub(db: HubDb, cfg: AiHubConfig) {
  // parseAiHub remove qualquer modelo pago/sem preço comprovado antes de gravar.
  const clean = applyRecommendations(parseAiHub(cfg));
  const { error } = await db.from("settings").upsert({ key: "ai_hub", value: clean });
  if (error) throw error;
  return clean;
}

export async function saveKey(db: HubDb, provider: string, key: string) {
  if (!vaultConfigured()) throw new Error("Falta uma configuração do servidor para guardar a chave. Avise o administrador.");
  const { data } = await db.from("settings").select("value").eq("key", "ai_hub_secrets").maybeSingle();
  const v: Record<string, EncryptedSecret> = asRecord(data?.value) as Record<string, EncryptedSecret>;
  v[provider] = encryptSecret(key);
  const { error } = await db.from("settings").upsert({ key: "ai_hub_secrets", value: v });
  if (error) throw error;
}

export async function getKey(db: HubDb, provider: string) {
  const { data } = await db.from("settings").select("value").eq("key", "ai_hub_secrets").maybeSingle();
  const s = asRecord(data?.value)[provider];
  return s && typeof s === "object" ? decryptSecret(s as EncryptedSecret) : null;
}

export async function providerFetch(base: string, key: string, path: string, init: RequestInit = {}, timeout = 30000) {
  return providerFetchUrl(base.replace(/\/$/, "") + path, key, init, timeout);
}

export async function providerFetchUrl(url: string, key: string, init: RequestInit = {}, timeout = 30000) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), timeout);
  try {
    return await fetch(url, {
      ...init,
      signal: c.signal,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(init.headers as Record<string, string> | undefined) },
    });
  } finally {
    clearTimeout(t);
  }
}

/** Erro de provedor em português claro, sem vazar chave nem corpo da resposta. */
export function providerErrorMessage(providerId: string, status: number): string {
  const nome = providerId === "cloudflare" ? "Cloudflare" : "Provedor";
  if (status === 401 || status === 403) {
    return providerId === "cloudflare"
      ? "Cloudflare recusou o token: confira se o token é o de Workers AI (Read + Edit) e se o Account ID é da mesma conta."
      : `${nome} recusou a chave (HTTP ${status}): confira se a chave está certa e ativa.`;
  }
  if (status === 429) return `${nome} atingiu o limite gratuito por agora (HTTP 429). Tente de novo mais tarde.`;
  return `${nome} respondeu HTTP ${status} ao testar a conexão.`;
}

function priceOf(m: RawRecord): { prompt: number | null; completion: number | null } {
  const pick = (...values: unknown[]) => {
    for (const v of values) {
      if (v != null && v !== "" && Number.isFinite(Number(v))) return Number(v);
    }
    return null;
  };
  const pricing = m?.pricing as RawRecord | RawRecord[] | undefined;
  const firstTier = Array.isArray(pricing) ? pricing[0] : pricing;
  return {
    prompt: pick(
      firstTier?.prompt,
      firstTier?.input,
      firstTier?.input_price,
      m?.input_price,
      m?.prompt_price,
      (m?.pricing as RawRecord | undefined)?.input,
    ),
    completion: pick(
      firstTier?.completion,
      firstTier?.output,
      firstTier?.output_price,
      m?.output_price,
      m?.completion_price,
      (m?.pricing as RawRecord | undefined)?.output,
    ),
  };
}

function isTextChatModel(providerId: string, m: RawRecord, id: string): boolean {
  const lower = id.toLowerCase();
  // Fora do Hub: áudio, imagem, vídeo, embedding, moderação e roteadores de ferramenta.
  if (/(whisper|orpheus|tts|stt|transcri|embedding|embed|lyria|image|video|guard|safeguard|content-safety)/.test(lower)) {
    return false;
  }
  if (m?.type && m.type !== "language") return false;
  if (m?.api && m.api !== "chat") return false;
  const outputs = asRecord(m?.architecture).output_modalities;
  if (Array.isArray(outputs) && outputs.length && !outputs.includes("text")) return false;
  const task = String(asRecord(m?.task).name || m?.task || "").toLowerCase();
  if (task && !task.includes("text generation") && !task.includes("chat")) return false;
  return true;
}

export function normalizeImportedModel(providerId: string, raw: unknown): AiHubModel | null {
  const m = asRecord(raw);
  const rawId = String(m?.id || m?.name || "");
  const id = normalizeModelId(providerId, rawId);
  if (!id || !isTextChatModel(providerId, m, id)) return null;

  const { prompt, completion } = priceOf(m);
  const zeroPrice = prompt === 0 && completion === 0;
  const freeTier = isFreeTierModel(providerId, id);
  // Regra do Pabllo: só grátis aparece. Pago e sem preço comprovado ficam fora.
  if (!zeroPrice && !freeTier) return null;

  const context =
    Number(m?.context_length || m?.context_window || m?.contextLength || asRecord(m?.top_provider).context_length) || null;
  return {
    id,
    provider: providerId,
    name: String(m?.name && m.name !== rawId ? m.name : id),
    free: zeroPrice ? true : null,
    freeTier,
    promptPrice: prompt,
    completionPrice: completion,
    contextLength: context,
    enabled: true,
    purpose: "",
  };
}

export async function importModels(db: HubDb, cfg: AiHubConfig, providerId: string) {
  const p = cfg.providers.find((x) => x.id === providerId);
  if (!p) throw new Error("Provedor inválido");
  const key = await getKey(db, providerId);
  if (!key) throw new Error("Cadastre a chave primeiro");

  // Cloudflare não tem GET /ai/v1/models (405): catálogo é /ai/models/search.
  const catalogUrl = providerCatalogUrl(p);
  if (!catalogUrl) {
    throw new Error(
      providerId === "cloudflare"
        ? "Falta o Account ID da Cloudflare: cole no campo Account ID do provedor (fica em Workers AI → Use REST API → Get Account ID) e salve antes de testar."
        : "Falta a Base URL do provedor.",
    );
  }
  const r = await providerFetchUrl(catalogUrl, key, {}, cfg.timeoutMs);
  if (!r.ok) throw new Error(providerErrorMessage(providerId, r.status));
  const j = await r.json();
  const list = j.data || j.models || j.result || [];
  const models = (Array.isArray(list) ? list : [])
    .map((m: unknown) => normalizeImportedModel(providerId, m))
    .filter(Boolean) as AiHubModel[];

  const previousEnabled = new Map(
    cfg.models.filter((m) => m.provider === providerId).map((m) => [m.id, m.enabled]),
  );
  for (const m of models) {
    if (previousEnabled.has(m.id)) m.enabled = !!previousEnabled.get(m.id);
  }

  cfg.models = [...cfg.models.filter((m) => m.provider !== providerId), ...models];
  p.status = "conectado";
  p.lastTest = new Date().toISOString();

  // Finalidades vazias já nascem com agentes + melhores grátis selecionados.
  const withRecommendations = applyRecommendations(parseAiHub(cfg));
  cfg.models = withRecommendations.models;
  cfg.purposeModels = withRecommendations.purposeModels;
  cfg.defaultModels = withRecommendations.defaultModels;
  return models.length;
}

function selectedModels(cfg: AiHubConfig, purpose: string): AiHubModel[] {
  const refs =
    (purpose && cfg.purposeModels[purpose]?.length ? cfg.purposeModels[purpose] : cfg.defaultModels) || [];
  const byRef = new Map(cfg.models.map((m) => [modelRef(m), m]));
  const chosen = refs
    .filter((ref) => !isAgentRef(ref))
    .map((ref) => byRef.get(ref))
    .filter((m): m is AiHubModel => !!m && m.enabled && isFreeHubModel(m));

  if (chosen.length) return chosen;

  // Sem seleção válida: melhores grátis dos provedores ativos, por prioridade.
  const active = new Set(cfg.providers.filter((p) => p.enabled && p.hasKey).map((p) => p.id));
  const ranked = bestFreeModels(cfg.models.filter((m) => active.has(m.provider)), purpose || "padrao", 8);
  return ranked.map((ref) => byRef.get(ref)).filter(Boolean) as AiHubModel[];
}

export async function chatWithFallback(db: HubDb, cfg: AiHubConfig, messages: Array<Record<string, unknown>>, purpose = "") {
  const providers = new Map(cfg.providers.filter((p) => p.enabled && p.hasKey).map((p) => [p.id, p]));
  const candidates = selectedModels(cfg, purpose).filter((m) => providers.has(m.provider));
  let attempts = 0;
  let last = "Nenhum modelo grátis conectado para esta finalidade";
  // Chave recusada em um provedor não derruba os outros.
  const skipped = new Set<string>();

  for (const model of candidates) {
    if (attempts >= cfg.maxAttempts) break;
    if (skipped.has(model.provider)) continue;
    const p = providers.get(model.provider)!;
    attempts++;
    const started = Date.now();
    try {
      const key = await getKey(db, p.id);
      if (!key) continue;
      const baseUrl = resolveProviderBaseUrl(p);
      if (!baseUrl) {
        last = p.id === "cloudflare" ? "cloudflare: falta o Account ID no AI Hub" : `${p.id}: falta a Base URL`;
        continue;
      }
      const r = await providerFetch(
        baseUrl,
        key,
        "/chat/completions",
        { method: "POST", body: JSON.stringify({ model: model.id, messages }) },
        cfg.timeoutMs,
      );
      const j = await r.json().catch(() => ({}));
      const text = String(j.choices?.[0]?.message?.content ?? "").trim();
      const answered = r.ok && text.length > 0;
      const usage = {
        at: new Date().toISOString(),
        provider: p.id,
        model: model.id,
        ok: answered,
        latencyMs: Date.now() - started,
        promptTokens: j.usage?.prompt_tokens ?? null,
        completionTokens: j.usage?.completion_tokens ?? null,
        cost: j.usage?.cost ?? null,
        error: answered ? null : r.ok ? "resposta vazia" : `HTTP ${r.status}`,
      };
      cfg.usage = [usage, ...cfg.usage].slice(0, 200);
      await saveHub(db, cfg);
      if (answered) {
        return {
          provider: p.id,
          model: model.id,
          text,
          usage,
        };
      }
      last = `${p.id}: ${r.ok ? "resposta vazia" : `HTTP ${r.status}`}`;
      if (skipsWholeProvider(r.status)) skipped.add(p.id);
    } catch (e) {
      last = `${p.id}: ${e instanceof Error && e.name === "AbortError" ? "timeout" : e instanceof Error ? e.message : "erro"}`;
      cfg.usage = [
        {
          at: new Date().toISOString(),
          provider: p.id,
          model: model.id,
          ok: false,
          latencyMs: Date.now() - started,
          promptTokens: null,
          completionTokens: null,
          cost: null,
          error: last,
        },
        ...cfg.usage,
      ].slice(0, 200);
      await saveHub(db, cfg);
    }
  }
  throw new Error(last);
}
