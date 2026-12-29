import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/accessGuard";
import {
  approvalReceiptPdf, emitInternalEvent, hashToken,
} from "@/lib/server/expansion";
import {
  publicQuoteView, quotePdfLines, type QuoteRow,
} from "@/lib/domain/quoteflow";
import {
  loadQuoteItems, notifyQuoteDecision, recordQuoteEvent,
  resolveQuoteParty, toPublicItems,
} from "@/lib/server/quoteflow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Link público do orçamento (/orcamento/[token]): token guardado só como
 * hash, sem indexação, abrir NÃO aprova, uma decisão final por link.
 * Visão do cliente por allowlist (sem custo/margem/observação interna).
 */
const NO_INDEX = { "x-robots-tag": "noindex, nofollow" };
const QUOTE_SELECT = "id,number,client_id,lead_id,proposal_id,contract_id,"
  + "project_id,state,currency,subtotal_cents,discount_percent,"
  + "discount_cents,increase_percent,increase_cents,one_time_cents,"
  + "recurring_cents,total_cents,valid_until,deadline,conditions,"
  + "follow_up_on,sent_at,decided_at,decision_name,decision_comment,"
  + "public_token_expires_at,public_first_viewed_at,public_view_count,"
  + "created_by,created_at,updated_at";

async function loadByToken(token: string) {
  const supabase = adminClient();
  if (!supabase) return { supabase: null, quote: null };
  if (!token || token.length < 20 || token.length > 200) {
    return { supabase, quote: null };
  }
  const { data } = await supabase.from("quotes")
    .select(QUOTE_SELECT).eq("public_token_hash", hashToken(token))
    .maybeSingle();
  return { supabase, quote: (data ?? null) as unknown as QuoteRow | null };
}

function linkState(quote: QuoteRow): { usable: boolean; reason: string } {
  if (quote.state === "aprovado") {
    return { usable: false, reason: "Orçamento já aprovado. Obrigado!" };
  }
  if (quote.state === "recusado") {
    return { usable: false, reason: "Orçamento já recusado." };
  }
  if (!["emitido", "enviado"].includes(quote.state)) {
    return { usable: false, reason: "Este orçamento não está aberto para resposta." };
  }
  if (quote.public_token_expires_at
    && new Date(quote.public_token_expires_at).getTime() < Date.now()) {
    return {
      usable: false,
      reason: "Este link venceu. Peça um novo link à InVertex Solutions.",
    };
  }
  if (quote.valid_until) {
    const end = new Date(`${quote.valid_until}T23:59:59-03:00`).getTime();
    if (end < Date.now()) {
      return {
        usable: false,
        reason: "A validade deste orçamento terminou. Peça uma nova proposta.",
      };
    }
  }
  return { usable: true, reason: "" };
}

export async function GET(
  request: Request, { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const { supabase, quote } = await loadByToken(token);
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Aguardando configuração do servidor." },
      { status: 503, headers: NO_INDEX });
  }
  if (!quote) {
    return NextResponse.json(
      { ok: false, error: "Link inválido ou já revogado." },
      { status: 404, headers: NO_INDEX });
  }
  const [items, party] = await Promise.all([
    loadQuoteItems(supabase, quote.id),
    resolveQuoteParty(supabase, quote),
  ]);
  const view = publicQuoteView(
    { ...quote, party_name: party.name }, toPublicItems(items));
  const url = new URL(request.url);
  if (url.searchParams.get("pdf") === "1") {
    await recordQuoteEvent(supabase, {
      quoteId: quote.id, event: "pdf_gerado",
      detail: { origem: "link_publico" },
    });
    return new NextResponse(
      new Uint8Array(approvalReceiptPdf(quotePdfLines(view))), {
        headers: {
          ...NO_INDEX,
          "content-type": "application/pdf",
          "content-disposition":
            `attachment; filename="orcamento-${quote.number}.pdf"`,
        },
      });
  }
  const state = linkState(quote);
  if (state.usable) {
    const now = new Date().toISOString();
    await supabase.from("quotes").update({
      public_first_viewed_at: quote.public_first_viewed_at ?? now,
      public_view_count: Number(quote.public_view_count ?? 0) + 1,
      updated_at: now,
    }).eq("id", quote.id).then(() => undefined, () => undefined);
    await recordQuoteEvent(supabase, {
      quoteId: quote.id, event: "visualizado",
      ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      userAgent: request.headers.get("user-agent"),
    });
  }
  return NextResponse.json(
    { ok: true, utilizavel: state.usable, motivo: state.reason, orcamento: view },
    { headers: NO_INDEX });
}

export async function POST(
  request: Request, { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  const action = body?.action;
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const comment = typeof body?.comment === "string" ? body.comment.trim() : "";
  if (!["aprovado", "recusado"].includes(String(action))) {
    return NextResponse.json({ ok: false, error: "Resposta inválida." },
      { status: 400, headers: NO_INDEX });
  }
  if (!name) {
    return NextResponse.json({ ok: false, error: "Informe seu nome." },
      { status: 400, headers: NO_INDEX });
  }
  if (action === "recusado" && !comment) {
    return NextResponse.json(
      { ok: false, error: "Conte o motivo da recusa para ajustarmos." },
      { status: 400, headers: NO_INDEX });
  }
  if (body?.confirm !== true) {
    return NextResponse.json(
      { ok: false, error: "Confirme explicitamente a resposta." },
      { status: 400, headers: NO_INDEX });
  }
  const { supabase, quote } = await loadByToken(token);
  if (!supabase || !quote) {
    return NextResponse.json(
      { ok: false, error: "Link inválido ou já revogado." },
      { status: 404, headers: NO_INDEX });
  }
  const state = linkState(quote);
  if (!state.usable) {
    return NextResponse.json({ ok: false, error: state.reason },
      { status: 410, headers: NO_INDEX });
  }
  const now = new Date().toISOString();
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    ?? null;
  // Uma decisão final: update condicional ao estado aberto + token atual
  // (clique duplo ou link antigo não decidem duas vezes).
  const { data: updated } = await supabase.from("quotes").update({
    state: action, decided_at: now,
    decision_name: name, decision_comment: comment || null,
    // Token mantido: cliente revê o orçamento/PDF; nova decisão é
    // barrada pelo estado (update condicional acima).
    updated_at: now,
  }).eq("id", quote.id)
    .eq("public_token_hash", hashToken(token))
    .in("state", ["emitido", "enviado"])
    .select(QUOTE_SELECT).maybeSingle();
  if (!updated) {
    return NextResponse.json(
      { ok: false, error: "Este orçamento já recebeu uma decisão." },
      { status: 409, headers: NO_INDEX });
  }
  const decided = updated as unknown as QuoteRow;
  await recordQuoteEvent(supabase, {
    quoteId: quote.id, event: action as "aprovado" | "recusado",
    detail: { nome: name, comentario: comment, origem: "link_publico" },
    ip, userAgent: request.headers.get("user-agent"),
  });
  const party = await resolveQuoteParty(supabase, decided);
  await notifyQuoteDecision(decided, action as "aprovado" | "recusado",
    party.name);
  await emitInternalEvent(supabase, {
    type: action === "aprovado" ? "orcamento.aprovado" : "aprovacao.respondida",
    origin: "quoteflow_publico", entityType: "quote", entityId: quote.id,
    clientId: quote.client_id,
    payload: { resposta: action },
  }).catch(() => null);
  return NextResponse.json(
    { ok: true, resposta: action }, { headers: NO_INDEX });
}
