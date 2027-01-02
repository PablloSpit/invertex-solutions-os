import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { notifyDueBillingReminders, notifyDueFollowUps, notifyLeadStatus, notifySale } from "@/lib/server/pushNotifications";
import { hasModulePermission, loadSessionProfile } from "@/lib/server/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Disparo de notificação a partir de uma ação na tela (venda fechada,
 * lead respondeu/interessado). O navegador só informa o fato e o id;
 * o servidor relê o registro real, monta o texto e deduplica — texto
 * livre do cliente nunca vira notificação. Falha de push não desfaz a
 * ação: a resposta diz quantos aparelhos receberam ou o motivo.
 *
 * Body: { type: "venda", contractId } |
 *       { type: "lead", leadId, status: "respondeu" | "interessado" } |
 *       { type: "followups" } — follow-ups vencidos (pergunta se respondeu)
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Sistema sem conexão agora. Tente de novo em instantes." }, { status: 503 });
  }
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  const profile = await loadSessionProfile(supabase);
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Usuário sem acesso ativo." }, { status: 403 });
  }

  const body = await request.json().catch(() => ({})) as {
    type?: string; contractId?: string; leadId?: string; status?: string;
  };
  if (body.type === "venda" && body.contractId) {
    if (!await hasModulePermission(supabase, profile, "contratos", "edit")) {
      return NextResponse.json({ ok: false, error: "Sem permissão." }, { status: 403 });
    }
    const result = await notifySale(body.contractId);
    return NextResponse.json({ ok: true, ...result });
  }
  if (body.type === "lead" && body.leadId
    && (body.status === "respondeu" || body.status === "interessado")) {
    if (!await hasModulePermission(supabase, profile, "leads", "edit")) {
      return NextResponse.json({ ok: false, error: "Sem permissão." }, { status: 403 });
    }
    const result = await notifyLeadStatus(body.leadId, body.status);
    return NextResponse.json({ ok: true, ...result });
  }
  if (body.type === "cobrancas") {
    if (!await hasModulePermission(supabase, profile, "financeiro", "view")) {
      return NextResponse.json({ ok: false, error: "Sem permissão." }, { status: 403 });
    }
    const result = await notifyDueBillingReminders();
    return NextResponse.json({ ok: true, ...result });
  }
  if (body.type === "followups") {
    if (!await hasModulePermission(supabase, profile, "leads", "view")) {
      return NextResponse.json({ ok: false, error: "Sem permissão." }, { status: 403 });
    }
    const result = await notifyDueFollowUps();
    return NextResponse.json({ ok: true, ...result });
  }
  return NextResponse.json({ ok: false, error: "Evento de notificação inválido." }, { status: 400 });
}
