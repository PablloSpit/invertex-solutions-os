import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  APPROVAL_DEFAULT_ACCEPTANCE_TEXT, APPROVAL_DEFAULT_PRIVACY_TEXT,
  approvalOutcome, approvalValidityDays, calculateQuote, canTransitionRequest, clientQuoteView,
  infinityCanRelease, infinityDuplicateWarning, normalizeDocument,
  QUOTE_DECIDABLE, QUOTE_ISSUABLE,
  quoteViewLeaksSecret, releaseDecision, scopeBalance, suggestClassification,
  validateDocument, type QuoteItemInput, type RequestState,
  type ScopeClassification,
} from "@/lib/domain/expansion";
import { validateMonitorUrl } from "@/lib/domain/automations";
import type { PermissionModule } from "@/lib/domain/permissions";
import { displayLabel } from "@/lib/domain/display-text";
import { auditEvent } from "@/lib/server/authAudit";
import {
  contentHash, emitInternalEvent, enqueueJob, featureEnabled,
  loadFeatureFlags, newApprovalToken, runAutomationEngine,
} from "@/lib/server/expansion";
import { hasModulePermission } from "@/lib/server/permissions";
import { jsonError, requireModule } from "@/lib/server/routeGuard";
import { adminClient } from "@/lib/server/accessGuard";
import { provisionPortalAccess } from "@/lib/server/portalAccess";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * API da expansão (módulos 4.1–4.11). Permissão verificada no servidor
 * por recurso/ação; função sensível (preço/custo/margem, cortesia,
 * liberação, estorno, credencial, automação externa) só sócio até
 * DP-21. Função dependente de decisão/credencial responde
 * "Aguardando configuração", nunca simula sucesso.
 */

interface ResourceDef {
  table: string;
  module: PermissionModule;
  order: string;
  searchColumns: string[];
  select?: string;
}

const RESOURCES: Record<string, ResourceDef> = {
  solicitacoes: { table: "change_requests", module: "solicitacoes", order: "created_at", searchColumns: ["title", "description"] },
  solicitacao_itens: { table: "change_request_items", module: "solicitacoes", order: "created_at", searchColumns: ["description"] },
  solicitacao_comentarios: { table: "change_request_comments", module: "solicitacoes", order: "created_at", searchColumns: ["body"] },
  solicitacao_timeline: { table: "change_request_timeline", module: "solicitacoes", order: "created_at", searchColumns: ["to_state"] },
  escopo_versoes: { table: "scope_versions", module: "escopo", order: "created_at", searchColumns: ["notes"] },
  escopo_itens: { table: "scope_items", module: "escopo", order: "created_at", searchColumns: ["description", "service_code"] },
  escopo_consumos: { table: "scope_consumptions", module: "escopo", order: "created_at", searchColumns: ["reason"] },
  escopo_decisoes: { table: "scope_decisions", module: "escopo", order: "created_at", searchColumns: ["reason", "classification"] },
  servicos: { table: "service_catalog", module: "orcamentos", order: "created_at", searchColumns: ["name", "code"] },
  servico_precos: { table: "service_prices", module: "orcamentos", order: "created_at", searchColumns: [] },
  orcamentos: { table: "quotes", module: "orcamentos", order: "created_at", searchColumns: ["conditions"] },
  orcamento_itens: { table: "quote_items", module: "orcamentos", order: "created_at", searchColumns: ["name"] },
  aprovacoes: { table: "client_approvals", module: "solicitacoes", order: "created_at", searchColumns: ["title", "summary"] },
  aprovacao_links: { table: "client_approval_links", module: "solicitacoes", order: "created_at", searchColumns: ["approver_name", "approver_email"], select: "id,approval_id,approver_name,approver_email,state,expires_at,sent_at,first_viewed_at,view_count,responded_at,response_name,response_comment,created_at" },
  cobrancas: { table: "charges", module: "financeiro", order: "created_at", searchColumns: ["description"] },
  pagamentos: { table: "expansion_payments", module: "financeiro", order: "created_at", searchColumns: ["origin", "external_id"] },
  infinity: { table: "infinity_manual_entries", module: "financeiro", order: "created_at", searchColumns: ["service_description", "transaction_id"] },
  cakto_nao_identificados: { table: "cakto_unidentified", module: "financeiro", order: "created_at", searchColumns: ["customer_name", "customer_email"] },
  conciliacoes: { table: "reconciliations", module: "financeiro", order: "created_at", searchColumns: ["detail", "external_id"] },
  webhook_eventos: { table: "webhook_events", module: "financeiro", order: "received_at", searchColumns: ["event_type", "external_id"], select: "id,provider,event_type,external_id,state,attempts,last_error,received_at,processed_at" },
  conexoes: { table: "external_connections", module: "configuracoes", order: "created_at", searchColumns: ["provider", "account_label"] },
  calendario_vinculos: { table: "calendar_links", module: "tarefas", order: "created_at", searchColumns: ["title"] },
  assinatura_documentos: { table: "signature_documents", module: "contratos", order: "created_at", searchColumns: ["title"] },
  monitor_ativos: { table: "monitored_sites", module: "monitor", order: "created_at", searchColumns: ["name", "url"] },
  monitor_incidentes: { table: "monitor_incidents", module: "monitor", order: "started_at", searchColumns: ["failure_type", "cause"] },
  google_recursos: { table: "google_resources", module: "google_connect", order: "created_at", searchColumns: ["label", "external_id"] },
  google_metricas: { table: "google_metrics", module: "google_connect", order: "metric_date", searchColumns: ["metric"] },
  regras: { table: "automation_engine_rules", module: "automacoes", order: "created_at", searchColumns: ["name", "trigger_event"] },
  regra_execucoes: { table: "automation_engine_runs", module: "automacoes", order: "created_at", searchColumns: ["result"] },
  eventos: { table: "internal_events", module: "automacoes", order: "created_at", searchColumns: ["type", "entity_type"] },
  fila: { table: "job_queue", module: "automacoes", order: "created_at", searchColumns: ["kind", "last_error"] },
  clientes: { table: "clients", module: "clientes", order: "created_at", searchColumns: ["company_name", "email"], select: "id,company_name,legal_name,document,document_normalized,email,phone,city,state,status,created_at" },
  contratos: { table: "contracts", module: "contratos", order: "created_at", searchColumns: ["city"], select: "id,client_id,status,total_amount,currency,created_at" },
  projetos: { table: "projects", module: "projetos", order: "created_at", searchColumns: ["name"], select: "id,client_id,contract_id,name,status,created_at" },
};

function bad(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

function str(body: Record<string, unknown>, key: string): string | null {
  const value = body[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function num(body: Record<string, unknown>, key: string): number | null {
  const value = body[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

async function pendingPanel(supabase: SupabaseClient) {
  const count = async (table: string, apply: (q: never) => never) => {
    try {
      const query = apply(supabase.from(table)
        .select("id", { count: "exact", head: true }) as never) as unknown as
        Promise<{ count: number | null }>;
      const { count: total } = await query;
      return total ?? 0;
    } catch { return 0; }
  };
  const soon = new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString();
  return {
    solicitacoesEmAnalise: await count("change_requests",
      (q: never) => (q as { in: (c: string, v: string[]) => never })
        .in("state", ["aberta", "em_analise", "aguardando_informacoes"])),
    aprovacoesVencendo: await count("client_approval_links",
      (q: never) => (q as { in: (c: string, v: string[]) => { lte: (c: string, v: string) => never } })
        .in("state", ["enviada", "visualizada"]).lte("expires_at", soon)),
    pagamentosNaoIdentificados: await count("cakto_unidentified",
      (q: never) => (q as { eq: (c: string, v: string) => never }).eq("state", "aguardando")),
    incidentesAbertos: await count("monitor_incidents",
      (q: never) => (q as { in: (c: string, v: string[]) => never })
        .in("state", ["suspeita", "aberto", "reconhecido", "em_tratamento"])),
    falhasIntegracao: await count("job_queue",
      (q: never) => (q as { eq: (c: string, v: string) => never }).eq("state", "falhou")),
    limitesEscopo: await count("change_request_items",
      (q: never) => (q as { eq: (c: string, v: string) => never }).eq("classification", "excedente")),
  };
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const resource = url.searchParams.get("recurso") ?? "pendencias";
  if (resource === "pendencias" || resource === "flags") {
    const guard = await requireModule("solicitacoes", "view", "ver pendências");
    if (!guard.ok) return guard.response;
    const [panel, flags] = await Promise.all([
      pendingPanel(guard.supabase), loadFeatureFlags(guard.supabase),
    ]);
    return NextResponse.json({ ok: true, pendencias: panel, flags });
  }
  if (resource === "duplicados_documento") {
    const guard = await requireModule("clientes", "view", "ver duplicados");
    if (!guard.ok) return guard.response;
    const { data, error } = await guard.supabase
      .from("client_document_duplicates").select("*").limit(100);
    if (error) return jsonError(error, "Não foi possível listar duplicados.", 500);
    return NextResponse.json({ ok: true, items: data ?? [] });
  }
  if (resource === "cliente_timeline") {
    const guard = await requireModule("clientes", "view", "ver ficha do cliente");
    if (!guard.ok) return guard.response;
    const clientId = url.searchParams.get("client_id");
    if (!clientId) return bad("Informe o cliente.");
    const [requests, quotes, approvals, charges, incidents, events] =
      await Promise.all([
        guard.supabase.from("change_requests").select("id,number,title,state,created_at").eq("client_id", clientId).order("created_at", { ascending: false }).limit(50),
        guard.supabase.from("quotes").select("id,number,state,total_cents,created_at").eq("client_id", clientId).order("created_at", { ascending: false }).limit(50),
        guard.supabase.from("client_approvals").select("id,title,state,version,created_at").eq("client_id", clientId).order("created_at", { ascending: false }).limit(50),
        guard.supabase.from("charges").select("id,description,state,amount_cents,created_at").eq("client_id", clientId).order("created_at", { ascending: false }).limit(50),
        guard.supabase.from("monitor_incidents").select("id,state,severity,started_at").eq("client_id", clientId).order("started_at", { ascending: false }).limit(50),
        guard.supabase.from("internal_events").select("id,type,entity_type,entity_id,created_at").eq("client_id", clientId).order("created_at", { ascending: false }).limit(50),
      ]);
    return NextResponse.json({
      ok: true,
      solicitacoes: requests.data ?? [], orcamentos: quotes.data ?? [],
      aprovacoes: approvals.data ?? [], cobrancas: charges.data ?? [],
      incidentes: incidents.data ?? [], eventos: events.data ?? [],
    });
  }
  const def = RESOURCES[resource];
  if (!def) return bad("Recurso desconhecido.", 404);
  const exportCsv = url.searchParams.get("formato") === "csv";
  const guard = await requireModule(
    def.module, exportCsv ? "export" : "view", `ver ${resource}`);
  if (!guard.ok) return guard.response;
  const page = Math.max(1, Number(url.searchParams.get("pagina") ?? 1));
  const perPage = Math.min(100, Math.max(5, Number(url.searchParams.get("por_pagina") ?? 25)));
  let query = guard.supabase.from(def.table)
    .select(def.select ?? "*", { count: "exact" })
    .order(def.order, { ascending: false })
    .order("id")
    .range((page - 1) * perPage, page * perPage - 1);
  const search = url.searchParams.get("busca")?.trim();
  if (search && def.searchColumns.length) {
    const safe = search.replace(/[%_,()]/g, " ").trim();
    if (safe) {
      query = query.or(def.searchColumns
        .map((column) => `${column}.ilike.%${safe}%`).join(","));
    }
  }
  for (const key of ["state", "client_id", "contract_id", "project_id",
    "request_id", "quote_id", "approval_id", "scope_version_id",
    "scope_item_id", "service_id", "rule_id", "resource_id", "status"]) {
    const value = url.searchParams.get(key);
    if (value) query = query.eq(key, value);
  }
  const { data, count, error } = await query;
  if (error) return jsonError(error, "Não foi possível carregar a lista.", 500);
  const items = (data ?? []) as unknown as Record<string, unknown>[];
  // Sigilo: custo/margem só para sócio na lista de orçamentos/preços.
  const isPartner = guard.profile.role === "admin_master";
  const visible = isPartner ? items : items.map((item) => {
    const copy = { ...item };
    delete copy.internal_cost_cents;
    delete copy.margin_cents;
    delete copy.calc_memory;
    delete copy.complexity_multiplier;
    return copy;
  });
  if (exportCsv) {
    await auditEvent(guard.supabase, guard.profile.id,
      "expansao.exportar", def.table, null, { recurso: resource });
    const columns = visible.length ? Object.keys(visible[0]) : ["id"];
    const csv = [columns.join(";"), ...visible.map((row) => columns
      .map((column) => `"${String(row[column] ?? "").replace(/"/g, '""')}"`)
      .join(";"))].join("\n");
    return new NextResponse(`\uFEFF${csv}`, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${resource}.csv"`,
      },
    });
  }
  return NextResponse.json({
    ok: true, items: visible, total: count ?? visible.length,
    pagina: page, porPagina: perPage,
  });
}

/* ------------------------------------------------------------ ações */

interface Ctx {
  supabase: SupabaseClient;
  profile: { id: string; email: string; role: string };
  body: Record<string, unknown>;
  isPartner: boolean;
}

async function audit(ctx: Ctx, action: string, entity: string,
  entityId: string | null, detail: Record<string, unknown> = {}) {
  await auditEvent(ctx.supabase, ctx.profile.id, action, entity, entityId, detail);
}

async function fireEvent(ctx: Ctx, type: string, entityType: string,
  entityId: string | null, clientId: string | null,
  context: Record<string, unknown> = {}) {
  const event = await emitInternalEvent(ctx.supabase, {
    type, entityType, entityId, clientId, actorId: ctx.profile.id,
    payload: context,
  });
  if (event) {
    await runAutomationEngine(ctx.supabase, {
      event, context, actorId: ctx.profile.id,
    });
  }
  return event;
}

const ACTIONS: Record<string, {
  module: PermissionModule;
  action: "view" | "create" | "edit" | "admin";
  partnerOnly?: boolean;
  run: (ctx: Ctx) => Promise<NextResponse>;
}> = {
  criar_solicitacao: {
    module: "solicitacoes", action: "create",
    run: async (ctx) => {
      const clientId = str(ctx.body, "client_id");
      const title = str(ctx.body, "title");
      const type = str(ctx.body, "type") ?? "alteracao";
      if (!clientId || !title) return bad("Cliente e título são obrigatórios.");
      const { data, error } = await ctx.supabase.from("change_requests")
        .insert({
          client_id: clientId, title, type,
          contract_id: str(ctx.body, "contract_id"),
          project_id: str(ctx.body, "project_id"),
          description: str(ctx.body, "description"),
          affected_url: str(ctx.body, "affected_url"),
          priority: str(ctx.body, "priority") ?? "normal",
          desired_due_on: str(ctx.body, "desired_due_on"),
          origin_channel: str(ctx.body, "origin_channel") ?? "equipe",
          requester_name: str(ctx.body, "requester_name"),
          state: ctx.body.rascunho ? "rascunho" : "aberta",
          created_by: ctx.profile.id,
        }).select("*").maybeSingle();
      if (error || !data) return jsonError(error, "Não foi possível criar a solicitação.", 500);
      const request = data as Record<string, unknown>;
      const items = Array.isArray(ctx.body.itens) ? ctx.body.itens : [];
      for (const raw of items) {
        const item = raw as Record<string, unknown>;
        const description = typeof item.description === "string"
          ? item.description.trim() : "";
        if (!description) continue;
        await ctx.supabase.from("change_request_items").insert({
          request_id: request.id, description,
          quantity: typeof item.quantity === "number" ? item.quantity : 1,
          unit: typeof item.unit === "string" ? item.unit : null,
        });
      }
      if (!items.length) {
        await ctx.supabase.from("change_request_items").insert({
          request_id: request.id, description: title, quantity: 1,
        });
      }
      await ctx.supabase.from("change_request_timeline").insert({
        request_id: request.id, from_state: null,
        to_state: request.state, actor_id: ctx.profile.id,
      });
      await fireEvent(ctx, "solicitacao.criada", "change_request",
        String(request.id), clientId, { titulo: title, tipo: type });
      await audit(ctx, "solicitacao.criar", "change_requests",
        String(request.id), { tipo: type });
      return NextResponse.json({ ok: true, item: request });
    },
  },

  comentar_solicitacao: {
    module: "solicitacoes", action: "edit",
    run: async (ctx) => {
      const requestId = str(ctx.body, "request_id");
      const body = str(ctx.body, "body");
      if (!requestId || !body) return bad("Solicitação e comentário são obrigatórios.");
      const { data, error } = await ctx.supabase
        .from("change_request_comments").insert({
          request_id: requestId, body,
          visibility: ctx.body.visibility === "externo" ? "externo" : "interno",
          author_id: ctx.profile.id, author_label: ctx.profile.email,
        }).select("*").maybeSingle();
      if (error) return jsonError(error, "Não foi possível comentar.", 500);
      return NextResponse.json({ ok: true, item: data });
    },
  },

  transicionar_solicitacao: {
    module: "solicitacoes", action: "edit",
    run: async (ctx) => {
      const requestId = str(ctx.body, "request_id");
      const to = str(ctx.body, "to_state") as RequestState | null;
      const reason = str(ctx.body, "reason");
      if (!requestId || !to) return bad("Solicitação e novo estado são obrigatórios.");
      if (["recusada", "cancelada"].includes(to) && !reason) {
        return bad("Cancelamento e recusa exigem motivo.");
      }
      const { data: current } = await ctx.supabase.from("change_requests")
        .select("*").eq("id", requestId).maybeSingle();
      if (!current) return bad("Solicitação não encontrada.", 404);
      const row = current as Record<string, unknown>;
      const from = String(row.state) as RequestState;
      if (!canTransitionRequest(from, to)) {
        return bad(`Esta solicitação está em “${displayLabel(from)}” e não pode ir direto para “${displayLabel(to)}”.`);
      }
      if (to === "liberada") {
        const { data: items } = await ctx.supabase
          .from("change_request_items").select("classification")
          .eq("request_id", requestId);
        const classifications = ((items ?? []) as { classification: string | null }[])
          .map((i) => i.classification);
        const worst = classifications.includes("indefinido") || classifications.includes(null)
          ? "indefinido"
          : classifications.find((c) => ["excedente", "adicional"].includes(c ?? ""))
            ?? classifications[0] ?? "indefinido";
        const decision = releaseDecision({
          classification: worst as ScopeClassification,
          approved: Boolean(ctx.body.approved),
          paid: Boolean(ctx.body.paid),
          manualReleaseByPartner: ctx.isPartner && Boolean(ctx.body.manual_release),
          manualReason: reason,
          emergency: Boolean(ctx.body.emergency),
        });
        if (!decision.allowed) return bad(decision.reason, 422);
        await ctx.supabase.from("change_requests").update({
          released_by: ctx.profile.id, released_at: new Date().toISOString(),
          release_reason: reason ?? decision.reason,
        }).eq("id", requestId);
        await fireEvent(ctx, "execucao.liberada", "change_request",
          requestId, String(row.client_id),
          { titulo: String(row.title), motivo: decision.reason });
      }
      const { data, error } = await ctx.supabase.from("change_requests")
        .update({
          state: to, state_reason: reason,
          updated_at: new Date().toISOString(),
        }).eq("id", requestId).select("*").maybeSingle();
      if (error) return jsonError(error, "Não foi possível mudar o estado.", 500);
      await ctx.supabase.from("change_request_timeline").insert({
        request_id: requestId, from_state: from, to_state: to,
        reason, actor_id: ctx.profile.id,
      });
      await fireEvent(ctx, "solicitacao.estado", "change_request",
        requestId, String(row.client_id), { de: from, para: to });
      await audit(ctx, "solicitacao.estado", "change_requests", requestId,
        { de: from, para: to, motivo: reason });
      return NextResponse.json({ ok: true, item: data });
    },
  },

  classificar_item: {
    module: "escopo", action: "edit",
    run: async (ctx) => {
      const itemId = str(ctx.body, "item_id");
      const classification = str(ctx.body, "classification") as
        ScopeClassification | null;
      const reason = str(ctx.body, "reason");
      if (!itemId || !classification || !reason) {
        return bad("Item, classificação e motivo são obrigatórios.");
      }
      if (classification === "cortesia" && !ctx.isPartner) {
        return bad("Cortesia só pode ser concedida por sócio.", 403);
      }
      const { data: item } = await ctx.supabase.from("change_request_items")
        .select("*, change_requests(client_id,type)").eq("id", itemId)
        .maybeSingle();
      if (!item) return bad("Item não encontrado.", 404);
      const row = item as Record<string, unknown>;
      const request = (row.change_requests ?? {}) as Record<string, unknown>;
      const scopeItemId = str(ctx.body, "scope_item_id");
      let balance: number | null = null;
      let scopeVersionId: string | null = null;
      if (scopeItemId) {
        const { data: scopeItem } = await ctx.supabase.from("scope_items")
          .select("quantity,scope_version_id").eq("id", scopeItemId).maybeSingle();
        const { data: consumptions } = await ctx.supabase
          .from("scope_consumptions").select("quantity")
          .eq("scope_item_id", scopeItemId);
        if (scopeItem) {
          const used = ((consumptions ?? []) as { quantity: number }[])
            .reduce((sum, c) => sum + Number(c.quantity), 0);
          balance = scopeBalance(
            Number((scopeItem as { quantity: number }).quantity), used).balance;
          scopeVersionId = String(
            (scopeItem as { scope_version_id: string }).scope_version_id);
        }
      }
      const suggestion = suggestClassification({
        requestType: String(request.type ?? ""),
        scopeItemFound: Boolean(scopeItemId), balance,
        quantity: Number(row.quantity ?? 1),
      });
      if (String(request.type) === "correcao_entrega"
        && ["excedente", "adicional"].includes(classification)
        && reason.length < 20) {
        return bad("Correção de falha nunca vira cobrança sem análise humana e justificativa detalhada.");
      }
      const { error } = await ctx.supabase.from("scope_decisions").insert({
        request_item_id: itemId, scope_version_id: scopeVersionId,
        scope_item_id: scopeItemId, suggested: suggestion.suggestion,
        classification, balance_at_decision: balance, reason,
        decided_by: ctx.profile.id,
      });
      if (error) return jsonError(error, "Não foi possível registrar a decisão.", 500);
      await ctx.supabase.from("change_request_items").update({
        classification, suggested_classification: suggestion.suggestion,
        scope_item_id: scopeItemId, state: "classificada",
        updated_at: new Date().toISOString(),
      }).eq("id", itemId);
      await fireEvent(ctx, "escopo.classificado", "change_request_item",
        itemId, (request.client_id as string | null) ?? null,
        { classificacao: classification, sugestao: suggestion.suggestion });
      await audit(ctx, "escopo.classificar", "scope_decisions", itemId,
        { classificacao: classification, sugestao: suggestion.suggestion, motivo: reason });
      return NextResponse.json({
        ok: true, suggestion, balance,
        bloqueiaExecucao: classification === "indefinido",
      });
    },
  },

  criar_escopo: {
    module: "escopo", action: "create",
    run: async (ctx) => {
      const contractId = str(ctx.body, "contract_id");
      if (!contractId) return bad("Contrato é obrigatório.");
      const { data: last } = await ctx.supabase.from("scope_versions")
        .select("version").eq("contract_id", contractId)
        .order("version", { ascending: false }).limit(1).maybeSingle();
      const version = Number((last as { version?: number } | null)?.version ?? 0) + 1;
      const { data, error } = await ctx.supabase.from("scope_versions")
        .insert({
          contract_id: contractId, version,
          origin: str(ctx.body, "origin") ?? "manual",
          valid_from: str(ctx.body, "valid_from"),
          valid_until: str(ctx.body, "valid_until"),
          state: ctx.body.vigente ? "vigente" : "rascunho",
          notes: str(ctx.body, "notes"), created_by: ctx.profile.id,
        }).select("*").maybeSingle();
      if (error || !data) return jsonError(error, "Não foi possível criar o escopo.", 500);
      const scope = data as Record<string, unknown>;
      if (ctx.body.vigente) {
        await ctx.supabase.from("scope_versions")
          .update({ state: "substituida" })
          .eq("contract_id", contractId).eq("state", "vigente")
          .neq("id", scope.id);
      }
      const items = Array.isArray(ctx.body.itens) ? ctx.body.itens : [];
      for (const raw of items) {
        const item = raw as Record<string, unknown>;
        if (typeof item.description !== "string" || !item.description.trim()) continue;
        await ctx.supabase.from("scope_items").insert({
          scope_version_id: scope.id,
          description: item.description.trim(),
          service_code: typeof item.service_code === "string" ? item.service_code : null,
          quantity: typeof item.quantity === "number" ? item.quantity : 1,
          unit: typeof item.unit === "string" ? item.unit : "unidade",
          periodicity: typeof item.periodicity === "string" ? item.periodicity : "projeto",
          accumulates_balance: Boolean(item.accumulates_balance),
          exclusions: typeof item.exclusions === "string" ? item.exclusions : null,
          warranty_days: typeof item.warranty_days === "number" ? item.warranty_days : null,
          acceptance_criteria: typeof item.acceptance_criteria === "string" ? item.acceptance_criteria : null,
          origin_clause: typeof item.origin_clause === "string" ? item.origin_clause : null,
          alert_percent: typeof item.alert_percent === "number" ? item.alert_percent : null,
        });
      }
      await audit(ctx, "escopo.criar_versao", "scope_versions",
        String(scope.id), { contrato: contractId, versao: version });
      return NextResponse.json({ ok: true, item: scope });
    },
  },

  consumir_escopo: {
    module: "escopo", action: "edit",
    run: async (ctx) => {
      const scopeItemId = str(ctx.body, "scope_item_id");
      const quantity = num(ctx.body, "quantity");
      if (!scopeItemId || !quantity) return bad("Item de escopo e quantidade são obrigatórios.");
      const kind = ["consumo", "entrega", "estorno"].includes(String(ctx.body.kind))
        ? String(ctx.body.kind) : "consumo";
      const { data, error } = await ctx.supabase.from("scope_consumptions")
        .insert({
          scope_item_id: scopeItemId,
          request_item_id: str(ctx.body, "request_item_id"),
          task_id: str(ctx.body, "task_id"),
          quantity: kind === "estorno" ? -Math.abs(quantity) : quantity,
          kind, reason: str(ctx.body, "reason"),
          reversal_of: str(ctx.body, "reversal_of"),
          created_by: ctx.profile.id,
        }).select("*").maybeSingle();
      if (error) return jsonError(error, "Não foi possível registrar o consumo.", 500);
      const { data: scopeItem } = await ctx.supabase.from("scope_items")
        .select("quantity,alert_percent").eq("id", scopeItemId).maybeSingle();
      const { data: consumptions } = await ctx.supabase
        .from("scope_consumptions").select("quantity")
        .eq("scope_item_id", scopeItemId);
      const used = ((consumptions ?? []) as { quantity: number }[])
        .reduce((sum, c) => sum + Number(c.quantity), 0);
      const contracted = Number((scopeItem as { quantity?: number } | null)?.quantity ?? 0);
      const balance = scopeBalance(contracted, used);
      const alertPercent = (scopeItem as { alert_percent?: number | null } | null)
        ?.alert_percent ?? null;
      if (alertPercent && contracted > 0
        && (used / contracted) * 100 >= alertPercent) {
        await fireEvent(ctx, "escopo.limite_proximo", "scope_item",
          scopeItemId, null, { usado: used, contratado: contracted });
      }
      return NextResponse.json({ ok: true, item: data, balance });
    },
  },

  cadastrar_servico: {
    module: "orcamentos", action: "create",
    run: async (ctx) => {
      const code = str(ctx.body, "code");
      const name = str(ctx.body, "name");
      const category = str(ctx.body, "category");
      if (!code || !name || !category) return bad("Código, nome e categoria são obrigatórios.");
      const hasPrice = ctx.body.price_cents !== undefined
        || ctx.body.internal_cost_cents !== undefined;
      if (hasPrice && !ctx.isPartner) {
        return bad("Preço e custo só podem ser cadastrados por sócio (DP-07/DP-21).", 403);
      }
      const { data, error } = await ctx.supabase.from("service_catalog")
        .insert({
          code, name, category,
          client_description: str(ctx.body, "client_description"),
          unit: str(ctx.body, "unit") ?? "unidade",
          billing_model: str(ctx.body, "billing_model") ?? "fixo",
          included_items: str(ctx.body, "included_items"),
          limits: str(ctx.body, "limits"),
          dependencies: str(ctx.body, "dependencies"),
          estimated_deadline: str(ctx.body, "estimated_deadline"),
          created_by: ctx.profile.id,
        }).select("*").maybeSingle();
      if (error || !data) return jsonError(error, "Não foi possível cadastrar o serviço.", 500);
      const service = data as Record<string, unknown>;
      if (hasPrice) {
        await ctx.supabase.from("service_prices").insert({
          service_id: service.id,
          price_cents: num(ctx.body, "price_cents"),
          internal_cost_cents: num(ctx.body, "internal_cost_cents"),
          estimated_hours: num(ctx.body, "estimated_hours"),
          third_party_cost_cents: num(ctx.body, "third_party_cost_cents"),
          min_margin_percent: num(ctx.body, "min_margin_percent"),
          created_by: ctx.profile.id,
        });
        await audit(ctx, "orcamento.preco_cadastrar", "service_prices",
          String(service.id), { codigo: code });
      }
      return NextResponse.json({ ok: true, item: service });
    },
  },

  aprovar_ordem_calculo: {
    module: "orcamentos", action: "admin", partnerOnly: true,
    run: async (ctx) => {
      const { data: last } = await ctx.supabase.from("price_rules")
        .select("version").order("version", { ascending: false })
        .limit(1).maybeSingle();
      const version = Number((last as { version?: number } | null)?.version ?? 0) + 1;
      const rules = (ctx.body.rules && typeof ctx.body.rules === "object")
        ? ctx.body.rules as Record<string, unknown> : {};
      const { data, error } = await ctx.supabase.from("price_rules").insert({
        version, calc_version: "calc-v1",
        rules: { ...rules, ordem_aprovada: true },
        state: "vigente", created_by: ctx.profile.id,
      }).select("*").maybeSingle();
      if (error) return jsonError(error, "Não foi possível aprovar a ordem de cálculo.", 500);
      await ctx.supabase.from("price_rules").update({ state: "substituida" })
        .eq("state", "vigente").neq("version", version);
      await audit(ctx, "orcamento.ordem_calculo_aprovar", "price_rules",
        null, { versao: version });
      return NextResponse.json({ ok: true, item: data });
    },
  },

  calcular_orcamento: {
    module: "orcamentos", action: "create",
    run: async (ctx) => {
      const clientId = str(ctx.body, "client_id");
      const rawItems = Array.isArray(ctx.body.itens) ? ctx.body.itens : [];
      if (!clientId || !rawItems.length) return bad("Cliente e itens são obrigatórios.");
      const items: QuoteItemInput[] = [];
      for (const raw of rawItems) {
        const item = raw as Record<string, unknown>;
        let unitPrice = typeof item.unit_price_cents === "number"
          ? item.unit_price_cents : null;
        let internalCost = typeof item.internal_cost_cents === "number"
          ? item.internal_cost_cents : null;
        let name = typeof item.name === "string" ? item.name : "";
        const serviceId = typeof item.service_id === "string"
          ? item.service_id : null;
        if (serviceId) {
          const { data: service } = await ctx.supabase
            .from("service_catalog").select("name,client_description,unit,limits")
            .eq("id", serviceId).maybeSingle();
          const { data: price } = await ctx.supabase.from("service_prices")
            .select("price_cents,internal_cost_cents")
            .eq("service_id", serviceId)
            .order("valid_from", { ascending: false }).limit(1).maybeSingle();
          if (service) name = name || String((service as { name: string }).name);
          if (price) {
            unitPrice = unitPrice
              ?? (price as { price_cents: number | null }).price_cents;
            internalCost = internalCost
              ?? (price as { internal_cost_cents: number | null }).internal_cost_cents;
          }
        }
        items.push({
          serviceId: serviceId ?? "",
          name: name || "Item",
          clientDescription: typeof item.client_description === "string"
            ? item.client_description : null,
          unit: typeof item.unit === "string" ? item.unit : null,
          quantity: typeof item.quantity === "number" ? item.quantity : 1,
          unitPriceCents: unitPrice, internalCostCents: internalCost,
          recurring: Boolean(item.recurring),
          complexityMultiplier: typeof item.complexity_multiplier === "number"
            ? item.complexity_multiplier : null,
          scopeLimits: typeof item.scope_limits === "string" ? item.scope_limits : null,
          exclusions: typeof item.exclusions === "string" ? item.exclusions : null,
        });
      }
      const { data: rulesRow } = await ctx.supabase.from("price_rules")
        .select("version,rules").eq("state", "vigente")
        .order("version", { ascending: false }).limit(1).maybeSingle();
      const rules = ((rulesRow as { rules?: Record<string, unknown> } | null)
        ?.rules ?? {}) as Record<string, number | null>;
      const result = calculateQuote(items, {
        urgencyPercent: num(ctx.body, "urgency_percent") ?? rules.urgency_percent ?? null,
        additionalCents: num(ctx.body, "additional_cents"),
        discountPercent: num(ctx.body, "discount_percent"),
        discountCents: num(ctx.body, "discount_cents"),
        taxPercent: num(ctx.body, "tax_percent") ?? rules.tax_percent ?? null,
        minValueCents: rules.min_value_cents ?? null,
        roundToCents: rules.round_to_cents ?? null,
        maxDiscountPercent: rules.max_discount_percent ?? null,
        minMarginPercent: rules.min_margin_percent ?? null,
      });
      if (!result.ok) return bad(result.errors.join(" "), 422);
      const { data, error } = await ctx.supabase.from("quotes").insert({
        client_id: clientId,
        contract_id: str(ctx.body, "contract_id"),
        project_id: str(ctx.body, "project_id"),
        request_id: str(ctx.body, "request_id"),
        state: result.needsPartnerApproval
          ? "aguardando_revisao_interna" : "rascunho",
        calc_version: result.calcVersion,
        price_rules_version: (rulesRow as { version?: number } | null)?.version ?? null,
        one_time_cents: result.oneTimeCents,
        recurring_cents: result.recurringCents,
        total_cents: result.totalCents,
        internal_cost_cents: result.internalCostCents,
        margin_cents: result.marginCents,
        calc_memory: result.memory,
        needs_partner_approval: result.needsPartnerApproval,
        valid_until: str(ctx.body, "valid_until"),
        deadline: str(ctx.body, "deadline"),
        conditions: str(ctx.body, "conditions"),
        created_by: ctx.profile.id,
      }).select("*").maybeSingle();
      if (error || !data) return jsonError(error, "Não foi possível gerar o orçamento.", 500);
      const quote = data as Record<string, unknown>;
      for (const item of items) {
        await ctx.supabase.from("quote_items").insert({
          quote_id: quote.id,
          service_id: item.serviceId || null,
          name: item.name, client_description: item.clientDescription,
          unit: item.unit, quantity: item.quantity,
          unit_price_cents: item.unitPriceCents,
          internal_cost_cents: item.internalCostCents,
          complexity_multiplier: item.complexityMultiplier,
          recurring: Boolean(item.recurring),
          scope_limits: item.scopeLimits, exclusions: item.exclusions,
        });
      }
      const clientView = clientQuoteView({
        number: String(quote.number), version: 1, items, result,
        validUntil: str(ctx.body, "valid_until"),
        deadline: str(ctx.body, "deadline"),
        conditions: str(ctx.body, "conditions"),
      });
      if (quoteViewLeaksSecret(clientView)) {
        return bad("Visão do cliente contém campo interno: orçamento bloqueado.", 500);
      }
      await ctx.supabase.from("quote_versions").insert({
        quote_id: quote.id, version: 1,
        snapshot: { itens: items, resultado: result },
        client_snapshot: clientView,
        content_hash: contentHash(clientView),
        created_by: ctx.profile.id,
      });
      await fireEvent(ctx, "orcamento.gerado", "quote", String(quote.id),
        clientId, { totalCentavos: result.totalCents });
      await audit(ctx, "orcamento.gerar", "quotes", String(quote.id),
        { totalCentavos: result.totalCents, descontoPercent: num(ctx.body, "discount_percent") });
      const visibleQuote = ctx.isPartner ? quote : (() => {
        const copy = { ...quote };
        delete copy.internal_cost_cents; delete copy.margin_cents;
        delete copy.calc_memory;
        return copy;
      })();
      return NextResponse.json({
        ok: true, item: visibleQuote, visaoCliente: clientView,
        ...(ctx.isPartner ? { memoriaInterna: result.memory, margemCentavos: result.marginCents } : {}),
        needsPartnerApproval: result.needsPartnerApproval,
        approvalReasons: result.approvalReasons,
      });
    },
  },

  emitir_orcamento: {
    module: "orcamentos", action: "edit",
    run: async (ctx) => {
      const quoteId = str(ctx.body, "quote_id");
      if (!quoteId) return bad("Orçamento é obrigatório.");
      const { data: rulesRow } = await ctx.supabase.from("price_rules")
        .select("rules").eq("state", "vigente").limit(1).maybeSingle();
      const approved = Boolean(
        (rulesRow as { rules?: { ordem_aprovada?: boolean } } | null)
          ?.rules?.ordem_aprovada);
      if (!approved) {
        return bad("Falta aprovar a ordem de cálculo em Orçamentos. Orçamento não emitido.", 422);
      }
      const { data: quote } = await ctx.supabase.from("quotes")
        .select("*").eq("id", quoteId).maybeSingle();
      if (!quote) return bad("Orçamento não encontrado.", 404);
      const row = quote as Record<string, unknown>;
      if (!QUOTE_ISSUABLE.includes(String(row.state))) {
        return bad("Este orçamento já foi emitido.", 409);
      }
      if (row.needs_partner_approval && !row.partner_approved_by) {
        if (!ctx.isPartner) {
          return bad("Desconto/margem exige aprovação de sócio antes de emitir.", 403);
        }
        await ctx.supabase.from("quotes").update({
          partner_approved_by: ctx.profile.id,
          partner_approved_at: new Date().toISOString(),
        }).eq("id", quoteId);
      }
      const { data, error } = await ctx.supabase.from("quotes").update({
        state: "emitido", issued_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq("id", quoteId).in("state", QUOTE_ISSUABLE).select("*").maybeSingle();
      if (error) return jsonError(error, "Não foi possível emitir.", 500);
      if (!data) return bad("Este orçamento já mudou de situação. Atualize a tela.", 409);
      await audit(ctx, "orcamento.emitir", "quotes", quoteId, {});
      return NextResponse.json({ ok: true, item: data });
    },
  },

  /** Resposta do cliente ao orçamento já emitido. Valores não mudam. */
  decidir_orcamento: {
    module: "orcamentos", action: "edit",
    run: async (ctx) => {
      const quoteId = str(ctx.body, "quote_id");
      const decision = str(ctx.body, "decision");
      if (!quoteId || !["aprovado", "recusado"].includes(decision ?? "")) {
        return bad("Orçamento e decisão são obrigatórios.");
      }
      const { data, error } = await ctx.supabase.from("quotes").update({
        state: decision, updated_at: new Date().toISOString(),
      }).eq("id", quoteId).in("state", QUOTE_DECIDABLE).select("*").maybeSingle();
      if (error) return jsonError(error, "Não foi possível registrar a resposta.", 500);
      if (!data) return bad("Só orçamento emitido pode ser aprovado ou recusado.", 409);
      await audit(ctx, `orcamento.${decision}`, "quotes", quoteId, {});
      return NextResponse.json({ ok: true, item: data });
    },
  },

  criar_aprovacao: {
    module: "solicitacoes", action: "create",
    run: async (ctx) => {
      const clientId = str(ctx.body, "client_id");
      const title = str(ctx.body, "title");
      const approvers = Array.isArray(ctx.body.aprovadores)
        ? ctx.body.aprovadores as Record<string, unknown>[] : [];
      if (!clientId || !title || !approvers.length) {
        return bad("Cliente, título e ao menos um aprovador são obrigatórios.");
      }
      let snapshot: Record<string, unknown> = {
        titulo: title, resumo: str(ctx.body, "summary"),
      };
      const quoteId = str(ctx.body, "quote_id");
      if (quoteId) {
        const { data: version } = await ctx.supabase.from("quote_versions")
          .select("id,client_snapshot,version").eq("quote_id", quoteId)
          .order("version", { ascending: false }).limit(1).maybeSingle();
        if (version) {
          snapshot = (version as { client_snapshot: Record<string, unknown> })
            .client_snapshot;
        }
      }
      if (quoteViewLeaksSecret(snapshot)) {
        return bad("Conteúdo contém campo interno sigiloso: aprovação bloqueada.", 422);
      }
      const { data, error } = await ctx.supabase.from("client_approvals")
        .insert({
          client_id: clientId, title,
          contract_id: str(ctx.body, "contract_id"),
          project_id: str(ctx.body, "project_id"),
          request_id: str(ctx.body, "request_id"),
          quote_id: quoteId,
          kind: str(ctx.body, "kind") ?? "orcamento",
          summary: str(ctx.body, "summary"),
          content_snapshot: snapshot,
          content_hash: contentHash(snapshot),
          value_cents: num(ctx.body, "value_cents"),
          deadline: str(ctx.body, "deadline"),
          acceptance_text: str(ctx.body, "acceptance_text")
            ?? APPROVAL_DEFAULT_ACCEPTANCE_TEXT,
          privacy_text: str(ctx.body, "privacy_text")
            ?? APPROVAL_DEFAULT_PRIVACY_TEXT,
          approver_rule: ctx.body.approver_rule === "todos" ? "todos" : "um",
          state: "rascunho", created_by: ctx.profile.id,
        }).select("*").maybeSingle();
      if (error || !data) return jsonError(error, "Não foi possível criar a aprovação.", 500);
      const approval = data as Record<string, unknown>;
      const links = [];
      for (const approver of approvers) {
        const name = typeof approver.name === "string" ? approver.name.trim() : "";
        const email = typeof approver.email === "string" ? approver.email.trim() : "";
        if (!name || !email) continue;
        const { tokenHash } = newApprovalToken();
        const { data: link } = await ctx.supabase
          .from("client_approval_links").insert({
            approval_id: approval.id, approver_name: name,
            approver_email: email, token_hash: tokenHash, state: "rascunho",
          }).select("id,approver_name,approver_email,state").maybeSingle();
        if (link) links.push(link);
      }
      await ctx.supabase.from("client_approval_evidence").insert({
        approval_id: approval.id, event: "criada",
        detail: { hash: approval.content_hash, aprovadores: links.length },
      });
      await audit(ctx, "aprovacao.criar", "client_approvals",
        String(approval.id), { titulo: title });
      return NextResponse.json({
        ok: true, item: approval, links,
        aviso: "Pronto para enviar: validade padrão de 7 dias e textos padrão de aceite/privacidade (trocáveis na criação).",
      });
    },
  },

  enviar_aprovacao: {
    module: "solicitacoes", action: "edit",
    run: async (ctx) => {
      const approvalId = str(ctx.body, "approval_id");
      if (!approvalId) return bad("Aprovação é obrigatória.");
      const flag = await featureEnabled(ctx.supabase, "client_approval");
      if (!flag.enabled) {
        return bad(flag.pendingReason
          ?? "Aguardando configuração: envio de aprovação bloqueado (DP-05/DP-06).", 422);
      }
      const { data: approval } = await ctx.supabase.from("client_approvals")
        .select("*").eq("id", approvalId).maybeSingle();
      if (!approval) return bad("Aprovação não encontrada.", 404);
      const row = approval as Record<string, unknown>;
      // Padrão seguro (26/12/2026): texto que falta cai no padrão e a
      // validade padrão é 7 dias (máx. 30). Rascunho antigo sem texto
      // também envia, com o padrão registrado na evidência.
      const acceptanceText = (row.acceptance_text as string | null)
        || APPROVAL_DEFAULT_ACCEPTANCE_TEXT;
      const validityDays = approvalValidityDays(num(ctx.body, "validity_days"));
      const expiresAt = new Date(
        Date.now() + validityDays * 24 * 3600 * 1000).toISOString();
      const { data: links } = await ctx.supabase
        .from("client_approval_links").select("id,approver_email")
        .eq("approval_id", approvalId).eq("state", "rascunho");
      const sent = [];
      for (const link of (links ?? []) as { id: string; approver_email: string }[]) {
        const { token, tokenHash } = newApprovalToken();
        await ctx.supabase.from("client_approval_links").update({
          token_hash: tokenHash, state: "enviada", expires_at: expiresAt,
          sent_at: new Date().toISOString(),
          acceptance_text_shown: acceptanceText,
          updated_at: new Date().toISOString(),
        }).eq("id", link.id);
        await enqueueJob(ctx.supabase, {
          kind: "aprovacao.enviar_email",
          payload: { approvalId, linkId: link.id, email: link.approver_email },
          dedupeKey: `aprovacao-email:${link.id}`,
          createdBy: ctx.profile.id,
        });
        sent.push({ linkId: link.id, email: link.approver_email, token });
      }
      await ctx.supabase.from("client_approvals").update({
        state: "enviada", updated_at: new Date().toISOString(),
      }).eq("id", approvalId);
      await ctx.supabase.from("client_approval_evidence").insert({
        approval_id: approvalId, event: "enviada",
        detail: { validadeDias: validityDays, links: sent.length },
      });
      await audit(ctx, "aprovacao.enviar", "client_approvals", approvalId,
        { links: sent.length });
      return NextResponse.json({
        ok: true, enviados: sent,
        aviso: "Links gerados (token exibido uma vez). E-mail na fila; sem provedor configurado, envie manualmente.",
      });
    },
  },

  revogar_aprovacao: {
    module: "solicitacoes", action: "edit",
    run: async (ctx) => {
      const approvalId = str(ctx.body, "approval_id");
      if (!approvalId) return bad("Aprovação é obrigatória.");
      await ctx.supabase.from("client_approval_links")
        .update({ state: "revogada", updated_at: new Date().toISOString() })
        .eq("approval_id", approvalId)
        .in("state", ["rascunho", "enviada", "visualizada"]);
      await ctx.supabase.from("client_approvals")
        .update({ state: "revogada", updated_at: new Date().toISOString() })
        .eq("id", approvalId);
      await ctx.supabase.from("client_approval_evidence").insert({
        approval_id: approvalId, event: "revogada",
        detail: { motivo: str(ctx.body, "reason") },
      });
      await audit(ctx, "aprovacao.revogar", "client_approvals", approvalId, {});
      return NextResponse.json({ ok: true });
    },
  },

  criar_cobranca: {
    module: "financeiro", action: "create",
    run: async (ctx) => {
      const clientId = str(ctx.body, "client_id");
      const amount = num(ctx.body, "amount_cents");
      const description = str(ctx.body, "description");
      if (!clientId || amount === null || !description) {
        return bad("Cliente, valor em centavos e descrição são obrigatórios.");
      }
      const { data, error } = await ctx.supabase.from("charges").insert({
        client_id: clientId, description, amount_cents: Math.round(amount),
        contract_id: str(ctx.body, "contract_id"),
        project_id: str(ctx.body, "project_id"),
        request_id: str(ctx.body, "request_id"),
        quote_id: str(ctx.body, "quote_id"),
        due_on: str(ctx.body, "due_on"), created_by: ctx.profile.id,
      }).select("*").maybeSingle();
      if (error) return jsonError(error, "Não foi possível criar a cobrança.", 500);
      await audit(ctx, "cobranca.criar", "charges",
        String((data as { id: string }).id), { valorCentavos: amount });
      return NextResponse.json({ ok: true, item: data });
    },
  },

  registrar_infinity: {
    module: "financeiro", action: "create",
    run: async (ctx) => {
      const clientId = str(ctx.body, "client_id");
      const service = str(ctx.body, "service_description");
      const gross = num(ctx.body, "gross_cents");
      const receivedOn = str(ctx.body, "received_on");
      const method = str(ctx.body, "payment_method");
      if (!clientId || !service || !gross || !receivedOn || !method) {
        return bad("Cliente, serviço, valor bruto, data e forma de pagamento são obrigatórios.");
      }
      const document = str(ctx.body, "document");
      if (document && !validateDocument(document).ok) {
        return bad("CPF/CNPJ inválido.");
      }
      const { data: existing } = await ctx.supabase
        .from("infinity_manual_entries")
        .select("client_id,gross_cents,received_on,transaction_id,state")
        .eq("client_id", clientId).limit(200);
      const warning = infinityDuplicateWarning(
        {
          clientId, grossCents: Math.round(gross), receivedOn,
          transactionId: str(ctx.body, "transaction_id"),
        },
        ((existing ?? []) as Record<string, unknown>[]).map((e) => ({
          clientId: String(e.client_id), grossCents: Number(e.gross_cents),
          receivedOn: String(e.received_on),
          transactionId: (e.transaction_id as string | null) ?? null,
          state: String(e.state),
        })));
      const { data: payment } = await ctx.supabase
        .from("expansion_payments").insert({
          charge_id: str(ctx.body, "charge_id"), client_id: clientId,
          contract_id: str(ctx.body, "contract_id"),
          origin: "Manual — Infinity Pay",
          external_id: str(ctx.body, "transaction_id"),
          gross_cents: Math.round(gross),
          fee_cents: num(ctx.body, "fee_cents"),
          net_cents: num(ctx.body, "net_cents"),
          installments: num(ctx.body, "installments"),
          payment_method: method, state: "aguardando_conferencia",
          paid_at: `${receivedOn}T12:00:00-03:00`,
          created_by: ctx.profile.id,
        }).select("id").maybeSingle();
      const { data, error } = await ctx.supabase
        .from("infinity_manual_entries").insert({
          client_id: clientId,
          document_normalized: document ? normalizeDocument(document) : null,
          service_description: service,
          contract_id: str(ctx.body, "contract_id"),
          quote_id: str(ctx.body, "quote_id"),
          charge_id: str(ctx.body, "charge_id"),
          payment_id: (payment as { id?: string } | null)?.id ?? null,
          gross_cents: Math.round(gross),
          fee_cents: num(ctx.body, "fee_cents"),
          net_cents: num(ctx.body, "net_cents"),
          received_on: receivedOn, payment_method: method,
          installments: num(ctx.body, "installments"),
          received_installment: num(ctx.body, "received_installment"),
          transaction_id: str(ctx.body, "transaction_id"),
          receipt_attachment_id: str(ctx.body, "receipt_attachment_id"),
          observation: str(ctx.body, "observation"),
          state: "aguardando_conferencia",
          duplicate_warning: warning,
          registered_by: ctx.profile.id,
        }).select("*").maybeSingle();
      if (error) return jsonError(error, "Não foi possível registrar.", 500);
      await audit(ctx, "infinity.registrar", "infinity_manual_entries",
        String((data as { id: string }).id),
        { valorCentavos: gross, duplicidade: warning });
      return NextResponse.json({ ok: true, item: data, duplicateWarning: warning });
    },
  },

  conferir_infinity: {
    module: "financeiro", action: "edit",
    run: async (ctx) => {
      const entryId = str(ctx.body, "entry_id");
      if (!entryId) return bad("Lançamento é obrigatório.");
      const { data: entry } = await ctx.supabase
        .from("infinity_manual_entries").select("*").eq("id", entryId)
        .maybeSingle();
      if (!entry) return bad("Lançamento não encontrado.", 404);
      const row = entry as Record<string, unknown>;
      if (String(row.registered_by) === ctx.profile.id && !ctx.isPartner) {
        return bad("Conferência deve ser feita por segunda pessoa (DP-15).", 403);
      }
      const approve = ctx.body.approve !== false;
      const { data, error } = await ctx.supabase
        .from("infinity_manual_entries").update({
          state: approve ? "confirmado" : "rejeitado",
          checked_by: ctx.profile.id, checked_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }).eq("id", entryId).select("*").maybeSingle();
      if (error) return jsonError(error, "Não foi possível conferir.", 500);
      if (row.payment_id) {
        await ctx.supabase.from("expansion_payments").update({
          state: approve ? "confirmado" : "recusado",
          updated_at: new Date().toISOString(),
        }).eq("id", row.payment_id);
      }
      const release = infinityCanRelease({
        state: approve ? "confirmado" : "rejeitado",
        hasReceipt: Boolean(row.receipt_attachment_id),
        registeredBy: String(row.registered_by),
        checkedBy: ctx.profile.id,
      });
      if (approve) {
        await fireEvent(ctx, "pagamento.confirmado", "infinity_manual_entry",
          entryId, String(row.client_id),
          { origem: "Manual — Infinity Pay", liberaExecucao: release.allowed });
      }
      await audit(ctx, "infinity.conferir", "infinity_manual_entries",
        entryId, { aprovado: approve });
      return NextResponse.json({ ok: true, item: data, release });
    },
  },

  estornar_pagamento: {
    module: "financeiro", action: "admin",
    run: async (ctx) => {
      const paymentId = str(ctx.body, "payment_id");
      const reason = str(ctx.body, "reason");
      if (!paymentId || !reason) return bad("Pagamento e motivo são obrigatórios.");
      const { data: payment } = await ctx.supabase
        .from("expansion_payments").select("*").eq("id", paymentId).maybeSingle();
      if (!payment) return bad("Pagamento não encontrado.", 404);
      const row = payment as Record<string, unknown>;
      const { error } = await ctx.supabase.from("payment_reversals").insert({
        payment_id: paymentId, kind: "estorno",
        amount_cents: num(ctx.body, "amount_cents") ?? Number(row.gross_cents),
        reason, created_by: ctx.profile.id,
      });
      if (error) return jsonError(error, "Não foi possível estornar.", 500);
      await ctx.supabase.from("expansion_payments").update({
        state: "estornado", updated_at: new Date().toISOString(),
      }).eq("id", paymentId);
      await fireEvent(ctx, "pagamento.estornado", "expansion_payment",
        paymentId, (row.client_id as string | null) ?? null, { motivo: reason });
      await audit(ctx, "pagamento.estornar", "expansion_payments",
        paymentId, { motivo: reason });
      return NextResponse.json({ ok: true });
    },
  },

  vincular_nao_identificado: {
    module: "financeiro", action: "edit",
    run: async (ctx) => {
      const queueId = str(ctx.body, "queue_id");
      const clientId = str(ctx.body, "client_id");
      if (!queueId || !clientId) return bad("Item da fila e cliente são obrigatórios.");
      const { error } = await ctx.supabase.from("cakto_unidentified").update({
        state: "vinculado", linked_client_id: clientId,
        linked_by: ctx.profile.id, linked_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq("id", queueId);
      if (error) return jsonError(error, "Não foi possível vincular.", 500);
      await audit(ctx, "cakto.vincular_manual", "cakto_unidentified",
        queueId, { cliente: clientId });
      // Pagamento identificado manualmente: gera o acesso ao Portal
      // do Cliente com o e-mail da compra (fail-soft, idempotente).
      let portal: string | null = null;
      const admin = adminClient();
      if (admin) {
        const { data: queueRow } = await admin.from("cakto_unidentified")
          .select("customer_email,customer_name").eq("id", queueId)
          .maybeSingle();
        try {
          const provisioned = await provisionPortalAccess(admin, {
            clientId,
            email: (queueRow?.customer_email as string | null) ?? null,
            displayName: (queueRow?.customer_name as string | null) ?? null,
            invitedBy: ctx.profile.id,
            origin: "cakto",
          });
          portal = provisioned.status === "criado"
            ? "acesso ao portal gerado" : provisioned.reason;
        } catch {
          portal = "falha ao gerar acesso ao portal";
        }
      }
      return NextResponse.json({ ok: true, portal });
    },
  },

  reprocessar_webhook: {
    module: "financeiro", action: "edit",
    run: async (ctx) => {
      const eventId = str(ctx.body, "event_id");
      if (!eventId) return bad("Evento é obrigatório.");
      const { error } = await ctx.supabase.from("webhook_events").update({
        state: "recebido", last_error: null,
        updated_at: new Date().toISOString(),
      }).eq("id", eventId);
      if (error) return jsonError(error, "Não foi possível reprocessar.", 500);
      await enqueueJob(ctx.supabase, {
        kind: "webhook.reprocessar", payload: { eventId },
        createdBy: ctx.profile.id,
      });
      await audit(ctx, "webhook.reprocessar", "webhook_events", eventId, {});
      return NextResponse.json({ ok: true });
    },
  },

  criar_ativo_monitor: {
    module: "monitor", action: "create",
    run: async (ctx) => {
      const name = str(ctx.body, "name");
      const url = str(ctx.body, "url");
      if (!name || !url) return bad("Nome e URL são obrigatórios.");
      const validated = validateMonitorUrl(url);
      if (!validated.ok) return bad(validated.error);
      const { data, error } = await ctx.supabase.from("monitored_sites")
        .insert({
          name, url: validated.url.toString(),
          client_id: str(ctx.body, "client_id"),
          project_id: str(ctx.body, "project_id"),
          check_interval_minutes: num(ctx.body, "check_interval_minutes") ?? 60,
          failure_threshold: num(ctx.body, "failure_threshold") ?? 3,
          success_threshold: num(ctx.body, "success_threshold") ?? 2,
          timeout_ms: num(ctx.body, "timeout_ms") ?? 10000,
          expected_text: str(ctx.body, "expected_text"),
          ssl_alert_days: num(ctx.body, "ssl_alert_days"),
          domain_alert_days: num(ctx.body, "domain_alert_days"),
          monitoring_authorized: Boolean(ctx.body.monitoring_authorized),
          active: Boolean(ctx.body.monitoring_authorized),
          asset_state: "desconhecido",
          created_by: ctx.profile.id,
        }).select("*").maybeSingle();
      if (error) return jsonError(error, "Não foi possível cadastrar o ativo.", 500);
      await audit(ctx, "monitor.ativo_criar", "monitored_sites",
        String((data as { id: string }).id), { nome: name });
      return NextResponse.json({
        ok: true, item: data,
        aviso: ctx.body.monitoring_authorized ? undefined
          : "Ativo pausado: verificação só ativa com autorização de monitoramento (DP-16).",
      });
    },
  },

  transicionar_incidente: {
    module: "monitor", action: "edit",
    run: async (ctx) => {
      const incidentId = str(ctx.body, "incident_id");
      const to = str(ctx.body, "to_state");
      if (!incidentId || !to) return bad("Incidente e estado são obrigatórios.");
      const { data, error } = await ctx.supabase.from("monitor_incidents")
        .update({
          state: to, cause: str(ctx.body, "cause"),
          notes: str(ctx.body, "notes"),
          ended_at: ["encerrado", "falso_positivo"].includes(to)
            ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        }).eq("id", incidentId).select("*").maybeSingle();
      if (error) return jsonError(error, "Não foi possível atualizar o incidente.", 500);
      await ctx.supabase.from("monitor_incident_events").insert({
        incident_id: incidentId, event: to,
        detail: { causa: str(ctx.body, "cause") }, actor_id: ctx.profile.id,
      });
      await audit(ctx, "monitor.incidente_estado", "monitor_incidents",
        incidentId, { para: to });
      return NextResponse.json({ ok: true, item: data });
    },
  },

  conectar_integracao: {
    module: "configuracoes", action: "admin", partnerOnly: true,
    run: async (ctx) => {
      const provider = str(ctx.body, "provider");
      if (!provider) return bad("Provedor é obrigatório.");
      const envByProvider: Record<string, string[]> = {
        google_calendar: ["GOOGLE_CALENDAR_CLIENT_ID", "GOOGLE_CALENDAR_CLIENT_SECRET"],
        google_ga4: ["GOOGLE_CONNECT_CLIENT_ID", "GOOGLE_CONNECT_CLIENT_SECRET"],
        google_search_console: ["GOOGLE_CONNECT_CLIENT_ID", "GOOGLE_CONNECT_CLIENT_SECRET"],
        google_business: ["GOOGLE_BUSINESS_CLIENT_ID", "GOOGLE_BUSINESS_CLIENT_SECRET"],
        google_ads: ["GOOGLE_CONNECT_CLIENT_ID", "GOOGLE_CONNECT_CLIENT_SECRET", "GOOGLE_ADS_DEVELOPER_TOKEN"],
        assinatura: ["ASSINATURA_PROVIDER", "ASSINATURA_API_KEY"],
        cakto: ["CAKTO_WEBHOOK_SECRET"],
      };
      const required = envByProvider[provider] ?? [];
      const missing = required.filter((name) => !process.env[name]?.trim());
      const { data, error } = await ctx.supabase
        .from("external_connections").insert({
          provider, owner_profile_id: ctx.profile.id,
          client_id: str(ctx.body, "client_id"),
          account_label: str(ctx.body, "account_label"),
          direction: provider === "google_calendar" ? "somente_envio" : null,
          state: missing.length ? "nao_conectado" : "nao_conectado",
          last_error: missing.length
            ? `Aguardando configuração: faltam ${missing.join(", ")}.`
            : "Credencial presente; conclua o OAuth oficial para conectar.",
          created_by: ctx.profile.id,
        }).select("*").maybeSingle();
      if (error) return jsonError(error, "Não foi possível registrar a conexão.", 500);
      await audit(ctx, "integracao.conectar_tentativa",
        "external_connections", String((data as { id: string }).id),
        { provedor: provider, faltam: missing });
      return NextResponse.json({
        ok: true, item: data, aguardandoConfiguracao: missing.length > 0,
        faltam: missing,
        aviso: missing.length
          ? "Aguardando configuração: nenhuma conexão foi simulada."
          : "Inicie o OAuth oficial do provedor para concluir.",
      });
    },
  },

  criar_documento_assinatura: {
    module: "contratos", action: "create",
    run: async (ctx) => {
      const title = str(ctx.body, "title");
      if (!title) return bad("Título é obrigatório.");
      const flag = await featureEnabled(ctx.supabase, "assinatura_eletronica");
      const { data, error } = await ctx.supabase
        .from("signature_documents").insert({
          title, contract_id: str(ctx.body, "contract_id"),
          client_id: str(ctx.body, "client_id"),
          state: "rascunho", created_by: ctx.profile.id,
        }).select("*").maybeSingle();
      if (error) return jsonError(error, "Não foi possível criar o documento.", 500);
      const signers = Array.isArray(ctx.body.signatarios)
        ? ctx.body.signatarios as Record<string, unknown>[] : [];
      for (const [index, signer] of signers.entries()) {
        const name = typeof signer.name === "string" ? signer.name.trim() : "";
        const email = typeof signer.email === "string" ? signer.email.trim() : "";
        if (!name || !email) continue;
        await ctx.supabase.from("signature_signers").insert({
          document_id: (data as { id: string }).id, name, email,
          sign_order: index + 1,
        });
      }
      return NextResponse.json({
        ok: true, item: data,
        aviso: flag.enabled ? undefined
          : "Aguardando configuração: fornecedor de assinatura não definido (DP-11). Rascunho salvo, nada enviado.",
      });
    },
  },

  criar_regra: {
    module: "automacoes", action: "create",
    run: async (ctx) => {
      const name = str(ctx.body, "name");
      const trigger = str(ctx.body, "trigger_event");
      const actions = Array.isArray(ctx.body.actions) ? ctx.body.actions : [];
      if (!name || !trigger || !actions.length) {
        return bad("Nome, gatilho e ações são obrigatórios.");
      }
      const external = actions.some((a) => ["preparar_aprovacao",
        "preparar_mensagem", "criar_evento_agenda"]
        .includes(String((a as Record<string, unknown>).type)));
      if (external && ctx.body.external_authorized && !ctx.isPartner) {
        return bad("Ação externa só pode ser autorizada por sócio.", 403);
      }
      const { data, error } = await ctx.supabase
        .from("automation_engine_rules").insert({
          name, trigger_event: trigger,
          description: str(ctx.body, "description"),
          conditions: ctx.body.conditions ?? null,
          actions, state: "rascunho",
          external_authorized: Boolean(ctx.body.external_authorized && ctx.isPartner),
          external_authorized_by: ctx.body.external_authorized && ctx.isPartner
            ? ctx.profile.id : null,
          max_executions_per_period: num(ctx.body, "max_executions_per_period"),
          created_by: ctx.profile.id,
        }).select("*").maybeSingle();
      if (error) return jsonError(error, "Não foi possível criar a regra.", 500);
      await ctx.supabase.from("automation_engine_rule_versions").insert({
        rule_id: (data as { id: string }).id, version: 1,
        snapshot: data as Record<string, unknown>,
        created_by: ctx.profile.id,
      });
      await audit(ctx, "automacao.regra_criar", "automation_engine_rules",
        String((data as { id: string }).id), { gatilho: trigger });
      return NextResponse.json({ ok: true, item: data });
    },
  },

  simular_regra: {
    module: "automacoes", action: "view",
    run: async (ctx) => {
      const trigger = str(ctx.body, "trigger_event") ?? "solicitacao.criada";
      const event = {
        id: "simulacao", type: trigger, origin: "simulacao",
        entityType: "simulacao", entityId: null, clientId: null,
        correlationId: "simulacao",
        payload: {}, createdAt: new Date().toISOString(),
      };
      const context = (ctx.body.context && typeof ctx.body.context === "object")
        ? ctx.body.context as Record<string, unknown> : {};
      const result = await runAutomationEngine(ctx.supabase, {
        event, context, simulation: true, actorId: ctx.profile.id,
      });
      return NextResponse.json({
        ok: true, simulacao: true, planos: result.plans,
        aviso: "Simulação sem efeitos: nada foi gravado nem enviado.",
      });
    },
  },

  estado_regra: {
    module: "automacoes", action: "edit",
    run: async (ctx) => {
      const ruleId = str(ctx.body, "rule_id");
      const state = str(ctx.body, "state");
      if (!ruleId || !state) return bad("Regra e estado são obrigatórios.");
      const { data: rule } = await ctx.supabase
        .from("automation_engine_rules").select("*").eq("id", ruleId)
        .maybeSingle();
      if (!rule) return bad("Regra não encontrada.", 404);
      const row = rule as Record<string, unknown>;
      const actions = (row.actions as { type: string }[]) ?? [];
      const external = actions.some((a) => ["preparar_aprovacao",
        "preparar_mensagem", "criar_evento_agenda"].includes(a.type));
      if (state === "ativa" && external && !row.external_authorized) {
        return bad("Regra com ação externa exige autorização prévia de sócio.", 403);
      }
      const { data, error } = await ctx.supabase
        .from("automation_engine_rules").update({
          state,
          activated_by: state === "ativa" ? ctx.profile.id : row.activated_by,
          updated_at: new Date().toISOString(),
        }).eq("id", ruleId).select("*").maybeSingle();
      if (error) return jsonError(error, "Não foi possível mudar a regra.", 500);
      await audit(ctx, "automacao.regra_estado", "automation_engine_rules",
        ruleId, { para: state });
      return NextResponse.json({ ok: true, item: data });
    },
  },

  parada_geral_automacoes: {
    module: "automacoes", action: "admin", partnerOnly: true,
    run: async (ctx) => {
      const stop = Boolean(ctx.body.parada_geral);
      const { data: flag } = await ctx.supabase.from("feature_flags")
        .select("config").eq("module", "automation_engine").maybeSingle();
      const config = {
        ...((flag as { config?: Record<string, unknown> } | null)?.config ?? {}),
        parada_geral: stop,
      };
      await ctx.supabase.from("feature_flags").update({
        config, updated_by: ctx.profile.id,
        updated_at: new Date().toISOString(),
      }).eq("module", "automation_engine");
      await audit(ctx, "automacao.parada_geral", "feature_flags", null,
        { parada: stop });
      return NextResponse.json({ ok: true, paradaGeral: stop });
    },
  },

  alternar_flag: {
    module: "configuracoes", action: "admin", partnerOnly: true,
    run: async (ctx) => {
      const moduleName = str(ctx.body, "module");
      if (!moduleName) return bad("Módulo é obrigatório.");
      const { data, error } = await ctx.supabase.from("feature_flags")
        .update({
          enabled: Boolean(ctx.body.enabled),
          pending_reason: ctx.body.enabled ? null
            : str(ctx.body, "pending_reason") ?? "Aguardando configuração.",
          updated_by: ctx.profile.id,
          updated_at: new Date().toISOString(),
        }).eq("module", moduleName).select("*").maybeSingle();
      if (error) return jsonError(error, "Não foi possível alterar a chave.", 500);
      await audit(ctx, "expansao.flag_alterar", "feature_flags", null,
        { modulo: moduleName, ligada: Boolean(ctx.body.enabled) });
      return NextResponse.json({ ok: true, item: data });
    },
  },

  reprocessar_job: {
    module: "automacoes", action: "edit",
    run: async (ctx) => {
      const jobId = str(ctx.body, "job_id");
      if (!jobId) return bad("Job é obrigatório.");
      const { error } = await ctx.supabase.from("job_queue").update({
        state: "na_fila", attempts: 0, last_error: null,
        next_attempt_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq("id", jobId);
      if (error) return jsonError(error, "Não foi possível reprocessar.", 500);
      await audit(ctx, "fila.reprocessar", "job_queue", jobId, {});
      return NextResponse.json({ ok: true });
    },
  },
};

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") {
    return bad("Ação inválida.");
  }
  const def = ACTIONS[body.action];
  if (!def) return bad("Ação desconhecida.", 404);
  const guard = await requireModule(def.module, def.action, body.action);
  if (!guard.ok) return guard.response;
  const isPartner = guard.profile.role === "admin_master";
  if (def.partnerOnly && !isPartner) {
    return bad("Função sensível reservada aos sócios até a matriz final (DP-21).", 403);
  }
  // Exportação/administração extra continua negada por padrão.
  void hasModulePermission;
  void approvalOutcome;
  try {
    return await def.run({
      supabase: guard.supabase,
      profile: guard.profile, body, isPartner,
    });
  } catch (err) {
    return jsonError(err, "Falha ao executar a ação.", 500);
  }
}
