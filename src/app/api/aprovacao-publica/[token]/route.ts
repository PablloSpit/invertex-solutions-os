import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/accessGuard";
import {
  approvalLinkUsable, approvalOutcome, formatCentsBRL,
  type ApprovalState,
} from "@/lib/domain/expansion";
import {
  approvalReceiptPdf, emitInternalEvent, hashToken,
} from "@/lib/server/expansion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Link público de aprovação formal: token só como hash no banco, sem
 * indexação, sem dado de outro cliente, abrir NÃO aprova, uma resposta
 * final por link, evidências completas e comprovante em PDF.
 * Envio continua bloqueado até DP-05/DP-06 (flag client_approval).
 */
const NO_INDEX = { "x-robots-tag": "noindex, nofollow" };

async function loadLink(token: string) {
  const supabase = adminClient();
  if (!supabase) return { supabase: null, link: null, approval: null };
  const { data: link } = await supabase.from("client_approval_links")
    .select("*").eq("token_hash", hashToken(token)).maybeSingle();
  if (!link) return { supabase, link: null, approval: null };
  const { data: approval } = await supabase.from("client_approvals")
    .select("*").eq("id", (link as { approval_id: string }).approval_id)
    .maybeSingle();
  return { supabase, link, approval };
}

export async function GET(
  request: Request, { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const { supabase, link, approval } = await loadLink(token);
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Aguardando configuração do servidor." },
      { status: 503, headers: NO_INDEX });
  }
  if (!link || !approval) {
    return NextResponse.json(
      { ok: false, error: "Link inválido." },
      { status: 404, headers: NO_INDEX });
  }
  const linkRow = link as Record<string, unknown>;
  const approvalRow = approval as Record<string, unknown>;
  const usable = approvalLinkUsable({
    state: String(linkRow.state) as ApprovalState,
    expiresAt: (linkRow.expires_at as string | null) ?? null,
    now: new Date(),
  });
  const url = new URL(request.url);
  if (url.searchParams.get("comprovante") === "pdf"
    && ["aprovada", "ajustes_solicitados", "recusada"]
      .includes(String(linkRow.state))) {
    const pdf = approvalReceiptPdf([
      "InVertex Solutions - Comprovante de aprovacao",
      `Titulo: ${String(approvalRow.title)}`,
      `Versao: ${String(approvalRow.version)}`,
      `Hash do conteudo: ${String(approvalRow.content_hash)}`,
      `Aprovador: ${String(linkRow.approver_name)} <${String(linkRow.approver_email)}>`,
      `Resposta: ${String(linkRow.state)}`,
      `Nome informado: ${String(linkRow.response_name ?? "")}`,
      `Data/hora: ${String(linkRow.responded_at ?? "")}`,
      `IP: ${String(linkRow.response_ip ?? "")}`,
      `Comentario: ${String(linkRow.response_comment ?? "")}`,
      `Texto de aceite exibido: ${String(linkRow.acceptance_text_shown ?? "")}`,
    ]);
    await supabase.from("client_approval_evidence").insert({
      approval_id: approvalRow.id, link_id: linkRow.id,
      event: "comprovante_gerado", detail: {},
    });
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        ...NO_INDEX,
        "content-type": "application/pdf",
        "content-disposition": "attachment; filename=\"comprovante-aprovacao.pdf\"",
      },
    });
  }
  if (usable.usable && linkRow.state === "enviada") {
    await supabase.from("client_approval_links").update({
      state: "visualizada",
      first_viewed_at: linkRow.first_viewed_at ?? new Date().toISOString(),
      view_count: Number(linkRow.view_count ?? 0) + 1,
      updated_at: new Date().toISOString(),
    }).eq("id", linkRow.id);
    await supabase.from("client_approval_evidence").insert({
      approval_id: approvalRow.id, link_id: linkRow.id,
      event: "visualizada", detail: {},
      ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      user_agent: request.headers.get("user-agent"),
    });
  }
  return NextResponse.json({
    ok: true,
    utilizavel: usable.usable,
    motivo: usable.reason,
    aprovacao: {
      titulo: approvalRow.title,
      resumo: approvalRow.summary,
      versao: approvalRow.version,
      conteudo: approvalRow.content_snapshot,
      valor: approvalRow.value_cents !== null
        ? formatCentsBRL(Number(approvalRow.value_cents)) : null,
      prazo: approvalRow.deadline,
      textoAceite: approvalRow.acceptance_text,
      textoPrivacidade: approvalRow.privacy_text,
      estado: linkRow.state,
      expiraEm: linkRow.expires_at,
    },
  }, { headers: NO_INDEX });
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
  if (!["aprovada", "ajustes_solicitados", "recusada"].includes(String(action))) {
    return NextResponse.json({ ok: false, error: "Resposta inválida." },
      { status: 400, headers: NO_INDEX });
  }
  if (!name) {
    return NextResponse.json({ ok: false, error: "Informe seu nome." },
      { status: 400, headers: NO_INDEX });
  }
  if (action !== "aprovada" && !comment) {
    return NextResponse.json(
      { ok: false, error: "Ajustes e recusa pedem comentário." },
      { status: 400, headers: NO_INDEX });
  }
  if (body?.confirm !== true) {
    return NextResponse.json(
      { ok: false, error: "Confirme explicitamente a resposta." },
      { status: 400, headers: NO_INDEX });
  }
  const { supabase, link, approval } = await loadLink(token);
  if (!supabase || !link || !approval) {
    return NextResponse.json({ ok: false, error: "Link inválido." },
      { status: 404, headers: NO_INDEX });
  }
  const linkRow = link as Record<string, unknown>;
  const approvalRow = approval as Record<string, unknown>;
  const usable = approvalLinkUsable({
    state: String(linkRow.state) as ApprovalState,
    expiresAt: (linkRow.expires_at as string | null) ?? null,
    now: new Date(),
  });
  if (!usable.usable) {
    return NextResponse.json({ ok: false, error: usable.reason },
      { status: 410, headers: NO_INDEX });
  }
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    ?? null;
  // Uma resposta final por link: update condicional ao estado aberto
  // (clique duplo gera uma única resposta).
  const { data: updated } = await supabase.from("client_approval_links")
    .update({
      state: action, responded_at: new Date().toISOString(),
      response_name: name, response_comment: comment || null,
      response_ip: ip, response_user_agent: request.headers.get("user-agent"),
      attempts: Number(linkRow.attempts ?? 0) + 1,
      updated_at: new Date().toISOString(),
    }).eq("id", linkRow.id)
    .in("state", ["enviada", "visualizada"])
    .select("id").maybeSingle();
  if (!updated) {
    return NextResponse.json(
      { ok: false, error: "Este link já recebeu uma resposta final." },
      { status: 409, headers: NO_INDEX });
  }
  await supabase.from("client_approval_evidence").insert({
    approval_id: approvalRow.id, link_id: linkRow.id,
    event: action, ip, user_agent: request.headers.get("user-agent"),
    detail: {
      nome: name, comentario: comment,
      hash: approvalRow.content_hash, versao: approvalRow.version,
      textoAceite: linkRow.acceptance_text_shown,
    },
  });
  const { data: links } = await supabase.from("client_approval_links")
    .select("state").eq("approval_id", approvalRow.id);
  const states = ((links ?? []) as { state: ApprovalState }[])
    .map((l) => l.state);
  const outcome = approvalOutcome(
    approvalRow.approver_rule === "todos" ? "todos" : "um",
    states, states.length);
  if (outcome !== "pendente") {
    await supabase.from("client_approvals").update({
      state: outcome, updated_at: new Date().toISOString(),
    }).eq("id", approvalRow.id);
    if (outcome === "aprovada" && approvalRow.quote_id) {
      await supabase.from("quotes").update({
        state: "aprovado", updated_at: new Date().toISOString(),
      }).eq("id", approvalRow.quote_id);
      await emitInternalEvent(supabase, {
        type: "orcamento.aprovado", origin: "aprovacao_publica",
        entityType: "quote",
        entityId: String(approvalRow.quote_id),
        clientId: String(approvalRow.client_id),
      });
    }
  }
  await emitInternalEvent(supabase, {
    type: "aprovacao.respondida", origin: "aprovacao_publica",
    entityType: "client_approval", entityId: String(approvalRow.id),
    clientId: String(approvalRow.client_id),
    payload: { resposta: action },
  });
  return NextResponse.json(
    { ok: true, resposta: action, resultado: outcome },
    { headers: NO_INDEX });
}
