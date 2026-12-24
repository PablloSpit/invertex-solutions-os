/**
 * Radar (Fase 3) — classificação explicável de leads já coletados.
 *
 * Só usa dados observáveis registrados nas fontes; nenhuma coleta nova e
 * nenhuma afirmação de ausência: "sem site registrado nas fontes
 * verificadas" não prova que a empresa não tem site/perfil. Cada ponto
 * vem com motivo e evidência para revisão humana antes de qualquer ação.
 */

export interface RadarRule {
  key: string;
  label: string;
  description: string;
  points: number;
  enabled: boolean;
  sort_order: number;
}

/** Espelho do seed da migration 035 (fallback se a tabela não responder). */
export const DEFAULT_RADAR_RULES: RadarRule[] = [
  { key: "contato_confirmado", label: "Contato confirmado", description: "Telefone ou e-mail registrado na fonte da coleta.", points: 20, enabled: true, sort_order: 1 },
  { key: "atividade_recente", label: "Atividade recente", description: "Atividade observada há no máximo 7 dias na fonte.", points: 20, enabled: true, sort_order: 2 },
  { key: "sem_site_registrado", label: "Sem site registrado", description: "Nenhum site registrado nas fontes verificadas (não prova ausência).", points: 15, enabled: true, sort_order: 3 },
  { key: "perfil_google_registrado", label: "Perfil no Google registrado", description: "Origem Google Maps ou perfil registrado na coleta.", points: 10, enabled: true, sort_order: 4 },
  { key: "cidade_prioritaria", label: "Cidade prioritária", description: "São José dos Campos ou Jacareí (oferta completa).", points: 10, enabled: true, sort_order: 5 },
  { key: "nicho_registrado", label: "Nicho registrado", description: "Segmento identificado na coleta.", points: 10, enabled: true, sort_order: 6 },
  { key: "instagram_registrado", label: "Instagram registrado", description: "Perfil social registrado na fonte.", points: 5, enabled: true, sort_order: 7 },
  { key: "ja_contatado", label: "Já contatado", description: "Contato anterior registrado reduz prioridade de nova abordagem.", points: -15, enabled: true, sort_order: 8 },
];

export const RADAR_RULE_KEYS = DEFAULT_RADAR_RULES.map((rule) => rule.key);

/** Campos observáveis do lead (colunas reais de public.leads). */
export interface RadarLeadInput {
  id: string;
  company_name: string;
  niche: string | null;
  source: string | null;
  city: string | null;
  state: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  instagram_url: string | null;
  status: string;
  last_activity_at: string | null;
  last_contact_at: string | null;
  created_at: string;
}

export type RadarBand = "alta" | "media" | "baixa";
export type RadarConfidence = "alta" | "media" | "baixa";

export interface RadarReason {
  key: string;
  label: string;
  points: number;
  evidence: string;
}

export interface RadarClassification {
  score: number;
  rawScore: number;
  band: RadarBand;
  bandLabel: string;
  reasons: RadarReason[];
  confidence: RadarConfidence;
  confidenceLabel: string;
  source: string | null;
  collectedAt: string | null;
  criterion: string;
}

export const RADAR_CRITERION =
  "Soma dos pontos das regras habilitadas sobre dados observáveis do lead, limitada a 0–100. Faixa alta a partir de 60, média a partir de 35. Confiança pela completude: contato + atividade + fonte registrados.";

/** Rótulo da faixa de prioridade (score), distinto da confiança. */
export function radarBandLabel(band: RadarBand): string {
  return band === "alta" ? "Prioridade alta"
    : band === "media" ? "Prioridade média" : "Prioridade baixa";
}

/** Fonte única do rótulo de confiança (lista e detalhe iguais). */
export function radarConfidenceLabel(
  confidence: RadarConfidence | RadarBand,
): string {
  return confidence === "alta" ? "Alta"
    : confidence === "media" ? "Média" : "Baixa";
}

/**
 * Confiança de uma oferta do Espião Ticket exibida no Radar: mesma
 * escala e mesmo rótulo da confiança dos leads. Validada = anúncio
 * ativo há 15+ dias com preço conferido.
 */
export function radarOfferConfidence(offer: {
  days_active?: number | null; price?: number | string | null;
}): { confidence: RadarConfidence; confidenceLabel: string } {
  const days = offer.days_active ?? 0;
  const confidence: RadarConfidence = days >= 15 && offer.price !== null
    && offer.price !== undefined
    ? "alta" : days >= 15 ? "media" : "baixa";
  return { confidence, confidenceLabel: radarConfidenceLabel(confidence) };
}

const PRIORITY_CITIES = ["sao jose dos campos", "jacarei"];

function normalizeText(value: string | null | undefined): string {
  return (value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().trim();
}

function hasText(value: string | null | undefined): boolean {
  return Boolean(value && value.trim());
}

function daysBetween(from: Date, to: Date): number {
  return Math.floor((to.getTime() - from.getTime()) / 86_400_000);
}

export function classifyLead(
  lead: RadarLeadInput,
  rules: RadarRule[],
  now: Date = new Date(),
): RadarClassification {
  const byKey = new Map(rules.map((rule) => [rule.key, rule]));
  const reasons: RadarReason[] = [];
  const apply = (key: string, evidence: string) => {
    const rule = byKey.get(key);
    if (!rule || !rule.enabled) return;
    reasons.push({ key, label: rule.label, points: rule.points, evidence });
  };

  const hasContact = hasText(lead.phone) || hasText(lead.email);
  if (hasContact) {
    apply("contato_confirmado",
      hasText(lead.phone) ? "Telefone registrado na coleta." : "E-mail registrado na coleta.");
  }

  const activity = lead.last_activity_at ? new Date(lead.last_activity_at) : null;
  const activityValid = activity && !Number.isNaN(activity.getTime());
  const activityDays = activityValid ? daysBetween(activity, now) : null;
  if (activityDays !== null && activityDays >= 0 && activityDays <= 7) {
    apply("atividade_recente",
      `Última atividade registrada há ${activityDays} dia(s) na fonte.`);
  }

  if (!hasText(lead.website)) {
    apply("sem_site_registrado",
      "Sem site registrado nas fontes verificadas (não prova ausência de site).");
  }

  if (lead.source === "google_maps") {
    apply("perfil_google_registrado", "Lead coletado do Google Maps (perfil registrado na fonte).");
  }

  if (PRIORITY_CITIES.includes(normalizeText(lead.city))) {
    apply("cidade_prioritaria", `Cidade registrada: ${lead.city} (oferta completa).`);
  }

  if (hasText(lead.niche)) {
    apply("nicho_registrado", `Nicho registrado: ${lead.niche}.`);
  }

  if (hasText(lead.instagram_url)) {
    apply("instagram_registrado", "Instagram registrado na fonte da coleta.");
  }

  if (lead.last_contact_at) {
    apply("ja_contatado", "Contato anterior registrado no sistema.");
  }

  const rawScore = reasons.reduce((sum, reason) => sum + reason.points, 0);
  const score = Math.max(0, Math.min(100, rawScore));
  const band: RadarBand = score >= 60 ? "alta" : score >= 35 ? "media" : "baixa";

  const completeness = [hasContact, Boolean(activityValid), hasText(lead.source)]
    .filter(Boolean).length;
  const confidence: RadarConfidence =
    completeness === 3 ? "alta" : completeness === 2 ? "media" : "baixa";

  return {
    score,
    rawScore,
    band,
    bandLabel: radarBandLabel(band),
    reasons,
    confidence,
    confidenceLabel: radarConfidenceLabel(confidence),
    source: lead.source,
    collectedAt: lead.last_activity_at ?? lead.created_at ?? null,
    criterion: RADAR_CRITERION,
  };
}

/** Valida atualização de regras vinda da tela/API. */
export function validateRadarRuleUpdates(
  input: unknown,
): { ok: true; updates: { key: string; points: number; enabled: boolean }[] }
  | { ok: false; error: string } {
  const list = (input as { rules?: unknown })?.rules;
  if (!Array.isArray(list) || list.length === 0) {
    return { ok: false, error: "Envie a lista de regras para salvar." };
  }
  const updates: { key: string; points: number; enabled: boolean }[] = [];
  for (const item of list) {
    const row = item as { key?: unknown; points?: unknown; enabled?: unknown };
    if (typeof row.key !== "string" || !RADAR_RULE_KEYS.includes(row.key)) {
      return { ok: false, error: `Regra desconhecida: ${String(row.key)}` };
    }
    if (typeof row.points !== "number" || !Number.isInteger(row.points)
      || row.points < -100 || row.points > 100) {
      return { ok: false, error: `Pontos inválidos em ${row.key}: use inteiro de -100 a 100.` };
    }
    if (typeof row.enabled !== "boolean") {
      return { ok: false, error: `Estado inválido em ${row.key}.` };
    }
    updates.push({ key: row.key, points: row.points, enabled: row.enabled });
  }
  return { ok: true, updates };
}

export interface RadarSourceSummary {
  source: string;
  count: number;
  latestCollectedAt: string | null;
}

export function summarizeRadarSources(
  leads: Pick<RadarLeadInput, "source" | "created_at" | "last_activity_at">[],
): RadarSourceSummary[] {
  const map = new Map<string, RadarSourceSummary>();
  for (const lead of leads) {
    const source = lead.source ?? "sem_fonte_registrada";
    const collected = lead.last_activity_at ?? lead.created_at;
    const current = map.get(source) ?? { source, count: 0, latestCollectedAt: null };
    current.count += 1;
    if (collected && (!current.latestCollectedAt || collected > current.latestCollectedAt)) {
      current.latestCollectedAt = collected;
    }
    map.set(source, current);
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}
