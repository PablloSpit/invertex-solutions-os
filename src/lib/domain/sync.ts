import { err, ok, type Result } from "./types.ts";

/**
 * Sincronização imediata por evento com as planilhas (fila idempotente).
 * Sem credencial Google aqui: o worker do servidor consome a fila; repetir
 * o mesmo evento nunca duplica linha (idempotencyKey) e nenhuma linha da
 * planilha é apagada pela sincronização — somente edição.
 */
export type SyncEventType =
  | "lead.approved" | "lead.message_sent" | "lead.response" | "lead.status_changed"
  | "contract.closed" | "project.updated" | "payment.recorded" | "sheet.manual_edit";

export interface SyncJob {
  id: string;
  eventType: SyncEventType;
  entityId: string;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  status: "pending" | "syncing" | "synced" | "error" | "conflict";
  attempts: number;
  lastError?: string;
  createdAt: string;
  nextAttemptAt?: string;
}

export function syncIdempotencyKey(eventType: SyncEventType, entityId: string, version: number): string {
  return `${eventType}:${entityId}:v${version}`;
}

export function enqueueSyncJob(
  queue: SyncJob[],
  input: { eventType: SyncEventType; entityId: string; version: number; payload: Record<string, unknown> },
  nowIso: string,
): { queue: SyncJob[]; job: SyncJob; deduplicated: boolean } {
  const key = syncIdempotencyKey(input.eventType, input.entityId, input.version);
  const existing = queue.find((j) => j.idempotencyKey === key && j.status !== "error");
  if (existing) return { queue, job: existing, deduplicated: true };
  const job: SyncJob = {
    id: key,
    eventType: input.eventType,
    entityId: input.entityId,
    idempotencyKey: key,
    payload: input.payload,
    status: "pending",
    attempts: 0,
    createdAt: nowIso,
  };
  return { queue: [...queue, job], job, deduplicated: false };
}

/** Backoff exponencial com teto; conferência de 2h é só rede de segurança. */
export function retryDelaySeconds(attempt: number): number {
  return Math.min(3600, 5 * 2 ** Math.max(0, attempt - 1));
}

export function markSyncFailed(job: SyncJob, errorMessage: string, nowIso: string): SyncJob {
  const attempts = job.attempts + 1;
  return {
    ...job,
    status: "error",
    attempts,
    lastError: errorMessage,
    nextAttemptAt: new Date(new Date(nowIso).getTime() + retryDelaySeconds(attempts) * 1000).toISOString(),
  };
}

export function markSyncDone(job: SyncJob): Result<SyncJob> {
  if (job.status === "conflict") return err("Job em conflito exige resolução manual; não sobrescrever silenciosamente.");
  return ok({ ...job, status: "synced", lastError: undefined, nextAttemptAt: undefined });
}

/** Conflito app x planilha: registra e mantém as duas versões para decisão humana. */
export function detectConflict(
  appVersion: number,
  sheetVersion: number,
  appUpdatedAt: string,
  sheetUpdatedAt: string,
): boolean {
  return appVersion !== sheetVersion && appUpdatedAt !== sheetUpdatedAt;
}

export interface AuditEntry {
  id: string;
  actor: string; // nome/papel ou "sistema" / "Muse" / "planilha"
  action: string;
  entity: string;
  entityId: string;
  createdAt: string;
}

export function auditEntry(input: Omit<AuditEntry, "id">): AuditEntry {
  return { ...input, id: `${input.entity}:${input.entityId}:${input.action}:${input.createdAt}` };
}
