export const AI_HUB_PROVIDERS = [
  { id: "openrouter", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1" },
  { id: "requesty", name: "Requesty", baseUrl: "https://router.requesty.ai/v1" },
  { id: "groq", name: "Groq", baseUrl: "https://api.groq.com/openai/v1" },
  { id: "gemini", name: "Google AI Studio / Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai" },
  { id: "cloudflare", name: "Cloudflare Workers AI", baseUrl: "https://api.cloudflare.com/client/v4/accounts/SEU_ACCOUNT_ID/ai/v1" },
  { id: "vercel", name: "Vercel AI Gateway", baseUrl: "https://ai-gateway.vercel.sh/v1" },
  { id: "custom", name: "Outro compatível (OpenAI)", baseUrl: "" },
] as const;

export type AiHubProviderId = (typeof AI_HUB_PROVIDERS)[number]["id"];

/**
 * Agentes já existentes no sistema. Eles aparecem como opção em cada
 * finalidade, mas não são modelos de API: quem executa tarefa deles é a
 * fila/conexão atual (Muse, Claude Code e Codex revisando). O fallback
 * automático de API usa os modelos grátis selecionados depois deles.
 */
export const AI_HUB_AGENTS = [
  { id: "agent:muse", name: "Muse", role: "Orquestra, confere e executa tarefas simples" },
  { id: "agent:claude_code", name: "Claude Code", role: "Implementa código e conteúdo pesado" },
  { id: "agent:codex", name: "Codex", role: "Revisa o Claude Code (manual, sem loop)" },
] as const;

export const AI_HUB_PURPOSES = [
  { id: "padrao", label: "Padrão" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "conteudo", label: "Conteúdo" },
  { id: "codigo", label: "Código" },
  { id: "atendimento", label: "Atendimento" },
] as const;

export interface AiHubModel {
  id: string;
  provider: string;
  name: string;
  /** true = preço zero no provedor; false nunca é guardado (só grátis entra). */
  free: boolean | null;
  /** true = utilizável na cota do plano gratuito do provedor (Groq, Gemini, Cloudflare). */
  freeTier?: boolean;
  promptPrice: number | null;
  completionPrice: number | null;
  contextLength?: number | null;
  enabled: boolean;
  purpose: string;
}

export interface AiHubProviderState {
  id: string;
  enabled: boolean;
  baseUrl: string;
  /** Só Cloudflare: Account ID da conta (não é segredo, vai na URL). */
  accountId?: string;
  hasKey: boolean;
  status: string;
  lastTest: string | null;
  priority: number;
}

const CLOUDFLARE_ACCOUNT_RE = /\/accounts\/([^/]+)\/ai(?:\/v1)?\/?$/;

/** Account ID real salvo na URL antiga, ou "" se ainda for o modelo SEU_ACCOUNT_ID. */
export function cloudflareAccountIdFromBaseUrl(baseUrl: string): string {
  const found = String(baseUrl || "").match(CLOUDFLARE_ACCOUNT_RE)?.[1] || "";
  return found && found !== "SEU_ACCOUNT_ID" ? found : "";
}

export function cloudflareBaseUrl(accountId: string): string {
  return `https://api.cloudflare.com/client/v4/accounts/${accountId.trim()}/ai/v1`;
}

/**
 * URL de chat do provedor pronta para uso. Na Cloudflare ela é montada do
 * Account ID (campo próprio na tela), sem Pabllo editar URL na mão; config
 * antiga com o ID já na URL continua valendo.
 */
export function resolveProviderBaseUrl(p: Pick<AiHubProviderState, "id" | "baseUrl" | "accountId">): string {
  if (p.id !== "cloudflare") return String(p.baseUrl || "").replace(/\/$/, "");
  const accountId = String(p.accountId || "").trim() || cloudflareAccountIdFromBaseUrl(p.baseUrl);
  return accountId ? cloudflareBaseUrl(accountId) : "";
}

/**
 * Rota de catálogo/teste de conexão. A Cloudflare não tem GET /ai/v1/models
 * (responde 405); o catálogo real é GET /accounts/{id}/ai/models/search,
 * com a lista em `result` e o id do modelo no campo `name`.
 */
export function providerCatalogUrl(p: Pick<AiHubProviderState, "id" | "baseUrl" | "accountId">): string {
  const base = resolveProviderBaseUrl(p);
  if (!base) return "";
  return p.id === "cloudflare" ? base.replace(/\/v1$/, "/models/search") : `${base}/models`;
}

export interface AiHubUsage {
  at: string;
  provider: string;
  model: string;
  ok: boolean;
  latencyMs: number;
  promptTokens: number | null;
  completionTokens: number | null;
  cost: number | null;
  error: string | null;
}

export interface AiHubConfig {
  providers: AiHubProviderState[];
  models: AiHubModel[];
  /** Ordem de fallback padrão: refs "agent:muse" ou "provedor:modelo". */
  defaultModels: string[];
  /** @deprecated mantido só para migrar config antiga. */
  defaultModel: string;
  /** Vários por finalidade, na ordem de tentativa. */
  purposeModels: Record<string, string[]>;
  maxAttempts: number;
  timeoutMs: number;
  usage: AiHubUsage[];
}

/**
 * Modelos utilizáveis na cota gratuita mesmo sem preço zero na API.
 * Lista fechada e revisada em 30/12/2026; modelo fora dela só entra se o
 * provedor informar preço zero. Nada pago ou sem preço comprovado aparece.
 */
export const AI_HUB_FREE_TIER_MODELS: Record<string, string[]> = {
  groq: ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"],
  gemini: [
    "gemini-4-hydrogen",
    "gemini-helium",
    "gemini-3.8-flash",
    "gemini-3.6-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemma-4-31b-it",
    "gemma-4-26b-a4b-it",
  ],
  cloudflare: [
    "@cf/openai/gpt-oss-120b",
    "@cf/openai/gpt-oss-20b",
    "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    "@cf/google/gemma-4-26b-a4b-it",
    "@cf/qwen/qwen3.8-27b",
    "@cf/qwen/qwen3-30b-a3b-fp8",
    "@cf/zai-org/glm-4.7-flash",
    "@cf/meta/llama-4-scout-17b-16e-instruct",
    "@cf/nvidia/nemotron-3-120b-a12b",
    "@cf/qwen/qwen2.5-coder-32b-instruct",
  ],
};

export function normalizeModelId(provider: string, id: string): string {
  const clean = String(id || "").trim();
  return provider === "gemini" ? clean.replace(/^models\//, "") : clean;
}

export function isFreeTierModel(provider: string, id: string): boolean {
  return (AI_HUB_FREE_TIER_MODELS[provider] || []).includes(normalizeModelId(provider, id));
}

/** Só entra modelo com preço zero comprovado ou da cota gratuita conhecida. */
export function isFreeHubModel(m: Partial<AiHubModel> | null | undefined): boolean {
  if (!m || !m.id || !m.provider) return false;
  if (m.free === true) return true;
  return isFreeTierModel(String(m.provider), String(m.id));
}

export function modelRef(m: Pick<AiHubModel, "provider" | "id">): string {
  return `${m.provider}:${m.id}`;
}

export function isAgentRef(ref: string): boolean {
  return AI_HUB_AGENTS.some((a) => a.id === ref);
}

export function agentLabel(ref: string): string {
  return AI_HUB_AGENTS.find((a) => a.id === ref)?.name || ref;
}

export function defaultAiHub(): AiHubConfig {
  return {
    providers: AI_HUB_PROVIDERS.map((p, i) => ({
      id: p.id,
      enabled: false,
      baseUrl: p.baseUrl,
      hasKey: false,
      status: "não conectado",
      lastTest: null,
      priority: i + 1,
    })),
    models: [],
    defaultModels: [],
    defaultModel: "",
    purposeModels: {},
    maxAttempts: 8,
    timeoutMs: 30000,
    usage: [],
  };
}

function asRefList(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String).filter(Boolean);
  if (typeof v === "string" && v) return [v];
  return [];
}

type RawRecord = Record<string, unknown>;
const asRecord = (v: unknown): RawRecord =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as RawRecord) : {};

export function parseAiHub(input: unknown): AiHubConfig {
  const d = defaultAiHub();
  if (!input || typeof input !== "object") return d;
  const v = asRecord(input) as Partial<AiHubConfig> & RawRecord;

  const providers = d.providers.map((p) => {
    const saved = (Array.isArray(v.providers) ? v.providers : []).find((x) => x.id === p.id);
    const merged = { ...p, ...saved, id: p.id, hasKey: !!saved?.hasKey };
    if (p.id === "cloudflare") {
      // Migra quem já tinha colado o Account ID na URL; modelo SEU_ACCOUNT_ID vira vazio.
      merged.accountId =
        String(saved?.accountId || "").trim() || cloudflareAccountIdFromBaseUrl(merged.baseUrl);
      merged.baseUrl = merged.accountId ? cloudflareBaseUrl(merged.accountId) : p.baseUrl;
    }
    return merged;
  });

  // Só modelos grátis sobrevivem: pagos e sem preço comprovado somem da
  // tela, do catálogo guardado e de qualquer seleção antiga.
  const seen = new Set<string>();
  const models: AiHubModel[] = (Array.isArray(v.models) ? v.models : [])
    .map((m) => ({
      ...m,
      id: normalizeModelId(String(m?.provider || ""), String(m?.id || "")),
      freeTier: !!m?.freeTier || isFreeTierModel(String(m?.provider || ""), String(m?.id || "")),
    }))
    .filter((m: AiHubModel) => {
      if (!isFreeHubModel(m)) return false;
      const ref = modelRef(m);
      if (seen.has(ref)) return false;
      seen.add(ref);
      return true;
    });

  const validRefs = new Set([...AI_HUB_AGENTS.map((a) => a.id), ...models.map(modelRef)]);
  const cleanRefs = (refs: string[]) => [...new Set(refs.filter((r) => validRefs.has(r)))];

  const purposeModels: Record<string, string[]> = {};
  for (const [purpose, refs] of Object.entries(v.purposeModels || {})) {
    const clean = cleanRefs(asRefList(refs));
    if (clean.length) purposeModels[purpose] = clean;
  }

  const defaultModels = cleanRefs([
    ...asRefList(v.defaultModels),
    ...asRefList(v.defaultModel),
  ]);

  return {
    ...d,
    providers,
    models,
    defaultModels,
    defaultModel: defaultModels.find((r) => !isAgentRef(r)) || "",
    purposeModels,
    // Fallback com vários modelos precisa de tentativas suficientes.
    maxAttempts: Math.min(12, Math.max(5, Number(v.maxAttempts) || d.maxAttempts)),
    timeoutMs: Math.min(120000, Math.max(3000, Number(v.timeoutMs) || d.timeoutMs)),
    usage: Array.isArray(v.usage) ? v.usage.slice(0, 200) : [],
  };
}

/**
 * Nota simples e transparente para ordenar os grátis por finalidade.
 * Não é benchmark inventado: usa família/tamanho/contexto do próprio
 * catálogo importado e a velocidade conhecida do provedor.
 */
export function scoreFreeModel(m: AiHubModel, purpose: string): number {
  const text = `${m.provider} ${m.id} ${m.name}`.toLowerCase();
  let score = 0;
  const add = (points: number, ...terms: string[]) => {
    if (terms.some((t) => text.includes(t))) score += points;
  };

  // Capacidade geral dos modelos grátis atuais.
  add(50, "nemotron-3-ultra", "glm-5.3", "gpt-oss-120b", "gemini-3.8-flash", "gemini-4-hydrogen");
  add(42, "gemini-3.6-flash", "gemini-helium", "nemotron-3-120b", "llama-3.3-70b", "intellect-4");
  add(36, "gemma-4-31b", "qwen3.8-27b", "qwen3-30b", "flint", "beam");
  add(30, "gemma-4-26b", "glm-4.7-flash", "nemotron-3.5-lightning", "gpt-oss-20b", "llama-4-scout");
  add(24, "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemma-4");
  add(10, "openrouter/free", "free models router");
  add(-25, "1.7b", "toolcall", "content-safety", "safeguard", "prompt-guard");
  if (m.contextLength) score += Math.min(12, Math.log10(Math.max(1000, m.contextLength)) * 2);
  if (m.free === true) score += 4;

  if (purpose === "whatsapp" || purpose === "atendimento") {
    // Resposta rápida e instrução simples valem mais que raciocínio pesado.
    if (m.provider === "groq") score += 22;
    add(16, "flash-lite", "gpt-oss-20b", "glm-4.7-flash", "nemotron-3.5-lightning");
    add(10, "gemini-3.8-flash", "gemini-3.6-flash", "gemma-4-26b");
    add(-10, "ultra-550b", "intellect-4");
  }
  if (purpose === "conteudo") {
    add(14, "gemini-3.8-flash", "gemini-4-hydrogen", "glm-5.3", "nemotron-3-ultra", "gemma-4-31b");
  }
  if (purpose === "codigo") {
    add(32, "qwen2.5-coder");
    add(20, "glm-5.3", "nemotron-3-ultra", "gpt-oss-120b");
    add(10, "qwen3.8-27b", "flint", "beam", "intellect-4");
    add(-14, "flash-lite", "1.7b", "gpt-oss-20b");
  }
  return score;
}

export function bestFreeModels(models: AiHubModel[], purpose: string, limit = 4): string[] {
  return models
    .filter((m) => m.enabled && isFreeHubModel(m))
    .sort((a, b) => scoreFreeModel(b, purpose) - scoreFreeModel(a, purpose))
    .slice(0, limit)
    .map(modelRef);
}

/**
 * Seleção recomendada: agentes onde Pabllo pediu (conteúdo/código com
 * Claude) e os melhores grátis como fallback automático de cada finalidade.
 * WhatsApp fica só nos grátis rápidos, sem Codex.
 */
export function recommendedPurposeModels(models: AiHubModel[]): Record<string, string[]> {
  return {
    padrao: ["agent:muse", ...bestFreeModels(models, "padrao", 3)],
    whatsapp: bestFreeModels(models, "whatsapp", 4),
    conteudo: ["agent:claude_code", "agent:muse", ...bestFreeModels(models, "conteudo", 3)],
    codigo: ["agent:claude_code", "agent:codex", "agent:muse", ...bestFreeModels(models, "codigo", 3)],
    atendimento: [...bestFreeModels(models, "atendimento", 4), "agent:muse"],
  };
}

/** Preenche só finalidades vazias; seleção manual existente é preservada. */
export function applyRecommendations(cfg: AiHubConfig): AiHubConfig {
  const recommended = recommendedPurposeModels(cfg.models);
  const purposeModels = { ...cfg.purposeModels };
  for (const [purpose, refs] of Object.entries(recommended)) {
    if (!purposeModels[purpose]?.length && refs.length) purposeModels[purpose] = refs;
  }
  return {
    ...cfg,
    purposeModels,
    defaultModels: cfg.defaultModels.length ? cfg.defaultModels : recommended.padrao,
  };
}

/**
 * Falha que vale para todos os modelos do provedor (chave recusada ou
 * sem crédito): a reserva pula para o próximo provedor.
 */
export const skipsWholeProvider = (status: number) =>
  [401, 402, 403].includes(status);
