export type SearchSource = "google_maps" | "instagram" | "threads" | "facebook" | "google";
export type LeadStatus =
  | "aguardando_aprovacao" | "frio" | "morno" | "quente" | "enviado" | "respondeu"
  | "interessado" | "em_negociacao" | "fechado" | "sem_interesse" | "bloqueado"
  | "nunca_abordar" | "arquivado";
export type BatchStatus = "em_execucao" | "aguardando_aprovacao" | "aprovado" | "descartado" | "erro";
export type TaskStatus = "queued" | "claimed" | "running" | "done" | "partial" | "error" | "cancelled";
export type AppRole =
  | "admin_master" | "admin" | "comercial" | "criador_sites" | "financeiro"
  | "estoque" | "atendimento" | "somente_leitura";

export interface Lead {
  id: string;
  companyName: string;
  niche?: string;
  source: SearchSource | "manual" | "planilha";
  city?: string;
  state?: string;
  /** País do lead (nome pt); ausente = Brasil (padrão histórico). */
  country?: string;
  countryCode?: string;
  address?: string;
  phone?: string;
  email?: string;
  instagramUrl?: string;
  website?: string;
  lastActivityAt?: string | null;
  score?: number;
  status: LeadStatus;
  batchId?: string;
  assignedTo?: string | null;
  prospectedBy?: string | null;
  contactedBy?: string | null;
  soldBy?: string | null;
  claimedAt?: string | null;
  externalLeadId?: string | null;
  version?: number;
  attempts: number;
  lastContactAt?: string | null;
  nextContactAt?: string | null;
  /** Quantas vezes o cliente disse que não quer (3ª = bloqueado permanente). */
  refusalCount?: number;
  lastRefusalAt?: string | null;
  /** Quando o lead entrou no sistema (created_at); ausente = sem data conhecida. */
  createdAt?: string | null;
  notes?: string | null;
  /** Marcadores extras (ex.: origem_nfc, avaliacoes, nota do Google Maps). */
  otherLinks?: Record<string, unknown> | null;
}

export interface SearchBatch {
  id: string;
  status: BatchStatus;
  sourcesRunning: SearchSource[];
  createdAt: string;
  approvedBy?: string;
  approvedAt?: string;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const err = <T>(error: string): Result<T> => ({ ok: false, error });

export const DAY_MS = 86_400_000;
export function addDays(iso: string, days: number): string {
  return new Date(new Date(iso).getTime() + days * DAY_MS).toISOString();
}
export function daysBetween(fromIso: string, toIso: string): number {
  return (new Date(toIso).getTime() - new Date(fromIso).getTime()) / DAY_MS;
}
export const roundMoney = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;
