import { formatBRL } from "@/lib/domain/products";
import { activityActionLabel } from "@/lib/domain/activities";
import { displayLabel } from "@/lib/domain/display-text";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import type { ModuleResult } from "./modules.ts";
import { refreshContractDocument } from "./contractDocument";
import {
  amountToCents, centsToAmount, proposalTotals, slaDueAt,
  type ProposalItemInput,
} from "@/lib/domain/operations";

/**
 * Camada de dados da Fase 2 (fluxo operacional). Tudo no Supabase real,
 * com RLS por permissão granular e RPCs transacionais da migration 034.
 * Sem cliente configurado: leitura vazia honesta, escrita com erro claro.
 * Antes da migration 034 ser aplicada, as telas mostram o erro real do
 * banco (tabela inexistente) — nada é simulado.
 */

const NOT_CONFIGURED =
  "Conexão não configurada neste ambiente: nada foi lido nem salvo.";

export interface OpsClientRow {
  id: string; lead_id: string | null; company_name: string;
  legal_name: string | null; document: string | null;
  contact_name: string | null; email: string | null; phone: string | null;
  address: string | null; city: string | null; state: string | null;
  status: string; notes: string | null; last_contact_at: string | null;
  created_at: string;
}
export interface ClientContactRow {
  id: string; client_id: string; name: string; role: string | null;
  email: string | null; phone: string | null; is_primary: boolean;
}
export interface LeadOptionRow {
  id: string; company_name: string; niche: string | null;
  city: string | null; state: string | null; status: string;
  email: string | null; phone: string | null; last_contact_at: string | null;
}
export interface ProposalRow {
  id: string; number: string; client_id: string | null;
  lead_id: string | null; title: string; status: string;
  valid_until: string | null; subtotal_amount: number;
  discount_amount: number; total_amount: number; conditions: string | null;
  notes: string | null; converted_contract_id: string | null;
  created_at: string; updated_at: string;
}
export interface ProposalItemRow {
  id: string; proposal_id: string; name: string;
  description: string | null; quantity: number; unit_amount: number;
  discount_amount: number; sort_order: number;
}
export interface OnboardingTemplateRow {
  id: string; service_type: string; name: string; is_active: boolean;
}
export interface OnboardingTemplateItemRow {
  id: string; template_id: string; label: string; kind: string;
  required: boolean; default_due_days: number; sort_order: number;
}
export interface OnboardingRow {
  id: string; client_id: string; contract_id: string | null;
  template_id: string | null; service_type: string; status: string;
  owner_person_id: string | null; due_on: string | null;
  project_id: string | null; created_at: string;
}
export interface OnboardingItemRow {
  id: string; onboarding_id: string; label: string; kind: string;
  required: boolean; status: string; owner_person_id: string | null;
  due_on: string | null; note: string | null;
  attachment_url: string | null; sort_order: number;
}
export interface TaskRow {
  id: string; title: string; description: string | null; status: string;
  priority: string; assignee_person_id: string | null;
  client_id: string | null; project_id: string | null;
  contract_id: string | null; parent_task_id: string | null;
  due_at: string | null; completed_at: string | null; created_at: string;
}
export interface TaskCommentRow {
  id: string; task_id: string; body: string; created_at: string;
}
export interface TaskAttachmentRow {
  id: string; task_id: string; name: string; url: string;
}
export interface DeliverableRow {
  id: string; project_id: string; client_id: string | null; title: string;
  description: string | null; version: number; status: string;
  url: string | null; owner_person_id: string | null;
  due_on: string | null; decision_comment: string | null;
  decided_at: string | null; created_at: string;
}
export interface TicketRow {
  id: string; number: string; client_id: string;
  project_id: string | null; service_label: string | null;
  category: string; priority: string; status: string;
  assignee_person_id: string | null; subject: string;
  description: string | null; sla_due_at: string | null;
  resolved_at: string | null; resolution: string | null;
  created_at: string;
}
export interface TicketMessageRow {
  id: string; ticket_id: string; body: string; is_internal: boolean;
  created_at: string;
}
export interface OpportunityRow {
  id: string; client_id: string; contract_id: string | null; kind: string;
  title: string; justification: string; estimated_amount: number | null;
  status: string; owner_person_id: string | null; due_on: string | null;
  result: string | null; created_at: string;
}
export interface SlaRow { priority: string; hours: number }

export function createOperationsData(
  client: SupabaseClient | null = createClient(),
) {
  const configured = client !== null;

  async function list<T>(
    table: string, columns: string, order = "created_at",
    ascending = false,
  ): Promise<ModuleResult<T[]>> {
    if (!client) return { data: [], configured: false };
    const ordered = client.from(table).select(columns).order(order, { ascending });
    // Datas iguais desempatam pelo id, para o item não trocar de página ao salvar.
    const { data, error } = await (columns.startsWith("id,") ? ordered.order("id") : ordered)
      .limit(1000);
    if (error) return { data: [], configured: true, error: error.message };
    return { data: (data ?? []) as T[], configured: true };
  }

  async function currentProfileId(): Promise<string | null> {
    if (!client) return null;
    const { data } = await client.auth.getUser();
    return data.user?.id ?? null;
  }

  async function mutate<T>(
    run: () => PromiseLike<{ data: T | null; error: { message: string } | null }>,
  ): Promise<ModuleResult<T | null>> {
    if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
    const { data, error } = await run();
    if (error) return { data: null, configured: true, error: error.message };
    return { data, configured: true };
  }

  return {
    configured,

    listOpsClients: () => list<OpsClientRow>("clients",
      "id,lead_id,company_name,legal_name,document,contact_name,email,phone,address,city,state,status,notes,last_contact_at,created_at"),
    listClientContacts: () => list<ClientContactRow>("client_contacts",
      "id,client_id,name,role,email,phone,is_primary", "name", true),
    listLeadOptions: async (): Promise<ModuleResult<LeadOptionRow[]>> => {
      if (!client) return { data: [], configured: false };
      const { data, error } = await client.from("leads")
        .select("id,company_name,niche,city,state,status,email,phone,last_contact_at")
        .not("status", "in", "(arquivado,nunca_abordar,bloqueado)")
        .order("company_name").limit(1000);
      if (error) return { data: [], configured: true, error: error.message };
      return { data: (data ?? []) as LeadOptionRow[], configured: true };
    },
    createClient: async (input: {
      companyName: string; document?: string; contactName?: string;
      email?: string; phone?: string; city?: string; state?: string;
    }) => mutate<OpsClientRow>(() => client!.from("clients").insert({
      company_name: input.companyName, document: input.document || null,
      contact_name: input.contactName || null, email: input.email || null,
      phone: input.phone || null, city: input.city || null,
      state: input.state || null,
    }).select("*").single()),
    updateClient: async (id: string, patch: Record<string, unknown>) =>
      mutate<OpsClientRow>(() => client!.from("clients").update(patch)
        .eq("id", id).select("*").single()),
    createContact: async (input: {
      clientId: string; name: string; role?: string; email?: string;
      phone?: string; isPrimary?: boolean;
    }) => mutate<ClientContactRow>(() => client!.from("client_contacts").insert({
      client_id: input.clientId, name: input.name, role: input.role || null,
      email: input.email || null, phone: input.phone || null,
      is_primary: Boolean(input.isPrimary),
    }).select("*").single()),
    convertLead: async (leadId: string, clientId?: string | null,
      confirmDuplicate = false) =>
      mutate<OpsClientRow>(() => client!.rpc("convert_lead_to_client", {
        p_lead_id: leadId, p_client_id: clientId ?? null,
        p_confirm_duplicate: confirmDuplicate,
      })),

    listProposals: () => list<ProposalRow>("proposals",
      "id,number,client_id,lead_id,title,status,valid_until,subtotal_amount,discount_amount,total_amount,conditions,notes,converted_contract_id,created_at,updated_at"),
    listProposalItems: () => list<ProposalItemRow>("proposal_items",
      "id,proposal_id,name,description,quantity,unit_amount,discount_amount,sort_order",
      "sort_order", true),

    /** Cria ou atualiza proposta + itens; totais recalculados em centavos. */
    saveProposal: async (input: {
      id?: string; clientId?: string | null; leadId?: string | null;
      title: string; validUntil?: string | null; conditions?: string;
      notes?: string; discountCents?: number;
      items: ProposalItemInput[];
    }): Promise<ModuleResult<ProposalRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const totals = proposalTotals(input.items, input.discountCents ?? 0);
      const profileId = await currentProfileId();
      const values = {
        client_id: input.clientId ?? null, lead_id: input.leadId ?? null,
        title: input.title, valid_until: input.validUntil || null,
        subtotal_amount: centsToAmount(totals.subtotalCents),
        discount_amount: centsToAmount(totals.discountCents),
        total_amount: centsToAmount(totals.totalCents),
        conditions: input.conditions || null, notes: input.notes || null,
        discount_authorized_by: totals.discountCents > 0 ? profileId : null,
      };
      let proposal: ProposalRow;
      if (input.id) {
        const { data, error } = await client.from("proposals")
          .update(values).eq("id", input.id).select("*").single();
        if (error) return { data: null, configured: true, error: error.message };
        proposal = data as ProposalRow;
        const { error: deleteError } = await client.from("proposal_items")
          .delete().eq("proposal_id", input.id);
        if (deleteError) {
          return { data: proposal, configured: true, error: deleteError.message };
        }
      } else {
        const { data, error } = await client.from("proposals")
          .insert({ ...values, created_by: profileId }).select("*").single();
        if (error) return { data: null, configured: true, error: error.message };
        proposal = data as ProposalRow;
      }
      const { error: itemsError } = await client.from("proposal_items").insert(
        input.items.map((item, index) => ({
          proposal_id: proposal.id, name: item.name,
          description: item.description || null, quantity: item.quantity,
          unit_amount: centsToAmount(item.unitAmountCents),
          discount_amount: centsToAmount(item.discountCents ?? 0),
          sort_order: index,
        })));
      if (itemsError) {
        return { data: proposal, configured: true, error: itemsError.message };
      }
      return { data: proposal, configured: true };
    },

    setProposalStatus: async (id: string, status: string) =>
      mutate<ProposalRow>(() => client!.from("proposals").update({
        status,
        sent_at: status === "enviada" ? new Date().toISOString() : undefined,
        decided_at: ["aprovada", "recusada"].includes(status)
          ? new Date().toISOString() : undefined,
      }).eq("id", id).select("*").single()),

    duplicateProposal: async (
      proposal: ProposalRow, items: ProposalItemRow[],
    ): Promise<ModuleResult<ProposalRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const profileId = await currentProfileId();
      const { data, error } = await client.from("proposals").insert({
        client_id: proposal.client_id, lead_id: proposal.lead_id,
        title: `${proposal.title} (cópia)`, status: "rascunho",
        valid_until: proposal.valid_until,
        subtotal_amount: proposal.subtotal_amount,
        discount_amount: proposal.discount_amount,
        total_amount: proposal.total_amount,
        conditions: proposal.conditions, notes: proposal.notes,
        created_by: profileId,
      }).select("*").single();
      if (error) return { data: null, configured: true, error: error.message };
      const copy = data as ProposalRow;
      const { error: itemsError } = await client.from("proposal_items").insert(
        items.map((item) => ({
          proposal_id: copy.id, name: item.name,
          description: item.description, quantity: item.quantity,
          unit_amount: item.unit_amount,
          discount_amount: item.discount_amount, sort_order: item.sort_order,
        })));
      if (itemsError) return { data: copy, configured: true, error: itemsError.message };
      return { data: copy, configured: true };
    },

    convertProposal: async (proposalId: string) => {
      const result = await mutate<{ id: string; sold_by: string | null }>(() => client!.rpc(
        "convert_proposal_to_contract", { p_proposal_id: proposalId }));
      const contract = result.data;
      if (result.error || !contract || !client) return result;
      // Quem converte é quem vendeu, quando ainda não há vendedor.
      if (!contract.sold_by) {
        const { data: auth } = await client.auth.getUser();
        const { data: person } = auth.user ? await client.from("people")
          .select("id").eq("profile_id", auth.user.id).maybeSingle() : { data: null };
        if (person) {
          await client.from("contracts").update({ sold_by: person.id }).eq("id", contract.id);
        }
      }
      const document = await refreshContractDocument(client, contract.id);
      return document.error !== undefined
        ? { ...result, error: `Contrato criado, mas montar o texto completo falhou: ${document.error}` }
        : result;
    },

    generateBilling: async (input: {
      contractId: string; method: string; gateway?: string | null;
      installments: number; firstDue: string; paymentLink?: string | null;
      chargeAmount?: number | null;
    }) => mutate<number>(() => client!.rpc("generate_contract_billing", {
      p_contract_id: input.contractId, p_payment_method: input.method,
      p_gateway: input.gateway ?? null, p_installments: input.installments,
      p_first_due: input.firstDue, p_payment_link: input.paymentLink ?? null,
      p_charge_amount: input.chargeAmount ?? null,
    })),

    listOnboardingTemplates: () => list<OnboardingTemplateRow>(
      "onboarding_templates", "id,service_type,name,is_active", "name", true),
    listOnboardingTemplateItems: () => list<OnboardingTemplateItemRow>(
      "onboarding_template_items",
      "id,template_id,label,kind,required,default_due_days,sort_order",
      "sort_order", true),
    listOnboardings: () => list<OnboardingRow>("onboardings",
      "id,client_id,contract_id,template_id,service_type,status,owner_person_id,due_on,project_id,created_at"),
    listOnboardingItems: () => list<OnboardingItemRow>("onboarding_items",
      "id,onboarding_id,label,kind,required,status,owner_person_id,due_on,note,attachment_url,sort_order",
      "sort_order", true),

    startOnboarding: async (input: {
      clientId: string; contractId?: string | null;
      template: OnboardingTemplateRow;
      templateItems: OnboardingTemplateItemRow[];
      ownerPersonId?: string | null;
    }): Promise<ModuleResult<OnboardingRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const profileId = await currentProfileId();
      const { data, error } = await client.from("onboardings").insert({
        client_id: input.clientId, contract_id: input.contractId ?? null,
        template_id: input.template.id,
        service_type: input.template.service_type, status: "em_andamento",
        owner_person_id: input.ownerPersonId ?? null, created_by: profileId,
      }).select("*").single();
      if (error) return { data: null, configured: true, error: error.message };
      const onboarding = data as OnboardingRow;
      const today = new Date();
      const { error: itemsError } = await client.from("onboarding_items").insert(
        input.templateItems.map((item) => {
          const due = new Date(today);
          due.setDate(due.getDate() + item.default_due_days);
          return {
            onboarding_id: onboarding.id, label: item.label, kind: item.kind,
            required: item.required, status: "pendente",
            owner_person_id: input.ownerPersonId ?? null,
            due_on: due.toISOString().slice(0, 10),
            sort_order: item.sort_order,
          };
        }));
      if (itemsError) {
        return { data: onboarding, configured: true, error: itemsError.message };
      }
      return { data: onboarding, configured: true };
    },

    setOnboardingItem: async (id: string, patch: Record<string, unknown>) =>
      mutate<OnboardingItemRow>(() => client!.from("onboarding_items")
        .update(patch).eq("id", id).select("*").single()),
    completeOnboarding: async (id: string) =>
      mutate<OnboardingRow>(() => client!.rpc("complete_onboarding", {
        p_onboarding_id: id,
      })),

    listTasks: () => list<TaskRow>("tasks",
      "id,title,description,status,priority,assignee_person_id,client_id,project_id,contract_id,parent_task_id,due_at,completed_at,created_at",
      "due_at", true),
    listTaskComments: () => list<TaskCommentRow>("task_comments",
      "id,task_id,body,created_at", "created_at", true),
    listTaskAttachments: () => list<TaskAttachmentRow>("task_attachments",
      "id,task_id,name,url"),
    createTask: async (input: {
      title: string; description?: string; priority: string;
      assigneePersonId?: string | null; clientId?: string | null;
      projectId?: string | null; parentTaskId?: string | null;
      dueAt?: string | null;
    }) => {
      const profileId = await currentProfileId();
      return mutate<TaskRow>(() => client!.from("tasks").insert({
        title: input.title, description: input.description || null,
        priority: input.priority,
        assignee_person_id: input.assigneePersonId ?? null,
        client_id: input.clientId ?? null,
        project_id: input.projectId ?? null,
        parent_task_id: input.parentTaskId ?? null,
        due_at: input.dueAt ?? null, created_by: profileId,
      }).select("*").single());
    },
    setTaskStatus: async (id: string, status: string) =>
      mutate<TaskRow>(() => client!.from("tasks").update({
        status,
        completed_at: status === "concluida" ? new Date().toISOString() : null,
      }).eq("id", id).select("*").single()),
    addTaskComment: async (taskId: string, body: string) => {
      const profileId = await currentProfileId();
      return mutate<TaskCommentRow>(() => client!.from("task_comments")
        .insert({ task_id: taskId, body, author_profile: profileId })
        .select("*").single());
    },
    addTaskAttachment: async (taskId: string, name: string, url: string) => {
      const profileId = await currentProfileId();
      return mutate<TaskAttachmentRow>(() => client!.from("task_attachments")
        .insert({ task_id: taskId, name, url, created_by: profileId })
        .select("*").single());
    },

    listDeliverables: () => list<DeliverableRow>("deliverables",
      "id,project_id,client_id,title,description,version,status,url,owner_person_id,due_on,decision_comment,decided_at,created_at"),
    createDeliverable: async (input: {
      projectId: string; clientId?: string | null; title: string;
      description?: string; version: number; url?: string;
      ownerPersonId?: string | null; dueOn?: string | null;
    }) => {
      const profileId = await currentProfileId();
      return mutate<DeliverableRow>(() => client!.from("deliverables").insert({
        project_id: input.projectId, client_id: input.clientId ?? null,
        title: input.title, description: input.description || null,
        version: input.version, status: "em_revisao",
        url: input.url || null,
        owner_person_id: input.ownerPersonId ?? null,
        due_on: input.dueOn ?? null,
        submitted_at: new Date().toISOString(), created_by: profileId,
      }).select("*").single());
    },
    decideDeliverable: async (
      id: string, decision: string, comment: string,
    ): Promise<ModuleResult<DeliverableRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const profileId = await currentProfileId();
      const { data, error } = await client.from("deliverables").update({
        status: decision, decision_comment: comment || null,
        decided_at: new Date().toISOString(), decided_by: profileId,
      }).eq("id", id).select("*").single();
      if (error) return { data: null, configured: true, error: error.message };
      const { error: logError } = await client.from("approval_decisions")
        .insert({
          deliverable_id: id, decision, comment: comment || null,
          actor_profile: profileId,
        });
      return {
        data: data as DeliverableRow, configured: true,
        warning: logError ? `Decisão gravada, histórico falhou: ${logError.message}` : undefined,
      };
    },
    closeProject: async (projectId: string) =>
      mutate<{ id: string }>(() => client!.rpc(
        "close_project_start_after_sales", { p_project_id: projectId })),

    listSlaPolicies: () => list<SlaRow>("support_sla_policies",
      "priority,hours", "priority", true),
    listTickets: () => list<TicketRow>("support_tickets",
      "id,number,client_id,project_id,service_label,category,priority,status,assignee_person_id,subject,description,sla_due_at,resolved_at,resolution,created_at"),
    listTicketMessages: () => list<TicketMessageRow>("support_messages",
      "id,ticket_id,body,is_internal,created_at", "created_at", true),
    createTicket: async (input: {
      clientId: string; projectId?: string | null; serviceLabel?: string;
      category: string; priority: string; subject: string;
      description?: string; assigneePersonId?: string | null;
      slaHours: Record<string, number>;
    }) => {
      const profileId = await currentProfileId();
      const now = new Date().toISOString();
      return mutate<TicketRow>(() => client!.from("support_tickets").insert({
        client_id: input.clientId, project_id: input.projectId ?? null,
        service_label: input.serviceLabel || null, category: input.category,
        priority: input.priority, subject: input.subject,
        description: input.description || null,
        assignee_person_id: input.assigneePersonId ?? null,
        sla_due_at: slaDueAt(now, input.priority, input.slaHours),
        created_by: profileId,
      }).select("*").single());
    },
    setTicketStatus: async (
      id: string, status: string, resolution?: string,
    ) => mutate<TicketRow>(() => client!.from("support_tickets").update({
      status, resolution: resolution || undefined,
      resolved_at: status === "resolvido" ? new Date().toISOString() : undefined,
    }).eq("id", id).select("*").single()),
    addTicketMessage: async (ticketId: string, body: string) => {
      const profileId = await currentProfileId();
      const result = await mutate<TicketMessageRow>(() =>
        client!.from("support_messages").insert({
          ticket_id: ticketId, body, author_profile: profileId,
          is_internal: true,
        }).select("*").single());
      if (!result.error && client) {
        await client.from("support_tickets")
          .update({ first_response_at: new Date().toISOString() })
          .eq("id", ticketId).is("first_response_at", null);
      }
      return result;
    },
    addTicketAttachment: async (ticketId: string, name: string, url: string) => {
      const profileId = await currentProfileId();
      return mutate<{ id: string }>(() => client!.from("support_attachments")
        .insert({ ticket_id: ticketId, name, url, created_by: profileId })
        .select("id").single());
    },

    listOpportunities: () => list<OpportunityRow>("opportunities",
      "id,client_id,contract_id,kind,title,justification,estimated_amount,status,owner_person_id,due_on,result,created_at"),
    createOpportunity: async (input: {
      clientId: string; kind: string; title: string;
      justification: string; estimatedAmount?: number | null;
      ownerPersonId?: string | null; dueOn?: string | null;
    }) => {
      const profileId = await currentProfileId();
      return mutate<OpportunityRow>(() => client!.from("opportunities").insert({
        client_id: input.clientId, kind: input.kind, title: input.title,
        justification: input.justification,
        estimated_amount: input.estimatedAmount ?? null,
        owner_person_id: input.ownerPersonId ?? null,
        due_on: input.dueOn ?? null, created_by: profileId,
      }).select("*").single());
    },
    setOpportunityStatus: async (
      id: string, status: string, result?: string,
    ) => mutate<OpportunityRow>(() => client!.from("opportunities")
      .update({ status, result: result || undefined })
      .eq("id", id).select("*").single()),

    /** Linha do tempo do cliente: eventos reais de várias fontes. */
    clientTimeline: async (clientId: string, leadId: string | null) => {
      if (!client) return { data: [], configured: false };
      const events: {
        id: string; at: string; kind: string; title: string;
        detail?: string | null;
      }[] = [];
      const [audit, proposals, contracts, projects, tickets, payments] =
        await Promise.all([
          client.from("audit_log")
            .select("id,action,entity,entity_id,created_at")
            .eq("entity", "clients").eq("entity_id", clientId)
            .order("created_at", { ascending: false }).limit(50),
          client.from("proposals").select("id,number,status,created_at")
            .eq("client_id", clientId),
          client.from("contracts").select("id,status,total_amount,created_at")
            .eq("client_id", clientId),
          client.from("projects").select("id,name,status,created_at")
            .eq("client_id", clientId),
          client.from("support_tickets")
            .select("id,number,subject,status,created_at")
            .eq("client_id", clientId),
          client.from("payments")
            .select("id,amount,status,due_date,paid_at,created_at")
            .eq("client_id", clientId),
        ]);
      for (const row of audit.data ?? []) {
        events.push({
          id: `audit:${row.id}`, at: row.created_at, kind: "cliente",
          title: `Cliente: ${activityActionLabel(row.action)}`,
        });
      }
      for (const row of proposals.data ?? []) {
        events.push({
          id: `proposal:${row.id}`, at: row.created_at, kind: "proposta",
          title: `Proposta ${row.number}`, detail: displayLabel(row.status),
        });
      }
      for (const row of contracts.data ?? []) {
        events.push({
          id: `contract:${row.id}`, at: row.created_at, kind: "contrato",
          title: "Contrato", detail: displayLabel(row.status),
        });
      }
      for (const row of projects.data ?? []) {
        events.push({
          id: `project:${row.id}`, at: row.created_at, kind: "projeto",
          title: `Projeto ${row.name}`, detail: displayLabel(row.status),
        });
      }
      for (const row of tickets.data ?? []) {
        events.push({
          id: `ticket:${row.id}`, at: row.created_at, kind: "chamado",
          title: `Chamado ${row.number} — ${row.subject}`,
          detail: displayLabel(row.status),
        });
      }
      for (const row of payments.data ?? []) {
        events.push({
          id: `payment:${row.id}`, at: row.paid_at ?? row.created_at,
          kind: "pagamento",
          title: `Pagamento ${displayLabel(row.status).toLowerCase()}`,
          detail: formatBRL(row.amount),
        });
      }
      if (leadId) {
        const { data: leadEvents } = await client.from("lead_events")
          .select("id,event_type,created_at").eq("lead_id", leadId)
          .order("created_at", { ascending: false }).limit(50);
        for (const row of leadEvents ?? []) {
          events.push({
            id: `lead:${row.id}`, at: row.created_at, kind: "lead",
            title: `Lead: ${row.event_type}`,
          });
        }
      }
      return { data: events, configured: true };
    },
  };
}

export type OperationsData = ReturnType<typeof createOperationsData>;
export { amountToCents };
