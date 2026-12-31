import { NextResponse } from "next/server";
import {
  buildCityPerformance, buildCityRevenue, buildCitySetup, buildCityView, CITY_COUNTS, type CityItem, type CityRoom,
} from "@/lib/domain/ai-city";
import { PROJECT_STATUS_LABELS } from "@/lib/domain/modules";
import {
  PROPOSAL_STATUS_LABELS, TASK_STATUS_LABELS, TICKET_STATUS_LABELS,
} from "@/lib/domain/operations";
import { partnerFromAccount } from "@/lib/domain/partner";
import { canModule, type PermissionModule } from "@/lib/domain/permissions";
import { loadRoleOverrides, loadSessionProfile } from "@/lib/server/permissions";
import { createClient } from "@/lib/supabase/server";
import { loadSocialHub, socialAdmin } from "@/lib/server/socialHub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CLOSED_LEADS = "(aguardando_aprovacao,fechado,sem_interesse,bloqueado,nunca_abordar,arquivado)";
const RECENT = 5;

type CountResult = PromiseLike<{ count: number | null; error: unknown }>;
type RowsResult = PromiseLike<{ data: unknown[] | null; error: unknown }>;

/**
 * Números reais para a AI City. Só leitura, com a sessão de quem abriu:
 * a RLS vale em tudo e o WhatsApp mostra apenas o número da própria conta.
 */
export async function GET() {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Sistema não conectado neste ambiente." }, { status: 503 });
  }
  const profile = await loadSessionProfile(supabase);
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  const [overrides, person] = await Promise.all([
    loadRoleOverrides(supabase, profile.role),
    supabase.from("profiles").select("full_name").eq("id", profile.id).maybeSingle(),
  ]);
  const allowed = new Set<PermissionModule>(CITY_COUNTS.map((count) => count.module)
    .filter((module) => profile.role === "admin_master"
      || canModule(profile.role, module, "view", overrides)));

  const now = new Date().toISOString();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" })
    .format(new Date());
  const total = (table: string) =>
    supabase.from(table).select("id", { count: "exact", head: true });
  const openTasks = () => total("tasks").is("deleted_at", null)
    .in("status", ["pendente", "em_andamento", "aguardando"]);
  const openChats = () => total("whatsapp_conversations")
    .eq("owner_profile_id", profile.id).eq("resolved", false);

  // Social Media / Makers do próprio sócio (configuração cifrada dele),
  // lido uma vez e reaproveitado nas quatro contagens e nos itens.
  let socialPromise: ReturnType<typeof loadSocialHub> | null = null;
  const socialHub = () => {
    if (!socialPromise) {
      const db = socialAdmin();
      socialPromise = db
        ? loadSocialHub(db, profile.id, profile.email)
        : Promise.reject(new Error("sem servidor"));
    }
    return socialPromise;
  };
  const socialCount = (pick: (social: Awaited<ReturnType<typeof loadSocialHub>>) => number) =>
    async (): Promise<{ count: number | null; error: unknown }> => {
      try { return { count: pick(await socialHub()), error: null }; }
      catch (error) { return { count: null, error }; }
    };

  const queries: Record<string, () => CountResult> = {
    tarefasAbertas: () => openTasks(),
    tarefasAtrasadas: () => openTasks().lt("due_at", now),
    leadsContatar: () => total("leads").in("status", ["frio", "morno", "quente"]),
    leadsAprovar: () => total("leads").eq("status", "aguardando_aprovacao"),
    retornos: () => total("leads").lt("next_contact_at", now)
      .not("status", "in", CLOSED_LEADS),
    conversas: () => openChats(),
    conversasEsperando: () => openChats().eq("waiting_owner", true),
    respostasAprovar: () => total("whatsapp_messages")
      .eq("owner_profile_id", profile.id).eq("status", "sugerida"),
    negociando: () => total("leads").in("status", ["interessado", "em_negociacao"]),
    propostas: () => total("proposals").is("deleted_at", null).eq("status", "enviada"),
    contratos: () => total("contracts").eq("status", "gerado"),
    projetosProducao: () => total("projects").eq("status", "em_producao"),
    projetosFila: () => total("projects").eq("status", "aguardando_criacao"),
    projetosRevisao: () => total("projects").eq("status", "em_revisao"),
    cobrancas: () => total("billing_reminders").eq("status", "pendente").lte("due_on", today),
    pagamentosAtrasados: () => total("payments")
      .or(`status.eq.atrasado,and(status.eq.previsto,due_date.lt.${today})`),
    pagamentosPrevistos: () => total("payments").eq("status", "previsto")
      .or(`due_date.gte.${today},due_date.is.null`),
    chamados: () => total("support_tickets").is("deleted_at", null)
      .in("status", ["aberto", "em_atendimento"]),
    chamadosCliente: () => total("support_tickets").is("deleted_at", null)
      .eq("status", "aguardando_cliente"),
    makersClientes: () => socialCount((social) =>
      social.clients.filter((c) => c.status === "ativo").length)(),
    makersAprovar: () => socialCount((social) =>
      social.contents.filter((c) => c.status === "aguardando_aprovacao").length)(),
    makersAgendados: () => socialCount((social) =>
      social.contents.filter((c) => c.status === "agendado").length)(),
    makersCaptacao: () => socialCount((social) =>
      social.captureLeads.filter((c) => c.status === "novo").length)(),
  };

  const counts: Record<string, number | null> = {};
  const readCounts = CITY_COUNTS
    .filter((count) => allowed.has(count.module))
    .map(async ({ key }) => {
      const { count, error } = await queries[key]();
      counts[key] = error ? null : count;
    });

  const items: Partial<Record<CityRoom, CityItem[]>> = {};
  const readItems = async (
    room: CityRoom, module: PermissionModule, query: () => RowsResult,
    toItem: (row: Record<string, string | null>) => CityItem,
  ) => {
    if (!allowed.has(module)) return;
    const { data, error } = await query();
    if (!error && data) {
      items[room] = data.map((row) => toItem(row as Record<string, string | null>));
    }
  };

  const readSocial = async () => {
    if (!allowed.has("marketing")) return;
    try {
      const social = await socialHub();
      items["Criação"] = [...(items["Criação"] ?? []),
        ...social.clients.filter((c) => c.status !== "encerrado").slice(0, 3)
          .map((c) => ({ titulo: c.businessName, href: "/social-media-hub",
            detalhe: `Makers: ${c.status}` }))];
    } catch { /* contagens já mostram Indisponível */ }
  };

  await Promise.all([
    readSocial(),
    ...readCounts,
    readItems("Coordenação", "tarefas",
      () => supabase.from("tasks").select("title,status").is("deleted_at", null)
        .in("status", ["pendente", "em_andamento", "aguardando"])
        .order("due_at", { ascending: true, nullsFirst: false }).limit(RECENT),
      (row) => ({ titulo: row.title ?? "Tarefa", href: "/tarefas",
        detalhe: TASK_STATUS_LABELS[row.status ?? ""] ?? "" })),
    readItems("Prospecção", "leads",
      () => supabase.from("leads").select("company_name,niche,city")
        .in("status", ["frio", "morno", "quente"])
        .order("created_at", { ascending: false }).limit(RECENT),
      (row) => ({ titulo: row.company_name ?? "Lead", href: "/leads",
        detalhe: [row.niche, row.city].filter(Boolean).join(", ") })),
    readItems("Atendimento", "atendimento",
      () => supabase.from("whatsapp_conversations").select("contact_name,company_name,contact_phone")
        .eq("owner_profile_id", profile.id).eq("resolved", false)
        .eq("waiting_owner", true)
        .order("last_message_at", { ascending: false }).limit(RECENT),
      (row) => ({ titulo: row.contact_name || row.company_name || row.contact_phone || "Conversa",
        detalhe: "Esperando você responder", href: "/whatsapp-auto" })),
    readItems("Comercial", "propostas",
      () => supabase.from("proposals").select("title,number,status").is("deleted_at", null)
        .in("status", ["rascunho", "enviada"])
        .order("created_at", { ascending: false }).limit(RECENT),
      (row) => ({ titulo: row.title ?? "Proposta", href: "/propostas",
        detalhe: PROPOSAL_STATUS_LABELS[row.status ?? ""] ?? "" })),
    readItems("Criação", "projetos",
      () => supabase.from("projects").select("name,status")
        .in("status", ["aguardando_criacao", "em_producao", "em_revisao"])
        .order("updated_at", { ascending: false }).limit(RECENT),
      (row) => ({ titulo: row.name ?? "Projeto", href: "/projetos",
        detalhe: PROJECT_STATUS_LABELS[row.status ?? ""] ?? "" })),
    readItems("Financeiro", "financeiro",
      () => supabase.from("billing_reminders").select("customer_name,due_on")
        .eq("status", "pendente").lte("due_on", today)
        .order("due_on", { ascending: true }).limit(RECENT),
      (row) => ({ titulo: row.customer_name ?? "Cliente", href: "/cobrancas",
        detalhe: `Venceu em ${(row.due_on ?? "").split("-").reverse().join("/")}` })),
    readItems("Suporte", "atendimento",
      () => supabase.from("support_tickets").select("subject,status").is("deleted_at", null)
        .in("status", ["aberto", "em_atendimento", "aguardando_cliente"])
        .order("created_at", { ascending: false }).limit(RECENT),
      (row) => ({ titulo: row.subject ?? "Chamado", href: "/atendimento",
        detalhe: TICKET_STATUS_LABELS[row.status ?? ""] ?? "" })),
  ]);

  const start = `${today}T00:00:00-03:00`;
  const end = new Date(Date.parse(start) + 86400000).toISOString();
  const monthStart = `${today.slice(0, 8)}01T00:00:00-03:00`;
  const paidQuery = (from: string, to: string) => supabase.from("payments")
    .select("amount,net_amount,currency,contract_id")
    .eq("status", "pago").gte("paid_at", from).lt("paid_at", to);
  const doneQuery = (from: string, to: string) => total("tasks").is("deleted_at", null)
    .eq("status", "concluida").gte("completed_at", from).lt("completed_at", to);
  const overdueQuery = (from: string, to: string) => openTasks()
    .gte("due_at", from).lt("due_at", to).lt("due_at", now);
  const [paid, paidMonth, clientsActive, clientsDay, doneDay, overdueDay, doneMonth, overdueMonth, wa, hub] = await Promise.all([
    paidQuery(start, end),
    paidQuery(monthStart, end),
    total("clients").eq("status", "active"),
    total("clients").gte("created_at", start).lt("created_at", end),
    doneQuery(start, end), overdueQuery(start, end),
    doneQuery(monthStart, end), overdueQuery(monthStart, end),
    supabase.from("whatsapp_sessions").select("status")
      .eq("owner_profile_id", profile.id).limit(10),
    supabase.from("settings").select("value").eq("key", "ai_hub").maybeSingle(),
  ]);
  const allPaid = [...(paid.data ?? []), ...(paidMonth.data ?? [])];
  const contractIds = [...new Set(allPaid.map((r) => r.contract_id).filter(Boolean))];
  const contracts = contractIds.length
    ? await supabase.from("contracts").select("id,sold_by,created_by").in("id", contractIds)
    : { data: [] };
  const sellerIds = [...new Set((contracts.data ?? [])
    .flatMap((c) => [c.sold_by, c.created_by]).filter(Boolean))];
  const people = sellerIds.length
    ? await supabase.from("people").select("id,full_name").in("id", sellerIds)
    : { data: [] };
  const sellerByContract = new Map((contracts.data ?? []).map((c) => [
    c.id, (people.data ?? []).find((personRow) =>
      personRow.id === (c.sold_by ?? c.created_by))?.full_name ?? null,
  ]));
  const revenueOf = (rows: typeof paid.data) => buildCityRevenue(
    (rows ?? []).map((r) => ({ ...r, seller: r.contract_id ? sellerByContract.get(r.contract_id) ?? null : null })));
  const faturamentoDia = paid.error ? null : revenueOf(paid.data);
  const resumoDia = paid.error ? null : {
    faturamento: faturamentoDia,
    clientes: clientsDay.error ? null : clientsDay.count,
    performance: buildCityPerformance(
      doneDay.error ? null : doneDay.count, overdueDay.error ? null : overdueDay.count),
  };
  const resumoMes = paidMonth.error ? null : {
    faturamento: revenueOf(paidMonth.data),
    clientes: clientsActive.error ? null : clientsActive.count,
    performance: buildCityPerformance(
      doneMonth.error ? null : doneMonth.count, overdueMonth.error ? null : overdueMonth.count),
  };
  const hubValue = hub.data?.value as { providers?: unknown[] } | null;
  const configuracao = buildCitySetup({
    whatsapp: (wa.data ?? []).some((r) => r.status === "conectado" || r.status === "connected"),
    ia: Array.isArray(hubValue?.providers) && hubValue.providers.length > 0,
    agentes: false,
  });

  return NextResponse.json({
    ok: true,
    socio: partnerFromAccount(person.data?.full_name, profile.email),
    faturamentoDia, resumoDia, resumoMes, configuracao,
    ...buildCityView(counts, allowed, items),
    lidoEm: now,
  }, { headers: { "Cache-Control": "no-store" } });
}
