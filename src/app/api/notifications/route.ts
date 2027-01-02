import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildBellNotifications } from "@/lib/domain/notification-bell";
import {
  missingNotificationRows, rowToCenterNotification,
  sortCenterNotifications, unreadCount,
} from "@/lib/domain/notification-center";
import { hasModulePermission, loadSessionProfile } from "@/lib/server/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Central de notificações interna. Os avisos derivados de fatos reais
 * (lote pronto, lead respondeu/interessado, follow-up vencido) são
 * materializados em `notifications` com event_key único por usuário,
 * para lida/não lida persistir entre aparelhos. Vendas e demais pushes
 * já registrados aparecem pelo mesmo caminho quando gravados para o
 * usuário. Sem fato real, nenhum aviso.
 */
export async function GET() {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Sistema sem conexão agora. Tente de novo em instantes." }, { status: 503 });
  }
  const profile = await loadSessionProfile(supabase);
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  if (!await hasModulePermission(supabase, profile, "notificacoes", "view")) {
    return NextResponse.json(
      { ok: false, error: "Sem permissão para notificações." }, { status: 403 });
  }

  const nowIso = new Date().toISOString();
  const [pending, replied, followUps, existing] = await Promise.all([
    supabase.from("leads").select("search_batch_id")
      .eq("status", "aguardando_aprovacao").limit(500),
    supabase.from("leads").select("id,company_name,status")
      .in("status", ["respondeu", "interessado"])
      .order("last_contact_at", { ascending: false }).limit(10),
    supabase.from("leads").select("id,company_name")
      .eq("status", "enviado").lte("next_contact_at", nowIso)
      .order("next_contact_at", { ascending: true }).limit(10),
    supabase.from("notifications")
      .select("id,kind,title,body,link,event_key,read_at,created_at,cleared_at")
      .eq("profile_id", profile.id)
      .order("created_at", { ascending: false }).limit(100),
  ]);

  const byBatch = new Map<string, number>();
  for (const row of pending.data ?? []) {
    const key = (row as { search_batch_id: string | null }).search_batch_id ?? "sem-lote";
    byBatch.set(key, (byBatch.get(key) ?? 0) + 1);
  }
  const derived = buildBellNotifications({
    pendingByBatch: [...byBatch.entries()]
      .map(([batchId, count]) => ({ batchId, count })),
    repliedLeads: (replied.data ?? []).map((row) => ({
      id: row.id, companyName: row.company_name, status: row.status,
    })),
    overdueFollowUps: (followUps.data ?? []).map((row) => ({
      id: row.id, companyName: row.company_name,
    })),
  });

  // Antes da migration 033 a tabela não tem event_key: responde só com os
  // avisos derivados, sem fingir persistência.
  if (existing.error) {
    const items = sortCenterNotifications(derived.map((item) => ({
      id: item.id, eventKey: item.id, kind: item.kind, title: item.title,
      detail: item.detail, href: item.href, readAt: null,
      createdAt: nowIso,
    })));
    return NextResponse.json({
      ok: true, persisted: false, items, unread: unreadCount(items),
    });
  }

  const existingKeys = new Set(
    (existing.data ?? []).map((row) => row.event_key).filter(Boolean) as string[],
  );
  const missing = missingNotificationRows(derived, existingKeys, profile.id);
  if (missing.length) {
    await supabase.from("notifications").insert(missing);
  }
  const { data: rows } = await supabase.from("notifications")
    .select("id,kind,title,body,link,event_key,read_at,created_at,cleared_at")
    .eq("profile_id", profile.id).is("cleared_at", null)
    .order("created_at", { ascending: false }).limit(100);
  const items = sortCenterNotifications((rows ?? []).map(rowToCenterNotification));
  return NextResponse.json({
    ok: true, persisted: true, items, unread: unreadCount(items),
  });
}

/** Marcar como lida: { ids: [...] } ou { all: true }. Só as próprias. */
export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Sistema sem conexão agora. Tente de novo em instantes." }, { status: 503 });
  }
  const profile = await loadSessionProfile(supabase);
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  if (!await hasModulePermission(supabase, profile, "notificacoes", "edit")) {
    return NextResponse.json(
      { ok: false, error: "Sem permissão para marcar notificações." }, { status: 403 });
  }
  const body = await request.json().catch(() => ({})) as {
    ids?: string[]; all?: boolean; clear?: boolean;
  };
  const readAt = new Date().toISOString();
  // Limpar: some do sino só para quem pediu; o sócio mantém as dele.
  if (body.clear) {
    const { error } = await supabase.from("notifications")
      .update({ cleared_at: readAt, read_at: readAt })
      .eq("profile_id", profile.id).is("cleared_at", null);
    if (error) {
      return NextResponse.json(
        { ok: false, error: "Não foi possível limpar as notificações." },
        { status: 500 });
    }
    return NextResponse.json({ ok: true, cleared: true });
  }
  let query = supabase.from("notifications")
    .update({ read_at: readAt })
    .eq("profile_id", profile.id)
    .is("read_at", null);
  if (!body.all) {
    const ids = (body.ids ?? []).filter((id) => typeof id === "string").slice(0, 100);
    if (!ids.length) {
      return NextResponse.json({ ok: false, error: "Nada para marcar." }, { status: 400 });
    }
    query = query.in("id", ids);
  }
  const { error } = await query;
  if (error) {
    return NextResponse.json(
      { ok: false, error: "Não foi possível marcar como lida." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
