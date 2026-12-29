import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { auditEvent } from "@/lib/server/authAudit";
import {
  approvalReceiptPdf, contentHash, emitInternalEvent, newApprovalToken,
} from "@/lib/server/expansion";
import { jsonError, requireModule } from "@/lib/server/routeGuard";
import { withAccountNames } from "@/lib/data/personNames";
import {
  calculateQuoteFlow, isQuoteCurrency, publicQuoteView,
  type QuoteCurrency, type QuoteFlowItemInput, type QuoteRow,
} from "@/lib/domain/quoteflow";
import {
  convertApprovedQuote, loadQuoteItems, notifyQuoteDecision,
  quotePdfLinesFor, recordQuoteEvent, resolveQuoteParty, toPublicItems,
} from "@/lib/server/quoteflow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * QuoteFlow (permissão `orcamentos`): painel, criador com cálculo no
 * servidor, link público (token só como hash), follow-up, PDF real e
 * conversão aprovado -> contrato + projeto. Reaproveita quotes/
 * quote_items/service_catalog/service_prices/proposals/clients/leads.
 * Moeda BRL/USD sem conversão: preço de catálogo (BRL) só entra em
 * orçamento BRL; em USD o preço é informado item a item.
 */

const QUOTE_SELECT = "id,number,client_id,lead_id,proposal_id,contract_id,"
  + "project_id,state,currency,subtotal_cents,discount_percent,"
  + "discount_cents,increase_percent,increase_cents,one_time_cents,"
  + "recurring_cents,total_cents,valid_until,deadline,conditions,"
  + "follow_up_on,follow_up_note,sent_at,decided_at,decision_name,"
  + "decision_comment,public_token_hash,public_token_expires_at,"
  + "public_first_viewed_at,public_view_count,created_by,created_at,updated_at";

function bad(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}
const str = (body: Record<string, unknown>, key: string): string | null => {
  const value = body[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
};
const num = (body: Record<string, unknown>, key: string): number | null => {
  const value = body[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

/** Nunca devolve hash do token nem custo/margem para a tela. */
function visibleQuote(row: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...row };
  copy.has_public_link = Boolean(copy.public_token_hash);
  delete copy.public_token_hash;
  delete copy.internal_cost_cents;
  delete copy.margin_cents;
  delete copy.calc_memory;
  return copy;
}

export async function GET(request: Request) {
  const guard = await requireModule("orcamentos", "view", "ver o QuoteFlow");
  if (!guard.ok) return guard.response;
  const url = new URL(request.url);

  const pdfId = url.searchParams.get("pdf");
  if (pdfId) {
    const { data: quote } = await guard.supabase.from("quotes")
      .select(QUOTE_SELECT).eq("id", pdfId).maybeSingle();
    if (!quote) return bad("Orçamento não encontrado.", 404);
    const lines = await quotePdfLinesFor(
      guard.supabase, quote as unknown as QuoteRow);
    await recordQuoteEvent(guard.supabase, {
      quoteId: pdfId, event: "pdf_gerado", actorProfile: guard.profile.id,
    });
    return new NextResponse(new Uint8Array(approvalReceiptPdf(lines)), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition":
          `attachment; filename="orcamento-${(quote as unknown as { number: unknown }).number}.pdf"`,
      },
    });
  }

  const [quotes, clients, leads, catalog, prices, proposals, people] =
    await Promise.all([
      guard.supabase.from("quotes").select(QUOTE_SELECT)
        .order("created_at", { ascending: false }).limit(500),
      guard.supabase.from("clients")
        .select("id,company_name,contact_name,email,phone,city,state")
        .is("deleted_at", null).order("company_name").limit(500),
      guard.supabase.from("leads")
        .select("id,company_name,email,phone,city,state,status")
        .order("created_at", { ascending: false }).limit(500),
      guard.supabase.from("service_catalog")
        .select("id,code,name,category,client_description,unit,billing_model,active")
        .eq("active", true).order("name").limit(500),
      guard.supabase.from("service_prices")
        .select("service_id,price_cents,valid_from")
        .order("valid_from", { ascending: false }).limit(1000),
      guard.supabase.from("proposals")
        .select("id,number,client_id,lead_id,title,status,total_amount,valid_until")
        .is("deleted_at", null)
        .order("created_at", { ascending: false }).limit(200),
      guard.supabase.from("people")
        .select("id,full_name,profile_id").not("profile_id", "is", null)
        .limit(100),
    ]);
  if (quotes.error) {
    return jsonError(quotes.error,
      "Não foi possível carregar os orçamentos. Se a migration 082 ainda não foi aplicada, aplique-a primeiro.",
      500);
  }
  const quoteRows = (quotes.data ?? []) as unknown as Record<string, unknown>[];
  const quoteIds = quoteRows.map((q) => String(q.id));
  const { data: items } = quoteIds.length
    ? await guard.supabase.from("quote_items")
      .select("id,quote_id,service_id,name,client_description,unit,quantity,"
        + "unit_price_cents,discount_percent,increase_percent,recurring,"
        + "line_total_cents,sort_order")
      .in("quote_id", quoteIds)
      .order("sort_order", { ascending: true })
    : { data: [] };
  const itemsByQuote = new Map<string, Record<string, unknown>[]>();
  for (const item of (items ?? []) as unknown as Record<string, unknown>[]) {
    const key = String(item.quote_id);
    itemsByQuote.set(key, [...(itemsByQuote.get(key) ?? []), item]);
  }
  const clientById = new Map(((clients.data ?? []) as Record<string, unknown>[])
    .map((c) => [String(c.id), c]));
  const leadById = new Map(((leads.data ?? []) as Record<string, unknown>[])
    .map((l) => [String(l.id), l]));
  const namedPeople = await withAccountNames(
    guard.supabase,
    ((people.data ?? []) as unknown as {
      full_name: string; profile_id: string | null;
    }[]));
  const sellerByProfile = new Map(namedPeople
    .map((p) => [String(p.profile_id), String(p.full_name ?? "")]));

  return NextResponse.json({
    ok: true,
    quotes: quoteRows.map((row) => {
      const party = (row.client_id
        ? clientById.get(String(row.client_id))
        : row.lead_id ? leadById.get(String(row.lead_id)) : undefined);
      return {
        ...visibleQuote(row),
        party_name: (party?.company_name as string) ?? null,
        party_phone: (party?.phone as string) ?? null,
        seller_name: row.created_by
          ? sellerByProfile.get(String(row.created_by)) ?? null : null,
        items: itemsByQuote.get(String(row.id)) ?? [],
      };
    }),
    clients: clients.data ?? [],
    leads: leads.data ?? [],
    catalog: catalog.data ?? [],
    prices: prices.data ?? [],
    proposals: proposals.data ?? [],
    sellers: [...sellerByProfile.entries()]
      .map(([id, name]) => ({ id, name })),
    currentProfileId: guard.profile.id,
  });
}

interface Ctx {
  supabase: SupabaseClient;
  profile: { id: string; email: string; role: string };
  body: Record<string, unknown>;
  origin: string;
}

async function loadQuote(ctx: Ctx, quoteId: string) {
  const { data } = await ctx.supabase.from("quotes")
    .select(QUOTE_SELECT).eq("id", quoteId).maybeSingle();
  return (data ?? null) as unknown as QuoteRow | null;
}

const ACTIONS: Record<string, {
  action: "create" | "edit";
  run: (ctx: Ctx) => Promise<NextResponse>;
}> = {
  criar: {
    action: "create",
    run: async (ctx) => {
      const clientId = str(ctx.body, "client_id");
      const leadId = str(ctx.body, "lead_id");
      if (Boolean(clientId) === Boolean(leadId)) {
        return bad("Escolha um cliente ou um lead (só um dos dois).");
      }
      const currencyRaw = str(ctx.body, "currency") ?? "BRL";
      if (!isQuoteCurrency(currencyRaw)) return bad("Moeda inválida: use BRL ou USD.");
      const currency: QuoteCurrency = currencyRaw;
      const rawItems = Array.isArray(ctx.body.itens) ? ctx.body.itens : [];
      if (!rawItems.length) return bad("Adicione pelo menos um item.");

      // Confere cliente/lead e proposta vinculada (sem duplicar cadastro).
      const partyTable = clientId ? "clients" : "leads";
      const { data: party } = await ctx.supabase.from(partyTable)
        .select("id,company_name,phone").eq("id", clientId ?? leadId)
        .maybeSingle();
      if (!party) return bad(clientId ? "Cliente não encontrado." : "Lead não encontrado.", 404);
      const proposalId = str(ctx.body, "proposal_id");
      if (proposalId) {
        const { data: proposal } = await ctx.supabase.from("proposals")
          .select("id,client_id,lead_id").eq("id", proposalId).maybeSingle();
        const row = proposal as Record<string, unknown> | null;
        if (!row || (clientId && row.client_id !== clientId)
          || (leadId && row.lead_id !== leadId)) {
          return bad("A proposta escolhida não pertence a este cliente/lead.");
        }
      }

      // Itens: preço do catálogo só em BRL (catálogo é em real; em USD o
      // preço informado é usado como está — nunca convertido).
      const items: QuoteFlowItemInput[] = [];
      for (const raw of rawItems) {
        const item = raw as Record<string, unknown>;
        const serviceId = typeof item.service_id === "string" && item.service_id
          ? item.service_id : null;
        let name = typeof item.name === "string" ? item.name.trim() : "";
        let description = typeof item.client_description === "string"
          ? item.client_description : null;
        let unit = typeof item.unit === "string" ? item.unit : null;
        let recurring = Boolean(item.recurring);
        let unitPrice = typeof item.unit_price_cents === "number"
          ? Math.round(item.unit_price_cents) : null;
        if (serviceId) {
          const { data: service } = await ctx.supabase
            .from("service_catalog")
            .select("name,client_description,unit,billing_model,active")
            .eq("id", serviceId).maybeSingle();
          const svc = service as Record<string, unknown> | null;
          if (!svc || svc.active === false) {
            return bad("Serviço do catálogo não encontrado ou desligado.");
          }
          name = name || String(svc.name);
          description = description
            ?? (svc.client_description as string | null) ?? null;
          unit = unit ?? (svc.unit as string | null) ?? null;
          recurring = item.recurring === undefined
            ? ["recorrente", "renovacao"].includes(String(svc.billing_model))
            : recurring;
          if (unitPrice === null && currency === "BRL") {
            const { data: price } = await ctx.supabase
              .from("service_prices").select("price_cents")
              .eq("service_id", serviceId)
              .order("valid_from", { ascending: false })
              .limit(1).maybeSingle();
            unitPrice = (price as { price_cents: number | null } | null)
              ?.price_cents ?? null;
          }
        }
        if (!name) return bad("Informe o nome de cada item.");
        if (unitPrice === null) {
          return bad(currency === "USD"
            ? `Informe o preço em dólar de "${name}" (sem conversão automática).`
            : `"${name}" está sem preço. Informe o preço ou cadastre no catálogo.`);
        }
        items.push({
          serviceId, name, clientDescription: description, unit,
          quantity: typeof item.quantity === "number" ? item.quantity : 1,
          unitPriceCents: unitPrice,
          discountPercent: typeof item.discount_percent === "number"
            ? item.discount_percent : null,
          increasePercent: typeof item.increase_percent === "number"
            ? item.increase_percent : null,
          recurring,
        });
      }

      const result = calculateQuoteFlow(items, {
        discountPercent: num(ctx.body, "discount_percent"),
        increasePercent: num(ctx.body, "increase_percent"),
      });
      if (!result.ok) return bad(result.errors.join(" "), 422);

      const validUntil = str(ctx.body, "valid_until");
      const followUpOn = str(ctx.body, "follow_up_on");
      for (const [label, value] of [["validade", validUntil],
        ["follow-up", followUpOn]] as const) {
        if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
          return bad(`Data de ${label} inválida.`);
        }
      }
      const { data, error } = await ctx.supabase.from("quotes").insert({
        client_id: clientId, lead_id: leadId, proposal_id: proposalId,
        state: "emitido", currency,
        subtotal_cents: result.subtotalCents,
        discount_percent: result.discountPercent,
        discount_cents: result.discountCents,
        increase_percent: result.increasePercent,
        increase_cents: result.increaseCents,
        one_time_cents: result.oneTimeCents,
        recurring_cents: result.recurringCents,
        total_cents: result.totalCents,
        calc_version: "quoteflow-v1",
        calc_memory: [{
          step: "quoteflow", currency,
          subtotalCents: result.subtotalCents,
          adjustedCents: result.adjustedCents,
          totalCents: result.totalCents,
        }],
        valid_until: validUntil,
        deadline: str(ctx.body, "deadline"),
        conditions: str(ctx.body, "conditions"),
        follow_up_on: followUpOn,
        follow_up_note: str(ctx.body, "follow_up_note"),
        issued_at: new Date().toISOString(),
        created_by: ctx.profile.id,
      }).select(QUOTE_SELECT).maybeSingle();
      if (error || !data) {
        return jsonError(error, "Não foi possível criar o orçamento.", 500);
      }
      const quote = data as unknown as QuoteRow;
      const { error: itemsError } = await ctx.supabase
        .from("quote_items").insert(result.items.map((item, index) => ({
          quote_id: quote.id,
          service_id: item.serviceId ?? null,
          name: item.name,
          client_description: item.clientDescription ?? null,
          unit: item.unit ?? null,
          quantity: item.quantity,
          unit_price_cents: item.unitPriceCents,
          discount_percent: item.discountPercent ?? 0,
          increase_percent: item.increasePercent ?? 0,
          line_total_cents: item.lineTotalCents,
          recurring: Boolean(item.recurring),
          sort_order: index,
        })));
      if (itemsError) {
        await ctx.supabase.from("quotes").update({
          state: "cancelado", updated_at: new Date().toISOString(),
        }).eq("id", quote.id);
        return jsonError(itemsError,
          "Os itens não foram gravados; o orçamento foi cancelado para não ficar incompleto.",
          500);
      }
      const partyRow = party as Record<string, unknown>;
      const clientView = publicQuoteView(
        { ...quote, party_name: String(partyRow.company_name ?? "") },
        toPublicItems(await loadQuoteItems(ctx.supabase, quote.id)));
      await ctx.supabase.from("quote_versions").insert({
        quote_id: quote.id, version: 1,
        snapshot: { itens: result.items, resultado: result, currency },
        client_snapshot: clientView,
        content_hash: contentHash(clientView),
        created_by: ctx.profile.id,
      }).then(() => undefined, () => undefined);
      await recordQuoteEvent(ctx.supabase, {
        quoteId: quote.id, event: "criado", actorProfile: ctx.profile.id,
        detail: { currency, total_cents: result.totalCents },
      });
      await emitInternalEvent(ctx.supabase, {
        type: "orcamento.gerado", origin: "quoteflow",
        entityType: "quote", entityId: quote.id, clientId,
        actorId: ctx.profile.id,
        payload: { currency, totalCentavos: result.totalCents },
      }).catch(() => null);
      await auditEvent(ctx.supabase, ctx.profile.id,
        "quoteflow.criar", "quotes", quote.id,
        { currency, totalCentavos: result.totalCents });
      return NextResponse.json({
        ok: true, item: visibleQuote(quote as unknown as Record<string, unknown>),
      });
    },
  },

  gerar_link: {
    action: "edit",
    run: async (ctx) => {
      const quoteId = str(ctx.body, "quote_id");
      if (!quoteId) return bad("Orçamento é obrigatório.");
      const quote = await loadQuote(ctx, quoteId);
      if (!quote) return bad("Orçamento não encontrado.", 404);
      if (["aprovado", "recusado", "cancelado", "substituido"]
        .includes(quote.state)) {
        return bad("Orçamento já decidido/cancelado não ganha link novo.");
      }
      const { token, tokenHash } = newApprovalToken();
      const expiresAt = quote.valid_until
        ? new Date(`${quote.valid_until}T23:59:59-03:00`).toISOString()
        : new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
      const now = new Date().toISOString();
      const { error } = await ctx.supabase.from("quotes").update({
        public_token_hash: tokenHash,
        public_token_expires_at: expiresAt,
        public_first_viewed_at: null,
        public_view_count: 0,
        state: "enviado",
        sent_at: quote.sent_at ?? now,
        updated_at: now,
      }).eq("id", quoteId);
      if (error) return jsonError(error, "Não foi possível gerar o link.", 500);
      await recordQuoteEvent(ctx.supabase, {
        quoteId, event: "link_gerado", actorProfile: ctx.profile.id,
        detail: { expira_em: expiresAt },
      });
      await auditEvent(ctx.supabase, ctx.profile.id,
        "quoteflow.link_gerar", "quotes", quoteId, {});
      // O token em claro só aparece nesta resposta (no banco, só o hash).
      return NextResponse.json({
        ok: true, token,
        url: `${ctx.origin}/orcamento/${token}`,
        expiresAt,
      });
    },
  },

  revogar_link: {
    action: "edit",
    run: async (ctx) => {
      const quoteId = str(ctx.body, "quote_id");
      if (!quoteId) return bad("Orçamento é obrigatório.");
      const { error } = await ctx.supabase.from("quotes").update({
        public_token_hash: null, public_token_expires_at: null,
        updated_at: new Date().toISOString(),
      }).eq("id", quoteId);
      if (error) return jsonError(error, "Não foi possível revogar o link.", 500);
      await recordQuoteEvent(ctx.supabase, {
        quoteId, event: "link_revogado", actorProfile: ctx.profile.id,
      });
      return NextResponse.json({ ok: true });
    },
  },

  followup: {
    action: "edit",
    run: async (ctx) => {
      const quoteId = str(ctx.body, "quote_id");
      if (!quoteId) return bad("Orçamento é obrigatório.");
      const followUpOn = str(ctx.body, "follow_up_on");
      if (followUpOn && !/^\d{4}-\d{2}-\d{2}$/.test(followUpOn)) {
        return bad("Data de follow-up inválida.");
      }
      const { error } = await ctx.supabase.from("quotes").update({
        follow_up_on: followUpOn,
        follow_up_note: str(ctx.body, "follow_up_note"),
        updated_at: new Date().toISOString(),
      }).eq("id", quoteId);
      if (error) return jsonError(error, "Não foi possível marcar o follow-up.", 500);
      await recordQuoteEvent(ctx.supabase, {
        quoteId,
        event: followUpOn ? "followup_marcado" : "followup_concluido",
        actorProfile: ctx.profile.id,
        detail: { follow_up_on: followUpOn },
      });
      return NextResponse.json({ ok: true });
    },
  },

  cancelar: {
    action: "edit",
    run: async (ctx) => {
      const quoteId = str(ctx.body, "quote_id");
      if (!quoteId) return bad("Orçamento é obrigatório.");
      const quote = await loadQuote(ctx, quoteId);
      if (!quote) return bad("Orçamento não encontrado.", 404);
      if (quote.state === "aprovado") {
        return bad("Orçamento aprovado não pode ser cancelado por aqui.");
      }
      const { error } = await ctx.supabase.from("quotes").update({
        state: "cancelado", public_token_hash: null,
        updated_at: new Date().toISOString(),
      }).eq("id", quoteId);
      if (error) return jsonError(error, "Não foi possível cancelar.", 500);
      await recordQuoteEvent(ctx.supabase, {
        quoteId, event: "cancelado", actorProfile: ctx.profile.id,
      });
      return NextResponse.json({ ok: true });
    },
  },

  /** Decisão registrada manualmente (ex.: cliente respondeu por telefone). */
  registrar_decisao: {
    action: "edit",
    run: async (ctx) => {
      const quoteId = str(ctx.body, "quote_id");
      const decision = str(ctx.body, "decision");
      if (!quoteId || !["aprovado", "recusado"].includes(decision ?? "")) {
        return bad("Informe o orçamento e a decisão (aprovado/recusado).");
      }
      const quote = await loadQuote(ctx, quoteId);
      if (!quote) return bad("Orçamento não encontrado.", 404);
      if (!["rascunho", "aguardando_revisao_interna", "emitido", "enviado"]
        .includes(quote.state)) {
        return bad(`Orçamento já está ${quote.state}.`);
      }
      const now = new Date().toISOString();
      const { data: updated, error } = await ctx.supabase.from("quotes")
        .update({
          state: decision, decided_at: now,
          decision_name: str(ctx.body, "decision_name"),
          decision_comment: str(ctx.body, "decision_comment"),
          public_token_hash: null, updated_at: now,
        }).eq("id", quoteId)
        .in("state", ["rascunho", "aguardando_revisao_interna", "emitido", "enviado"])
        .select(QUOTE_SELECT).maybeSingle();
      if (error || !updated) {
        return bad("Este orçamento já recebeu uma decisão.", 409);
      }
      const decided = updated as unknown as QuoteRow;
      await recordQuoteEvent(ctx.supabase, {
        quoteId, event: decision as "aprovado" | "recusado",
        actorProfile: ctx.profile.id,
        detail: { origem: "manual", nome: decided.decision_name },
      });
      const party = await resolveQuoteParty(ctx.supabase, decided);
      await notifyQuoteDecision(decided, decision as "aprovado" | "recusado",
        party.name);
      await auditEvent(ctx.supabase, ctx.profile.id,
        `quoteflow.${decision}`, "quotes", quoteId, { origem: "manual" });
      return NextResponse.json({
        ok: true,
        item: visibleQuote(decided as unknown as Record<string, unknown>),
      });
    },
  },

  converter: {
    action: "edit",
    run: async (ctx) => {
      const quoteId = str(ctx.body, "quote_id");
      if (!quoteId) return bad("Orçamento é obrigatório.");
      const quote = await loadQuote(ctx, quoteId);
      if (!quote) return bad("Orçamento não encontrado.", 404);
      const result = await convertApprovedQuote(
        ctx.supabase, quote, ctx.profile.id);
      if (!result.ok) return bad(result.error ?? "Falha na conversão.", 422);
      await auditEvent(ctx.supabase, ctx.profile.id,
        "quoteflow.converter", "quotes", quoteId,
        { contract_id: result.contractId, project_id: result.projectId });
      return NextResponse.json({ ...result, ok: true });
    },
  },
};

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  const actionName = typeof body?.action === "string" ? body.action : "";
  const def = ACTIONS[actionName];
  if (!body || !def) return bad("Ação desconhecida.", 404);
  const guard = await requireModule(
    "orcamentos", def.action, "usar o QuoteFlow");
  if (!guard.ok) return guard.response;
  return def.run({
    supabase: guard.supabase,
    profile: guard.profile,
    body,
    origin: new URL(request.url).origin,
  });
}
