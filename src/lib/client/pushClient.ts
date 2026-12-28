
/**
 * Lado do navegador das notificações push: permissão, assinatura do
 * aparelho no serviço de push e registro no servidor. Funciona no
 * celular (Android/Chrome e iPhone com o aplicativo instalado na tela
 * inicial, iOS 16.4+) e no computador (Chrome/Edge/Firefox/Safari).
 */

export type PushSupport =
  | { supported: true }
  | { supported: false; reason: string };

/** Ponte do APK Android (WebView sem Push API): o app busca avisos novos
 * da central e mostra notificação nativa. APK antigo sem a ponte pede
 * atualização — nunca manda ativar pelo Chrome como se fosse o app. */
export interface InVertexNativeBridge {
  requestNotifications?: () => void;
  setNotificationsEnabled?: (enabled: boolean, deviceId?: string) => void;
  isNotificationsEnabled?: () => boolean;
  getFcmToken?: () => string;
}

export function nativeBridge(): InVertexNativeBridge | null {
  if (typeof window === "undefined") return null;
  return (window as unknown as { InVertexNative?: InVertexNativeBridge })
    .InVertexNative ?? null;
}

export function isApkApp(): boolean {
  return typeof navigator !== "undefined"
    && /InVertexApp\//.test(navigator.userAgent);
}

const APK_DEVICE_KEY = "invertex:apk-device-id";

export function apkDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(APK_DEVICE_KEY);
    if (existing) return existing;
    const created = (window.crypto?.randomUUID?.()
      ?? `apk-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`)
      .replace(/[^A-Za-z0-9_-]/g, "");
    window.localStorage.setItem(APK_DEVICE_KEY, created);
    return created;
  } catch {
    return "apk-sem-storage";
  }
}

export function pushSupport(): PushSupport {
  if (typeof window === "undefined") return { supported: false, reason: "Sem navegador." };
  if (isApkApp()) {
    return nativeBridge()?.setNotificationsEnabled
      ? { supported: true }
      : {
        supported: false,
        reason: "Atualize o aplicativo InVertex para ativar as notificações dentro dele.",
      };
  }
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const installed = window.matchMedia("(display-mode: standalone)").matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return {
      supported: false,
      reason: isIos && !installed
        ? "No iPhone, instale o aplicativo na tela inicial primeiro (Compartilhar → Adicionar à Tela de Início) e abra por ele para ativar as notificações."
        : "Este navegador não suporta notificações push. Use Chrome, Edge, Firefox ou Safari atualizado.",
    };
  }
  if (isIos && !installed) {
    return {
      supported: false,
      reason: "No iPhone, instale o aplicativo na tela inicial primeiro (Compartilhar → Adicionar à Tela de Início) e abra por ele para ativar as notificações.",
    };
  }
  return { supported: true };
}

function urlBase64ToUint8Array(base64Url: string): Uint8Array {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

/** Assinatura feita com chave antiga do servidor nunca recebe aviso. */
function sameServerKey(subscription: PushSubscription, publicKey: string) {
  const current = subscription.options.applicationServerKey;
  if (!current) return true;
  const bytes = new Uint8Array(current);
  const expected = urlBase64ToUint8Array(publicKey);
  return bytes.length === expected.length
    && bytes.every((value, index) => value === expected[index]);
}

export interface PushStatus {
  configured: boolean;
  publicKey: string | null;
  hint: string | null;
  permission: NotificationPermission | "unsupported";
  deviceRegistered: boolean;
  devices: { deviceLabel: string | null; current: boolean }[];
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration("/");
  if (!registration) return null;
  return registration.pushManager.getSubscription();
}

export async function fetchPushStatus(): Promise<PushStatus> {
  if (isApkApp()) {
    const response = await fetch(
      `/api/notifications/apk?deviceId=${encodeURIComponent(apkDeviceId())}`,
      { credentials: "same-origin" },
    );
    const data = await response.json().catch(() => ({})) as Partial<PushStatus> & {
      error?: string; hint?: string;
    };
    if (!response.ok) throw new Error(data.error ?? "Não foi possível ler as notificações.");
    const nativeOn = Boolean(nativeBridge()?.isNotificationsEnabled?.());
    return {
      configured: Boolean(data.configured),
      publicKey: null,
      hint: data.hint ?? null,
      permission: "unsupported",
      // Só conta como ativado com registro no servidor E busca ligada no app.
      deviceRegistered: Boolean(data.deviceRegistered) && nativeOn,
      devices: data.devices ?? [],
    };
  }
  const subscription = await currentSubscription().catch(() => null);
  const query = subscription
    ? `?endpoint=${encodeURIComponent(subscription.endpoint)}` : "";
  const response = await fetch(`/api/notifications/subscriptions${query}`, {
    credentials: "same-origin",
  });
  const data = await response.json().catch(() => ({})) as Partial<PushStatus> & {
    error?: string;
  };
  if (!response.ok) throw new Error(data.error ?? "Não foi possível ler o estado das notificações.");
  return {
    configured: Boolean(data.configured),
    publicKey: data.publicKey ?? null,
    hint: data.hint ?? null,
    permission: "Notification" in window ? Notification.permission : "unsupported",
    deviceRegistered: Boolean(data.deviceRegistered),
    devices: data.devices ?? [],
  };
}

/**
 * Pede permissão (só a partir de um toque no botão), assina o aparelho e
 * registra no servidor. Devolve erro legível quando algo impede.
 */
export async function enablePushNotifications(): Promise<void> {
  const support = pushSupport();
  if (!support.supported) throw new Error(support.reason);
  if (isApkApp()) {
    const response = await fetch("/api/notifications/apk", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deviceId: apkDeviceId(), deviceLabel: "Celular Android (app)",
      }),
    });
    const data = await response.json().catch(() => ({})) as { error?: string };
    if (!response.ok) {
      throw new Error(data.error ?? "Registrar este aparelho falhou. Tente de novo.");
    }
    // Liga a busca periódica + permissão nativa dentro do próprio app.
    nativeBridge()?.setNotificationsEnabled?.(true, apkDeviceId());
    // Com Firebase no APK, registra também o token FCM deste usuário.
    const fcmToken = nativeBridge()?.getFcmToken?.();
    if (fcmToken) {
      await fetch("/api/notifications/fcm", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: fcmToken, deviceId: apkDeviceId(),
          deviceLabel: "Celular Android (app)",
        }),
      }).catch(() => undefined);
    }
    return;
  }
  const status = await fetchPushStatus();
  if (!status.configured || !status.publicKey) {
    throw new Error(status.hint
      ?? "Notificações ainda não configuradas no servidor. Avise o responsável pelo sistema.");
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error(
      "Permissão negada. Para ativar, libere as notificações deste site nas configurações do navegador/celular e toque de novo.",
    );
  }
  const registration = await navigator.serviceWorker.ready;
  let existing = await registration.pushManager.getSubscription();
  if (existing && !sameServerKey(existing, status.publicKey)) {
    await existing.unsubscribe();
    existing = null;
  }
  const subscription = existing ?? await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(status.publicKey) as BufferSource,
  });
  const json = subscription.toJSON();
  const response = await fetch("/api/notifications/subscriptions", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      endpoint: json.endpoint, keys: json.keys, userAgent: navigator.userAgent,
    }),
  });
  const data = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) {
    throw new Error(data.error ?? "Registrar este aparelho falhou. Tente de novo.");
  }
  // Confirmação visível no próprio aparelho. A ativação já está salva:
  // se o sistema não mostrar este aviso, ela continua valendo.
  await registration.showNotification("Avisos ativados", {
    body: "Este aparelho vai receber os avisos do InVertex Solutions.",
    icon: "/pwa-icons/notification-192.png",
    badge: "/pwa-icons/badge-96.png",
    tag: "invertex-ativado",
  }).catch(() => undefined);
}

/** Desativa neste aparelho: cancela a assinatura e remove do servidor. */
export async function disablePushNotifications(): Promise<void> {
  if (isApkApp()) {
    nativeBridge()?.setNotificationsEnabled?.(false, apkDeviceId());
    await fetch("/api/notifications/apk", {
      method: "DELETE",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: apkDeviceId() }),
    }).catch(() => undefined);
    return;
  }
  const subscription = await currentSubscription();
  if (!subscription) return;
  await fetch("/api/notifications/subscriptions", {
    method: "DELETE",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  }).catch(() => undefined);
  await subscription.unsubscribe().catch(() => undefined);
}

/**
 * Avisa o servidor de um fato da tela (venda/lead). Fire-and-forget:
 * nunca bloqueia nem desfaz a ação principal.
 */
export function fireNotificationEvent(body: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  void fetch("/api/notifications/event", {
    method: "POST",
    credentials: "same-origin",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => undefined);
}
