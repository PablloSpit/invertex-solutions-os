import { filterNewLeads, socialContactUrl, type LeadIdentity } from "./leads.ts";

/**
 * Ponte das Muses — regras puras da chave de agente por pessoa.
 * A chave da Muse de Pabllo só pega tarefas dele; a do Matheus, só as
 * dele. Nada aqui guarda segredo: o texto puro existe uma única vez na
 * tela de Usuários; no banco fica só o hash SHA-256.
 */

export const AGENT_KEY_PREFIX = "invx_";
/** invx_ + 43 chars base64url (32 bytes aleatórios). */
const AGENT_KEY_RE = /^invx_[A-Za-z0-9_-]{43}$/;

export function isAgentKeyFormat(value: string | null | undefined): boolean {
  return typeof value === "string" && AGENT_KEY_RE.test(value.trim());
}

/** Prefixo curto exibido na tela para identificar a chave (não é segredo). */
export function agentKeyPrefix(key: string): string {
  return key.slice(0, 12);
}

/** Extrai a chave do header Authorization: Bearer <chave>. */
export function parseBearerKey(authorization: string | null | undefined): string | null {
  if (!authorization) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authorization.trim());
  if (!match || !isAgentKeyFormat(match[1])) return null;
  return match[1];
}

/** Provedores de IA que podem receber uma chave (preparado p/ Codex/Claude). */
export const AGENT_PROVIDERS = [
  { id: "muse", label: "Muse" },
  { id: "codex", label: "Codex (ChatGPT)" },
  { id: "claude_code", label: "Claude Code" },
  { id: "outra", label: "Outra IA" },
] as const;
export type AgentProvider = (typeof AGENT_PROVIDERS)[number]["id"];

export function normalizeAgentProvider(value: unknown): AgentProvider {
  return AGENT_PROVIDERS.some((p) => p.id === value)
    ? (value as AgentProvider) : "muse";
}
export function agentProviderLabel(value: unknown): string {
  return AGENT_PROVIDERS.find((p) => p.id === value)?.label ?? "Muse";
}

/**
 * Registro das Conexões IA (26/12/2026): Pabllo pagou o Claude Code e
 * vai conectar depois, definindo as funções Muse x Claude Code. A tela
 * fica pronta para registrar função/status de cada IA em
 * settings.ai_connections — registrar não conecta nada: conexão de
 * verdade continua sendo chave do dono + comando MCP abaixo.
 */
export const AI_CONNECTION_STATUSES = [
  { id: "preparado", label: "Preparado — não conectado" },
  { id: "assinatura_paga", label: "Assinatura paga — aguardando conectar" },
  { id: "conectado", label: "Conectado" },
  { id: "pausado", label: "Pausado" },
] as const;
export type AiConnectionStatus =
  (typeof AI_CONNECTION_STATUSES)[number]["id"];

export interface AiConnectionRecord {
  role: string;
  status: AiConnectionStatus;
  note: string;
}

/** Mapa de funções aprovado como base em 25/12/2026 (editável na tela). */
export const DEFAULT_AI_CONNECTIONS: Record<string, AiConnectionRecord> = {
  muse: { role: "Orquestra e confere", status: "conectado", note: "" },
  claude_code: {
    role: "Implementa (código)", status: "assinatura_paga",
    note: "Assinatura paga em 26/12/2026; conectar depois.",
  },
  codex: { role: "Revisa", status: "preparado", note: "" },
};

export function parseAiConnections(
  value: unknown,
): Record<string, AiConnectionRecord> {
  const raw = (value && typeof value === "object"
    ? value : {}) as Record<string, unknown>;
  const result: Record<string, AiConnectionRecord> = {};
  for (const provider of AGENT_PROVIDERS) {
    if (provider.id === "outra") continue;
    const fallback = DEFAULT_AI_CONNECTIONS[provider.id]
      ?? { role: "", status: "preparado" as const, note: "" };
    const entry = (raw[provider.id] && typeof raw[provider.id] === "object"
      ? raw[provider.id] : {}) as Record<string, unknown>;
    result[provider.id] = {
      role: typeof entry.role === "string" && entry.role.trim()
        ? entry.role.trim().slice(0, 120) : fallback.role,
      status: AI_CONNECTION_STATUSES.some((s) => s.id === entry.status)
        ? entry.status as AiConnectionStatus : fallback.status,
      note: typeof entry.note === "string"
        ? entry.note.trim().slice(0, 240) : fallback.note,
    };
  }
  return result;
}

/** Escopos mínimos da chave. Padrão seguro: ler + trabalhar na própria fila. */
export const AGENT_SCOPES = [
  { id: "tasks:read", label: "Ler tarefas da fila" },
  { id: "tasks:work", label: "Assumir e devolver resultados" },
] as const;
export type AgentScope = (typeof AGENT_SCOPES)[number]["id"];
export const DEFAULT_AGENT_SCOPES: AgentScope[] = ["tasks:read", "tasks:work"];

export function normalizeAgentScopes(value: unknown): AgentScope[] {
  if (!Array.isArray(value)) return [...DEFAULT_AGENT_SCOPES];
  const scopes = AGENT_SCOPES.map((s) => s.id)
    .filter((id) => value.includes(id));
  // Trabalhar sem ler não faz sentido; ler é o mínimo.
  if (scopes.includes("tasks:work") && !scopes.includes("tasks:read")) {
    scopes.unshift("tasks:read");
  }
  return scopes.length > 0 ? scopes : ["tasks:read"];
}
export function hasAgentScope(
  scopes: readonly string[] | null | undefined, scope: AgentScope,
): boolean {
  // Chave antiga (sem escopos gravados) mantém o comportamento atual.
  if (!scopes || scopes.length === 0) return true;
  return scopes.includes(scope);
}
export function agentKeyExpired(
  expiresAt: string | null | undefined, nowIso: string,
): boolean {
  if (!expiresAt) return false;
  const expiry = Date.parse(expiresAt);
  return !Number.isNaN(expiry) && expiry <= Date.parse(nowIso);
}

export interface AgentTaskScope {
  requestedBy: string | null;
  status: string;
  claimedBy: string | null;
}

/** Escopo: a chave só acessa tarefa pedida pelo dono dela. */
export function taskBelongsToOwner(ownerProfileId: string, task: AgentTaskScope): boolean {
  return task.requestedBy === ownerProfileId;
}

/** Quem assumiu a tarefa é esta chave (claimed_by = agent:<keyId>). */
export function taskClaimedByKey(keyId: string, task: AgentTaskScope): boolean {
  return task.claimedBy === `agent:${keyId}`;
}

export function canClaimTask(ownerProfileId: string, task: AgentTaskScope): boolean {
  return taskBelongsToOwner(ownerProfileId, task) && task.status === "queued";
}

/** Devolver leads/concluir/falhar exige tarefa do dono assumida por esta chave. */
export function canWorkTask(
  ownerProfileId: string, keyId: string, task: AgentTaskScope,
): boolean {
  return taskBelongsToOwner(ownerProfileId, task)
    && taskClaimedByKey(keyId, task)
    && (task.status === "claimed" || task.status === "running");
}

/** Lead devolvido pela Muse (campos aceitos; o resto é ignorado). */
export interface AgentLeadInput extends LeadIdentity {
  niche?: string | null;
  country?: string | null;
  state?: string | null;
  address?: string | null;
  otherLinks?: Record<string, unknown> | null;
  lastActivityAt?: string | null;
  score?: number | null;
  pain?: string | null;
  notes?: string | null;
}

export interface AgentLeadValidation {
  lead: AgentLeadInput;
  errors: string[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Valida um lead devolvido: empresa e contato obrigatórios, atividade
 * recente (≤7 dias; Facebook ≤48h). Exceção de Pabllo (19/12/2026):
 * Google Maps aceita sem data de atividade confirmável — perfil do Maps
 * raramente expõe data, e a regra zerava a fonte.
 */
export function validateAgentLead(
  lead: AgentLeadInput, source: string | null, nowIso: string,
): AgentLeadValidation {
  const errors: string[] = [];
  if (!lead.companyName?.trim()) errors.push("empresa obrigatória");
  const hasContact = Boolean(
    lead.phone?.trim() || lead.email?.trim() || lead.instagramUrl?.trim() ||
    // Fontes sociais: direct/perfil da rede é contato válido
    // (otherLinks.perfil_url/direct_url), sem exigir telefone/e-mail.
    (source !== "google_maps" && socialContactUrl(lead.otherLinks)) ||
    // Maps/presencial (Próximo Lead): endereço também é caminho de contato.
    (source === "google_maps" && lead.address?.trim()),
  );
  if (!hasContact) {
    errors.push("contato obrigatório (telefone, e-mail, Instagram ou direct/perfil da rede)");
  }
  const maxAgeDays = source === "facebook" ? 2 : 7;
  const activity = lead.lastActivityAt ? Date.parse(lead.lastActivityAt) : NaN;
  if (source === "google_maps") {
    // Maps: sem exigência de data de atividade (decisão de Pabllo).
  } else if (Number.isNaN(activity)) {
    errors.push("última atividade obrigatória");
  } else if (Date.parse(nowIso) - activity > maxAgeDays * DAY_MS) {
    errors.push(source === "facebook"
      ? "postagem do Facebook precisa ter no máximo 48h"
      : "perfil precisa estar ativo há no máximo 7 dias");
  }
  if (lead.score != null && (lead.score < 0 || lead.score > 100)) {
    errors.push("score entre 0 e 100");
  }
  return { lead, errors };
}

/**
 * Separa devolução em aceitos × recusados: inválido sai com motivo;
 * repetido (já existe no sistema, qualquer status, ou repete outro da
 * mesma devolução) sai como duplicado — anti-repetição obrigatória.
 */
export function partitionAgentLeads(
  candidates: AgentLeadInput[],
  existing: LeadIdentity[],
  source: string | null,
  nowIso: string,
): {
  accepted: AgentLeadInput[];
  duplicates: { index: number; matchedKeyTypes: string[] }[];
  invalid: { index: number; errors: string[] }[];
} {
  const invalid: { index: number; errors: string[] }[] = [];
  const valid: { index: number; lead: AgentLeadInput }[] = [];
  candidates.forEach((lead, index) => {
    const { errors } = validateAgentLead(lead, source, nowIso);
    if (errors.length > 0) invalid.push({ index, errors });
    else valid.push({ index, lead });
  });
  const { fresh, duplicates } = filterNewLeads(valid.map((v) => v.lead), existing);
  return {
    accepted: fresh,
    duplicates: duplicates.map((d) => ({
      index: valid.find((v) => v.lead === d.lead)?.index ?? -1,
      matchedKeyTypes: d.matchedKeyTypes,
    })),
    invalid,
  };
}
