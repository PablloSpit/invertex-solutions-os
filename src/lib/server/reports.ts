import type { SupabaseClient } from "@supabase/supabase-js";
import {
  REPORT_SECTIONS, buildContractsSection, buildFinanceSection,
  buildFunnelSection, buildInventorySection, buildMarketingSection,
  buildProjectsSection, buildProposalsSection, buildSalesSection,
  buildSupportSection, buildTasksSection, periodBounds, saoPauloDay,
  type ReportFilters, type ReportPayload, type ReportSection,
  type ReportSectionDef,
} from "@/lib/domain/reports";
import { canModule } from "@/lib/domain/permissions";
import {
  loadRoleOverrides, type SessionProfile,
} from "@/lib/server/permissions";
import { adminClient } from "@/lib/server/accessGuard";

/**
 * Relatórios no servidor: consulta com a sessão do usuário (RLS de cada
 * tabela valendo) e cada seção só entra se o papel tem view do módulo
 * fonte — financeiro sem financeiro.view não aparece nem na exportação.
 * Filtro é aplicado onde a tabela suporta; onde não suporta (ex.:
 * responsável em payments), a seção declara isso na nota em vez de
 * fingir recorte.
 */

const ROW_LIMIT = 5000;

interface FetchResult<T> {
  rows: T[];
  error: string | null;
  truncated: boolean;
}

async function fetchRows<T>(
  query: PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<FetchResult<T>> {
  const { data, error } = await query;
  if (error) return { rows: [], error: error.message, truncated: false };
  const rows = data ?? [];
  return { rows: rows.slice(0, ROW_LIMIT), error: null, truncated: rows.length > ROW_LIMIT };
}

function withSourceNote(
  section: ReportSection, result: FetchResult<unknown>,
): ReportSection {
  if (result.error) {
    return {
      ...section,
      note: `Fonte indisponível nesta consulta (${section.source}): `
        + "a tabela pode ainda não existir neste ambiente. Zero exibido não é dado real.",
    };
  }
  if (result.truncated) {
    return {
      ...section,
      note: `${section.note} Recorte limitado aos primeiros ${ROW_LIMIT} registros.`,
    };
  }
  return section;
}

export async function buildReport(
  supabase: SupabaseClient,
  profile: SessionProfile,
  filters: ReportFilters,
): Promise<ReportPayload> {
  const generatedAt = new Date().toISOString();
  const today = saoPauloDay(generatedAt);
  const { startIso, endExclusiveIso } = periodBounds(filters);
  const overrides = await loadRoleOverrides(supabase, profile.role);
  const allowed = REPORT_SECTIONS.filter((def) =>
    canModule(profile.role, def.module, "view", overrides));
  const has = (key: ReportSectionDef["key"]) =>
    allowed.some((def) => def.key === key);

  // Responsável é people.id; tabelas com created_by guardam profiles.id.
  let responsibleProfileId: string | null = null;
  if (filters.responsibleId) {
    const { data } = await supabase.from("people")
      .select("profile_id").eq("id", filters.responsibleId).maybeSingle();
    responsibleProfileId = data?.profile_id ?? null;
  }
  // Lead vinculado ao cliente filtrado (funil não tem client_id).
  let clientLeadId: string | null | undefined;
  if (filters.clientId) {
    const { data } = await supabase.from("clients")
      .select("lead_id").eq("id", filters.clientId).maybeSingle();
    clientLeadId = data?.lead_id ?? null;
  }

  const jobs = new Map<string, Promise<ReportSection>>();

  if (has("vendas") || has("contratos")) {
    jobs.set("contracts", (async () => {
      let query = supabase.from("contracts")
        .select("status,total_amount,created_at,ends_on,client_id,sold_by,created_by")
        .gte("created_at", startIso).lt("created_at", endExclusiveIso)
        .order("created_at", { ascending: false }).limit(ROW_LIMIT + 1);
      if (filters.clientId) query = query.eq("client_id", filters.clientId);
      if (filters.status) query = query.eq("status", filters.status);
      if (filters.responsibleId) {
        query = responsibleProfileId
          ? query.or(`sold_by.eq.${filters.responsibleId},created_by.eq.${responsibleProfileId}`)
          : query.eq("sold_by", filters.responsibleId);
      }
      const result = await fetchRows(query);
      return withSourceNote(
        buildContractsSection(result.rows, generatedAt, today), result);
    })());
    // Vendas reaproveita a mesma consulta de contratos do período.
    jobs.set("vendas", (async () => {
      let query = supabase.from("contracts")
        .select("status,total_amount,created_at,ends_on,client_id,sold_by,created_by")
        .gte("created_at", startIso).lt("created_at", endExclusiveIso)
        .in("status", ["gerado", "fechado"])
        .order("created_at", { ascending: false }).limit(ROW_LIMIT + 1);
      if (filters.clientId) query = query.eq("client_id", filters.clientId);
      if (filters.status) query = query.eq("status", filters.status);
      if (filters.responsibleId) {
        query = responsibleProfileId
          ? query.or(`sold_by.eq.${filters.responsibleId},created_by.eq.${responsibleProfileId}`)
          : query.eq("sold_by", filters.responsibleId);
      }
      const result = await fetchRows(query);
      return withSourceNote(buildSalesSection(result.rows, generatedAt), result);
    })());
  }

  if (has("funil")) {
    jobs.set("funil", (async () => {
      if (filters.clientId && !clientLeadId) {
        const section = buildFunnelSection([], generatedAt);
        return {
          ...section,
          note: "Cliente filtrado sem lead vinculado: funil vazio neste recorte.",
        };
      }
      let query = supabase.from("leads")
        .select("status,source,city,niche,created_at")
        .gte("created_at", startIso).lt("created_at", endExclusiveIso)
        .order("created_at", { ascending: false }).limit(ROW_LIMIT + 1);
      if (filters.clientId && clientLeadId) query = query.eq("id", clientLeadId);
      if (filters.status) query = query.eq("status", filters.status);
      if (filters.responsibleId) {
        const id = filters.responsibleId;
        query = query.or(
          `assigned_to.eq.${id},prospected_by.eq.${id},contacted_by.eq.${id},sold_by.eq.${id}`);
      }
      const result = await fetchRows(query);
      return withSourceNote(buildFunnelSection(result.rows, generatedAt), result);
    })());
  }

  if (has("propostas")) {
    jobs.set("propostas", (async () => {
      let query = supabase.from("proposals")
        .select("status,total_amount,created_at,client_id,created_by")
        .is("deleted_at", null)
        .gte("created_at", startIso).lt("created_at", endExclusiveIso)
        .order("created_at", { ascending: false }).limit(ROW_LIMIT + 1);
      if (filters.clientId) query = query.eq("client_id", filters.clientId);
      if (filters.status) query = query.eq("status", filters.status);
      if (filters.responsibleId) {
        // Proposta guarda created_by (perfil); sem perfil vinculado, zero honesto.
        query = query.eq("created_by", responsibleProfileId ?? filters.responsibleId);
      }
      const result = await fetchRows(query);
      return withSourceNote(buildProposalsSection(result.rows, generatedAt), result);
    })());
  }

  if (has("projetos")) {
    jobs.set("projetos", (async () => {
      let query = supabase.from("projects")
        .select("status,product,due_on,created_at,client_id,owner_person_id")
        .gte("created_at", startIso).lt("created_at", endExclusiveIso)
        .order("created_at", { ascending: false }).limit(ROW_LIMIT + 1);
      if (filters.clientId) query = query.eq("client_id", filters.clientId);
      if (filters.status) query = query.eq("status", filters.status);
      if (filters.responsibleId) query = query.eq("owner_person_id", filters.responsibleId);
      const result = await fetchRows(query);
      return withSourceNote(
        buildProjectsSection(result.rows, generatedAt, today), result);
    })());
  }

  if (has("tarefas")) {
    jobs.set("tarefas", (async () => {
      let query = supabase.from("tasks")
        .select("status,priority,due_at,completed_at,created_at,client_id,assignee_person_id")
        .is("deleted_at", null)
        .gte("created_at", startIso).lt("created_at", endExclusiveIso)
        .order("created_at", { ascending: false }).limit(ROW_LIMIT + 1);
      if (filters.clientId) query = query.eq("client_id", filters.clientId);
      if (filters.status) query = query.eq("status", filters.status);
      if (filters.responsibleId) query = query.eq("assignee_person_id", filters.responsibleId);
      const result = await fetchRows(query);
      return withSourceNote(
        buildTasksSection(result.rows, generatedAt, generatedAt), result);
    })());
  }

  if (has("atendimento")) {
    jobs.set("atendimento", (async () => {
      let query = supabase.from("support_tickets")
        .select("status,priority,category,sla_due_at,resolved_at,created_at,client_id,assignee_person_id")
        .is("deleted_at", null)
        .gte("created_at", startIso).lt("created_at", endExclusiveIso)
        .order("created_at", { ascending: false }).limit(ROW_LIMIT + 1);
      if (filters.clientId) query = query.eq("client_id", filters.clientId);
      if (filters.status) query = query.eq("status", filters.status);
      if (filters.responsibleId) query = query.eq("assignee_person_id", filters.responsibleId);
      const result = await fetchRows(query);
      return withSourceNote(
        buildSupportSection(result.rows, generatedAt, generatedAt), result);
    })());
  }

  if (has("marketing")) {
    jobs.set("marketing", (async () => {
      let query = supabase.from("marketing_campaigns")
        .select("status,channel,source,budget_amount,manual_metrics,starts_on,ends_on,client_id,created_by")
        .is("deleted_at", null)
        .or(`starts_on.is.null,starts_on.lte.${filters.to}`)
        .or(`ends_on.is.null,ends_on.gte.${filters.from}`)
        .order("created_at", { ascending: false }).limit(ROW_LIMIT + 1);
      if (filters.clientId) query = query.eq("client_id", filters.clientId);
      if (filters.status) query = query.eq("status", filters.status);
      if (filters.responsibleId) {
        query = query.eq("created_by", responsibleProfileId ?? filters.responsibleId);
      }
      const result = await fetchRows(query);
      return withSourceNote(buildMarketingSection(result.rows, generatedAt), result);
    })());
  }

  if (has("financeiro")) {
    jobs.set("financeiro", (async () => {
      const wantReceived = !filters.status || filters.status === "pago";
      const wantDue = !filters.status
        || ["previsto", "atrasado"].includes(filters.status);
      let receivedQuery = supabase.from("payments")
        .select("amount,fee_amount,net_amount,status,method,due_date,paid_at,client_id")
        .eq("status", "pago")
        .gte("paid_at", startIso).lt("paid_at", endExclusiveIso)
        .limit(ROW_LIMIT + 1);
      if (filters.clientId) receivedQuery = receivedQuery.eq("client_id", filters.clientId);
      let dueQuery = supabase.from("payments")
        .select("amount,fee_amount,net_amount,status,method,due_date,paid_at,client_id")
        .in("status", filters.status ? [filters.status] : ["previsto", "atrasado"])
        .gte("due_date", filters.from).lte("due_date", filters.to)
        .limit(ROW_LIMIT + 1);
      if (filters.clientId) dueQuery = dueQuery.eq("client_id", filters.clientId);
      let costsQuery = supabase.from("costs")
        .select("category,amount,incurred_at,project_id")
        .gte("incurred_at", filters.from).lte("incurred_at", filters.to)
        .limit(ROW_LIMIT + 1);
      if (filters.clientId) {
        const { data: clientProjects } = await supabase.from("projects")
          .select("id").eq("client_id", filters.clientId).limit(ROW_LIMIT);
        const projectIds = (clientProjects ?? []).map((row) => row.id);
        costsQuery = projectIds.length
          ? costsQuery.in("project_id", projectIds)
          : costsQuery.eq("project_id", filters.clientId);
      }
      const [received, due, costs] = await Promise.all([
        wantReceived ? fetchRows(receivedQuery)
          : Promise.resolve({ rows: [], error: null, truncated: false }),
        wantDue ? fetchRows(dueQuery)
          : Promise.resolve({ rows: [], error: null, truncated: false }),
        fetchRows(costsQuery),
      ]);
      const section = buildFinanceSection({
        received: received.rows, due: due.rows, costs: costs.rows, today,
      }, generatedAt);
      const firstError = received.error ?? due.error ?? costs.error;
      const noted = withSourceNote(section, {
        rows: [], error: firstError,
        truncated: received.truncated || due.truncated || costs.truncated,
      });
      return filters.responsibleId
        ? {
          ...noted,
          note: `${noted.note} Pagamentos/despesas não guardam responsável: `
            + "o filtro de responsável não se aplica a esta seção.",
        }
        : noted;
    })());
  }

  if (has("produtos")) {
    jobs.set("produtos", (async () => {
      let unitsQuery = supabase.from("inventory_units")
        .select("product_id,status,client_id")
        .limit(ROW_LIMIT + 1);
      if (filters.clientId) unitsQuery = unitsQuery.eq("client_id", filters.clientId);
      if (filters.status) unitsQuery = unitsQuery.eq("status", filters.status);
      const [products, units] = await Promise.all([
        fetchRows(supabase.from("inventory_products")
          .select("id,name,min_stock,status").eq("status", "active")
          .order("name").limit(ROW_LIMIT + 1)),
        fetchRows(unitsQuery),
      ]);
      const section = buildInventorySection(products.rows, units.rows, generatedAt);
      return withSourceNote(section, {
        rows: [], error: products.error ?? units.error,
        truncated: products.truncated || units.truncated,
      });
    })());
  }

  const sections: ReportSection[] = [];
  for (const def of allowed) {
    const jobKey = def.key === "contratos" ? "contracts" : def.key;
    const job = jobs.get(jobKey);
    if (job) sections.push(await job);
  }

  const canSeeClients = canModule(profile.role, "clientes", "view", overrides);
  const [clientsResult, peopleResult] = await Promise.all([
    canSeeClients
      ? supabase.from("clients").select("id,company_name")
        .is("deleted_at", null).order("company_name").limit(500)
      : Promise.resolve({ data: [] as { id: string; company_name: string }[] }),
    supabase.from("people").select("id,full_name")
      .eq("status", "active").order("full_name").limit(500),
  ]);

  return {
    generatedAt,
    period: { from: filters.from, to: filters.to },
    filters,
    sections,
    options: {
      clients: (clientsResult.data ?? []).map((row) => ({
        id: row.id, name: row.company_name,
      })),
      people: (peopleResult.data ?? []).map((row) => ({
        id: row.id, name: row.full_name,
      })),
    },
  };
}

/** Nome de cliente por id, só para rotular linha (sem contato sensível). */
export async function clientNames(
  supabase: SupabaseClient,
  ids: (string | null | undefined)[],
): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter(Boolean))] as string[];
  if (!unique.length) return new Map();
  const { data } = await supabase.from("clients")
    .select("id,company_name").in("id", unique);
  return new Map((data ?? []).map((row) => [row.id, row.company_name]));
}

/**
 * Auditoria da exportação em audit_log, sem dado sensível (só formato,
 * período e seções). audit_log não aceita insert de sessão (RLS), então
 * usa service_role do servidor quando configurado; sem ele, tenta pela
 * sessão e não derruba a exportação — o retorno diz se registrou.
 */
export async function auditReportExport(
  supabase: SupabaseClient,
  profile: SessionProfile,
  detail: Record<string, unknown>,
): Promise<boolean> {
  const row = {
    actor_profile: profile.id,
    action: "reports.export",
    entity: "reports",
    entity_id: null,
    origin: "app",
    detail,
  };
  const admin = adminClient();
  if (admin) {
    const { error } = await admin.from("audit_log").insert(row);
    if (!error) return true;
  }
  const { error } = await supabase.from("audit_log").insert(row);
  return !error;
}
