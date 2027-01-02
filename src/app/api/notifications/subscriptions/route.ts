import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  deviceLabelFromUserAgent, validatePushSubscription,
} from "@/lib/domain/notifications";
import { vapidConfigFromEnv, VAPID_ENV_HINT } from "@/lib/server/webPush";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Assinatura de notificações deste aparelho (usuário logado e ativo):
 * - GET: estado (configurado no servidor? este aparelho registrado? quantos?)
 * - POST: registra/atualiza o aparelho (endpoint único, sem duplicar)
 * - DELETE: remove o aparelho (body { endpoint })
 * A chave pública VAPID vai na resposta do GET para o navegador assinar.
 */
async function session() {
  const supabase = await createClient();
  if (!supabase) return { error: "Sistema sem conexão agora. Tente de novo em instantes.", status: 503 };
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: "Sessão expirada.", status: 401 };
  const { data: profile } = await supabase.from("profiles")
    .select("id,status").eq("id", auth.user.id).maybeSingle();
  if (!profile || profile.status !== "active") {
    return { error: "Usuário sem acesso ativo.", status: 403 };
  }
  return { supabase, profileId: profile.id as string };
}

export async function GET(request: Request) {
  const config = vapidConfigFromEnv();
  const endpoint = new URL(request.url).searchParams.get("endpoint");
  const auth = await session();
  if (!auth.supabase) {
    return NextResponse.json(
      { ok: false, error: auth.error, configured: Boolean(config) },
      { status: auth.status },
    );
  }
  const { data: rows, error } = await auth.supabase
    .from("push_subscriptions")
    .select("endpoint,device_label,created_at,last_success_at")
    .eq("profile_id", auth.profileId)
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ ok: false, error: friendlyError(error.message) }, { status: 500 });
  return NextResponse.json({
    ok: true,
    configured: Boolean(config),
    publicKey: config?.publicKey ?? null,
    hint: config ? null : VAPID_ENV_HINT,
    deviceRegistered: endpoint
      ? (rows ?? []).some((row) => row.endpoint === endpoint) : false,
    devices: (rows ?? []).map((row) => ({
      deviceLabel: row.device_label, createdAt: row.created_at,
      lastSuccessAt: row.last_success_at,
      current: endpoint ? row.endpoint === endpoint : false,
    })),
  });
}

export async function POST(request: Request) {
  const config = vapidConfigFromEnv();
  if (!config) {
    return NextResponse.json({ ok: false, error: VAPID_ENV_HINT }, { status: 503 });
  }
  const auth = await session();
  if (!auth.supabase) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const body = await request.json().catch(() => null);
  const valid = validatePushSubscription(body);
  if (!valid.ok) return NextResponse.json({ ok: false, error: valid.error }, { status: 400 });
  const userAgent = valid.value.userAgent
    ?? request.headers.get("user-agent")?.slice(0, 300) ?? null;
  const { error } = await auth.supabase.from("push_subscriptions").upsert({
    profile_id: auth.profileId,
    endpoint: valid.value.endpoint,
    p256dh: valid.value.p256dh,
    auth: valid.value.auth,
    user_agent: userAgent,
    device_label: valid.value.deviceLabel ?? deviceLabelFromUserAgent(userAgent),
    failure_count: 0,
    updated_at: new Date().toISOString(),
  }, { onConflict: "endpoint" });
  if (error) return NextResponse.json({ ok: false, error: friendlyError(error.message) }, { status: 500 });
  return NextResponse.json({ ok: true, registered: true });
}

export async function DELETE(request: Request) {
  const auth = await session();
  if (!auth.supabase) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const body = await request.json().catch(() => ({})) as { endpoint?: string };
  if (!body.endpoint) {
    return NextResponse.json({ ok: false, error: "Endpoint ausente." }, { status: 400 });
  }
  const { error } = await auth.supabase.from("push_subscriptions")
    .delete().eq("profile_id", auth.profileId).eq("endpoint", body.endpoint);
  if (error) return NextResponse.json({ ok: false, error: friendlyError(error.message) }, { status: 500 });
  return NextResponse.json({ ok: true, removed: true });
}
