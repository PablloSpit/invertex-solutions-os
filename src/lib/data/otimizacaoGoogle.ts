import type { SupabaseClient } from "@supabase/supabase-js";
import { isOtimizacaoLead } from "../domain/otimizacao-search.ts";
import {
  MONTHLY_TASKS, OTIMIZACAO_CHECKLIST_TASKS, auditScore, buildOtimizacaoSyncPayload,
  currentPeriod, onboardingCompleteness, onboardingSheetRow, profileSnapshot,
  statusAfterOnboarding,
  type OnboardingAnswers,
} from "../domain/otimizacao-google.ts";

/**
 * Dados da aba Otimização Google — tudo interligado:
 * - Otimização Buscar: lead interessado/fechado cria a ficha sozinho;
 * - Contratos: fechamento com serviço de otimização (ou ficha existente)
 *   liga contrato/cliente/valor e o financeiro nasce do contrato;
 * - Planilhas cérebro: cada mudança enfileira job em sheet_sync_queue;
 * - Dashboard lê os mesmos projetos.
 * Sem cliente configurado, leitura devolve vazio honesto e escrita erro.
 */

export interface OtimizacaoResult<T> {
  data: T;
  configured: boolean;
  error?: string;
  warning?: string;
}

const NOT_CONFIGURED = "Conexão não configurada neste ambiente: nada foi lido nem salvo.";

export interface OtimizacaoProjectRow {
  id: string;
  code: string;
  lead_id: string | null;
  client_id: string | null;
  contract_id: string | null;
  company_name: string;
  official_name: string | null;
  legal_name: string | null;
  document: string | null;
  contact_name: string | null;
  whatsapp: string | null;
  email: string | null;
  city: string | null;
  state: string | null;
  niche: string | null;
  maps_url: string | null;
  website: string | null;
  instagram: string | null;
  origin: string;
  status: string;
  payment_status: string;
  proposed_amount: number | null;
  discount_amount: number | null;
  contracted_amount: number | null;
  payment_method: string | null;
  started_at: string | null;
  deadline: string | null;
  delivered_at: string | null;
  next_contact_at: string | null;
  drive_folder_url: string | null;
  drive_subfolders: Record<string, { url?: string | null }> | null;
  report_url: string | null;
  profile_snapshot: Record<string, unknown> | null;
  responsible_person: string | null;
  sold_by: string | null;
  notes: string | null;
  monthly_plan_status: string;
  monthly_amount: number | null;
  monthly_day: number | null;
  monthly_started_at: string | null;
  monthly_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface OtimizacaoOnboardingRow {
  id: string; project_id: string; answers: OnboardingAnswers;
  completeness: number; submitted_at: string | null; updated_at: string;
}
export interface OtimizacaoAccessRow {
  id: string; project_id: string; status: string; maps_url: string | null;
  profile_verified: string | null; owner_known: string | null;
  invite_sent: boolean; invite_accepted: boolean; manager_confirmed: boolean;
  confirmed_at: string | null; duplicated: boolean; suspended: boolean;
  pending_note: string | null; instruction_sent_at: string | null; updated_at: string;
}
export interface OtimizacaoAuditRow {
  id: string; project_id: string; criteria: Record<string, string>;
  score: number; priorities: string | null; competitors: string | null;
  metrics: Record<string, unknown>; notes: string | null;
  audited_at: string | null; updated_at: string;
}
export interface OtimizacaoChecklistRow {
  id: string; project_id: string; stage: string; item_key: string; label: string;
  status: string; evidence_url: string | null; note: string | null;
  due_date: string | null; completed_at: string | null;
}
export interface OtimizacaoFileRow {
  id: string; project_id: string; kind: string; folder_key: string | null;
  title: string; url: string; note: string | null; created_at: string;
}
export interface OtimizacaoPendenciaRow {
  id: string; project_id: string; kind: string; description: string;
  file_url: string | null; urgency: string; status: string; created_at: string;
}
export interface OtimizacaoReportRow {
  id: string; project_id: string; kind: string; title: string;
  content: string; version: number; created_at: string;
}
export interface OtimizacaoEventRow {
  id: string; project_id: string; event_type: string;
  detail: Record<string, unknown>; created_at: string;
}
export interface OtimizacaoMonthlyTaskRow {
  id: string; project_id: string; period: string; item_key: string; label: string;
  status: string; evidence_url: string | null; note: string | null;
  due_date: string | null; completed_at: string | null;
}
export interface OtimizacaoMonthlyChargeRow {
  id: string; project_id: string; period: string; amount: number;
  due_date: string | null; paid_at: string | null; method: string | null;
  payment_link: string | null; status: string;
}

export interface OtimizacaoBundle {
  projects: OtimizacaoProjectRow[];
  onboarding: OtimizacaoOnboardingRow[];
  access: OtimizacaoAccessRow[];
  audits: OtimizacaoAuditRow[];
  checklist: OtimizacaoChecklistRow[];
  files: OtimizacaoFileRow[];
  pendencias: OtimizacaoPendenciaRow[];
  reports: OtimizacaoReportRow[];
  events: OtimizacaoEventRow[];
  monthlyTasks: OtimizacaoMonthlyTaskRow[];
  monthlyCharges: OtimizacaoMonthlyChargeRow[];
}

export const EMPTY_OTIMIZACAO_BUNDLE: OtimizacaoBundle = {
  projects: [], onboarding: [], access: [], audits: [], checklist: [],
  files: [], pendencias: [], reports: [], events: [],
  monthlyTasks: [], monthlyCharges: [],
};

function kickSync() {
  if (typeof window !== "undefined") {
    void fetch("/api/sync/kick", { method: "POST", keepalive: true }).catch(() => undefined);
  }
}

async function currentProfileId(client: SupabaseClient): Promise<string | null> {
  const { data } = await client.auth.getUser();
  return data.user?.id ?? null;
}

/** Job para a planilha cérebro; falha vira aviso, nunca desfaz a gravação. */
async function enqueueSync(
  client: SupabaseClient,
  project: OtimizacaoProjectRow,
  eventType: string,
  destination: "crm" | "financeiro" = "crm",
  extra?: Record<string, unknown>,
): Promise<string | undefined> {
  const { error } = await client.rpc("enqueue_sheet_sync", {
    p_entity: "otimizacao_google",
    p_entity_id: project.id,
    p_destination: destination,
    p_payload: buildOtimizacaoSyncPayload({
      projectId: project.id,
      code: project.code,
      companyName: project.company_name,
      city: project.city,
      status: project.status,
      paymentStatus: project.payment_status,
      contractedAmount: project.contracted_amount,
      deadline: project.deadline,
      driveFolderUrl: project.drive_folder_url,
      eventType,
      extra,
    }),
    p_idempotency_key: `otimizacao:${project.id}:${eventType}:${Date.now()}`,
  });
  if (error) return `Gravado no sistema, mas a fila da planilha falhou: ${error.message}`;
  kickSync();
  return undefined;
}

async function recordEvent(
  client: SupabaseClient,
  projectId: string,
  eventType: string,
  detail: Record<string, unknown> = {},
): Promise<void> {
  const actor = await currentProfileId(client);
  await client.from("otimizacao_google_events").insert({
    project_id: projectId, event_type: eventType, detail, actor_profile: actor,
  });
}

/** Cria as 54 tarefas das 6 etapas que faltarem (idempotente). */
async function ensureChecklist(client: SupabaseClient, projectId: string): Promise<string | undefined> {
  const { error } = await client.from("otimizacao_google_checklist").upsert(
    OTIMIZACAO_CHECKLIST_TASKS.map((task) => ({
      project_id: projectId, stage: task.stage, item_key: task.key, label: task.label,
    })),
    { onConflict: "project_id,item_key", ignoreDuplicates: true },
  );
  return error ? `Ficha criada, mas a checklist falhou: ${error.message}` : undefined;
}

async function ensureAccessRow(client: SupabaseClient, projectId: string): Promise<void> {
  await client.from("otimizacao_google_access").upsert(
    { project_id: projectId }, { onConflict: "project_id", ignoreDuplicates: true });
}

export interface EnsureFromLeadInput {
  lead: {
    id: string;
    companyName: string;
    niche?: string | null;
    city?: string | null;
    state?: string | null;
    phone?: string | null;
    email?: string | null;
    website?: string | null;
    instagramUrl?: string | null;
    otherLinks?: Record<string, unknown> | null;
    notes?: string | null;
    status?: string;
  };
  /** interessado = diagnóstico/proposta; fechado = venda (contrato). */
  stage: "interessado" | "fechado";
  clientId?: string | null;
  contractId?: string | null;
  contractedAmount?: number | null;
  paymentMethod?: string | null;
  soldByPersonId?: string | null;
}

/**
 * Lead interessado/fechado cai automaticamente na Otimização Google com
 * nome, estabelecimento, cidade, avaliações e problemas do perfil.
 * Idempotente por lead_id: repetir não duplica ficha nem checklist.
 */
export async function ensureOtimizacaoFromLead(
  client: SupabaseClient | null,
  input: EnsureFromLeadInput,
): Promise<OtimizacaoResult<OtimizacaoProjectRow | null>> {
  if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
  const { lead } = input;
  const snapshot = profileSnapshot(lead.otherLinks);
  const origin = isOtimizacaoLead(lead) ? "otimizacao_buscar" : "buscar";

  const { data: existing, error: readError } = await client
    .from("otimizacao_google_projects").select("*").eq("lead_id", lead.id).maybeSingle();
  if (readError) return { data: null, configured: true, error: readError.message };

  const warnings: string[] = [];
  let project = existing as OtimizacaoProjectRow | null;
  if (!project) {
    const profileId = await currentProfileId(client);
    const { data: created, error } = await client
      .from("otimizacao_google_projects")
      .insert({
        lead_id: lead.id,
        client_id: input.clientId ?? null,
        contract_id: input.contractId ?? null,
        company_name: lead.companyName,
        niche: lead.niche ?? null,
        city: lead.city ?? null,
        state: lead.state ?? null,
        whatsapp: lead.phone ?? null,
        email: lead.email ?? null,
        website: lead.website ?? null,
        instagram: lead.instagramUrl ?? null,
        origin,
        status: input.stage === "fechado" ? "onboarding_pendente" : "interessado",
        payment_status: "pendente",
        contracted_amount: input.contractedAmount ?? null,
        payment_method: input.paymentMethod ?? null,
        started_at: input.stage === "fechado" ? new Date().toISOString().slice(0, 10) : null,
        profile_snapshot: snapshot,
        sold_by: input.soldByPersonId ?? null,
        created_by: profileId,
      })
      .select("*").single();
    if (error) {
      // Corrida entre duas abas: relê a ficha que a outra criou.
      if (error.code === "23505") {
        const { data: raced } = await client
          .from("otimizacao_google_projects").select("*").eq("lead_id", lead.id).maybeSingle();
        project = raced as OtimizacaoProjectRow | null;
      }
      if (!project) return { data: null, configured: true, error: error.message };
    } else {
      project = created as OtimizacaoProjectRow;
      await recordEvent(client, project.id, "ficha_criada", {
        origem: origin, etapa: input.stage, codigo: project.code,
      });
    }
  } else if (input.stage === "fechado") {
    // Fechamento liga contrato/cliente/valor na ficha que já existia.
    const patch: Record<string, unknown> = {
      client_id: input.clientId ?? project.client_id,
      contract_id: input.contractId ?? project.contract_id,
      contracted_amount: input.contractedAmount ?? project.contracted_amount,
      payment_method: input.paymentMethod ?? project.payment_method,
      sold_by: input.soldByPersonId ?? project.sold_by,
      // Snapshot vazio (fechamento pelo contrato) nunca apaga o da busca.
      ...(snapshot.avaliacoes != null || snapshot.problemas.length > 0
        ? { profile_snapshot: snapshot }
        : {}),
    };
    if (["interessado", "aguardando_pagamento"].includes(project.status)) {
      patch.status = "onboarding_pendente";
      patch.started_at = project.started_at ?? new Date().toISOString().slice(0, 10);
    }
    const { data: updated, error } = await client
      .from("otimizacao_google_projects").update(patch).eq("id", project.id)
      .select("*").single();
    if (error) warnings.push(`Ficha existe, mas ligar o contrato falhou: ${error.message}`);
    else {
      project = updated as OtimizacaoProjectRow;
      await recordEvent(client, project.id, "contrato_ligado", {
        contract_id: input.contractId ?? null,
        valor: input.contractedAmount ?? null,
      });
    }
  }

  const checklistWarning = await ensureChecklist(client, project.id);
  if (checklistWarning) warnings.push(checklistWarning);
  await ensureAccessRow(client, project.id);
  const syncWarning = await enqueueSync(
    client, project,
    input.stage === "fechado" ? "venda_fechada" : "lead_interessado",
    "crm",
    { perfil: snapshot, criar_pasta_drive: !project.drive_folder_url },
  );
  if (syncWarning) warnings.push(syncWarning);
  return { data: project, configured: true, warning: warnings.join(" ") || undefined };
}

export function createOtimizacaoData(client: SupabaseClient | null) {
  const configured = client !== null;

  async function list<T>(table: string): Promise<{ data: T[]; error?: string }> {
    if (!client) return { data: [] };
    const { data, error } = await client.from(table).select("*")
      .order("created_at", { ascending: false }).limit(1000);
    if (error) return { data: [], error: error.message };
    return { data: (data ?? []) as T[] };
  }

  return {
    configured,

    loadBundle: async (): Promise<OtimizacaoResult<OtimizacaoBundle>> => {
      if (!client) return { data: EMPTY_OTIMIZACAO_BUNDLE, configured: false };
      const [projects, onboarding, access, audits, checklist, files,
        pendencias, reports, events, monthlyTasks, monthlyCharges] =
        await Promise.all([
          list<OtimizacaoProjectRow>("otimizacao_google_projects"),
          list<OtimizacaoOnboardingRow>("otimizacao_google_onboarding"),
          list<OtimizacaoAccessRow>("otimizacao_google_access"),
          list<OtimizacaoAuditRow>("otimizacao_google_audits"),
          list<OtimizacaoChecklistRow>("otimizacao_google_checklist"),
          list<OtimizacaoFileRow>("otimizacao_google_files"),
          list<OtimizacaoPendenciaRow>("otimizacao_google_pendencias"),
          list<OtimizacaoReportRow>("otimizacao_google_reports"),
          list<OtimizacaoEventRow>("otimizacao_google_events"),
          list<OtimizacaoMonthlyTaskRow>("otimizacao_google_monthly_tasks"),
          list<OtimizacaoMonthlyChargeRow>("otimizacao_google_monthly_charges"),
        ]);
      const error = projects.error ?? onboarding.error ?? access.error ??
        audits.error ?? checklist.error ?? files.error ?? pendencias.error ??
        reports.error ?? events.error ?? monthlyTasks.error ?? monthlyCharges.error;
      return {
        configured: true,
        error,
        data: {
          projects: projects.data, onboarding: onboarding.data, access: access.data,
          audits: audits.data, checklist: checklist.data, files: files.data,
          pendencias: pendencias.data, reports: reports.data, events: events.data,
          monthlyTasks: monthlyTasks.data, monthlyCharges: monthlyCharges.data,
        },
      };
    },

    /** Só os projetos (Dashboard): números da operação sem carregar tudo. */
    listProjects: async (): Promise<OtimizacaoResult<OtimizacaoProjectRow[]>> => {
      if (!client) return { data: [], configured: false };
      const result = await list<OtimizacaoProjectRow>("otimizacao_google_projects");
      return { data: result.data, configured: true, error: result.error };
    },

    ensureFromLead: (input: EnsureFromLeadInput) => ensureOtimizacaoFromLead(client, input),

    /**
     * Formulário de interesse/diagnóstico (especificação 8.1): cria o lead
     * no CRM já marcado origem Otimização e a ficha interligada.
     */
    createFromInterest: async (input: {
      companyName: string; contactName: string; whatsapp: string; email?: string;
      city: string; state?: string; niche?: string; mainService?: string;
      mapsUrl?: string; attendanceType?: string; website?: string; instagram?: string;
      objective?: string; howFound?: string;
    }): Promise<OtimizacaoResult<OtimizacaoProjectRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const { data: lead, error: leadError } = await client.from("leads").insert({
        company_name: input.companyName,
        niche: input.niche || input.mainService || null,
        source: "manual",
        city: input.city || null,
        state: input.state || null,
        phone: input.whatsapp || null,
        email: input.email || null,
        website: input.website || null,
        instagram_url: input.instagram || null,
        status: "interessado",
        notes: [
          "Origem: Otimização Google (formulário de interesse/diagnóstico).",
          input.objective ? `Objetivo: ${input.objective}.` : "",
          input.attendanceType ? `Atendimento: ${input.attendanceType}.` : "",
          input.howFound ? `Como conheceu: ${input.howFound}.` : "",
        ].filter(Boolean).join(" "),
        other_links: {
          origem_otimizacao: true, otimizacao_google: true,
          ...(input.mapsUrl ? { google_maps: input.mapsUrl } : {}),
        },
      }).select("id").single();
      if (leadError) return { data: null, configured: true, error: leadError.message };

      const result = await ensureOtimizacaoFromLead(client, {
        lead: {
          id: lead.id, companyName: input.companyName, niche: input.niche,
          city: input.city, state: input.state, phone: input.whatsapp,
          email: input.email, website: input.website, instagramUrl: input.instagram,
          otherLinks: { origem_otimizacao: true }, notes: null, status: "interessado",
        },
        stage: "interessado",
      });
      if (result.data && (input.contactName || input.mapsUrl)) {
        const { data: updated } = await client
          .from("otimizacao_google_projects")
          .update({
            contact_name: input.contactName || null,
            maps_url: input.mapsUrl || null,
            origin: "manual",
          })
          .eq("id", result.data.id).select("*").single();
        if (updated) return { ...result, data: updated as OtimizacaoProjectRow };
      }
      return result;
    },

    updateProject: async (
      project: OtimizacaoProjectRow,
      patch: Partial<OtimizacaoProjectRow>,
      eventType = "ficha_atualizada",
    ): Promise<OtimizacaoResult<OtimizacaoProjectRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const fullPatch: Record<string, unknown> = { ...patch };
      if (patch.status === "entregue" || patch.status === "concluido") {
        fullPatch.delivered_at = project.delivered_at ?? new Date().toISOString();
      }
      const { data, error } = await client
        .from("otimizacao_google_projects").update(fullPatch)
        .eq("id", project.id).select("*").single();
      if (error) return { data: null, configured: true, error: error.message };
      const updated = data as OtimizacaoProjectRow;
      await recordEvent(client, project.id, eventType, {
        campos: Object.keys(patch),
        status: updated.status,
      });
      const warning = await enqueueSync(client, updated, eventType);
      return { data: updated, configured: true, warning };
    },

    /** Onboarding A–F: grava, atualiza a ficha e move o status (automação 3). */
    saveOnboarding: async (
      project: OtimizacaoProjectRow,
      answers: OnboardingAnswers,
      accessConfirmed: boolean,
    ): Promise<OtimizacaoResult<OtimizacaoOnboardingRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const profileId = await currentProfileId(client);
      const completeness = onboardingCompleteness(answers);
      const { data, error } = await client
        .from("otimizacao_google_onboarding")
        .upsert({
          project_id: project.id,
          answers,
          completeness: completeness.requiredPercent,
          submitted_at: new Date().toISOString(),
          updated_by: profileId,
        }, { onConflict: "project_id" })
        .select("*").single();
      if (error) return { data: null, configured: true, error: error.message };

      const nextStatus = statusAfterOnboarding(answers, accessConfirmed, project.status);
      const fichaPatch: Record<string, unknown> = {
        official_name: answers.nome_comercial_exato?.trim() || project.official_name,
        legal_name: answers.razao_social?.trim() || project.legal_name,
        document: answers.cnpj?.trim() || project.document,
        contact_name: answers.responsavel?.trim() || project.contact_name,
        whatsapp: answers.whatsapp?.trim() || project.whatsapp,
        email: answers.email?.trim() || project.email,
        maps_url: answers.link_maps?.trim() || project.maps_url,
        website: answers.site?.trim() || project.website,
        instagram: answers.instagram?.trim() || project.instagram,
      };
      if (!["entregue", "concluido", "cancelado", "pausado"].includes(project.status)) {
        fichaPatch.status = nextStatus;
      }
      const { data: updatedProject } = await client
        .from("otimizacao_google_projects").update(fichaPatch)
        .eq("id", project.id).select("*").single();
      await recordEvent(client, project.id, "onboarding_recebido", {
        completude_obrigatorio: completeness.requiredPercent,
        faltando: completeness.missingRequired.map((f) => f.key),
        status: nextStatus,
      });
      const warning = updatedProject
        ? await enqueueSync(client, updatedProject as OtimizacaoProjectRow,
            "onboarding_recebido", "crm", {
              respostas: answers,
              completude_obrigatorio: completeness.requiredPercent,
              linha_planilha: onboardingSheetRow(
                project.code, project.company_name, answers, new Date().toISOString()),
            })
        : undefined;
      return { data: data as OtimizacaoOnboardingRow, configured: true, warning };
    },

    /** Acesso Google: só gerenciador, nunca senha (automação 4). */
    saveAccess: async (
      project: OtimizacaoProjectRow,
      patch: Partial<OtimizacaoAccessRow>,
    ): Promise<OtimizacaoResult<OtimizacaoAccessRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const fullPatch: Record<string, unknown> = { ...patch, project_id: project.id };
      if (patch.manager_confirmed) {
        fullPatch.status = "confirmado";
        fullPatch.confirmed_at = new Date().toISOString();
      } else if (patch.invite_sent) {
        fullPatch.status = "solicitado";
      }
      const { data, error } = await client
        .from("otimizacao_google_access")
        .upsert(fullPatch, { onConflict: "project_id" })
        .select("*").single();
      if (error) return { data: null, configured: true, error: error.message };
      const access = data as OtimizacaoAccessRow;
      if (access.manager_confirmed &&
          ["aguardando_acesso_google", "onboarding_pendente", "aguardando_dados"].includes(project.status)) {
        await client.from("otimizacao_google_projects")
          .update({ status: "auditoria_em_andamento" }).eq("id", project.id);
      }
      await recordEvent(client, project.id, "acesso_google_atualizado", {
        status: access.status, gerenciador_confirmado: access.manager_confirmed,
      });
      const warning = await enqueueSync(client, project, "acesso_google_atualizado", "crm", {
        acesso_status: access.status,
        gerenciador_confirmado: access.manager_confirmed,
      });
      return { data: access, configured: true, warning };
    },

    saveAudit: async (
      project: OtimizacaoProjectRow,
      input: {
        criteria: Record<string, string>;
        priorities: string;
        competitors: string;
        metrics: Record<string, unknown>;
        notes: string;
      },
    ): Promise<OtimizacaoResult<OtimizacaoAuditRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const profileId = await currentProfileId(client);
      const score = auditScore(input.criteria);
      const { data, error } = await client
        .from("otimizacao_google_audits")
        .upsert({
          project_id: project.id,
          criteria: input.criteria,
          score,
          priorities: input.priorities || null,
          competitors: input.competitors || null,
          metrics: input.metrics,
          notes: input.notes || null,
          audited_by: profileId,
          audited_at: new Date().toISOString(),
        }, { onConflict: "project_id" })
        .select("*").single();
      if (error) return { data: null, configured: true, error: error.message };
      if (["auditoria_em_andamento", "aguardando_acesso_google"].includes(project.status)) {
        await client.from("otimizacao_google_projects")
          .update({ status: "otimizacao_em_andamento" }).eq("id", project.id);
      }
      await recordEvent(client, project.id, "auditoria_registrada", { nota: score });
      const warning = await enqueueSync(client, project, "auditoria_registrada", "crm", {
        nota_auditoria: score, prioridades: input.priorities,
      });
      return { data: data as OtimizacaoAuditRow, configured: true, warning };
    },

    setChecklistItem: async (
      project: OtimizacaoProjectRow,
      item: OtimizacaoChecklistRow,
      patch: { status?: string; evidence_url?: string | null; note?: string | null; due_date?: string | null },
    ): Promise<OtimizacaoResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const profileId = await currentProfileId(client);
      const status = patch.status ?? item.status;
      const { error } = await client
        .from("otimizacao_google_checklist")
        .update({
          ...patch,
          completed_by: status === "concluida" ? profileId : null,
          completed_at: status === "concluida" ? new Date().toISOString() : null,
        })
        .eq("id", item.id);
      if (error) return { data: null, configured: true, error: error.message };
      await recordEvent(client, project.id, "checklist_atualizada", {
        item: item.item_key, status,
      });
      const warning = await enqueueSync(client, project, "checklist_atualizada", "crm", {
        item: item.label, status,
      });
      return { data: null, configured: true, warning };
    },

    addFile: async (
      project: OtimizacaoProjectRow,
      input: { kind: string; folderKey?: string; title: string; url: string; note?: string },
    ): Promise<OtimizacaoResult<OtimizacaoFileRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const profileId = await currentProfileId(client);
      const { data, error } = await client
        .from("otimizacao_google_files")
        .insert({
          project_id: project.id, kind: input.kind,
          folder_key: input.folderKey || null, title: input.title,
          url: input.url, note: input.note || null, created_by: profileId,
        })
        .select("*").single();
      if (error) return { data: null, configured: true, error: error.message };
      await recordEvent(client, project.id, "arquivo_adicionado", {
        tipo: input.kind, titulo: input.title,
      });
      const warning = await enqueueSync(client, project, "arquivo_adicionado", "crm", {
        arquivo_tipo: input.kind, arquivo_titulo: input.title, arquivo_url: input.url,
      });
      return { data: data as OtimizacaoFileRow, configured: true, warning };
    },

    addPendencia: async (
      project: OtimizacaoProjectRow,
      input: { kind: string; description: string; fileUrl?: string; urgency: string },
    ): Promise<OtimizacaoResult<OtimizacaoPendenciaRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const profileId = await currentProfileId(client);
      const { data, error } = await client
        .from("otimizacao_google_pendencias")
        .insert({
          project_id: project.id, kind: input.kind, description: input.description,
          file_url: input.fileUrl || null, urgency: input.urgency, created_by: profileId,
        })
        .select("*").single();
      if (error) return { data: null, configured: true, error: error.message };
      await recordEvent(client, project.id, "pendencia_aberta", { tipo: input.kind });
      return { data: data as OtimizacaoPendenciaRow, configured: true };
    },

    resolvePendencia: async (pendencia: OtimizacaoPendenciaRow): Promise<OtimizacaoResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const { error } = await client
        .from("otimizacao_google_pendencias")
        .update({ status: "resolvida", resolved_at: new Date().toISOString() })
        .eq("id", pendencia.id);
      if (error) return { data: null, configured: true, error: error.message };
      return { data: null, configured: true };
    },

    /** Diagnóstico/textos/relatório em Markdown versionado. */
    saveReport: async (
      project: OtimizacaoProjectRow,
      kind: "diagnostico" | "textos_base" | "relatorio_final" | "relatorio_mensal",
      title: string,
      content: string,
    ): Promise<OtimizacaoResult<OtimizacaoReportRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const profileId = await currentProfileId(client);
      const { data: existing } = await client
        .from("otimizacao_google_reports").select("version")
        .eq("project_id", project.id).eq("kind", kind);
      const version = Math.max(0, ...(existing ?? []).map((r) => r.version)) + 1;
      const { data, error } = await client
        .from("otimizacao_google_reports")
        .insert({
          project_id: project.id, kind, title, content, version, created_by: profileId,
        })
        .select("*").single();
      if (error) return { data: null, configured: true, error: error.message };
      await recordEvent(client, project.id, "documento_gerado", { tipo: kind, versao: version });
      const warning = await enqueueSync(client, project, "documento_gerado", "crm", {
        documento_tipo: kind, documento_versao: version,
      });
      return { data: data as OtimizacaoReportRow, configured: true, warning };
    },

    // ------------------------------------------------ mensal recorrente
    ensureMonthlyTasks: async (
      project: OtimizacaoProjectRow,
      period = currentPeriod(),
    ): Promise<OtimizacaoResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const dueDay = project.monthly_day ?? 10;
      const dueDate = `${period}-${String(Math.min(dueDay, 28)).padStart(2, "0")}`;
      const { error } = await client
        .from("otimizacao_google_monthly_tasks")
        .upsert(
          MONTHLY_TASKS.map((task) => ({
            project_id: project.id, period, item_key: task.key,
            label: task.label, due_date: dueDate,
          })),
          { onConflict: "project_id,period,item_key", ignoreDuplicates: true },
        );
      if (error) return { data: null, configured: true, error: error.message };
      await recordEvent(client, project.id, "tarefas_mensais_geradas", { periodo: period });
      return { data: null, configured: true };
    },

    setMonthlyTask: async (
      project: OtimizacaoProjectRow,
      task: OtimizacaoMonthlyTaskRow,
      patch: { status?: string; evidence_url?: string | null; note?: string | null },
    ): Promise<OtimizacaoResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const profileId = await currentProfileId(client);
      const status = patch.status ?? task.status;
      const { error } = await client
        .from("otimizacao_google_monthly_tasks")
        .update({
          ...patch,
          completed_by: status === "concluida" ? profileId : null,
          completed_at: status === "concluida" ? new Date().toISOString() : null,
        })
        .eq("id", task.id);
      if (error) return { data: null, configured: true, error: error.message };
      await recordEvent(client, project.id, "tarefa_mensal_atualizada", {
        periodo: task.period, item: task.item_key, status,
      });
      return { data: null, configured: true };
    },

    /** Cobrança do mês (histórico) + job para a planilha financeira. */
    upsertMonthlyCharge: async (
      project: OtimizacaoProjectRow,
      input: {
        period: string; amount: number; dueDate?: string | null;
        method?: string | null; paymentLink?: string | null; status: string;
      },
    ): Promise<OtimizacaoResult<OtimizacaoMonthlyChargeRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const { data, error } = await client
        .from("otimizacao_google_monthly_charges")
        .upsert({
          project_id: project.id,
          period: input.period,
          amount: input.amount,
          due_date: input.dueDate || null,
          method: input.method || null,
          payment_link: input.paymentLink || null,
          status: input.status,
          paid_at: input.status === "pago" ? new Date().toISOString() : null,
        }, { onConflict: "project_id,period" })
        .select("*").single();
      if (error) return { data: null, configured: true, error: error.message };
      await recordEvent(client, project.id, "cobranca_mensal", {
        periodo: input.period, valor: input.amount, status: input.status,
      });
      const warning = await enqueueSync(client, project, "cobranca_mensal", "financeiro", {
        periodo: input.period, valor_mensal: input.amount, status_cobranca: input.status,
      });
      return { data: data as OtimizacaoMonthlyChargeRow, configured: true, warning };
    },
  };
}

export type OtimizacaoData = ReturnType<typeof createOtimizacaoData>;
