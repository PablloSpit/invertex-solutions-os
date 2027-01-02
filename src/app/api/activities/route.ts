import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  fromAuditLog, fromAuthAttempt, fromLeadEvent, fromLoyaltyAudit,
  fromPushLog, mergeActivities, type ActivityItem,
} from "@/lib/domain/activities";
import { hasModulePermission, loadSessionProfile } from "@/lib/server/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Registro de atividades unificado: lê os logs reais existentes com a
 * sessão do usuário (RLS de cada tabela valendo) e exige permissão
 * auditoria.view. Filtros: modulo, acao, autor, de, ate. Nenhum log é
 * apagado ou alterado por esta rota; metadados sensíveis são removidos
 * na normalização (domain/activities).
 */
export async function GET(request: Request) {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Sistema sem conexão agora. Tente de novo em instantes." }, { status: 503 });
  }
  const profile = await loadSessionProfile(supabase);
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  if (!await hasModulePermission(supabase, profile, "auditoria", "view")) {
    return NextResponse.json(
      { ok: false, error: "Sem permissão para auditoria." }, { status: 403 });
  }

  const params = new URL(request.url).searchParams;
  const filters = {
    module: params.get("modulo") ?? undefined,
    action: params.get("acao") ?? undefined,
    actorId: params.get("autor") ?? undefined,
    from: params.get("de") ?? undefined,
    to: params.get("ate") ?? undefined,
  };

  const [audit, loyalty, leadEvents, attempts, push] = await Promise.all([
    supabase.from("audit_log")
      .select("id,actor_profile,action,entity,entity_id,origin,detail,created_at")
      .order("created_at", { ascending: false }).limit(200),
    supabase.from("loyalty_audit_logs")
      .select("id,merchant_id,actor_user_id,action,entity,entity_id,detail,created_at")
      .order("created_at", { ascending: false }).limit(200),
    supabase.from("lead_events")
      .select("id,lead_id,event_type,channel,actor_profile,detail,created_at")
      .order("created_at", { ascending: false }).limit(200),
    supabase.from("auth_attempts")
      .select("id,email,method,reason,created_at")
      .order("created_at", { ascending: false }).limit(100),
    supabase.from("push_notification_log")
      .select("id,event_type,title,sent_count,created_at")
      .order("created_at", { ascending: false }).limit(100),
  ]);

  const items: ActivityItem[] = [
    ...(audit.data ?? []).map(fromAuditLog),
    ...(loyalty.data ?? []).map((row) => fromLoyaltyAudit({
      ...row, entity_id: row.entity_id ? String(row.entity_id) : null,
    })),
    ...(leadEvents.data ?? []).map(fromLeadEvent),
    ...(attempts.data ?? []).map(fromAuthAttempt),
    ...(push.data ?? []).map(fromPushLog),
  ];

  // Nome do autor quando o perfil é visível para quem consulta.
  const actorIds = [...new Set(items.map((i) => i.actorId).filter(Boolean))] as string[];
  if (actorIds.length) {
    const { data: profiles } = await supabase.from("profiles")
      .select("id,full_name,email").in("id", actorIds);
    const label = new Map((profiles ?? []).map((p) => [p.id, p.full_name ?? p.email]));
    for (const item of items) {
      if (item.actorId && label.has(item.actorId)) {
        item.actorLabel = label.get(item.actorId) ?? null;
      }
    }
  }

  const merged = mergeActivities(items, filters, 100);
  const modules = [...new Set(items.map((i) => i.module))].sort();
  return NextResponse.json({ ok: true, items: merged, modules });
}
