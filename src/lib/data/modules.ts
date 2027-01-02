import { withAccountNames } from "./personNames.ts";
import { isGenericPersonName, personDisplayName } from "../domain/partner.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/domain/display-text";
import { fireNotificationEvent } from "../client/pushClient.ts";
import { CHECKLIST_ITEMS } from "@/lib/domain/studio";
import {
  nextProjectMarkdownVersion,
  parseFinanceSettings,
  summarizeStock,
  validateStockMovement,
  type FinanceSettingsValue,
} from "@/lib/domain/modules";
import type { AppRole } from "@/lib/domain/types";
import {
  buildContractSyncPayload, type ContractBreakdown, type ContractItem,
  type ContractService,
} from "@/lib/domain/contracts";
import {
  loadContractBundle, refreshContractDocument, saveContractDetails,
  type ContractBundle, type ContractDetailsInput,
} from "./contractDocument";
import type { PlannedPayment } from "@/lib/domain/finance";
import { contractStockSale } from "@/lib/domain/inventory";
import { ensureOtimizacaoFromLead } from "./otimizacaoGoogle.ts";
import {
  parsePricingSettings, type PricingSettings,
} from "@/lib/domain/pricing";
import {
  KNOWN_PAYMENT_LINKS, KNOWN_PAYMENT_LINKS_OWNER,
  mergePaymentLinksForUser, parsePaymentLinksForUser,
} from "@/lib/domain/payment-links";
import {
  billingIdentityKey, billingSourceKey, firstDueOn, nextDueOn,
  parseBillingReminderSettings, paymentLinkKeyForService,
  type BillingReminderStatus, type BillingService,
} from "@/lib/domain/billing-reminders";
import {
  parseAiConnections, type AiConnectionRecord,
} from "@/lib/domain/agentBridge";
import {
  caktoSellerForProfile, caktoSellerLabel, parseCaktoSellers,
  type CaktoSellerKey,
} from "@/lib/domain/cakto";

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

const NOT_CONFIGURED = "Conexão não configurada neste ambiente: nada foi lido nem salvo.";

export interface PersonOption { id: string; fullName: string; profileId: string | null }
export interface BillingReminderRow {
  id: string; service: BillingService; status: BillingReminderStatus;
  origin: string; origin_kind: string | null;
  client_id: string | null; lead_id: string | null;
  contract_id: string | null; subscription_external_id: string | null;
  seller: string | null; seller_profile_id: string | null;
  owner_profile_id: string | null;
  customer_name: string | null; customer_phone: string | null;
  customer_email: string | null;
  monthly_cents: number | null; currency: string;
  payment_link_key: string; sold_on: string | null; due_on: string;
  cycle: number; charged_at: string | null; paid_at: string | null;
  created_at: string;
  /** Link da mensalidade do dono da venda (aba Links por pessoa). */
  paymentLink: string | null;
}
export interface ClientRow {
  id: string; lead_id: string | null; company_name: string; email: string | null;
  phone: string | null; city: string | null; state: string | null; status: string;
  legal_name?: string | null; document?: string | null;
  contact_name?: string | null; address?: string | null;
  created_at: string;
}
export interface ContractRow {
  id: string; lead_id: string | null; client_id: string | null;
  services: { name: string; amount: number }[]; total_amount: number | null;
  currency: string; payment_method: string | null; gateway: string | null; payment_link: string | null; installments: number | null;
  domain_years: number | null; domain_amount: number | null;
  domain_additional_amount: number | null; subtotal_amount?: number|null; discount_percent?: number|null; discount_amount?: number|null; increase_percent?: number|null; increase_amount?: number|null;
  items: ContractItem[] | null;
  city: string | null; deadline: string | null; markdown: string | null;
  proposal_id?: string | null; template_version?: number | null;
  starts_on?: string | null; ends_on?: string | null;
  renewal_alert_days?: number | null;
  contract_number?: number | null; entry_amount?: number | null;
  monthly_amount?: number | null;
  signature_provider_status?: string | null;
  status: string; created_by: string | null; sold_by: string | null;
  created_at: string; updated_at: string;
}
/** Link único de assinatura de contrato (15 minutos, morre ao assinar). */
export interface ContractSignatureRow {
  id: string; contract_id: string;
  signer_name: string | null; signer_document?: string | null;
  signed_at: string | null;
  accepted_contract_at: string | null;
  accepted_privacy_at: string | null;
  privacy_version: string | null;
  revoked_at: string | null;
  expires_at: string; created_at: string;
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
  contract_id: string | null; installment_number: number | null;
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
  quantity: number; note: string | null; contract_id: string | null; created_at: string;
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
    const ordered = client.from(table).select(columns).order(order, { ascending: false });
    // Datas iguais desempatam pelo id, para o item não trocar de página ao salvar.
    const { data, error } = await (columns.startsWith("id,") ? ordered.order("id") : ordered)
      .limit(1000);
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
      let fullName: string = existing.full_name;
      if (isGenericPersonName(fullName)) {
        // Pessoa gravada sem nome próprio: recebe o nome da conta dona dela.
        const named = personDisplayName(null, user.user_metadata?.full_name, user.email);
        const { error: nameError } = await client.from("people")
          .update({ full_name: named }).eq("id", existing.id);
        if (!nameError) fullName = named;
      }
      return { person: { id: existing.id, fullName, profileId: existing.profile_id }, profileId: user.id };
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
        data: (client ? await withAccountNames(client, result.data) : result.data)
          .map((r) => ({ id: r.id, fullName: r.full_name, profileId: r.profile_id })),
      };
    },
    listClients: () => list<ClientRow>("clients",
      "id,lead_id,company_name,legal_name,document,contact_name,address,email,phone,city,state,status,created_at"),
    listContracts: async (): Promise<ModuleResult<ContractRow[]>> => {
      const result = await list<ContractRow>("contracts",
        "id,lead_id,client_id,services,total_amount,currency,payment_method,gateway,payment_link,installments,domain_years,domain_amount,domain_additional_amount,subtotal_amount,discount_percent,discount_amount,increase_percent,increase_amount,items,city,deadline,markdown,status,created_by,sold_by,created_at,updated_at,proposal_id,template_version,starts_on,ends_on,renewal_alert_days,signature_provider_status,contract_number,entry_amount,monthly_amount");
      // services/items gravados como texto puro (ex.: demonstração) viram
      // objeto {name,...} aqui, para nenhuma tela quebrar lendo .name.
      const normService = (s: unknown) => typeof s === "string"
        ? { name: s, amount: 0 }
        : { name: String((s as { name?: unknown })?.name ?? ""),
            amount: Number((s as { amount?: unknown })?.amount) || 0 };
      const normItem = (i: unknown): ContractItem | null => typeof i === "string"
        ? { name: i, quantity: 1, unitAmount: 0 }
        : i && typeof i === "object"
          ? { name: String((i as { name?: unknown }).name ?? ""),
              quantity: Number((i as { quantity?: unknown }).quantity) || 0,
              unitAmount: Number((i as { unitAmount?: unknown }).unitAmount) || 0 }
          : null;
      return {
        ...result,
        data: result.data.map((row) => ({
          ...row,
          services: Array.isArray(row.services)
            ? row.services.map(normService).filter((s) => s.name) : [],
          items: Array.isArray(row.items)
            ? row.items.map(normItem).filter((i): i is ContractItem => Boolean(i?.name)) : [],
        })),
      };
    },
    listContractSignatures: () => list<ContractSignatureRow>(
      "contract_signatures",
      "id,contract_id,signer_name,signer_document,signed_at,accepted_contract_at,accepted_privacy_at,privacy_version,revoked_at,expires_at,created_at"),
    listProjects: () => list<ProjectRow>("projects",
      "id,client_id,lead_id,contract_id,name,product,niche,status,reference_repo,reference_license,production_url,preview_url,created_by_person,sold_by,served_by,delivered_at,created_at,updated_at"),
    listPayments: () => list<PaymentRow>("payments",
      "id,project_id,client_id,contract_id,installment_number,amount,fee_amount,net_amount,currency,method,gateway,payment_link,installments,status,due_date,paid_at,created_at"),
    listCosts: () => list<CostRow>("costs",
      "id,project_id,category,description,amount,currency,incurred_at,created_at", "incurred_at"),
    listProducts: () => list<ProductRow>("inventory_products",
      "id,sku,name,kind,model,min_stock,status,created_at", "name"),
    listUnits: () => list<UnitRow>("inventory_units",
      "id,product_id,batch,serial,uid,status,client_id,contract_id,project_id,created_at"),
    listMovements: () => list<MovementRow>("inventory_movements",
      "id,product_id,unit_id,movement_type,quantity,note,contract_id,created_at"),
    listProfiles: () => list<ProfileRow>("profiles",
      "id,full_name,email,role,status,created_at", "email"),
    listInvites: () => list<InviteRow>("user_invites",
      "id,email,role,status,invited_by,expires_at,created_at"),

    /** Leads que podem fechar contrato: interessado, em negociação ou fechado. */
    listContractLeads: async (): Promise<ModuleResult<ClosedLeadOption[]>> => {
      if (!client) return { data: [], configured: false };
      const { data, error } = await client.from("leads")
        .select("id,company_name,niche,city,state,status,email,phone,external_lead_id,version")
        .in("status", ["frio", "enviado", "respondeu", "interessado", "em_negociacao", "fechado"])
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
     * Fechar o cliente a partir do lead (interessado/em negociação/fechado),
     * tudo interligado e idempotente pelo contractId gerado na tela:
     * cliente sem duplicar, contrato, lead fechado, projeto, pagamento(s)
     * no financeiro (1 por parcela), custo do domínio Registro.br, baixa
     * de estoque dos produtos adicionais (pode negativar, com faltante) e
     * job na fila da planilha (entidade contract). Repetir a mesma chamada
     * não duplica cobrança nem baixa estoque duas vezes.
     */
    createContract: async (input: {
      contractId: string;
      lead: ClosedLeadOption;
      services: ContractService[];
      items: ContractItem[];
      breakdown: ContractBreakdown;
      city: string;
      paymentMethod: string;
      gateway?: string | null;
      paymentLink?: string;
      installments: number;
      chargeAmount: number;
      feeAmount: number;
      dueDate: string;
      payments: PlannedPayment[];
      deadline?: string;
      entryAmount?: number | null;
      monthlyAmount?: number | null;
      monthlyStartsOn?: string | null;
      scopeIncluded?: string | null;
      scopeExcluded?: string | null;
      /** Dados do contratante digitados no fechamento (só o que foi preenchido). */
      clientDetails?: Record<string, string>;
      markdown: string;
      soldByPersonId: string | null;
    }): Promise<ModuleResult<ContractRow | null> & {
      stockShortfalls: { name: string; quantity: number; balanceAfter: number; shortfall: number }[];
    }> => {
      const empty = { stockShortfalls: [] as { name: string; quantity: number; balanceAfter: number; shortfall: number }[] };
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED, ...empty };
      const profile = await currentProfile();
      if (!profile) return { data: null, configured: true, error: "Sessão expirada. Entre de novo.", ...empty };
      const warnings: string[] = [];
      // Sem escolha, quem vendeu é quem está na conta.
      const soldBy = input.soldByPersonId
        ?? (await ensureCurrentPerson()).person?.id ?? null;

      const { data: existingClient, error: clientReadError } = await client
        .from("clients").select("id").eq("lead_id", input.lead.id).maybeSingle();
      if (clientReadError) return { data: null, configured: true, error: clientReadError.message, ...empty };
      let clientId = existingClient?.id as string | undefined;
      if (!clientId) {
        const { data: createdClient, error: clientError } = await client.from("clients").insert({
          lead_id: input.lead.id, company_name: input.lead.companyName,
          email: input.lead.email, phone: input.lead.phone,
          city: input.city || input.lead.city, state: input.lead.state,
        }).select("id").single();
        if (clientError) return { data: null, configured: true, error: clientError.message, ...empty };
        clientId = createdClient.id;
      }
      if (Object.keys(input.clientDetails ?? {}).length > 0) {
        const { error: detailsError } = await client.from("clients")
          .update(input.clientDetails!).eq("id", clientId!);
        if (detailsError) {
          warnings.push(`Os dados do cliente não foram gravados: ${friendlyError(detailsError.message)}`);
        }
      }

      const contractValues = {
        id: input.contractId,
        lead_id: input.lead.id, client_id: clientId, services: input.services,
        items: input.items,
        total_amount: input.breakdown.total, currency: "BRL",
        payment_method: input.paymentMethod,
        gateway: input.gateway || null,
        payment_link: input.paymentLink || null,
        installments: input.installments,
        domain_years: input.breakdown.domain.years,
        domain_amount: input.breakdown.domain.totalAmount,
        domain_additional_amount: input.breakdown.domain.clientAdditionalAmount,
        subtotal_amount: input.breakdown.subtotal,
        discount_percent: input.breakdown.discountPercent,
        discount_amount: input.breakdown.discountAmount,
        increase_percent: input.breakdown.increasePercent,
        increase_amount: input.breakdown.increaseAmount,
        city: input.city || input.lead.city, deadline: input.deadline || null,
        entry_amount: input.entryAmount ?? null,
        monthly_amount: input.monthlyAmount ?? null,
        monthly_starts_on: input.monthlyStartsOn || null,
        scope_included: input.scopeIncluded || null,
        scope_excluded: input.scopeExcluded || null,
        markdown: input.markdown, status: "gerado",
        created_by: profile.id, sold_by: soldBy,
      };
      let contract: ContractRow;
      const { data: createdContract, error: contractError } = await client
        .from("contracts").insert(contractValues).select("*").single();
      if (contractError) {
        // Retry da mesma intenção: reaproveita o contrato já gravado.
        if (contractError.code !== "23505") {
          return { data: null, configured: true, error: contractError.message, ...empty };
        }
        const { data: existingContract, error: readError } = await client
          .from("contracts").select("*").eq("id", input.contractId).maybeSingle();
        if (readError || !existingContract) {
          return { data: null, configured: true, error: readError?.message ?? contractError.message, ...empty };
        }
        if (existingContract.lead_id !== input.lead.id) {
          return { data: null, configured: true, error: "Este fechamento já foi registrado para outro lead.", ...empty };
        }
        contract = existingContract as ContractRow;
      } else {
        contract = createdContract as ContractRow;
      }

      const { error: leadError } = await client.from("leads").update({
        status: "fechado", sold_by: soldBy,
        version: input.lead.version + 1,
      }).eq("id", input.lead.id).eq("version", input.lead.version);
      if (leadError) warnings.push(`Contrato gravado, mas marcar o lead como fechado falhou: ${friendlyError(leadError.message)}`);
      // Lead fechado sincroniza na hora com a planilha CRM (kick imediato).
      const leadSyncWarning = await enqueue("lead", input.lead.externalLeadId ?? input.lead.id, "crm", {
        external_lead_id: input.lead.externalLeadId,
        lead_id: input.lead.id,
        company_name: input.lead.companyName,
        status: "fechado",
        event_type: "contract_closed",
        contract_id: contract.id,
        version: input.lead.version + 1,
      }, `lead:${input.lead.id}:contract_closed:${contract.id}`);
      if (leadSyncWarning) warnings.push(leadSyncWarning);

      let projectId: string | null = null;
      const { data: existingProject } = await client.from("projects")
        .select("id").eq("contract_id", contract.id).maybeSingle();
      if (existingProject) {
        projectId = existingProject.id;
      } else {
        const { data: createdProject, error: projectError } = await client.from("projects").insert({
          client_id: clientId, lead_id: input.lead.id, contract_id: contract.id,
          name: input.lead.companyName,
          product: [...input.services.map((s) => s.name), ...input.items.map((i) => i.name)].join(", "),
          niche: input.lead.niche, status: "aguardando_criacao",
          sold_by: soldBy,
        }).select("id").single();
        if (projectError) warnings.push(`Contrato gravado, mas criar o projeto falhou: ${friendlyError(projectError.message)}`);
        else projectId = createdProject.id;
      }


      // Contratos -> Documentos/Cofre automatico, sem duplicar em retry.
      const { data: existingDoc } = await client.from("documents").select("id")
        .eq("contract_id", contract.id).eq("category", "contrato").is("deleted_at", null).maybeSingle();
      if (!existingDoc) {
        const { error: docError } = await client.from("documents").insert({
          client_id: clientId, project_id: projectId, contract_id: contract.id,
          title: `Contrato — ${input.lead.companyName}`.slice(0,180),
          category: "contrato", sensitivity: "restrito", portal_visible: false,
          description: input.markdown, created_by: profile.id,
        });
        if (docError) warnings.push(`Contrato gravado, mas arquivar no Cofre/Documentos falhou: ${friendlyError(docError.message)}`);
      }
      // Financeiro derivado: 1 pagamento por parcela, chave idempotente.
      const { error: paymentsError } = await client.from("payments").upsert(
        input.payments.map((payment) => ({
          contract_id: contract.id, project_id: projectId, client_id: clientId,
          amount: payment.amount, fee_amount: payment.feeAmount,
          net_amount: payment.netAmount, currency: "BRL",
          method: payment.method, gateway: payment.gateway,
          payment_link: payment.paymentLink,
          installments: payment.installmentsTotal,
          installment_number: payment.installmentNumber,
          status: payment.status, due_date: payment.dueDate,
          idempotency_key: `payment:contract:${contract.id}:${payment.installmentNumber}`,
        })),
        { onConflict: "idempotency_key", ignoreDuplicates: true },
      );
      if (paymentsError) {
        warnings.push(`Contrato gravado, mas gerar o(s) pagamento(s) no financeiro falhou: ${friendlyError(paymentsError.message)}`);
      }

      // Texto completo com número, parcelas e dados já gravados.
      const document = await refreshContractDocument(client, contract.id);
      if (document.error !== undefined) {
        warnings.push(`Contrato gravado, mas montar o texto completo falhou: ${friendlyError(document.error)}`);
      }

      // Custo derivado: domínio Registro.br pelo preço total do período
      // (o cliente já pagou a diferença no total do contrato).
      const { error: costError } = await client.from("costs").upsert({
        project_id: projectId, category: "Domínio Registro.br",
        description: `Domínio de ${input.breakdown.domain.years} ano(s) — ${input.lead.companyName} (1º ano incluso no contrato)`,
        amount: input.breakdown.domain.totalAmount, currency: "BRL",
        incurred_at: new Date().toISOString().slice(0, 10),
        idempotency_key: `cost:contract:${contract.id}:domain`,
      }, { onConflict: "idempotency_key", ignoreDuplicates: true });
      if (costError) {
        warnings.push(`Contrato gravado, mas registrar o custo do domínio falhou: ${friendlyError(costError.message)}`);
      }

      // Estoque: baixa dos produtos adicionais. Só esta venda pode deixar
      // o saldo negativo (faltante devolvido para a tela mostrar).
      const stockShortfalls: typeof empty.stockShortfalls = [];
      const stockItems = input.items.filter((item) => item.productId && item.quantity > 0);
      if (stockItems.length > 0) {
        const [productsResult, movementsResult, unitsResult] = await Promise.all([
          list<ProductRow>("inventory_products", "id,sku,name,kind,model,min_stock,status,created_at", "name"),
          list<MovementRow>("inventory_movements", "id,product_id,unit_id,movement_type,quantity,note,contract_id,created_at"),
          list<UnitRow>("inventory_units", "id,product_id,batch,serial,uid,status,client_id,contract_id,project_id,created_at"),
        ]);
        if (movementsResult.error) {
          warnings.push(`Contrato gravado, mas ler o estoque para a baixa falhou: ${friendlyError(movementsResult.error)}`);
        } else {
          for (const item of stockItems) {
            const productId = item.productId as string;
            const key = `movement:contract:${contract.id}:${productId}`;
            const alreadyMoved = movementsResult.data.some(
              (m) => m.contract_id === contract.id && m.product_id === productId
                && m.movement_type === "venda");
            if (!alreadyMoved) {
              const product = productsResult.data.find((p) => p.id === productId);
              if (product) {
                const summary = summarizeStock(product, movementsResult.data, unitsResult.data);
                const sale = contractStockSale(summary, item.quantity);
                if (sale.shortfall > 0) {
                  stockShortfalls.push({
                    name: item.name, quantity: item.quantity,
                    balanceAfter: sale.balanceAfter, shortfall: sale.shortfall,
                  });
                }
              }
              const { error: movementError } = await client.from("inventory_movements").upsert({
                product_id: productId, unit_id: null, movement_type: "venda",
                quantity: item.quantity, actor_profile: profile.id,
                contract_id: contract.id,
                note: `Venda via contrato — ${input.lead.companyName}`,
                idempotency_key: key,
              }, { onConflict: "idempotency_key", ignoreDuplicates: true });
              if (movementError) {
                warnings.push(`Contrato gravado, mas baixar ${item.name} do estoque falhou: ${friendlyError(movementError.message)}`);
                continue;
              }
            }
            // Unidades físicas disponíveis viram vendidas e vinculadas;
            // o que faltar fica só no saldo negativo (sem inventar unidade).
            const alreadyLinked = unitsResult.data.filter(
              (u) => u.product_id === productId && u.contract_id === contract.id).length;
            const remaining = item.quantity - alreadyLinked;
            if (remaining > 0) {
              const availableUnits = unitsResult.data
                .filter((u) => u.product_id === productId
                  && (u.status === "em_estoque" || u.status === "reservado"))
                .slice(0, remaining);
              for (const unit of availableUnits) {
                await client.from("inventory_units").update({
                  status: "vendido", client_id: clientId,
                  contract_id: contract.id, project_id: projectId,
                }).eq("id", unit.id).eq("status", unit.status);
              }
            }
          }
        }
      }

      const syncWarning = await enqueue("contract", contract.id, "crm",
        buildContractSyncPayload({
          contractId: contract.id, leadId: input.lead.id,
          externalLeadId: input.lead.externalLeadId,
          companyName: input.lead.companyName,
          city: input.city || input.lead.city,
          services: input.services, items: input.items,
          breakdown: input.breakdown,
          paymentMethod: input.paymentMethod, gateway: input.gateway ?? null,
          paymentLink: input.paymentLink ?? null,
          installments: input.installments,
          chargeAmount: input.chargeAmount, feeAmount: input.feeAmount,
          dueDate: input.dueDate, status: "gerado",
          soldBy, createdBy: profile.id,
        }),
        `contract:${contract.id}:created`);
      if (syncWarning) warnings.push(syncWarning);

      // Interligação Contratos → Otimização Google: serviço de otimização
      // no contrato (ou ficha já existente do lead) liga/cria a ficha da
      // operação com cliente, contrato e valor; financeiro já nasceu acima.
      const otimizacaoServices = input.services.filter((service) =>
        /otimiza/i.test(service.name));
      const { data: existingFicha } = await client
        .from("otimizacao_google_projects").select("id")
        .eq("lead_id", input.lead.id).maybeSingle();
      if (otimizacaoServices.length > 0 || existingFicha) {
        const ficha = await ensureOtimizacaoFromLead(client, {
          lead: {
            id: input.lead.id, companyName: input.lead.companyName,
            niche: input.lead.niche, city: input.city || input.lead.city,
            state: input.lead.state, phone: input.lead.phone,
            email: input.lead.email, status: "fechado",
          },
          stage: "fechado",
          clientId,
          contractId: contract.id,
          contractedAmount: otimizacaoServices.length > 0
            ? otimizacaoServices.reduce((sum, service) => sum + service.amount, 0)
            : input.breakdown.total,
          paymentMethod: input.paymentMethod,
          soldByPersonId: soldBy,
        });
        if (ficha.error) {
          warnings.push(`Contrato gravado, mas ligar a ficha da Otimização Google falhou: ${friendlyError(ficha.error)}`);
        } else if (ficha.warning) {
          warnings.push(ficha.warning);
        }
      }

      // Fideliza, mini app, link inteligente e Makers: ficha na área do
      // serviço vendido. Falha aqui não desfaz a venda, só vira aviso.
      try {
        const response = await fetch(`/api/contracts/${contract.id}/fichas`,
          { method: "POST" });
        const fichas = await response.json().catch(() => ({})) as {
          ok?: boolean; created?: string[]; failed?: string[];
        };
        if (!fichas.ok || fichas.failed?.length) {
          warnings.push(`Contrato gravado, mas faltou abrir a ficha em: ${
            fichas.failed?.length ? fichas.failed.join(", ") : "áreas do serviço"}.`);
        }
      } catch {
        warnings.push("Contrato gravado, mas faltou abrir a ficha nas áreas do serviço.");
      }

      // Portal do Cliente automático (26/12/2026): contrato gerado já
      // cria o acesso com o e-mail do lead/cliente (link único + senha
      // provisória + troca obrigatória). Idempotente no servidor e
      // fail-soft: falha aqui não desfaz a venda, só vira aviso.
      try {
        const portalResponse = await fetch("/api/portal/provision", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            clientId, contractId: contract.id,
            email: input.lead.email, displayName: input.lead.companyName,
            origin: "contrato",
          }),
        });
        const portalPayload = await portalResponse.json().catch(() => ({})) as {
          status?: string; reason?: string; emailSent?: boolean;
        };
        if (portalPayload.status === "criado") {
          warnings.push(portalPayload.emailSent
            ? "Acesso ao Portal do Cliente gerado e e-mail com o link enviado ao cliente."
            : "Acesso ao Portal do Cliente gerado; o e-mail não saiu agora — reenvie na aba Portal do Cliente > Enviar acesso.");
        } else if (portalPayload.status === "recusado" && portalPayload.reason) {
          warnings.push(`Portal do Cliente: ${portalPayload.reason}`);
        }
      } catch {
        warnings.push("Contrato gravado, mas gerar o acesso ao Portal do Cliente falhou; envie manualmente na aba Portal do Cliente.");
      }

      // Venda fechada: avisa celular/computador dizendo quem vendeu.
      // O servidor relê o contrato e deduplica; falha aqui não desfaz a venda.
      fireNotificationEvent({ type: "venda", contractId: contract.id });

      return {
        data: contract, configured: true,
        warning: warnings.join(" ") || undefined,
        stockShortfalls,
      };
    },

    getContractBundle: async (id: string) => client
      ? loadContractBundle(client, id) : { error: NOT_CONFIGURED },
    saveContractDetails: async (bundle: ContractBundle, input: ContractDetailsInput) =>
      client ? saveContractDetails(client, bundle, input) : { error: NOT_CONFIGURED },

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

    // ------------------------------------------- Financeiro (derivado)
    // Sem cadastro manual: cobrança e custo nascem do fechamento do
    // contrato (createContract). Aqui só muda o status do pagamento.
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

    // Preços oficiais editáveis (settings.pricing); ausente = padrão
    // de 26/12/2026 (Otimização 297+117, Fideliza 297+97, placa 85/150).
    getPricingSettings: async (): Promise<ModuleResult<PricingSettings>> => {
      const empty = parsePricingSettings(null);
      if (!client) return { data: empty, configured: false };
      const { data, error } = await client.from("settings")
        .select("value").eq("key", "pricing").maybeSingle();
      if (error) return { data: empty, configured: true, error: error.message };
      return { data: parsePricingSettings(data?.value), configured: true };
    },

    savePricingSettings: async (value: PricingSettings): Promise<ModuleResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const profile = await currentProfile();
      const { error } = await client.from("settings").upsert({
        key: "pricing", value, is_secret: false, updated_by: profile?.id ?? null,
      }, { onConflict: "key" });
      if (error) return { data: null, configured: true, error: error.message };
      return { data: null, configured: true };
    },

    // Links de checkout Cakto POR PESSOA (settings.payment_links.byUser):
    // cada sócio tem a própria Cakto e só vê/grava os próprios links.
    getPaymentLinks: async (): Promise<ModuleResult<{
      links: Record<string, string>;
      ownerKey: CaktoSellerKey | null;
      ownerLabel: string | null;
    }>> => {
      const empty = { links: {}, ownerKey: null, ownerLabel: null };
      if (!client) return { data: empty, configured: false };
      const profile = await currentProfile();
      const [linksRow, sellersRow] = await Promise.all([
        client.from("settings").select("value")
          .eq("key", "payment_links").maybeSingle(),
        client.from("settings").select("value")
          .eq("key", "cakto_sellers").maybeSingle(),
      ]);
      if (linksRow.error) {
        return { data: empty, configured: true, error: linksRow.error.message };
      }
      const ownerKey = caktoSellerForProfile(
        parseCaktoSellers(sellersRow.data?.value), profile);
      return {
        data: {
          links: parsePaymentLinksForUser(linksRow.data?.value, profile?.id),
          ownerKey,
          ownerLabel: ownerKey ? caktoSellerLabel(ownerKey) : null,
        },
        configured: true,
      };
    },

    savePaymentLinks: async (
      value: Record<string, string>,
    ): Promise<ModuleResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const profile = await currentProfile();
      if (!profile) {
        return { data: null, configured: true, error: "Sessão expirada. Entre de novo." };
      }
      // Lê o mapa inteiro e regrava só a fatia do usuário logado:
      // os links do outro sócio nunca são tocados.
      const { data: existing, error: readError } = await client
        .from("settings").select("value")
        .eq("key", "payment_links").maybeSingle();
      if (readError) return { data: null, configured: true, error: readError.message };
      const { error } = await client.from("settings").upsert({
        key: "payment_links",
        value: mergePaymentLinksForUser(existing?.value, profile.id, value),
        is_secret: false, updated_by: profile.id,
      }, { onConflict: "key" });
      if (error) return { data: null, configured: true, error: error.message };
      return { data: null, configured: true };
    },

    // Lembretes de cobrança de mensalidade (migration 050): venda
    // Cakto ou manual agenda +30 dias, recorrente; o link da mensagem
    // é o da mensalidade do DONO da venda (Links por pessoa).
    listBillingReminders: async (): Promise<ModuleResult<{
      reminders: BillingReminderRow[];
      caktoChargesAfter30Days: boolean;
      senderName: string | null;
    }>> => {
      const empty = {
        reminders: [] as BillingReminderRow[],
        caktoChargesAfter30Days: false, senderName: null,
      };
      if (!client) return { data: empty, configured: false };
      const profile = await currentProfile();
      const [rows, linksRow, settingsRow, profileRow] = await Promise.all([
        client.from("billing_reminders").select(
          "id,service,status,origin,origin_kind,client_id,lead_id,contract_id,subscription_external_id,seller,seller_profile_id,owner_profile_id,customer_name,customer_phone,customer_email,monthly_cents,currency,payment_link_key,sold_on,due_on,cycle,charged_at,paid_at,created_at",
        ).order("due_on", { ascending: true }).limit(500),
        client.from("settings").select("value")
          .eq("key", "payment_links").maybeSingle(),
        client.from("settings").select("value")
          .eq("key", "billing_reminders").maybeSingle(),
        profile
          ? client.from("profiles").select("full_name")
            .eq("id", profile.id).maybeSingle()
          : Promise.resolve({ data: null }),
      ]);
      if (rows.error) {
        return { data: empty, configured: true, error: rows.error.message };
      }
      const linksValue = linksRow.data?.value;
      const reminders = ((rows.data ?? []) as BillingReminderRow[])
        .map((row) => {
          const ownerId = row.seller_profile_id ?? row.owner_profile_id;
          const ownerLinks = parsePaymentLinksForUser(linksValue, ownerId);
          const viewerLinks = parsePaymentLinksForUser(
            linksValue, profile?.id);
          const paymentLink = ownerLinks[row.payment_link_key]
            ?? (row.seller === KNOWN_PAYMENT_LINKS_OWNER
              ? KNOWN_PAYMENT_LINKS[row.payment_link_key] ?? null : null)
            ?? (!row.seller ? viewerLinks[row.payment_link_key] ?? null : null);
          return { ...row, paymentLink };
        });
      return {
        data: {
          reminders,
          caktoChargesAfter30Days: parseBillingReminderSettings(
            settingsRow.data?.value).caktoChargesAfter30Days,
          senderName: (profileRow.data as { full_name?: string } | null)
            ?.full_name ?? null,
        },
        configured: true,
      };
    },

    createBillingReminder: async (input: {
      service: BillingService;
      clientId: string | null;
      customerName: string; customerPhone: string;
      customerEmail: string;
      monthlyCents: number; soldOn: string;
    }): Promise<ModuleResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const profile = await currentProfile();
      if (!profile) {
        return { data: null, configured: true, error: "Sessão expirada. Entre de novo." };
      }
      const dueOn = firstDueOn(input.soldOn);
      const identityKey = billingIdentityKey({
        clientId: input.clientId, email: input.customerEmail,
        phone: input.customerPhone, name: input.customerName,
      });
      const { error } = await client.from("billing_reminders").insert({
        service: input.service, status: "pendente", origin: "manual",
        origin_kind: "manual", client_id: input.clientId,
        owner_profile_id: profile.id,
        customer_name: input.customerName.trim() || null,
        customer_phone: input.customerPhone.trim() || null,
        customer_email: input.customerEmail.trim() || null,
        monthly_cents: input.monthlyCents, currency: "BRL",
        payment_link_key: paymentLinkKeyForService(input.service),
        sold_on: input.soldOn, due_on: dueOn, cycle: 1,
        source_key: billingSourceKey({
          seller: null, service: input.service, identityKey, dueOn,
        }) + `:${Date.now()}`,
        created_by: profile.id,
      });
      if (error) return { data: null, configured: true, error: error.message };
      return { data: null, configured: true };
    },

    /**
     * Cobrado/pago agenda o próximo ciclo (+30 dias) uma única vez
     * (source_key do ciclo); cancelado encerra sem agendar.
     */
    updateBillingReminderStatus: async (
      reminder: BillingReminderRow, status: BillingReminderStatus,
    ): Promise<ModuleResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const now = new Date().toISOString();
      const { error } = await client.from("billing_reminders").update({
        status,
        charged_at: status === "cobrado" ? now : reminder.charged_at,
        paid_at: status === "pago" ? now : reminder.paid_at,
        cancelled_at: status === "cancelado" ? now : null,
        updated_at: now,
      }).eq("id", reminder.id);
      if (error) return { data: null, configured: true, error: error.message };
      if (status === "cobrado" || status === "pago") {
        const dueOn = nextDueOn(reminder.due_on);
        const identityKey = billingIdentityKey({
          clientId: reminder.client_id, leadId: reminder.lead_id,
          email: reminder.customer_email, phone: reminder.customer_phone,
          name: reminder.customer_name,
        });
        const { error: nextError } = await client
          .from("billing_reminders").insert({
            service: reminder.service, status: "pendente",
            origin: reminder.origin, origin_kind: "renovacao",
            client_id: reminder.client_id, lead_id: reminder.lead_id,
            contract_id: reminder.contract_id,
            subscription_external_id: reminder.subscription_external_id,
            seller: reminder.seller,
            seller_profile_id: reminder.seller_profile_id,
            owner_profile_id: reminder.owner_profile_id,
            customer_name: reminder.customer_name,
            customer_phone: reminder.customer_phone,
            customer_email: reminder.customer_email,
            monthly_cents: reminder.monthly_cents,
            currency: reminder.currency,
            payment_link_key: reminder.payment_link_key,
            sold_on: reminder.due_on, due_on: dueOn,
            cycle: reminder.cycle + 1,
            source_key: billingSourceKey({
              seller: reminder.seller, service: reminder.service,
              identityKey, dueOn,
            }),
          });
        if (nextError && !/duplicate|unique/i.test(nextError.message)) {
          return {
            data: null, configured: true,
            error: `Baixado, mas o próximo ciclo falhou: ${friendlyError(nextError.message)}`,
          };
        }
      }
      return { data: null, configured: true };
    },

    /** Cakto liberou cobrança após 30 dias: lembrete vira conferência. */
    saveBillingReminderSettings: async (
      caktoChargesAfter30Days: boolean,
    ): Promise<ModuleResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const profile = await currentProfile();
      const { error } = await client.from("settings").upsert({
        key: "billing_reminders",
        value: { cakto_charges_after_30_days: caktoChargesAfter30Days },
        is_secret: false, updated_by: profile?.id ?? null,
      }, { onConflict: "key" });
      if (error) return { data: null, configured: true, error: error.message };
      return { data: null, configured: true };
    },

    // Registro Conexões IA (settings.ai_connections): função/status de
    // cada IA. Registrar não conecta — conexão é chave + MCP.
    getAiConnections: async (): Promise<
      ModuleResult<Record<string, AiConnectionRecord>>> => {
      const empty = parseAiConnections(null);
      if (!client) return { data: empty, configured: false };
      const { data, error } = await client.from("settings")
        .select("value").eq("key", "ai_connections").maybeSingle();
      if (error) return { data: empty, configured: true, error: error.message };
      return { data: parseAiConnections(data?.value), configured: true };
    },

    saveAiConnections: async (
      value: Record<string, AiConnectionRecord>,
    ): Promise<ModuleResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const profile = await currentProfile();
      const { error } = await client.from("settings").upsert({
        key: "ai_connections", value: parseAiConnections(value),
        is_secret: false, updated_by: profile?.id ?? null,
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

    /** Edita ou arquiva o produto. Excluir na tela é arquivar: nada se apaga. */
    updateProduct: async (
      productId: string,
      patch: { name?: string; sku?: string | null; min_stock?: number; status?: "archived" },
    ): Promise<ModuleResult<null>> => {
      if (!client) return { data: null, configured: false, error: NOT_CONFIGURED };
      const { data, error } = await client.from("inventory_products")
        .update(patch).eq("id", productId).select("id").maybeSingle();
      if (error) {
        return { data: null, configured: true, error: error.code === "23505"
          ? "Já existe um produto com este SKU." : error.message };
      }
      if (!data) return { data: null, configured: true, error: "Sem permissão para alterar este produto." };
      return { data: null, configured: true };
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
        list<MovementRow>("inventory_movements", "id,product_id,unit_id,movement_type,quantity,note,contract_id,created_at"),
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
