import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import {
  CHECKLIST_ITEMS, parseStudioBrief, validateReferenceInput,
  type ReferenceInput, type StudioBriefData, type StudioClientRow,
  type StudioContractRow, type StudioLeadRow, type StudioPaymentRow,
  type StudioProjectRow, type StudioReference,
} from "@/lib/domain/studio";
import { nextProjectMarkdownVersion } from "@/lib/domain/modules";
import type { ChecklistRow, MarkdownRow, ModuleResult } from "./modules";

/**
 * Dados do Studio interligado: clientes vindos de lead interessado,
 * contrato e pagamento; página inteira do projeto com briefing persistido;
 * referências por nicho registradas manualmente com licença verificada.
 * Erros exibidos nunca citam o provedor do banco.
 */

const NOT_CONFIGURED = "Sistema não conectado neste ambiente: nada foi lido nem salvo.";

export function studioErrorMessage(message: string): string {
  return message.replace(/supabase/gi, "sistema");
}

const fail = <T>(data: T, message: string): ModuleResult<T> =>
  ({ data, configured: true, error: studioErrorMessage(message) });

export interface StudioHomeData {
  leads: StudioLeadRow[];
  clients: StudioClientRow[];
  contracts: StudioContractRow[];
  payments: StudioPaymentRow[];
  projects: (StudioProjectRow & { brief: StudioBriefData })[];
  references: StudioReference[];
}

export interface StudioProjectData {
  project: StudioProjectRow & { brief: StudioBriefData; created_at: string; updated_at: string };
  client: StudioClientRow | null;
  lead: StudioLeadRow | null;
  contract: StudioContractRow | null;
  payments: StudioPaymentRow[];
  references: StudioReference[];
  markdowns: MarkdownRow[];
  checklist: ChecklistRow[];
  briefPersisted: boolean;
}

const PROJECT_COLUMNS =
  "id,client_id,lead_id,contract_id,name,niche,status,product,reference_repo,reference_license";
const REFERENCE_COLUMNS =
  "id,niche,category,repo_url,license,license_verified,demo_url,tech,kind,visual_verified,notes,created_at";

export function createStudioData(client: SupabaseClient | null = createClient()) {
  const configured = client !== null;

  async function select<T>(table: string, columns: string): Promise<ModuleResult<T[]>> {
    if (!client) return { data: [], configured: false };
    const { data, error } = await client.from(table).select(columns)
      .order("created_at", { ascending: false }).limit(1000);
    if (error) return fail([], error.message);
    return { data: (data ?? []) as T[], configured: true };
  }

  /** Briefings por projeto; antes da migration 010, devolve vazio honesto. */
  async function loadBriefs(): Promise<{ briefs: Map<string, StudioBriefData>; persisted: boolean }> {
    const briefs = new Map<string, StudioBriefData>();
    if (!client) return { briefs, persisted: false };
    const { data, error } = await client.from("projects").select("id,brief").limit(1000);
    if (error) return { briefs, persisted: false };
    for (const row of data ?? []) briefs.set(row.id, parseStudioBrief(row.brief));
    return { briefs, persisted: true };
  }

  return {
    configured,

    loadHome: async (): Promise<ModuleResult<StudioHomeData>> => {
      const empty: StudioHomeData = {
        leads: [], clients: [], contracts: [], payments: [], projects: [], references: [],
      };
      if (!client) return { data: empty, configured: false };
      const [leads, clients, contracts, payments, projects, references, briefResult] =
        await Promise.all([
          (async (): Promise<ModuleResult<StudioLeadRow[]>> => {
            const { data, error } = await client.from("leads")
              .select("id,company_name,niche,city,state,phone,email,instagram_url,status,source,address,website,other_links,pain,notes")
              .in("status", ["interessado", "em_negociacao", "fechado"])
              .order("company_name").limit(1000);
            if (error) return fail([], error.message);
            return { data: (data ?? []) as StudioLeadRow[], configured: true };
          })(),
          select<StudioClientRow>("clients",
            "id,lead_id,company_name,email,phone,city,state,status"),
          select<StudioContractRow>("contracts",
            "id,lead_id,client_id,services,total_amount,status,city,created_at,payment_method,installments,deadline,terms,domain_years"),
          // Pagamento só é visível para papéis financeiros (RLS); para os
          // demais volta vazio e a tela diz "sem pagamento registrado".
          select<StudioPaymentRow>("payments",
            "id,project_id,client_id,amount,status,created_at"),
          select<StudioProjectRow>("projects", PROJECT_COLUMNS),
          select<StudioReference>("github_references", REFERENCE_COLUMNS),
          loadBriefs(),
        ]);
      const error = leads.error ?? clients.error ?? contracts.error
        ?? projects.error ?? references.error;
      return {
        configured: true,
        error,
        data: {
          leads: leads.data, clients: clients.data, contracts: contracts.data,
          payments: payments.data,
          projects: projects.data.map((p) => ({
            ...p, brief: briefResult.briefs.get(p.id) ?? parseStudioBrief(null),
          })),
          references: references.data,
        },
      };
    },

    loadProject: async (projectId: string): Promise<ModuleResult<StudioProjectData | null>> => {
      if (!client) return { data: null, configured: false };
      const { data: project, error } = await client.from("projects")
        .select(`${PROJECT_COLUMNS},created_at,updated_at`).eq("id", projectId).maybeSingle();
      if (error) return fail(null, error.message);
      if (!project) return { data: null, configured: true, error: "Projeto não encontrado." };
      const row = project as StudioProjectRow & { created_at: string; updated_at: string };

      const briefResult = await loadBriefs();
      const [clientRow, leadRow, contractRow, payments, references, markdowns, checklist] =
        await Promise.all([
          row.client_id
            ? client.from("clients")
              .select("id,lead_id,company_name,email,phone,city,state,status")
              .eq("id", row.client_id).maybeSingle()
            : Promise.resolve({ data: null, error: null }),
          row.lead_id
            ? client.from("leads")
              .select("id,company_name,niche,city,state,phone,email,instagram_url,status,source,address,website,other_links,pain,notes")
              .eq("id", row.lead_id).maybeSingle()
            : Promise.resolve({ data: null, error: null }),
          row.contract_id
            ? client.from("contracts")
              .select("id,lead_id,client_id,services,total_amount,status,city,created_at,payment_method,installments,deadline,terms,domain_years")
              .eq("id", row.contract_id).maybeSingle()
            : Promise.resolve({ data: null, error: null }),
          (async () => {
            const byProject = await client.from("payments")
              .select("id,project_id,client_id,amount,status,created_at")
              .eq("project_id", projectId);
            if (byProject.error || !row.client_id) return byProject;
            const byClient = await client.from("payments")
              .select("id,project_id,client_id,amount,status,created_at")
              .eq("client_id", row.client_id);
            if (byClient.error) return byProject;
            const seen = new Map<string, StudioPaymentRow>();
            for (const p of [...(byProject.data ?? []), ...(byClient.data ?? [])]) {
              seen.set(p.id, p as StudioPaymentRow);
            }
            return { data: [...seen.values()], error: null };
          })(),
          select<StudioReference>("github_references", REFERENCE_COLUMNS),
          (async (): Promise<ModuleResult<MarkdownRow[]>> => {
            const { data, error: mdError } = await client.from("project_markdowns")
              .select("id,project_id,kind,title,content,version,created_at")
              .eq("project_id", projectId).order("version", { ascending: false });
            if (mdError) return fail([], mdError.message);
            return { data: (data ?? []) as MarkdownRow[], configured: true };
          })(),
          (async (): Promise<ModuleResult<ChecklistRow[]>> => {
            const { data: existing, error: readError } = await client
              .from("project_checklist_items")
              .select("id,project_id,label,status,checked_by,checked_at")
              .eq("project_id", projectId).order("created_at");
            if (readError) return fail([], readError.message);
            const have = new Set((existing ?? []).map((r) => r.label));
            const missing = CHECKLIST_ITEMS.filter((label) => !have.has(label));
            if (missing.length) {
              const { error: insertError } = await client.from("project_checklist_items")
                .insert(missing.map((label) => ({ project_id: projectId, label, status: "pendente" })));
              if (insertError) return fail((existing ?? []) as ChecklistRow[], insertError.message);
              const { data: refreshed } = await client.from("project_checklist_items")
                .select("id,project_id,label,status,checked_by,checked_at")
                .eq("project_id", projectId).order("created_at");
              return { data: (refreshed ?? []) as ChecklistRow[], configured: true };
            }
            return { data: (existing ?? []) as ChecklistRow[], configured: true };
          })(),
        ]);

      return {
        configured: true,
        error: references.error ?? markdowns.error ?? checklist.error,
        data: {
          project: { ...row, brief: briefResult.briefs.get(row.id) ?? parseStudioBrief(null) },
          client: (clientRow.data as StudioClientRow | null) ?? null,
          lead: (leadRow.data as StudioLeadRow | null) ?? null,
          contract: (contractRow.data as StudioContractRow | null) ?? null,
          payments: (payments.data ?? []) as StudioPaymentRow[],
          references: references.data,
          markdowns: markdowns.data,
          checklist: checklist.data,
          briefPersisted: briefResult.persisted,
        },
      };
    },

    /**
     * "Criar site" por cliente: reaproveita o projeto já ligado ao
     * cliente/lead/contrato; sem projeto, cria um já preenchido com os
     * dados interligados e devolve o id para abrir a página inteira.
     */
    ensureProjectForClient: async (input: {
      name: string; niche: string; clientId: string | null;
      leadId: string | null; contractId: string | null;
      existingProjectId?: string | null;
    }): Promise<ModuleResult<{ id: string; created: boolean } | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      if (input.existingProjectId) {
        return { data: { id: input.existingProjectId, created: false }, configured: true };
      }
      const { data, error } = await client.from("projects").insert({
        name: input.name, client_id: input.clientId, lead_id: input.leadId,
        contract_id: input.contractId, niche: input.niche || null,
        product: "Site", status: "aguardando_criacao",
      }).select("id").single();
      if (error) return fail(null, error.message);
      return { data: { id: data.id as string, created: true }, configured: true };
    },

    createManualClientProject: async (input: {
      companyName: string; niche: string;
    }): Promise<ModuleResult<{ id: string } | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const { data: createdClient, error: clientError } = await client.from("clients")
        .insert({ company_name: input.companyName }).select("id").single();
      if (clientError) return fail(null, clientError.message);
      const { data, error } = await client.from("projects").insert({
        name: input.companyName, client_id: createdClient.id,
        niche: input.niche || null, product: "Site", status: "aguardando_criacao",
      }).select("id").single();
      if (error) return fail(null, error.message);
      return { data: { id: data.id as string }, configured: true };
    },

    saveBrief: async (
      projectId: string, brief: StudioBriefData,
      patch: { niche?: string; referenceRepo?: string | null; referenceLicense?: string | null },
    ): Promise<ModuleResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const { error } = await client.from("projects").update({
        brief,
        ...(patch.niche !== undefined ? { niche: patch.niche || null } : {}),
        ...(patch.referenceRepo !== undefined ? { reference_repo: patch.referenceRepo } : {}),
        ...(patch.referenceLicense !== undefined
          ? { reference_license: patch.referenceLicense } : {}),
      }).eq("id", projectId);
      if (error) {
        return fail(null, error.message.includes("brief")
          ? "Briefing ainda não pode ser salvo: a atualização do Studio (migration 202612160010) precisa ser aplicada."
          : error.message);
      }
      return { data: null, configured: true };
    },

    setChecklistItem: async (itemId: string, status: string): Promise<ModuleResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const { data: auth } = await client.auth.getUser();
      const { error } = await client.from("project_checklist_items").update({
        status,
        checked_by: status === "pendente" ? null : auth.user?.id ?? null,
        checked_at: status === "pendente" ? null : new Date().toISOString(),
      }).eq("id", itemId);
      if (error) return fail(null, error.message);
      return { data: null, configured: true };
    },

    /** Somente "Gerar texto Markdown": grava versão nova em project_markdowns. */
    saveMarkdown: async (
      projectId: string, title: string, content: string,
    ): Promise<ModuleResult<MarkdownRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const { data: auth } = await client.auth.getUser();
      const { data: existing, error: readError } = await client
        .from("project_markdowns").select("version")
        .eq("project_id", projectId).eq("kind", "projeto");
      if (readError) return fail(null, readError.message);
      const version = nextProjectMarkdownVersion((existing ?? []).map((r) => r.version));
      const { data, error } = await client.from("project_markdowns").insert({
        project_id: projectId, kind: "projeto", title, content, version,
        created_by: auth.user?.id ?? null,
      }).select("id,project_id,kind,title,content,version,created_at").single();
      if (error) return fail(null, error.message);
      return { data: data as MarkdownRow, configured: true };
    },

    /** Registro manual de referência por nicho, só com licença verificada. */
    registerReference: async (
      input: ReferenceInput,
    ): Promise<ModuleResult<StudioReference | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const valid = validateReferenceInput(input);
      if (!valid.ok) return { data: null, configured: true, error: valid.error };
      const { data, error } = await client.from("github_references").insert({
        niche: valid.value.niche, category: valid.value.category,
        repo_url: valid.value.repoUrl, license: valid.value.license,
        license_verified: true, kind: "especifico",
        demo_url: input.demoUrl?.trim() || null,
        tech: input.tech?.trim() || null,
        notes: input.notes?.trim() || null,
      }).select(REFERENCE_COLUMNS).single();
      if (error) {
        return fail(null, error.code === "23505"
          ? "Essa referência já está registrada para este nicho."
          : error.message);
      }
      return { data: data as StudioReference, configured: true };
    },
  };
}

export type StudioData = ReturnType<typeof createStudioData>;
