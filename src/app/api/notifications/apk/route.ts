import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  parseApkSince, pushSilenced, validateApkDevice, type PushEventType,
} from "@/lib/domain/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Notificações do APK Android: o WebView não tem Push API, então o app
 * registra o aparelho aqui e busca periodicamente os avisos novos da
 * central `notifications` (mesma fonte do sino), com o cookie da sessão
 * do próprio WebView. Sem Firebase, sem segredo novo.
 * - GET ?deviceId=&since= : estado do aparelho + avisos após `since`
 * - POST { deviceId }     : registra/ativa este aparelho
 * - DELETE { deviceId }   : desativa este aparelho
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
  const auth = await session();
  if (!auth.supabase) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const url = new URL(request.url);
  const deviceId = url.searchParams.get("deviceId") ?? "";
  const since = parseApkSince(url.searchParams.get("since"));
  const serverTime = new Date().toISOString();

  const { data: devices, error: devicesError } = await auth.supabase
    .from("apk_notification_devices")
    .select("device_id,device_label,enabled,last_seen_at")
    .eq("profile_id", auth.profileId)
    .order("created_at", { ascending: false });
  if (devicesError) {
    // Migration 071 ainda não aplicada: estado honesto, sem fingir ativo.
    return NextResponse.json({
      ok: true, configured: false, deviceRegistered: false, devices: [],
      items: [], serverTime,
      hint: "Notificações do aplicativo aguardando a migration 071.",
    });
  }

  const mine = (devices ?? []).find((d) => d.device_id === deviceId);
  let items: unknown[] = [];
  if (mine?.enabled && since) {
    const { data: rows } = await auth.supabase.from("notifications")
      .select("id,kind,title,body,link,created_at,event_key")
      .eq("profile_id", auth.profileId)
      .gt("created_at", since)
      .order("created_at", { ascending: true }).limit(20);
    // Silêncio 22h–7h também na busca do APK: aviso fica na Central,
    // mas não toca de noite (venda/pagamento sempre toca). Aviso
    // manual da Central (event_key broadcast:) sempre toca, igual ao
    // FCM — sem isso, de noite só venda aparecia na busca e o resto
    // dependia só do Firebase (defeito de 28/12 22:32).
    items = (rows ?? [])
      .filter((row) => !pushSilenced(
        row.kind as PushEventType, new Date(),
        typeof row.event_key === "string"
          && row.event_key.startsWith("broadcast:")))
      .map((row) => ({
      id: row.id, kind: row.kind, title: row.title,
      body: row.body ?? "", link: row.link ?? "/dashboard",
        createdAt: row.created_at,
        // Mesmo id do FCM: aviso repetido substitui, não duplica.
        eventKey: row.event_key ?? row.id,
      }));
    await auth.supabase.from("apk_notification_devices")
      .update({ last_seen_at: serverTime, updated_at: serverTime })
      .eq("profile_id", auth.profileId).eq("device_id", deviceId);
  }
  return NextResponse.json({
    ok: true, configured: true,
    deviceRegistered: Boolean(mine?.enabled),
    devices: (devices ?? []).filter((d) => d.enabled).map((d) => ({
      deviceLabel: d.device_label, current: d.device_id === deviceId,
    })),
    items, serverTime,
  });
}

export async function POST(request: Request) {
  const auth = await session();
  if (!auth.supabase) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const valid = validateApkDevice(await request.json().catch(() => null));
  if (!valid.ok) return NextResponse.json({ ok: false, error: valid.error }, { status: 400 });
  const now = new Date().toISOString();
  const { error } = await auth.supabase.from("apk_notification_devices").upsert({
    profile_id: auth.profileId,
    device_id: valid.value.deviceId,
    device_label: valid.value.deviceLabel,
    enabled: true, last_seen_at: now, updated_at: now,
  }, { onConflict: "profile_id,device_id" });
  if (error) {
    return NextResponse.json({
      ok: false,
      error: "Não foi possível registrar este aparelho. Se acabou de atualizar, aguarde a publicação completa e tente de novo.",
    }, { status: 500 });
  }
  return NextResponse.json({ ok: true, registered: true, serverTime: now });
}

export async function DELETE(request: Request) {
  const auth = await session();
  if (!auth.supabase) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const valid = validateApkDevice(await request.json().catch(() => null));
  if (!valid.ok) return NextResponse.json({ ok: false, error: valid.error }, { status: 400 });
  const { error } = await auth.supabase.from("apk_notification_devices")
    .update({ enabled: false, updated_at: new Date().toISOString() })
    .eq("profile_id", auth.profileId).eq("device_id", valid.value.deviceId);
  if (error) return NextResponse.json({ ok: false, error: friendlyError(error.message) }, { status: 500 });
  return NextResponse.json({ ok: true, removed: true });
}
