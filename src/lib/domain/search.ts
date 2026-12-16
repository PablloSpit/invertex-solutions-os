import { daysBetween, err, ok, type Result, type SearchSource, type TaskStatus } from "./types.ts";

export const SEARCH_SOURCES: { id: SearchSource; label: string; rule: string }[] = [
  { id: "google_maps", label: "Google Maps", rule: "Comércios locais com contato confirmado; atividade ≤7 dias." },
  { id: "instagram", label: "Instagram", rule: "Perfil ativo ≤7 dias, prioridade sem link na bio e com contato." },
  { id: "threads", label: "Threads", rule: "Posts por nicho/cidade; contato pelo Instagram do mesmo usuário." },
  { id: "facebook", label: "Facebook", rule: "Páginas/grupos públicos; post do dono nas últimas 48h; nunca entrar no grupo nem postar oferta." },
  { id: "google", label: "Google", rule: "Busca web por nicho/região com filtros de atividade, contato e duplicidade." },
];

export interface SearchRequest {
  sources: SearchSource[];
  niche: string;
  country: string;
  state?: string;
  city: string;
  quantityPerSource: number;
  scheduledFor?: string;
}

export function validateSearchRequest(req: SearchRequest): Result<SearchRequest> {
  if (req.sources.length === 0) return err("Escolha pelo menos uma fonte.");
  if (!req.niche.trim()) return err("Informe o nicho da busca.");
  if (!req.city.trim()) return err("Informe a cidade/região da busca.");
  if (!Number.isInteger(req.quantityPerSource) || req.quantityPerSource < 1 || req.quantityPerSource > 30) {
    return err("Quantidade por fonte deve ser de 1 a 30, sem somar entre fontes.");
  }
  return ok({ ...req, sources: [...new Set(req.sources)] });
}

/** Facebook: somente postagem do próprio dono nas últimas 48 horas. */
export function facebookPostEligible(postedAtIso: string, nowIso: string, isOwnerPost: boolean): boolean {
  return isOwnerPost && daysBetween(postedAtIso, nowIso) <= 2 && daysBetween(postedAtIso, nowIso) >= 0;
}

export interface MuseTask {
  id: string;
  type: "search" | "sheet_check" | "sheet_sync";
  source?: SearchSource;
  status: TaskStatus;
  idempotencyKey: string;
  claimedBy?: string;
  claimedAt?: string;
  resultCount?: number;
  errorMessage?: string;
  createdAt: string;
}

export function createSearchTasks(req: SearchRequest, batchId: string, nowIso: string): Result<MuseTask[]> {
  const valid = validateSearchRequest(req);
  if (!valid.ok) return valid;
  return ok(
    valid.value.sources.map((source) => ({
      id: `${batchId}-${source}`,
      type: "search" as const,
      source,
      status: "queued" as const,
      idempotencyKey: `search:${batchId}:${source}`,
      createdAt: nowIso,
    })),
  );
}

/** Trava da ponte Muse: tarefa é assumida uma única vez. */
export function claimTask(task: MuseTask, worker: string, nowIso: string): Result<MuseTask> {
  if (task.status !== "queued") return err(`Tarefa em estado "${task.status}" não pode ser assumida de novo.`);
  return ok({ ...task, status: "claimed", claimedBy: worker, claimedAt: nowIso });
}

export function finishTask(task: MuseTask, resultCount: number): Result<MuseTask> {
  if (task.status !== "claimed" && task.status !== "running") {
    return err("Somente tarefa assumida/em execução pode ser concluída.");
  }
  return ok({ ...task, status: resultCount > 0 ? "done" : "partial", resultCount });
}

export function cancelTask(task: MuseTask): Result<MuseTask> {
  if (task.status !== "queued") return err("Somente tarefa ainda na fila pode ser cancelada.");
  return ok({ ...task, status: "cancelled" });
}
