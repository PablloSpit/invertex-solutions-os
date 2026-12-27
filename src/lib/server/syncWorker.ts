import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  CRM_TABS,
  buildCellUpdates,
  buildNewRow,
  compareLeadWithSheet,
  missingExtraHeaders,
  normalizeHeader,
  columnLetter,
  findLeadRow,
  tabForStatus,
  type CrmTab,
  type SheetLeadState,
} from "@/lib/domain/sheetSync";
import { retryDelaySeconds } from "@/lib/domain/sync";
import {
  contractSheetSpec, monthlyChargePayments, otimizacaoSheetSpecs,
  paymentsSheetSpec, planTabUpserts, subscriptionsSheetSpec,
  type OtimizacaoSheetState, type PaymentSheetState, type SheetTabSpec,
} from "@/lib/domain/sheetRows";
import { OTIMIZACAO_CHECKLIST } from "@/lib/domain/otimizacao-google";
import { buildLeadProfile } from "@/lib/domain/lead-profile";
import {
  resolveSheetsTransport, type SheetsTransport, type SpreadsheetKey,
} from "./googleSheets";
import {
  OFFICIAL_PRODUCTS, officialProductLabel, type OfficialProductId,
} from "@/lib/domain/pricing";
import { caktoSellerLabel } from "@/lib/domain/cakto";

/**
 * Worker sistema → planilhas cérebro (CRM, mestre da Otimização Google e
 * financeiro). Consome public.sheet_sync_queue com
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
    // Todas as entidades com escrita ligada: lead (abas da CRM), contract
    // (Contratos Fechados + Pagamentos), payment (Pagamentos financeiro)
    // e otimizacao_google (planilha mestre inteira da ficha).
    .in("entity", ["lead", "contract", "payment", "otimizacao_google", "settings", "lead_list"])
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
    "id,external_lead_id,company_name,niche,source,address,city,state,phone,email,website,instagram_url,other_links,search_batch_id,status,attempts,last_contact_at,next_contact_at,last_activity_at,created_at,notes,assigned_to,contacted_by,prospected_by",
  );
  query = leadId ? query.eq("id", leadId) : query.eq("external_lead_id", job.entity_id);
  const { data: lead, error } = await query.maybeSingle();
  if (error) throw new Error(`Lead do job ilegível: ${error.message}`);
  if (!lead) throw new Error("Lead do job não existe mais no banco; job para revisão manual.");
  if (!lead.external_lead_id) {
    throw new Error("Lead sem ID do Lead (external_lead_id): não dá para localizar na planilha sem duplicar.");
  }
  const [calledByName, prospectedByName, listTask] = await Promise.all([
    personName(db, lead.contacted_by), // quem chamou; reserva (assigned_to) não é contato
    personName(db, lead.prospected_by),
    lead.search_batch_id
      ? db.from("search_tasks").select("filters").eq("batch_id", lead.search_batch_id).limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const profile = buildLeadProfile({
    id: lead.id, companyName: lead.company_name, niche: lead.niche,
    city: lead.city, state: lead.state, source: lead.source,
    status: lead.status, attempts: lead.attempts ?? 0,
    website: lead.website, phone: lead.phone, email: lead.email,
    instagramUrl: lead.instagram_url, otherLinks: lead.other_links ?? {},
    lastActivityAt: lead.last_activity_at,
  } as never);
  const listFilters = (listTask.data?.filters ?? {}) as Record<string, unknown>;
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
    score: profile.score,
    decisionMakerName: profile.decisionMaker?.name ?? null,
    decisionMakerRole: profile.decisionMaker?.role ?? null,
    listName: typeof listFilters.lista_nome === "string" ? listFilters.lista_nome : null,
    country: typeof lead.other_links?.pais === "string" ? lead.other_links.pais
      : typeof listFilters.pais === "string" ? listFilters.pais : "Brasil",
    language: typeof listFilters.idioma_abordagem === "string" ? listFilters.idioma_abordagem : "pt",
    currency: typeof listFilters.moeda === "string" ? listFilters.moeda : "BRL",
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
  // Colunas novas (Nota/Decisor/Lista) entram no FIM do cabeçalho da aba
  // de destino, sem apagar nem sobrescrever nada existente.
  const targetValues = tabs.get(targetTab) ?? [];
  const targetHeaders0 = targetValues[0] ?? [];
  if (targetHeaders0.length > 0) {
    const missing = missingExtraHeaders(targetHeaders0);
    if (missing.length > 0) {
      await sheets.updateCells(missing.map((header, i) => ({
        range: `'${targetTab}'!${columnLetter(targetHeaders0.length + i)}1`,
        values: [[header]],
      })));
      targetValues[0] = [...targetHeaders0, ...missing];
      tabs.set(targetTab, targetValues);
    }
  }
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


/** Remove o lead apagado de todas as abas da CRM (de baixo para cima). */
async function deleteLeadFromSheet(sheets: SheetsTransport, job: SyncJobRow): Promise<void> {
  const externalId = typeof job.payload?.external_lead_id === "string" && job.payload.external_lead_id
    ? job.payload.external_lead_id : job.entity_id;
  const tabs = await sheets.readTabs(CRM_TABS);
  for (const tab of CRM_TABS) {
    const values = [...(tabs.get(tab) ?? [])];
    // Pode haver cópias duplicadas: coleta todos os índices e remove
    // da última para a primeira, sem deslocar os demais.
    const indices: number[] = [];
    for (;;) {
      const hit = findLeadRow(values, externalId);
      if (!hit) break;
      indices.push(hit.rowIndex + indices.length); // índice original na planilha
      values.splice(hit.rowIndex, 1);
    }
    for (const rowIndex of indices.sort((a, b) => b - a)) {
      await sheets.deleteRow(tab, rowIndex);
    }
  }
}

/**
 * Executa specs de aba numa planilha: garante aba/cabeçalho, lê o estado
 * atual e faz upsert por chave estável (edita ou acrescenta; nunca apaga
 * nem duplica). Edições em lotes de 150 células.
 */
async function syncSpecs(
  sheets: SheetsTransport,
  spreadsheet: SpreadsheetKey,
  specs: SheetTabSpec[],
): Promise<void> {
  const withRows = specs.filter((spec) => spec.rows.length > 0);
  for (const spec of withRows) {
    await sheets.ensureTab(spec.tab, spec.headers, spreadsheet);
  }
  if (withRows.length === 0) return;
  const tabs = await sheets.readTabs(withRows.map((spec) => spec.tab), spreadsheet);
  for (const spec of withRows) {
    // Cabeçalho esperado que ainda não existe na aba (ex.: Produto
    // oficial, Entrada, Mensalidade) entra no FIM, sem apagar nem
    // sobrescrever coluna existente.
    const existing = tabs.get(spec.tab) ?? [];
    const currentHeaders = existing[0] ?? [];
    if (currentHeaders.some((h) => h.trim())) {
      const have = new Set(currentHeaders.map(normalizeHeader));
      const missing = spec.headers.filter((h) => !have.has(normalizeHeader(h)));
      if (missing.length > 0) {
        await sheets.updateCells(missing.map((header, i) => ({
          range: `'${spec.tab}'!${columnLetter(currentHeaders.length + i)}1`,
          values: [[header]],
        })), spreadsheet);
        existing[0] = [...currentHeaders, ...missing];
        tabs.set(spec.tab, existing);
      }
    }
    const plan = planTabUpserts(tabs.get(spec.tab) ?? [], spec);
    const updates = plan.updates.map((update) => ({
      range: `'${spec.tab}'!${columnLetter(update.column)}${update.rowIndex + 1}`,
      values: [[update.value]],
    }));
    for (let i = 0; i < updates.length; i += 150) {
      await sheets.updateCells(updates.slice(i, i + 150), spreadsheet);
    }
    await sheets.appendRows(spec.tab, plan.appends, spreadsheet);
  }
}

async function companyNameFor(
  db: SupabaseClient,
  clientId: unknown,
  leadId: unknown,
): Promise<string> {
  if (typeof clientId === "string" && clientId) {
    const { data } = await db.from("clients").select("company_name").eq("id", clientId).maybeSingle();
    if (data?.company_name) return data.company_name;
  }
  if (typeof leadId === "string" && leadId) {
    const { data } = await db.from("leads").select("company_name").eq("id", leadId).maybeSingle();
    if (data?.company_name) return data.company_name;
  }
  return "";
}

function paymentState(row: Record<string, unknown>, companyName: string): PaymentSheetState {
  return {
    id: String(row.id),
    contractId: (row.contract_id as string | null) ?? null,
    companyName,
    installmentNumber: (row.installment_number as number | null) ?? null,
    installments: (row.installments as number | null) ?? null,
    amount: Number(row.amount ?? 0),
    feeAmount: row.fee_amount === null ? null : Number(row.fee_amount),
    netAmount: row.net_amount === null ? null : Number(row.net_amount),
    method: (row.method as string | null) ?? null,
    gateway: (row.gateway as string | null) ?? null,
    paymentLink: (row.payment_link as string | null) ?? null,
    status: String(row.status ?? ""),
    dueDate: (row.due_date as string | null) ?? null,
    paidAt: (row.paid_at as string | null) ?? null,
    origin: "Contrato",
  };
}

const PAYMENT_COLUMNS =
  "id,contract_id,client_id,installment_number,installments,amount,fee_amount,net_amount,method,gateway,payment_link,status,due_date,paid_at";

/** Contrato → Contratos Fechados (CRM) + parcelas em Pagamentos (financeiro). */
async function syncContract(db: SupabaseClient, sheets: SheetsTransport, job: SyncJobRow): Promise<void> {
  const contractId = typeof job.payload?.contract_id === "string"
    ? job.payload.contract_id : job.entity_id;
  const { data: contract, error } = await db.from("contracts").select(
    "id,lead_id,client_id,services,items,total_amount,payment_method,gateway,payment_link,installments,domain_years,domain_amount,domain_additional_amount,city,deadline,status,sold_by,created_at",
  ).eq("id", contractId).maybeSingle();
  if (error) throw new Error(`Contrato do job ilegível: ${error.message}`);
  if (!contract) throw new Error("Contrato do job não existe mais no banco; job para revisão manual.");

  const [companyName, soldByName, lead, payments] = await Promise.all([
    companyNameFor(db, contract.client_id, contract.lead_id),
    personName(db, contract.sold_by),
    contract.lead_id
      ? db.from("leads").select("external_lead_id").eq("id", contract.lead_id).maybeSingle()
      : Promise.resolve({ data: null }),
    db.from("payments").select(PAYMENT_COLUMNS).eq("contract_id", contract.id)
      .order("installment_number", { ascending: true }),
  ]);
  if (payments.error) throw new Error(`Pagamentos do contrato ilegíveis: ${payments.error.message}`);
  const paymentRows = (payments.data ?? []) as Record<string, unknown>[];
  const chargeAmount = paymentRows.reduce((sum, row) => sum + Number(row.amount ?? 0), 0);
  const feeAmount = paymentRows.reduce((sum, row) => sum + Number(row.fee_amount ?? 0), 0);

  await syncSpecs(sheets, "crm", [contractSheetSpec({
    id: contract.id,
    companyName,
    city: contract.city,
    externalLeadId: lead.data?.external_lead_id ?? null,
    services: Array.isArray(contract.services) ? contract.services : [],
    items: (Array.isArray(contract.items) ? contract.items : []).map(
      (item: Record<string, unknown>) => ({
        name: String(item.name ?? ""),
        quantity: Number(item.quantity ?? 0),
        unitAmount: Number(item.unitAmount ?? item.unit_amount ?? 0),
      })),
    totalAmount: contract.total_amount === null ? null : Number(contract.total_amount),
    chargeAmount: paymentRows.length > 0 ? chargeAmount : null,
    feeAmount: paymentRows.length > 0 ? feeAmount : null,
    paymentMethod: contract.payment_method,
    gateway: contract.gateway,
    paymentLink: contract.payment_link,
    installments: contract.installments,
    domainYears: contract.domain_years,
    domainAmount: contract.domain_amount === null ? null : Number(contract.domain_amount),
    domainAdditionalAmount: contract.domain_additional_amount === null
      ? null : Number(contract.domain_additional_amount),
    dueDate: (paymentRows[0]?.due_date as string | null) ?? null,
    deadline: contract.deadline,
    status: contract.status,
    soldByName,
    createdAt: contract.created_at,
  })]);
  if (paymentRows.length > 0) {
    await syncSpecs(sheets, "financeiro", [
      paymentsSheetSpec(paymentRows.map((row) => paymentState(row, companyName))),
    ]);
  }
}

/** Assinatura Cakto → aba Assinaturas (planilha financeira). */
async function syncCaktoSubscription(
  db: SupabaseClient, sheets: SheetsTransport, job: SyncJobRow,
): Promise<void> {
  const externalId = typeof job.payload?.external_id === "string"
    ? job.payload.external_id : job.entity_id;
  const { data: sub, error } = await db.from("cakto_subscriptions")
    .select("*").eq("external_id", externalId).maybeSingle();
  if (error) throw new Error(`Assinatura do job ilegível: ${error.message}`);
  if (!sub) throw new Error("Assinatura do job não existe mais no banco; job para revisão manual.");
  const companyName = await companyNameFor(db, sub.client_id, sub.lead_id);
  const product = OFFICIAL_PRODUCTS.find(
    (p) => p.id === (sub.service as OfficialProductId)) ?? null;
  await syncSpecs(sheets, "financeiro", [subscriptionsSheetSpec([{
    id: String(sub.external_id),
    companyName,
    officialProduct: officialProductLabel(product),
    setupAmount: sub.setup_cents == null
      ? (product?.setupCents ?? 0) / 100 : Number(sub.setup_cents) / 100,
    monthlyAmount: sub.monthly_cents == null
      ? (product?.monthlyCents ?? 0) / 100 : Number(sub.monthly_cents) / 100,
    currency: sub.currency ?? "BRL",
    state: String(sub.state ?? ""),
    lastEvent: sub.last_event ?? null,
    updatedAt: sub.updated_at ?? null,
    sellerLabel: sub.seller ? caktoSellerLabel(String(sub.seller)) : null,
  }])]);
}

/** Pagamento → Pagamentos (planilha financeira). */
async function syncPayment(db: SupabaseClient, sheets: SheetsTransport, job: SyncJobRow): Promise<void> {
  const paymentId = typeof job.payload?.payment_id === "string"
    ? job.payload.payment_id : job.entity_id;
  const { data: payment, error } = await db.from("payments")
    .select(PAYMENT_COLUMNS).eq("id", paymentId).maybeSingle();
  if (error) throw new Error(`Pagamento do job ilegível: ${error.message}`);
  if (!payment) throw new Error("Pagamento do job não existe mais no banco; job para revisão manual.");
  const companyName = await companyNameFor(db, payment.client_id, null);
  await syncSpecs(sheets, "financeiro", [
    paymentsSheetSpec([paymentState(payment as Record<string, unknown>, companyName)]),
  ]);
}

/**
 * Ficha da Otimização Google → planilha mestre inteira (LEADS, PROPOSTAS
 * E VENDAS, CLIENTES, ONBOARDING, ACESSO GOOGLE, AUDITORIA, METRICAS,
 * CHECKLIST, FINANCEIRO, MENSAL) + cobranças mensais em Pagamentos.
 * Estado atual do banco, upsert por CL-0001: qualquer evento ressincroniza
 * a ficha toda, sem depender do payload.
 */
async function syncOtimizacao(db: SupabaseClient, sheets: SheetsTransport, job: SyncJobRow): Promise<void> {
  const projectId = typeof job.payload?.project_id === "string"
    ? job.payload.project_id : job.entity_id;
  const { data: project, error } = await db.from("otimizacao_google_projects")
    .select("*").eq("id", projectId).maybeSingle();
  if (error) throw new Error(`Ficha de otimização ilegível: ${error.message}`);
  if (!project) throw new Error("Ficha de otimização do job não existe mais; job para revisão manual.");

  const [onboarding, access, audit, checklist, monthlyTasks, monthlyCharges, responsibleName] =
    await Promise.all([
      db.from("otimizacao_google_onboarding").select("*").eq("project_id", project.id).maybeSingle(),
      db.from("otimizacao_google_access").select("*").eq("project_id", project.id).maybeSingle(),
      db.from("otimizacao_google_audits").select("*").eq("project_id", project.id).maybeSingle(),
      db.from("otimizacao_google_checklist").select("*").eq("project_id", project.id)
        .order("created_at", { ascending: true }),
      db.from("otimizacao_google_monthly_tasks").select("period,status").eq("project_id", project.id),
      db.from("otimizacao_google_monthly_charges").select("*").eq("project_id", project.id)
        .order("period", { ascending: true }),
      personName(db, project.responsible_person),
    ]);
  for (const part of [onboarding, access, audit, checklist, monthlyTasks, monthlyCharges]) {
    if (part.error) throw new Error(`Parte da ficha de otimização ilegível: ${part.error.message}`);
  }

  let contractPayments: PaymentSheetState[] = [];
  if (project.contract_id) {
    const { data, error: paymentsError } = await db.from("payments")
      .select(PAYMENT_COLUMNS).eq("contract_id", project.contract_id)
      .order("installment_number", { ascending: true });
    if (paymentsError) throw new Error(`Pagamentos do contrato da ficha ilegíveis: ${paymentsError.message}`);
    contractPayments = ((data ?? []) as Record<string, unknown>[])
      .map((row) => paymentState(row, project.company_name));
  }

  const stageTitles = new Map(OTIMIZACAO_CHECKLIST.map((stage) => [stage.key, stage.title]));
  const state: OtimizacaoSheetState = {
    project: {
      code: project.code,
      companyName: project.company_name,
      officialName: project.official_name,
      legalName: project.legal_name,
      document: project.document,
      contactName: project.contact_name,
      whatsapp: project.whatsapp,
      email: project.email,
      city: project.city,
      state: project.state,
      niche: project.niche,
      mapsUrl: project.maps_url,
      website: project.website,
      instagram: project.instagram,
      origin: project.origin,
      status: project.status,
      paymentStatus: project.payment_status,
      proposedAmount: project.proposed_amount === null ? null : Number(project.proposed_amount),
      discountAmount: project.discount_amount === null ? null : Number(project.discount_amount),
      contractedAmount: project.contracted_amount === null ? null : Number(project.contracted_amount),
      paymentMethod: project.payment_method,
      startedAt: project.started_at,
      deadline: project.deadline,
      nextContactAt: project.next_contact_at,
      driveFolderUrl: project.drive_folder_url,
      reportUrl: project.report_url,
      notes: project.notes,
      responsibleName,
      createdAt: project.created_at,
      monthlyPlanStatus: project.monthly_plan_status,
      monthlyAmount: project.monthly_amount === null ? null : Number(project.monthly_amount),
      monthlyDay: project.monthly_day,
    },
    onboarding: onboarding.data ? {
      answers: (onboarding.data.answers ?? {}) as Record<string, string>,
      completeness: onboarding.data.completeness,
      submittedAt: onboarding.data.submitted_at,
    } : null,
    access: access.data ? {
      status: access.data.status,
      mapsUrl: access.data.maps_url,
      profileVerified: access.data.profile_verified,
      ownerKnown: access.data.owner_known,
      inviteSent: access.data.invite_sent,
      inviteAccepted: access.data.invite_accepted,
      managerConfirmed: access.data.manager_confirmed,
      confirmedAt: access.data.confirmed_at,
      duplicated: access.data.duplicated,
      suspended: access.data.suspended,
      pendingNote: access.data.pending_note,
      instructionSentAt: access.data.instruction_sent_at,
      updatedAt: access.data.updated_at,
    } : null,
    audit: audit.data ? {
      criteria: (audit.data.criteria ?? {}) as Record<string, string>,
      score: audit.data.score,
      priorities: audit.data.priorities,
      competitors: audit.data.competitors,
      metrics: (audit.data.metrics ?? {}) as Record<string, unknown>,
      notes: audit.data.notes,
      auditedAt: audit.data.audited_at,
    } : null,
    checklist: ((checklist.data ?? []) as Record<string, unknown>[]).map((item) => ({
      stage: stageTitles.get(String(item.stage)) ?? String(item.stage),
      label: String(item.label),
      status: String(item.status),
      evidenceUrl: (item.evidence_url as string | null) ?? null,
      note: (item.note as string | null) ?? null,
      dueDate: (item.due_date as string | null) ?? null,
      completedAt: (item.completed_at as string | null) ?? null,
      createdAt: (item.created_at as string | null) ?? null,
    })),
    monthlyCharges: ((monthlyCharges.data ?? []) as Record<string, unknown>[]).map((charge) => ({
      period: String(charge.period),
      amount: Number(charge.amount ?? 0),
      dueDate: (charge.due_date as string | null) ?? null,
      paidAt: (charge.paid_at as string | null) ?? null,
      method: (charge.method as string | null) ?? null,
      paymentLink: (charge.payment_link as string | null) ?? null,
      status: String(charge.status ?? ""),
    })),
    monthlyTasks: ((monthlyTasks.data ?? []) as Record<string, unknown>[]).map((task) => ({
      period: String(task.period),
      status: String(task.status),
    })),
    contractPayments,
  };

  await syncSpecs(sheets, "otimizacao", otimizacaoSheetSpecs(state));
  const mensal = monthlyChargePayments(state);
  if (mensal.length > 0) {
    await syncSpecs(sheets, "financeiro", [paymentsSheetSpec(mensal)]);
  }
}

const META_LIST_TAB = "Metas e Listas";
const META_LIST_HEADERS = ["Chave", "Tipo", "Detalhe", "Valor", "Atualizado em"];

/** Meta diária e lista criada → aba Metas e Listas da CRM (upsert, sem apagar). */
async function syncSettingsOrList(
  db: SupabaseClient, sheets: SheetsTransport, job: SyncJobRow,
): Promise<void> {
  const payload = job.payload ?? {};
  let row: Record<string, string>;
  if (job.entity === "settings") {
    const { data } = await db.from("settings").select("value,updated_at")
      .eq("key", "daily_goal").maybeSingle();
    const value = (data?.value ?? payload) as Record<string, unknown>;
    row = {
      Chave: "meta_diaria", Tipo: "Meta diária",
      Detalhe: "Contatos por fonte/rede social",
      Valor: String(value.per_source ?? value.perSource ?? ""),
      "Atualizado em": String(data?.updated_at ?? new Date().toISOString()),
    };
  } else {
    row = {
      Chave: `lista:${job.entity_id}`, Tipo: "Lista criada",
      Detalhe: String(payload.lista_nome ?? payload.niche ?? ""),
      Valor: [payload.city, payload.state].filter(Boolean).join("/"),
      "Atualizado em": new Date().toISOString(),
    };
  }
  await syncSpecs(sheets, "crm", [{
    tab: META_LIST_TAB, headers: META_LIST_HEADERS,
    rows: [{ values: row, keyHeaders: ["Chave"] }],
  }]);
}

/**
 * Conferência automática site x planilha: lê as abas da CRM e compara
 * existência, aba, status, nota e decisor de cada lead aprovado.
 * Só avisa divergência; corrigir é enfileirar o sync do lead (sem apagar).
 */
export async function checkSheetDivergence(limit = 500) {
  const { config, missing } = readSyncWorkerConfig();
  if (!config) return { configured: false as const, missing, divergences: [] };
  const db = adminClient(config);
  const { data: leads, error } = await db.from("leads")
    .select("id,external_lead_id,status")
    .neq("status", "aguardando_aprovacao")
    .not("external_lead_id", "is", null)
    .limit(limit);
  if (error) throw new Error(`Leads ilegíveis na conferência: ${error.message}`);
  const tabs = await config.transport.readTabs(CRM_TABS);
  const divergences = [];
  for (const lead of leads ?? []) {
    const state = await loadLeadState(db, {
      id: "", entity: "lead", entity_id: lead.external_lead_id,
      operation: "upsert", destination: "crm",
      payload: { lead_id: lead.id }, status: "pending", attempts: 0,
      next_retry_at: null, created_at: "",
    });
    divergences.push(...compareLeadWithSheet(state, tabs));
  }
  return {
    configured: true as const,
    checked: (leads ?? []).length,
    divergences,
  };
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
      let outcome: "done" | "skipped" = "done";
      if (job.entity === "lead" && (job.operation === "delete" || job.payload?.event_type === "deleted_cold")) {
        await deleteLeadFromSheet(sheets, job);
      } else if (job.entity === "lead") {
        const state = await loadLeadState(db, job);
        outcome = await syncLeadToSheet(sheets, state);
      } else if (job.entity === "contract") {
        await syncContract(db, sheets, job);
      } else if (job.entity === "payment") {
        await syncPayment(db, sheets, job);
      } else if (job.entity === "cakto_subscription") {
        await syncCaktoSubscription(db, sheets, job);
      } else if (job.entity === "otimizacao_google") {
        await syncOtimizacao(db, sheets, job);
      } else if (job.entity === "settings" || job.entity === "lead_list") {
        await syncSettingsOrList(db, sheets, job);
      } else {
        throw new Error(`Entidade "${job.entity}" ainda sem worker; job mantido para revisão.`);
      }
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
