import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { validateBroadcast, validateFcmToken } from "@/lib/domain/fcm";
import { fcmConfigState, fcmTestConnection } from "@/lib/server/fcm";
import { notifyProfiles } from "@/lib/server/pushNotifications";
import { agentServiceClient } from "@/lib/server/agentAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Firebase Cloud Messaging na estrutura existente:
 * - GET: estado real da integração + aparelhos do usuário; ADM Master
 *   também vê contagem de dispositivos, usuários e histórico de envios.
 * - POST { token }: registra o token FCM do próprio aparelho.
 * - POST { action }: ADM Master — ativar/desativar, testar conexão,
 *   testar envio (para si) e enviar pela Central de Notificações.
 * - DELETE { token }: remove o token do próprio aparelho.
 * Credencial privada nunca sai do servidor.
 */
async function session() {
  const supabase = await createClient();
  if (!supabase) return { error: "Sistema sem conexão agora. Tente de novo em instantes.", status: 503 };
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: "Sessão expirada.", status: 401 };
  const { data: profile } = await supabase.from("profiles")
    .select("id,status,role,full_name").eq("id", auth.user.id).maybeSingle();
  if (!profile || profile.status !== "active") {
    return { error: "Usuário sem acesso ativo.", status: 403 };
  }
  return {
    supabase, profileId: profile.id as string,
    isMaster: profile.role === "admin_master",
  };
}

async function fcmEnabled(supabase: NonNullable<Awaited<ReturnType<typeof session>>["supabase"]>) {
  const { data } = await supabase.from("settings")
    .select("value").eq("key", "fcm_notifications").maybeSingle();
  return (data?.value as { enabled?: boolean } | null)?.enabled !== false;
}

export async function GET() {
  const auth = await session();
  if (!auth.supabase) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const enabled = await fcmEnabled(auth.supabase).catch(() => true);
  const state = fcmConfigState(enabled);
  const { data: mine, error: mineError } = await auth.supabase
    .from("fcm_devices")
    .select("device_label,enabled,last_seen_at")
    .eq("profile_id", auth.profileId)
    .order("created_at", { ascending: false });
  const base = {
    ok: true, status: state.status, configured: state.configured,
    projectId: auth.isMaster ? state.projectId : null,
    enabled, migrationPending: Boolean(mineError),
    myDevices: mineError ? [] : (mine ?? []),
  };
  if (!auth.isMaster) return NextResponse.json(base);

  const service = agentServiceClient();
  const [devices, users, history] = service ? await Promise.all([
    service.from("fcm_devices").select("id", { count: "exact", head: true })
      .eq("enabled", true),
    service.from("profiles").select("id,full_name,email,role")
      .eq("status", "active").order("full_name"),
    service.from("notification_broadcasts")
      .select("id,title,body,link,audience,recipients,web_sent,fcm_sent,fcm_failed,error,created_at")
      .order("created_at", { ascending: false }).limit(20),
  ]) : [null, null, null];
  return NextResponse.json({
    ...base,
    deviceCount: devices?.count ?? 0,
    users: (users?.data ?? []).map((u) => ({
      id: u.id,
      // Nome vazio no perfil nao pode virar "Usuario" igual para todos:
      // mostra o e-mail, que identifica Pablo e Matheus sem duvida.
      name: (u.full_name ?? "").trim() || u.email || "Usuário",
      email: u.email ?? null, role: u.role,
    })),
    history: history?.data ?? [],
  });
}

export async function POST(request: Request) {
  const auth = await session();
  if (!auth.supabase) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;

  if (typeof body.action === "string") {
    if (!auth.isMaster) {
      return NextResponse.json(
        { ok: false, error: "Somente ADM Master gerencia o Firebase." }, { status: 403 });
    }
    return adminAction(auth, body);
  }

  const valid = validateFcmToken(body);
  if (!valid.ok) return NextResponse.json({ ok: false, error: valid.error }, { status: 400 });
  const now = new Date().toISOString();
  const { error } = await auth.supabase.from("fcm_devices").upsert({
    profile_id: auth.profileId,
    token: valid.value.token,
    device_id: valid.value.deviceId,
    device_label: valid.value.deviceLabel,
    enabled: true, last_seen_at: now, updated_at: now,
  }, { onConflict: "token" });
  if (error) {
    return NextResponse.json({
      ok: false,
      error: "Não foi possível registrar este aparelho no Firebase.",
    }, { status: 500 });
  }
  return NextResponse.json({ ok: true, registered: true });
}

async function adminAction(
  auth: { supabase: NonNullable<Awaited<ReturnType<typeof session>>["supabase"]>;
    profileId: string },
  body: Record<string, unknown>,
) {
  const action = body.action as string;
  if (action === "set-enabled") {
    const enabled = body.enabled === true;
    const { error } = await auth.supabase.from("settings").upsert({
      key: "fcm_notifications", value: { enabled },
    }, { onConflict: "key" });
    if (error) {
      return NextResponse.json({ ok: false, error: friendlyError(error.message) }, { status: 500 });
    }
    return NextResponse.json({ ok: true, enabled });
  }
  if (action === "test-connection") {
    const result = await fcmTestConnection();
    return NextResponse.json({ ok: result.ok, error: result.error ?? null });
  }
  if (action === "test-send" || action === "broadcast") {
    const valid = action === "test-send"
      ? { ok: true as const, value: {
          title: "Teste de notificação",
          body: "Se este aviso chegou, o envio está funcionando.",
          link: "/configuracoes", audience: "usuarios" as const, type: "aviso" as const,
          profileIds: [auth.profileId],
        } }
      : validateBroadcast(body);
    if (!valid.ok) return NextResponse.json({ ok: false, error: valid.error }, { status: 400 });
    return broadcast(auth, valid.value, action === "test-send");
  }
  return NextResponse.json({ ok: false, error: "Ação desconhecida." }, { status: 400 });
}

/** Central de Notificações: central interna + Web Push + Firebase. */
async function broadcast(
  auth: { profileId: string },
  input: { title: string; body: string; link: string;
    audience: "todos" | "socios" | "usuarios"; profileIds: string[];
    type: "venda" | "contrato" | "whatsapp_ia" | "lead_interessado" | "lead_respondeu" | "cobranca_mensalidade" | "tarefa" | "aviso" },
  isTest: boolean,
) {
  const service = agentServiceClient();
  if (!service) {
    return NextResponse.json(
      { ok: false, error: "Servidor sem chave de serviço para enviar." }, { status: 503 });
  }
  let query = service.from("profiles").select("id").eq("status", "active");
  if (input.audience === "socios") query = query.eq("role", "admin_master");
  if (input.audience === "usuarios") query = query.in("id", input.profileIds);
  const { data: recipients, error } = await query;
  if (error || !recipients?.length) {
    return NextResponse.json(
      { ok: false, error: "Nenhum destinatário ativo encontrado." }, { status: 400 });
  }
  const ids = recipients.map((r) => r.id);
  const eventKey = `broadcast:${Date.now()}:${auth.profileId}`;
  const result = await notifyProfiles(ids, {
    type: input.type, title: input.title, body: input.body,
    url: input.link, tag: eventKey, manual: true,
  }, eventKey);
  await service.from("notification_broadcasts").insert({
    title: input.title, body: input.body, link: input.link,
    audience: isTest ? "teste" : input.audience,
    sent_by: auth.profileId, recipients: ids.length,
    web_sent: result.webSent ?? 0,
    fcm_sent: result.fcmSent ?? 0, fcm_failed: result.fcmFailed ?? 0,
    error: result.error ?? result.fcmError ?? result.skipped ?? null,
  });
  const failure = result.error
    ?? ((result.fcmFailed ?? 0) > 0 && !(result.fcmSent ?? 0)
      ? result.fcmError : undefined)
    ?? (result.sent === 0 ? result.skipped : undefined);
  return NextResponse.json({
    ok: !failure, recipients: ids.length, sent: result.sent,
    webSent: result.webSent ?? 0,
    fcmSent: result.fcmSent ?? 0, fcmFailed: result.fcmFailed ?? 0,
    skipped: result.skipped ?? null, error: failure ?? null,
  });
}

export async function DELETE(request: Request) {
  const auth = await session();
  if (!auth.supabase) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const valid = validateFcmToken(await request.json().catch(() => null));
  if (!valid.ok) return NextResponse.json({ ok: false, error: valid.error }, { status: 400 });
  const { error } = await auth.supabase.from("fcm_devices")
    .delete().eq("profile_id", auth.profileId).eq("token", valid.value.token);
  if (error) return NextResponse.json({ ok: false, error: friendlyError(error.message) }, { status: 500 });
  return NextResponse.json({ ok: true, removed: true });
}

