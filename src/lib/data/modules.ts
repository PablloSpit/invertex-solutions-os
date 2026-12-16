import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { CHECKLIST_ITEMS } from "@/lib/domain/studio";
import {
  nextProjectMarkdownVersion,
  parseFinanceSettings,
  summarizeStock,
  validateStockMovement,
  type FinanceSettingsValue,
} from "@/lib/domain/modules";
import type { AppRole } from "@/lib/domain/types";

/**
 * Camada de dados dos módulos Contratos, Studio, Projetos, Financeiro,
 * Estoque, Usuários e Configurações — tudo no Supabase real, com RLS.
 * Sem cliente configurado, leitura devolve vazio honesto e escrita devolve
 * erro claro. Nenhum dado fictício entra aqui.
 */

export interface ModuleResult<T> {
  data: T;
  configured: boolean;
  error?: string;
  warning?: string;
}

const NOT_CONFIGURED = "Supabase não conectado neste ambiente: nada foi lido nem salvo.";

export interface PersonOption { id: string; fullName: string; profileId: string | null }
export interface ClientRow {
  id: string; lead_id: string | null; company_name: string; email: string | null;
  phone: string | null; city: string | null; state: string | null; status: string;
  created_at: string;
}
export interface ContractRow {
  id: string; lead_id: string | null; client_id: string | null;
  services: { name: string; amount: number }[]; total_amount: number | null;
  currency: string; payment_method: string | null; gateway: string | null; payment_link: string | null; installments: number | null;
  city: string | null; deadline: string | null; markdown: string | null;
  status: string; created_by: string | null; sold_by: string | null;
  created_at: string; updated_at: string;
}
export interface ProjectRow {
  id: string; client_id: string | null; lead_id: string | null; contract_id: string | null;
  name: string; product: string | null; niche: string | null; status: string;
  reference_repo: string | null; reference_license: string | null;
  production_url: string | null; preview_url: string | null;
  created_by_person: string | null; sold_by: string | null; served_by: string | null;
  delivered_at: string | null; created_at: string; updated_at: string;
}
export interface ChecklistRow {
  id: string; project_id: string; label: string; status: string;
  checked_by: string | null; checked_at: string | null;
}
export interface MarkdownRow {
  id: string; project_id: string | null; kind: string; title: string;
  content: string; version: number; created_at: string;
}
export interface PaymentRow {
  id: string; project_id: string | null; client_id: string | null;
  amount: number; fee_amount: number; net_amount: number | null; currency: string;
  method: string | null; gateway: string | null; payment_link: string | null; installments: number | null;
  status: string; due_date: string | null; paid_at: string | null; created_at: string;
}
export interface CostRow {
  id: string; project_id: string | null; category: string; description: string | null;
  amount: number; currency: string; incurred_at: string; created_at: string;
}
export interface ProductRow {
  id: string; sku: string | null; name: string; kind: string; model: string | null;
  min_stock: number; status: string; created_at: string;
}
export interface UnitRow {
  id: string; product_id: string; batch: string | null; serial: string | null;
  uid: string | null; status: string; client_id: string | null;
  contract_id: string | null; project_id: string | null; created_at: string;
}
export interface MovementRow {
  id: string; product_id: string; unit_id: string | null; movement_type: string;
  quantity: number; note: string | null; created_at: string;
}
export interface ProfileRow {
  id: string; full_name: string | null; email: string; role: AppRole;
  status: string; created_at: string;
}
export interface InviteRow {
  id: string; email: string; role: AppRole; status: string;
  invited_by: string | null; expires_at: string; created_at: string;
}
export interface ClosedLeadOption {
  id: string; companyName: string; niche: string | null; city: string | null;
  state: string | null; status: string; email: string | null; phone: string | null;
  externalLeadId: string | null; version: number;
}

function kickSync() {
  if (typeof window !== "undefined") {
    void fetch("/api/sync/kick", { method: "POST", keepalive: true }).catch(() => undefined);
  }
}

export function createModulesData(client: SupabaseClient | null = createClient()) {
  const configured = client !== null;

  async function list<T>(table: string, columns: string, order = "created_at"): Promise<ModuleResult<T[]>> {
    if (!client) return { data: [], configured: false };
    const { data, error } = await client.from(table).select(columns)
      .order(order, { ascending: false }).limit(1000);
    if (error) return { data: [], configured: true, error: error.message };
    return { data: (data ?? []) as T[], configured: true };
  }

  async function currentProfile(): Promise<{ id: string; email: string; role: AppRole } | null> {
    if (!client) return null;
    const { data: auth } = await client.auth.getUser();
    if (!auth.user) return null;
    const { data } = await client.from("profiles").select("id,email,role")
      .eq("id", auth.user.id).maybeSingle();
    return data ? { id: data.id, email: data.email, role: data.role as AppRole } : null;
  }

  /** Pessoa (public.people) do usuário logado; cria na primeira ação. */
  async function ensureCurrentPerson(): Promise<{ person?: PersonOption; profileId?: string; error?: string }> {
    if (!client) return { error: NOT_CONFIGURED };
    const { data: auth } = await client.auth.getUser();
    const user = auth.user;
    if (!user) return { error: "Sessão expirada. Entre de novo." };
    const { data: existing, error: readError } = await client
      .from("people").select("id,full_name,profile_id").eq("profile_id", user.id).maybeSingle();
    if (readError) return { error: readError.message };
    if (existing) {
      return { person: { id: existing.id, fullName: existing.full_name, profileId: existing.profile_id }, profileId: user.id };
    }
    const { data: profile } = await client.from("profiles")
      .select("full_name,email").eq("id", user.id).maybeSingle();
    const fullName = profile?.full_name || user.user_metadata?.full_name
      || profile?.email || user.email || "Equipe";
    const { data: created, error: insertError } = await client
      .from("people").insert({ profile_id: user.id, full_name: fullName })
      .select("id,full_name,profile_id").single();
    if (insertError) return { error: insertError.message };
    return { person: { id: created.id, fullName: created.full_name, profileId: created.profile_id }, profileId: user.id };
  }

  async function enqueue(
    entity: string, entityId: string, destination: "crm" | "financeiro",
    payload: Record<string, unknown>, key: string,
  ): Promise<string | undefined> {
    if (!client) return NOT_CONFIGURED;
    const { error } = await client.rpc("enqueue_sheet_sync", {
      p_entity: entity, p_entity_id: entityId, p_destination: destination,
      p_payload: payload, p_idempotency_key: key,
    });
    if (error) return `Gravado no sistema, mas a fila da planilha falhou: ${error.message}`;
    kickSync();
    return undefined;
  }

  return {
    configured,
    currentProfile,
    ensureCurrentPerson,

    listPeople: async (): Promise<ModuleResult<PersonOption[]>> => {
      const result = await list<{ id: string; full_name: string; profile_id: string | null }>(
        "people", "id,full_name,profile_id", "full_name");
      return {
        ...result,
        data: result.data.map((r) => ({ id: r.id, fullName: r.full_name, profileId: r.profile_id })),
      };
    },
    listClients: () => list<ClientRow>("clients",
      "id,lead_id,company_name,email,phone,city,state,status,created_at"),
    listContracts: () => list<ContractRow>("contracts",
      "id,lead_id,client_id,services,total_amount,currency,payment_method,gateway,payment_link,installments,city,deadline,markdown,status,created_by,sold_by,created_at,updated_at"),
    listProjects: () => list<ProjectRow>("projects",
      "id,client_id,lead_id,contract_id,name,product,niche,status,reference_repo,reference_license,production_url,preview_url,created_by_person,sold_by,served_by,delivered_at,created_at,updated_at"),
    listPayments: () => list<PaymentRow>("payments",
      "id,project_id,client_id,amount,fee_amount,net_amount,currency,method,gateway,payment_link,installments,status,due_date,paid_at,created_at"),
    listCosts: () => list<CostRow>("costs",
      "id,project_id,category,description,amount,currency,incurred_at,created_at", "incurred_at"),
    listProducts: () => list<ProductRow>("inventory_products",
      "id,sku,name,kind,model,min_stock,status,created_at", "name"),
    listUnits: () => list<UnitRow>("inventory_units",
      "id,product_id,batch,serial,uid,status,client_id,contract_id,project_id,created_at"),
    listMovements: () => list<MovementRow>("inventory_movements",
      "id,product_id,unit_id,movement_type,quantity,note,created_at"),
    listProfiles: () => list<ProfileRow>("profiles",
      "id,full_name,email,role,status,created_at", "email"),
    listInvites: () => list<InviteRow>("user_invites",
      "id,email,role,status,invited_by,expires_at,created_at"),

    /** Leads que podem virar contrato: fechados ou em negociação avançada. */
    listContractLeads: async (): Promise<ModuleResult<ClosedLeadOption[]>> => {
      if (!client) return { data: [], configured: false };
      const { data, error } = await client.from("leads")
        .select("id,company_name,niche,city,state,status,email,phone,external_lead_id,version")
        .in("status", ["fechado", "em_negociacao", "interessado", "respondeu"])
        .order("company_name").limit(500);
      if (error) return { data: [], configured: true, error: error.message };
      return {
        configured: true,
        data: (data ?? []).map((r) => ({
          id: r.id, companyName: r.company_name, niche: r.niche, city: r.city,
          state: r.state, status: r.status, email: r.email, phone: r.phone,
          externalLeadId: r.external_lead_id, version: r.version ?? 1,
        })),
      };
    },

    /**
     * Contrato a partir do lead: cliente sem duplicar (lead_id único),
     * projeto criado se ainda não existir para o contrato, lead marcado
     * fechado com sold_by, e job na fila da planilha (aba Contratos).
     */
    createContract: async (input: {
      lead: ClosedLeadOption;
      services: { name: string; amount: number }[];
      totalAmount: number;
      city: string;
      paymentMethod: string;
      gateway?: string;
      paymentLink?: string;
      installments?: number;
      deadline?: string;
      markdown: string;
      soldByPersonId: string | null;
    }): Promise<ModuleResult<ContractRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const profile = await currentProfile();
      if (!profile) return { data: null, configured: true, error: "Sessão expirada. Entre de novo." };

      const { data: existingClient, error: clientReadError } = await client
        .from("clients").select("id").eq("lead_id", input.lead.id).maybeSingle();
      if (clientReadError) return { data: null, configured: true, error: clientReadError.message };
      let clientId = existingClient?.id as string | undefined;
      if (!clientId) {
        const { data: createdClient, error: clientError } = await client.from("clients").insert({
          lead_id: input.lead.id, company_name: input.lead.companyName,
          email: input.lead.email, phone: input.lead.phone,
          city: input.city || input.lead.city, state: input.lead.state,
        }).select("id").single();
        if (clientError) return { data: null, configured: true, error: clientError.message };
        clientId = createdClient.id;
      }

      const { data: contract, error: contractError } = await client.from("contracts").insert({
        lead_id: input.lead.id, client_id: clientId, services: input.services,
        total_amount: input.totalAmount, currency: "BRL",
        payment_method: input.paymentMethod,
        gateway: input.gateway || null,
        payment_link: input.paymentLink || null,
        installments: input.installments ?? null,
        city: input.city || input.lead.city, deadline: input.deadline || null,
        markdown: input.markdown, status: "gerado",
        created_by: profile.id, sold_by: input.soldByPersonId,
      }).select("*").single();
      if (contractError) return { data: null, configured: true, error: contractError.message };

      const warnings: string[] = [];
      const { error: leadError } = await client.from("leads").update({
        status: "fechado", sold_by: input.soldByPersonId,
        version: input.lead.version + 1,
      }).eq("id", input.lead.id).eq("version", input.lead.version);
      if (leadError) warnings.push(`Contrato gravado, mas marcar o lead como fechado falhou: ${leadError.message}`);

      const { data: existingProject } = await client.from("projects")
        .select("id").eq("contract_id", contract.id).maybeSingle();
      if (!existingProject) {
        const { error: projectError } = await client.from("projects").insert({
          client_id: clientId, lead_id: input.lead.id, contract_id: contract.id,
          name: input.lead.companyName,
          product: input.services.map((s) => s.name).join(", "),
          niche: input.lead.niche, status: "aguardando_criacao",
          sold_by: input.soldByPersonId,
        });
        if (projectError) warnings.push(`Contrato gravado, mas criar o projeto falhou: ${projectError.message}`);
      }

      const syncWarning = await enqueue("contract", contract.id, "crm", {
        contract_id: contract.id, lead_id: input.lead.id,
        external_lead_id: input.lead.externalLeadId,
        company_name: input.lead.companyName, services: input.services,
        total_amount: input.totalAmount, payment_method: input.paymentMethod, gateway: input.gateway ?? null, payment_link: input.paymentLink ?? null,
        installments: input.installments ?? null, status: "gerado",
        sold_by: input.soldByPersonId, created_by: profile.id,
        event_type: "contract_created",
      }, `contract:${contract.id}:created`);
      if (syncWarning) warnings.push(syncWarning);

      return {
        data: contract as ContractRow, configured: true,
        warning: warnings.join(" ") || undefined,
      };
    },

    updateContractStatus: async (contract: ContractRow, status: string): Promise<ModuleResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const { error } = await client.from("contracts")
        .update({ status }).eq("id", contract.id);
      if (error) return { data: null, configured: true, error: error.message };
      const warning = await enqueue("contract", contract.id, "crm", {
        contract_id: contract.id, status, event_type: "contract_status",
      }, `contract:${contract.id}:status:${status}:${Date.now()}`);
      return { data: null, configured: true, warning };
    },

    // ------------------------------------------------------------ Studio
    createProject: async (input: {
      name: string; clientId: string | null; niche: string; product: string;
      referenceRepo?: string; referenceLicense?: string;
    }): Promise<ModuleResult<ProjectRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const { person, error: personError } = await ensureCurrentPerson();
      if (!person) return { data: null, configured: true, error: personError };
      const { data, error } = await client.from("projects").insert({
        name: input.name, client_id: input.clientId, niche: input.niche || null,
        product: input.product || null, status: "aguardando_criacao",
        reference_repo: input.referenceRepo || null,
        reference_license: input.referenceLicense || null,
        created_by_person: person.id,
      }).select("*").single();
      if (error) return { data: null, configured: true, error: error.message };
      return { data: data as ProjectRow, configured: true };
    },

    createClient: async (input: {
      companyName: string; email?: string; phone?: string; city?: string; state?: string;
    }): Promise<ModuleResult<ClientRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const { data, error } = await client.from("clients").insert({
        company_name: input.companyName, email: input.email || null,
        phone: input.phone || null, city: input.city || null, state: input.state || null,
      }).select("*").single();
      if (error) return { data: null, configured: true, error: error.message };
      return { data: data as ClientRow, configured: true };
    },

    /** Somente Gerar texto Markdown: grava versão nova em project_markdowns. */
    saveProjectMarkdown: async (
      projectId: string, title: string, content: string,
    ): Promise<ModuleResult<MarkdownRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const profile = await currentProfile();
      const { data: existing, error: readError } = await client
        .from("project_markdowns").select("version")
        .eq("project_id", projectId).eq("kind", "projeto");
      if (readError) return { data: null, configured: true, error: readError.message };
      const version = nextProjectMarkdownVersion((existing ?? []).map((r) => r.version));
      const { data, error } = await client.from("project_markdowns").insert({
        project_id: projectId, kind: "projeto", title, content, version,
        created_by: profile?.id ?? null,
      }).select("*").single();
      if (error) return { data: null, configured: true, error: error.message };
      return { data: data as MarkdownRow, configured: true };
    },

    listProjectMarkdowns: async (projectId: string): Promise<ModuleResult<MarkdownRow[]>> => {
      if (!client) return { data: [], configured: false };
      const { data, error } = await client.from("project_markdowns")
        .select("id,project_id,kind,title,content,version,created_at")
        .eq("project_id", projectId).order("version", { ascending: false });
      if (error) return { data: [], configured: true, error: error.message };
      return { data: (data ?? []) as MarkdownRow[], configured: true };
    },

    // ----------------------------------------------------------- Projetos
    updateProject: async (
      projectId: string, patch: Partial<Pick<ProjectRow,
        "status" | "preview_url" | "production_url" | "reference_repo" | "reference_license">>,
    ): Promise<ModuleResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const fullPatch: Record<string, unknown> = { ...patch };
      if (patch.status === "entregue") fullPatch.delivered_at = new Date().toISOString();
      const { error } = await client.from("projects").update(fullPatch).eq("id", projectId);
      if (error) return { data: null, configured: true, error: error.message };
      return { data: null, configured: true };
    },

    /** Checklist real: cria os itens padrão que faltarem e devolve a lista. */
    ensureChecklist: async (projectId: string): Promise<ModuleResult<ChecklistRow[]>> => {
      if (!client) return { data: [], configured: false };
      const { data: existing, error } = await client.from("project_checklist_items")
        .select("id,project_id,label,status,checked_by,checked_at")
        .eq("project_id", projectId).order("created_at");
      if (error) return { data: [], configured: true, error: error.message };
      const have = new Set((existing ?? []).map((r) => r.label));
      const missing = CHECKLIST_ITEMS.filter((label) => !have.has(label));
      if (missing.length === 0) return { data: (existing ?? []) as ChecklistRow[], configured: true };
      const { error: insertError } = await client.from("project_checklist_items")
        .insert(missing.map((label) => ({ project_id: projectId, label, status: "pendente" })));
      if (insertError) return { data: (existing ?? []) as ChecklistRow[], configured: true, error: insertError.message };
      const { data: refreshed } = await client.from("project_checklist_items")
        .select("id,project_id,label,status,checked_by,checked_at")
        .eq("project_id", projectId).order("created_at");
      return { data: (refreshed ?? []) as ChecklistRow[], configured: true };
    },

    setChecklistItem: async (itemId: string, status: string): Promise<ModuleResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const profile = await currentProfile();
      const { error } = await client.from("project_checklist_items").update({
        status,
        checked_by: status === "pendente" ? null : profile?.id ?? null,
        checked_at: status === "pendente" ? null : new Date().toISOString(),
      }).eq("id", itemId);
      if (error) return { data: null, configured: true, error: error.message };
      return { data: null, configured: true };
    },

    // --------------------------------------------------------- Financeiro
    createPayment: async (input: {
      amount: number; feeAmount: number; method: string; gateway?: string; paymentLink?: string;
      installments?: number; status: string; dueDate?: string;
      projectId?: string | null; clientId?: string | null;
    }): Promise<ModuleResult<PaymentRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const { data, error } = await client.from("payments").insert({
        amount: input.amount, fee_amount: input.feeAmount,
        net_amount: Math.round((input.amount - input.feeAmount) * 100) / 100,
        currency: "BRL", method: input.method || null, gateway: input.gateway || null, payment_link: input.paymentLink || null,
        installments: input.installments ?? null, status: input.status,
        due_date: input.dueDate || null,
        paid_at: input.status === "pago" ? new Date().toISOString() : null,
        project_id: input.projectId ?? null, client_id: input.clientId ?? null,
        idempotency_key: `payment:${crypto.randomUUID()}`,
      }).select("*").single();
      if (error) return { data: null, configured: true, error: error.message };
      const warning = await enqueue("payment", data.id, "financeiro", {
        payment_id: data.id, amount: input.amount, status: input.status, method: input.method, gateway: input.gateway ?? null, payment_link: input.paymentLink ?? null,
        event_type: "payment_created",
      }, `payment:${data.id}:created`);
      return { data: data as PaymentRow, configured: true, warning };
    },

    updatePaymentStatus: async (payment: PaymentRow, status: string): Promise<ModuleResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const { error } = await client.from("payments").update({
        status, paid_at: status === "pago" ? new Date().toISOString() : payment.paid_at,
      }).eq("id", payment.id);
      if (error) return { data: null, configured: true, error: error.message };
      const warning = await enqueue("payment", payment.id, "financeiro", {
        payment_id: payment.id, status, event_type: "payment_status",
      }, `payment:${payment.id}:status:${status}:${Date.now()}`);
      return { data: null, configured: true, warning };
    },

    createCost: async (input: {
      category: string; description?: string; amount: number;
      incurredAt?: string; projectId?: string | null;
    }): Promise<ModuleResult<CostRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const { data, error } = await client.from("costs").insert({
        category: input.category, description: input.description || null,
        amount: input.amount, currency: "BRL",
        incurred_at: input.incurredAt || new Date().toISOString().slice(0, 10),
        project_id: input.projectId ?? null,
      }).select("*").single();
      if (error) return { data: null, configured: true, error: error.message };
      const warning = await enqueue("cost", data.id, "financeiro", {
        cost_id: data.id, category: input.category, amount: input.amount,
        event_type: "cost_created",
      }, `cost:${data.id}:created`);
      return { data: data as CostRow, configured: true, warning };
    },

    getFinanceSettings: async (): Promise<ModuleResult<FinanceSettingsValue>> => {
      const empty = parseFinanceSettings(null);
      if (!client) return { data: empty, configured: false };
      const { data, error } = await client.from("settings")
        .select("value").eq("key", "finance").maybeSingle();
      if (error) return { data: empty, configured: true, error: error.message };
      return { data: parseFinanceSettings(data?.value), configured: true };
    },

    saveFinanceSettings: async (value: FinanceSettingsValue): Promise<ModuleResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const profile = await currentProfile();
      const { error } = await client.from("settings").upsert({
        key: "finance", value, is_secret: false, updated_by: profile?.id ?? null,
      }, { onConflict: "key" });
      if (error) return { data: null, configured: true, error: error.message };
      return { data: null, configured: true };
    },

    // ------------------------------------------------------------ Estoque
    createProduct: async (input: {
      name: string; sku?: string; kind: string; model?: string; minStock: number;
    }): Promise<ModuleResult<ProductRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const { data, error } = await client.from("inventory_products").insert({
        name: input.name, sku: input.sku || null, kind: input.kind,
        model: input.model || null, min_stock: input.minStock, status: "active",
      }).select("*").single();
      if (error) return { data: null, configured: true, error: error.message };
      return { data: data as ProductRow, configured: true };
    },

    /**
     * Movimento real com trava de saldo e chave idempotente (clique duplo
     * não baixa duas vezes). Unidade vinculada muda de status com update
     * condicional ao status atual.
     */
    createMovement: async (input: {
      product: ProductRow; movementType: string; quantity: number;
      note?: string; unitId?: string | null; idempotencyKey: string;
    }): Promise<ModuleResult<MovementRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const [movements, units] = await Promise.all([
        list<MovementRow>("inventory_movements", "id,product_id,unit_id,movement_type,quantity,note,created_at"),
        list<UnitRow>("inventory_units", "id,product_id,batch,serial,uid,status,client_id,contract_id,project_id,created_at"),
      ]);
      if (movements.error) return { data: null, configured: true, error: movements.error };
      const summary = summarizeStock(input.product, movements.data, units.data);
      const valid = validateStockMovement(summary, input.movementType, input.quantity);
      if (!valid.ok) return { data: null, configured: true, error: valid.error };

      const profile = await currentProfile();
      const { data, error } = await client.from("inventory_movements").insert({
        product_id: input.product.id, unit_id: input.unitId ?? null,
        movement_type: input.movementType, quantity: input.quantity,
        actor_profile: profile?.id ?? null, note: input.note || null,
        idempotency_key: input.idempotencyKey,
      }).select("*").single();
      if (error) {
        if (error.message.includes("idempotency") || error.code === "23505") {
          return { data: null, configured: true, error: "Este movimento já foi registrado (sem baixa dupla)." };
        }
        return { data: null, configured: true, error: error.message };
      }
      return { data: data as MovementRow, configured: true };
    },

    createUnit: async (input: {
      productId: string; batch?: string; serial?: string; uid?: string;
    }): Promise<ModuleResult<UnitRow | null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const { data, error } = await client.from("inventory_units").insert({
        product_id: input.productId, batch: input.batch || null,
        serial: input.serial || null, uid: input.uid || null, status: "em_estoque",
      }).select("*").single();
      if (error) return { data: null, configured: true, error: error.message };
      return { data: data as UnitRow, configured: true };
    },

    /** Transição de unidade com trava: só muda se ainda estiver no status lido. */
    transitionUnit: async (unit: UnitRow, toStatus: string): Promise<ModuleResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const { data, error } = await client.from("inventory_units")
        .update({ status: toStatus }).eq("id", unit.id).eq("status", unit.status)
        .select("id").maybeSingle();
      if (error) return { data: null, configured: true, error: error.message };
      if (!data) return { data: null, configured: true, error: "Unidade já mudou de status (sem baixa dupla). Recarregue." };
      return { data: null, configured: true };
    },

    // ------------------------------------------------------------ Usuários
    updateProfile: async (
      profileId: string, patch: { role?: AppRole; status?: string },
    ): Promise<ModuleResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const { error } = await client.from("profiles").update(patch).eq("id", profileId);
      if (error) return { data: null, configured: true, error: error.message };
      return { data: null, configured: true };
    },

    revokeInvite: async (inviteId: string): Promise<ModuleResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const { error } = await client.from("user_invites")
        .update({ status: "revoked" }).eq("id", inviteId).eq("status", "pending");
      if (error) return { data: null, configured: true, error: error.message };
      return { data: null, configured: true };
    },
  };
}

export type ModulesData = ReturnType<typeof createModulesData>;
