import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  CRM_TABS,
  buildCellUpdates,
  buildNewRow,
  columnLetter,
  findLeadRow,
  tabForStatus,
  type CrmTab,
  type SheetLeadState,
} from "@/lib/domain/sheetSync";
import { retryDelaySeconds } from "@/lib/domain/sync";
import { resolveSheetsTransport, type SheetsTransport } from "./googleSheets";

/**
 * Worker sistema → planilha CRM. Consome public.sheet_sync_queue com
 * service_role (somente servidor) e escreve na planilha pelo transporte
 * configurado: Apps Script do dono da planilha (preferencial) ou Sheets
 * API com service account. Sem env completa, devolve "não configurado" —
 * nunca finge sincronização.
 */

export interface SyncWorkerConfig {
  supabaseUrl: string;
  serviceRoleKey: string;
  transport: SheetsTransport;
  transportKind: "apps-script" | "service-account";
}

export function readSyncWorkerConfig(): { config?: SyncWorkerConfig; missing: string[] } {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const missing: string[] = [];
  if (!supabaseUrl?.trim() || supabaseUrl.includes("exemplo.supabase.co")) {
    missing.push("NEXT_PUBLIC_SUPABASE_URL");
  }
  if (!serviceRoleKey?.trim()) missing.push("SUPABASE_SERVICE_ROLE_KEY");

  const resolved = resolveSheetsTransport(process.env);
  missing.push(...resolved.missing);

  if (missing.length > 0 || !resolved.transport || !resolved.kind) return { missing };
  return {
    missing,
    config: {
      supabaseUrl: supabaseUrl!.trim(),
      serviceRoleKey: serviceRoleKey!.trim(),
      transport: resolved.transport,
      transportKind: resolved.kind,
    },
  };
}

interface SyncJobRow {
  id: string;
  entity: string;
  entity_id: string;
  operation: string;
  destination: string;
  payload: Record<string, unknown>;
  status: string;
  attempts: number;
  next_retry_at: string | null;
  created_at: string;
}

export interface SyncProcessResult {
  configured: boolean;
  missing?: string[];
  claimed: number;
  done: number;
  failed: number;
  skipped: number;
  errors: string[];
}

const MAX_JOBS_PER_RUN = 20;

function adminClient(config: SyncWorkerConfig): SupabaseClient {
  return createClient(config.supabaseUrl, config.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Claim atômico: só um worker pega cada job. Job preso em "processing"
 * há mais de 10 minutos (worker morreu no meio) volta a ser elegível.
 */
async function claimJobs(db: SupabaseClient, limit: number): Promise<SyncJobRow[]> {
  const nowIso = new Date().toISOString();
  const staleIso = new Date(Date.now() - 10 * 60_000).toISOString();
  const { data: candidates, error } = await db
    .from("sheet_sync_queue")
    .select("*")
    .eq("destination", "crm")
    // Só leads têm escrita implementada na planilha hoje. Jobs de contrato
    // (aba Contratos Fechados) e financeiro ficam pendentes na fila, sem
    // loop de erro, até o mapeamento dessas abas ser ligado.
    .eq("entity", "lead")
    .or(
      `status.eq.pending,and(status.eq.error,next_retry_at.lte.${nowIso}),` +
      `and(status.eq.error,next_retry_at.is.null),and(status.eq.processing,updated_at.lt.${staleIso})`,
    )
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) throw new Error(`Fila de sincronização ilegível: ${error.message}`);

  const claimed: SyncJobRow[] = [];
  for (const candidate of (candidates ?? []) as SyncJobRow[]) {
    const { data, error: claimError } = await db
      .from("sheet_sync_queue")
      .update({ status: "processing", updated_at: nowIso })
      .eq("id", candidate.id)
      .eq("status", candidate.status)
      .eq("updated_at", (candidate as unknown as { updated_at: string }).updated_at)
      .select("*")
      .maybeSingle();
    if (claimError) throw new Error(`Claim do job falhou: ${claimError.message}`);
    if (data) claimed.push(data as SyncJobRow);
  }
  return claimed;
}

async function personName(db: SupabaseClient, personId: unknown): Promise<string | null> {
  if (typeof personId !== "string" || !personId) return null;
  const { data } = await db.from("people").select("full_name").eq("id", personId).maybeSingle();
  return data?.full_name ?? null;
}

/** Estado atual do lead no banco (fonte da verdade), não o payload antigo. */
async function loadLeadState(db: SupabaseClient, job: SyncJobRow): Promise<SheetLeadState> {
  const payload = job.payload ?? {};
  const leadId = typeof payload.lead_id === "string" ? payload.lead_id : null;
  let query = db.from("leads").select(
    "id,external_lead_id,company_name,niche,source,address,phone,email,website,instagram_url,status,attempts,last_contact_at,next_contact_at,last_activity_at,created_at,notes,assigned_to,contacted_by,prospected_by",
  );
  query = leadId ? query.eq("id", leadId) : query.eq("external_lead_id", job.entity_id);
  const { data: lead, error } = await query.maybeSingle();
  if (error) throw new Error(`Lead do job ilegível: ${error.message}`);
  if (!lead) throw new Error("Lead do job não existe mais no banco; job para revisão manual.");
  if (!lead.external_lead_id) {
    throw new Error("Lead sem ID do Lead (external_lead_id): não dá para localizar na planilha sem duplicar.");
  }
  const [calledByName, prospectedByName] = await Promise.all([
    personName(db, lead.contacted_by), // quem chamou; reserva (assigned_to) não é contato
    personName(db, lead.prospected_by),
  ]);
  return {
    externalLeadId: lead.external_lead_id,
    companyName: lead.company_name,
    niche: lead.niche,
    source: lead.source,
    address: lead.address,
    phone: lead.phone,
    email: lead.email,
    website: lead.website,
    instagramUrl: lead.instagram_url,
    status: lead.status,
    attempts: lead.attempts,
    lastContactAt: lead.last_contact_at,
    nextContactAt: lead.next_contact_at,
    lastActivityAt: lead.last_activity_at,
    createdAt: lead.created_at,
    notes: lead.notes,
    calledByName,
    prospectedByName,
  };
}

/**
 * Reflete o lead na planilha: edita no lugar, move de aba quando o status
 * exige (grava destino antes de remover origem) ou acrescenta lead aprovado
 * novo. Duplicidade pré-existente: mantém a aba de destino e remove as
 * cópias das outras abas (um lead em uma aba só).
 */
async function syncLeadToSheet(sheets: SheetsTransport, state: SheetLeadState): Promise<"done" | "skipped"> {
  const targetTab = tabForStatus(state.status);
  if (!targetTab) return "skipped"; // aguardando aprovação não entra na CRM

  const tabs = await sheets.readTabs(CRM_TABS);
  const found: { tab: CrmTab; rowIndex: number; headers: string[]; row: string[] }[] = [];
  for (const tab of CRM_TABS) {
    const values = tabs.get(tab) ?? [];
    const hit = findLeadRow(values, state.externalLeadId);
    if (hit) found.push({ tab, ...hit, row: values[hit.rowIndex] ?? [] });
  }

  const inTarget = found.find((f) => f.tab === targetTab);
  const elsewhere = found.filter((f) => f.tab !== targetTab);

  if (inTarget) {
    const updates = buildCellUpdates(state, inTarget.headers).map((u) => ({
      range: `'${targetTab}'!${columnLetter(u.column)}${inTarget.rowIndex + 1}`,
      values: [[u.value]],
    }));
    await sheets.updateCells(updates);
  } else if (elsewhere.length > 0) {
    // Move: linha de origem + células atualizadas, gravada no destino primeiro.
    const origin = elsewhere[0];
    const targetHeaders = (tabs.get(targetTab) ?? [])[0] ?? origin.headers;
    const row = buildNewRow(state, targetHeaders);
    // Preserva campos cadastrais da linha de origem que o banco não tem.
    const originByHeader = new Map(origin.headers.map((h, i) => [h, origin.row[i] ?? ""]));
    targetHeaders.forEach((header, i) => {
      if (!row[i] && originByHeader.get(header)) row[i] = originByHeader.get(header)!;
    });
    await sheets.appendRow(targetTab, row);
  } else {
    const targetHeaders = (tabs.get(targetTab) ?? [])[0];
    if (!targetHeaders?.length) {
      throw new Error(`Aba "${targetTab}" sem cabeçalho na planilha CRM; confira a estrutura antes de sincronizar.`);
    }
    await sheets.appendRow(targetTab, buildNewRow(state, targetHeaders));
  }

  // Remove cópias fora da aba de destino (depois do destino gravado).
  // De baixo para cima para não deslocar índices dentro da mesma aba.
  if (elsewhere.length > 0) {
    const sorted = [...elsewhere].sort((a, b) => b.rowIndex - a.rowIndex);
    for (const copy of sorted) {
      await sheets.deleteRow(copy.tab, copy.rowIndex);
    }
  }
  return "done";
}

export async function processSyncQueue(limit = MAX_JOBS_PER_RUN): Promise<SyncProcessResult> {
  const { config, missing } = readSyncWorkerConfig();
  if (!config) {
    return { configured: false, missing, claimed: 0, done: 0, failed: 0, skipped: 0, errors: [] };
  }
  const db = adminClient(config);
  const sheets = config.transport;

  const jobs = await claimJobs(db, Math.min(limit, MAX_JOBS_PER_RUN));
  const result: SyncProcessResult = {
    configured: true, claimed: jobs.length, done: 0, failed: 0, skipped: 0, errors: [],
  };

  for (const job of jobs) {
    try {
      if (job.entity !== "lead") {
        throw new Error(`Entidade "${job.entity}" ainda sem worker; job mantido para revisão.`);
      }
      const state = await loadLeadState(db, job);
      const outcome = await syncLeadToSheet(sheets, state);
      const { error } = await db
        .from("sheet_sync_queue")
        .update({ status: "done", last_error: null, next_retry_at: null, updated_at: new Date().toISOString() })
        .eq("id", job.id);
      if (error) throw new Error(`Planilha atualizada, mas fechar o job falhou: ${error.message}`);
      if (outcome === "skipped") result.skipped += 1;
      else result.done += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const attempts = job.attempts + 1;
      const nextRetryAt = new Date(Date.now() + retryDelaySeconds(attempts) * 1000).toISOString();
      await db
        .from("sheet_sync_queue")
        .update({
          status: "error",
          attempts,
          last_error: message.slice(0, 1000),
          next_retry_at: nextRetryAt,
          updated_at: new Date().toISOString(),
        })
        .eq("id", job.id);
      result.failed += 1;
      result.errors.push(message);
    }
  }
  return result;
}
