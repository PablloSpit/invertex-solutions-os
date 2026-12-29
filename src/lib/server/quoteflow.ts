import type { SupabaseClient } from "@supabase/supabase-js";
import {
  formatQuoteMoney, publicQuoteView, quoteCurrency, quotePdfLines,
  type PublicQuoteItem, type QuoteRow,
} from "@/lib/domain/quoteflow";
import { emitInternalEvent } from "@/lib/server/expansion";
import { notifyProfiles } from "@/lib/server/pushNotifications";

/**
 * Servidor do QuoteFlow: eventos, notificação interna da decisão e
 * conversão aprovado -> contrato + projeto reaproveitando as tabelas
 * existentes (clients/leads/contracts/projects/proposals). Idempotente:
 * converter de novo devolve o contrato/projeto já gerados.
 */

export type QuoteEventKind =
  | "criado" | "link_gerado" | "link_revogado" | "enviado" | "visualizado"
  | "aprovado" | "recusado" | "cancelado" | "followup_marcado"
  | "followup_concluido" | "convertido_contrato" | "pdf_gerado";

export async function recordQuoteEvent(
  supabase: SupabaseClient,
  input: {
    quoteId: string; event: QuoteEventKind;
    detail?: Record<string, unknown>;
    actorProfile?: string | null;
    ip?: string | null; userAgent?: string | null;
  },
): Promise<void> {
  // Histórico nunca derruba a ação principal (ex.: banco ainda sem a 082).
  await supabase.from("quote_events").insert({
    quote_id: input.quoteId, event: input.event,
    detail: input.detail ?? {},
    actor_profile: input.actorProfile ?? null,
    ip: input.ip ?? null, user_agent: input.userAgent ?? null,
  }).then(() => undefined, () => undefined);
}

export async function loadQuoteItems(
  supabase: SupabaseClient, quoteId: string,
): Promise<Record<string, unknown>[]> {
  const { data } = await supabase.from("quote_items")
    .select("*").eq("quote_id", quoteId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  return (data ?? []) as Record<string, unknown>[];
}

export function toPublicItems(
  items: Record<string, unknown>[],
): PublicQuoteItem[] {
  return items.map((item) => ({
    name: String(item.name ?? "Item"),
    description: (item.client_description as string | null) ?? null,
    unit: (item.unit as string | null) ?? null,
    quantity: Number(item.quantity ?? 1),
    unitPriceCents: item.unit_price_cents === null
      || item.unit_price_cents === undefined
      ? null : Number(item.unit_price_cents),
    discountPercent: Number(item.discount_percent ?? 0),
    increasePercent: Number(item.increase_percent ?? 0),
    recurring: Boolean(item.recurring),
    lineTotalCents: item.line_total_cents === null
      || item.line_total_cents === undefined
      ? (item.unit_price_cents === null || item.unit_price_cents === undefined
        ? null
        : Math.round(Number(item.unit_price_cents) * Number(item.quantity ?? 1)))
      : Number(item.line_total_cents),
  }));
}

/** Nome/telefone reais de cliente ou lead (sem inventar contato). */
export async function resolveQuoteParty(
  supabase: SupabaseClient, quote: QuoteRow,
): Promise<{ name: string | null; phone: string | null }> {
  if (quote.client_id) {
    const { data } = await supabase.from("clients")
      .select("company_name,contact_name,phone")
      .eq("id", quote.client_id).maybeSingle();
    const row = data as Record<string, unknown> | null;
    return {
      name: (row?.company_name as string) ?? null,
      phone: (row?.phone as string) ?? null,
    };
  }
  if (quote.lead_id) {
    const { data } = await supabase.from("leads")
      .select("company_name,phone").eq("id", quote.lead_id).maybeSingle();
    const row = data as Record<string, unknown> | null;
    return {
      name: (row?.company_name as string) ?? null,
      phone: (row?.phone as string) ?? null,
    };
  }
  return { name: null, phone: null };
}

export async function quotePdfLinesFor(
  supabase: SupabaseClient, quote: QuoteRow,
): Promise<string[]> {
  const [items, party] = await Promise.all([
    loadQuoteItems(supabase, quote.id),
    resolveQuoteParty(supabase, quote),
  ]);
  return quotePdfLines(publicQuoteView(
    { ...quote, party_name: party.name }, toPublicItems(items)));
}

/**
 * Notificação interna (Central + push) ao aprovar/recusar: vendedor que
 * criou + sócios (notifyProfiles já inclui ADM Master). Uma vez por fato.
 */
export async function notifyQuoteDecision(
  quote: QuoteRow, decision: "aprovado" | "recusado",
  partyName: string | null,
): Promise<void> {
  const total = formatQuoteMoney(quote.total_cents, quoteCurrency(quote));
  await notifyProfiles(
    quote.created_by ? [quote.created_by] : [],
    {
      type: "orcamento",
      title: decision === "aprovado"
        ? "Orçamento aprovado" : "Orçamento recusado",
      body: `Nº ${quote.number}${partyName ? ` · ${partyName}` : ""} · ${total}`,
      url: "/quoteflow",
      tag: `quoteflow-${quote.id}`,
    },
    `quoteflow:${quote.id}:${decision}`,
  ).catch(() => undefined);
}

export interface ConvertResult {
  ok: boolean;
  error?: string;
  contractId?: string;
  projectId?: string | null;
  clientId?: string;
  alreadyConverted?: boolean;
}

/**
 * Aprovado -> contrato (rascunho, para revisão/assinatura no fluxo
 * existente) + projeto aguardando criação. Lead vira cliente sem
 * duplicar (clients.lead_id é único) e é marcado como fechado.
 * Pagamento/financeiro NÃO nasce aqui: nasce do contrato fechado,
 * como no restante do sistema.
 */
export async function convertApprovedQuote(
  supabase: SupabaseClient, quote: QuoteRow, actorProfileId: string,
): Promise<ConvertResult> {
  if (quote.state !== "aprovado") {
    return { ok: false, error: "Só orçamento aprovado vira contrato." };
  }
  if (quote.contract_id) {
    return {
      ok: true, contractId: quote.contract_id,
      projectId: quote.project_id ?? null,
      clientId: quote.client_id ?? undefined, alreadyConverted: true,
    };
  }
  const [items, party] = await Promise.all([
    loadQuoteItems(supabase, quote.id),
    resolveQuoteParty(supabase, quote),
  ]);

  // Cliente: existente, ou criado a partir do lead (sem duplicar).
  let clientId = quote.client_id;
  let leadRow: Record<string, unknown> | null = null;
  if (quote.lead_id) {
    const { data } = await supabase.from("leads")
      .select("id,company_name,email,phone,city,state,niche,status,version")
      .eq("id", quote.lead_id).maybeSingle();
    leadRow = data as Record<string, unknown> | null;
  }
  if (!clientId && quote.lead_id) {
    const { data: existing } = await supabase.from("clients")
      .select("id").eq("lead_id", quote.lead_id).maybeSingle();
    clientId = (existing as { id: string } | null)?.id ?? null;
    if (!clientId) {
      if (!leadRow) return { ok: false, error: "Lead do orçamento não encontrado." };
      const { data: created, error } = await supabase.from("clients").insert({
        lead_id: quote.lead_id,
        company_name: String(leadRow.company_name ?? party.name ?? "Cliente"),
        email: (leadRow.email as string | null) ?? null,
        phone: (leadRow.phone as string | null) ?? null,
        city: (leadRow.city as string | null) ?? null,
        state: (leadRow.state as string | null) ?? null,
      }).select("id").maybeSingle();
      if (error || !created) {
        return { ok: false, error: "Não foi possível criar o cliente a partir do lead." };
      }
      clientId = (created as { id: string }).id;
    }
  }
  if (!clientId) return { ok: false, error: "Orçamento sem cliente nem lead." };

  // Quem vendeu: pessoa vinculada ao perfil que criou o orçamento.
  let soldBy: string | null = null;
  if (quote.created_by) {
    const { data: person } = await supabase.from("people")
      .select("id").eq("profile_id", quote.created_by).maybeSingle();
    soldBy = (person as { id: string } | null)?.id ?? null;
  }

  const currency = quoteCurrency(quote);
  const services = items.map((item) => ({
    name: String(item.name ?? "Item"),
    amount: Number(item.line_total_cents ?? 0) / 100,
    recurring: Boolean(item.recurring),
  }));
  const view = publicQuoteView(
    { ...quote, party_name: party.name }, toPublicItems(items));
  const markdown = [
    `# Contrato — ${party.name ?? "Cliente"}`,
    "",
    `Gerado do orçamento QuoteFlow nº ${quote.number} aprovado`
      + `${quote.decision_name ? ` por ${quote.decision_name}` : ""}.`,
    "",
    ...quotePdfLines(view),
  ].join("\n");

  // Proposta vinculada já convertida: reaproveita o contrato dela
  // (contracts.proposal_id é único) em vez de duplicar/falhar.
  if (quote.proposal_id) {
    const { data: existing } = await supabase.from("contracts")
      .select("id").eq("proposal_id", quote.proposal_id).maybeSingle();
    const existingId = (existing as { id: string } | null)?.id;
    if (existingId) {
      let existingProjectId: string | null = quote.project_id ?? null;
      if (!existingProjectId) {
        const { data: project } = await supabase.from("projects")
          .select("id").eq("contract_id", existingId).maybeSingle();
        existingProjectId = (project as { id: string } | null)?.id ?? null;
      }
      if (!existingProjectId) {
        const { data: project } = await supabase.from("projects").insert({
          client_id: clientId, lead_id: quote.lead_id ?? null,
          contract_id: existingId,
          name: party.name ?? `Orçamento nº ${quote.number}`,
          product: services.map((s) => s.name).join(", ").slice(0, 500),
          niche: (leadRow?.niche as string | null) ?? null,
          status: "aguardando_criacao", sold_by: soldBy,
        }).select("id").maybeSingle();
        existingProjectId = (project as { id: string } | null)?.id ?? null;
      }
      await supabase.from("quotes").update({
        client_id: clientId, contract_id: existingId,
        project_id: existingProjectId, updated_at: new Date().toISOString(),
      }).eq("id", quote.id);
      await recordQuoteEvent(supabase, {
        quoteId: quote.id, event: "convertido_contrato",
        detail: { contract_id: existingId, project_id: existingProjectId },
        actorProfile: actorProfileId,
      });
      return {
        ok: true, contractId: existingId, projectId: existingProjectId,
        clientId, alreadyConverted: true,
      };
    }
  }

  const { data: contract, error: contractError } = await supabase
    .from("contracts").insert({
      lead_id: quote.lead_id ?? null,
      client_id: clientId,
      proposal_id: quote.proposal_id ?? null,
      services,
      items: services,
      total_amount: Number(quote.total_cents) / 100,
      subtotal_amount: quote.subtotal_cents === null
        || quote.subtotal_cents === undefined
        ? null : Number(quote.subtotal_cents) / 100,
      discount_percent: Number(quote.discount_percent ?? 0),
      discount_amount: Number(quote.discount_cents ?? 0) / 100,
      increase_percent: Number(quote.increase_percent ?? 0),
      increase_amount: Number(quote.increase_cents ?? 0) / 100,
      currency,
      deadline: quote.deadline,
      terms: quote.conditions,
      city: (leadRow?.city as string | null) ?? null,
      markdown,
      status: "rascunho",
      created_by: actorProfileId,
      sold_by: soldBy,
    }).select("id").maybeSingle();
  if (contractError || !contract) {
    return {
      ok: false,
      error: contractError?.message
        ?? "Não foi possível gerar o contrato.",
    };
  }
  const contractId = (contract as { id: string }).id;

  let projectId: string | null = quote.project_id ?? null;
  if (!projectId) {
    const { data: project } = await supabase.from("projects").insert({
      client_id: clientId,
      lead_id: quote.lead_id ?? null,
      contract_id: contractId,
      name: party.name ?? `Orçamento nº ${quote.number}`,
      product: services.map((s) => s.name).join(", ").slice(0, 500),
      niche: (leadRow?.niche as string | null) ?? null,
      status: "aguardando_criacao",
      sold_by: soldBy,
    }).select("id").maybeSingle();
    projectId = (project as { id: string } | null)?.id ?? null;
  }

  await supabase.from("quotes").update({
    client_id: clientId, contract_id: contractId, project_id: projectId,
    updated_at: new Date().toISOString(),
  }).eq("id", quote.id);

  if (quote.proposal_id) {
    await supabase.from("proposals").update({
      status: "aprovada", converted_contract_id: contractId,
      decided_at: quote.decided_at ?? new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("id", quote.proposal_id).then(() => undefined, () => undefined);
  }
  if (quote.lead_id && leadRow && leadRow.status !== "fechado") {
    await supabase.from("leads").update({
      status: "fechado",
      ...(soldBy ? { sold_by: soldBy } : {}),
      version: Number(leadRow.version ?? 1) + 1,
      updated_at: new Date().toISOString(),
    }).eq("id", quote.lead_id).then(() => undefined, () => undefined);
  }

  await recordQuoteEvent(supabase, {
    quoteId: quote.id, event: "convertido_contrato",
    detail: { contract_id: contractId, project_id: projectId },
    actorProfile: actorProfileId,
  });
  await emitInternalEvent(supabase, {
    type: "orcamento.aprovado", origin: "quoteflow",
    entityType: "quote", entityId: quote.id, clientId,
    actorId: actorProfileId,
    payload: { contract_id: contractId, project_id: projectId },
  }).catch(() => null);

  return { ok: true, contractId, projectId, clientId };
}
