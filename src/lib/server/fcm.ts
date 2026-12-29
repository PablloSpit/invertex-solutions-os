import { createSign } from "node:crypto";
import {
  fcmErrorMessage, fcmStatus, fcmTokenGone, type FcmStatus,
} from "@/lib/domain/fcm";
import { isSaleOrPayment, pushGroupFor, pushIconFor, type PushPayload } from "@/lib/domain/notifications";

/**
 * Firebase Cloud Messaging (HTTP v1) — somente servidor.
 * Credencial: FIREBASE_SERVICE_ACCOUNT_JSON (JSON da conta de serviço,
 * na Vercel) e, opcional, FIREBASE_PROJECT_ID (senão usa o do JSON).
 * Sem credencial: estado "pendente de configuração", nada é simulado.
 */

interface ServiceAccount {
  project_id?: string;
  client_email?: string;
  private_key?: string;
}

function serviceAccount(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ServiceAccount;
    return parsed.client_email && parsed.private_key ? parsed : null;
  } catch {
    return null;
  }
}

export function fcmProjectId(): string | null {
  return process.env.FIREBASE_PROJECT_ID?.trim()
    || serviceAccount()?.project_id?.trim()
    || null;
}

export function fcmConfigState(enabled: boolean): {
  status: FcmStatus; projectId: string | null; configured: boolean;
} {
  const projectId = fcmProjectId();
  const hasServiceAccount = Boolean(serviceAccount());
  return {
    status: fcmStatus({ enabled, hasProjectId: Boolean(projectId), hasServiceAccount }),
    projectId,
    configured: Boolean(projectId && hasServiceAccount),
  };
}

const base64url = (value: string) =>
  Buffer.from(value).toString("base64url");

let cachedToken: { value: string; expiresAt: number } | null = null;

async function accessToken(account: ServiceAccount): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.value;
  }
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(JSON.stringify({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: now, exp: now + 3600,
  }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const signature = signer.sign(
    (account.private_key ?? "").replace(/\\n/g, "\n"), "base64url");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${signature}`,
    }),
  });
  const data = await response.json().catch(() => ({})) as {
    access_token?: string; expires_in?: number; error?: string;
  };
  if (!response.ok || !data.access_token) {
    throw new Error(`Firebase recusou a credencial (${data.error ?? response.status}).`);
  }
  cachedToken = {
    value: data.access_token,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
  };
  return cachedToken.value;
}

/** Teste de conexão: valida credencial e projeto sem enviar aviso. */
export async function fcmTestConnection(): Promise<{ ok: boolean; error?: string }> {
  const account = serviceAccount();
  const projectId = fcmProjectId();
  if (!account || !projectId) {
    return { ok: false, error: "Firebase pendente de configuração no servidor." };
  }
  try {
    await accessToken(account);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Falha no teste." };
  }
}

export interface FcmSendResult { ok: boolean; gone: boolean; error?: string }

export async function sendFcm(
  token: string, payload: PushPayload, eventKey = payload.tag,
): Promise<FcmSendResult> {
  const account = serviceAccount();
  const projectId = fcmProjectId();
  if (!account || !projectId) {
    return { ok: false, gone: false, error: "Firebase pendente de configuração." };
  }
  try {
    const auth = await accessToken(account);
    const response = await fetch(
      `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${auth}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: {
            token,
            // SÓ dados, sem nenhum campo "notification" (nem
            // android.notification): com ele o Android exibe sozinho
            // um aviso EM BRANCO (sem título/corpo/grupo) e o serviço
            // do APK nem é chamado — foi o defeito de 28/12 22:32.
            // Data-only acorda o InVertexMessagingService, que monta
            // título, corpo, ícone e grupo pelo tipo. O id é a chave
            // do fato: a busca periódica usa o mesmo id e o aviso
            // repetido substitui, não duplica.
            data: { id: eventKey, title: payload.title, body: payload.body,
              link: payload.url, type: payload.type, icon: pushIconFor(payload.type), group: pushGroupFor(payload.type).key, tag: payload.tag,
              sound: isSaleOrPayment(payload.type) ? "caixa" : "normal" },
            android: { priority: "high" },
          },
        }),
      },
    );
    if (response.ok) return { ok: true, gone: false };
    const data = await response.json().catch(() => ({})) as {
      error?: { status?: string; message?: string;
        details?: { errorCode?: string }[] };
    };
    const errorCode = data.error?.details?.find((d) => d.errorCode)?.errorCode
      ?? data.error?.status ?? null;
    return {
      ok: false,
      gone: fcmTokenGone(response.status, errorCode),
      error: fcmErrorMessage(response.status, errorCode),
    };
  } catch (error) {
    return {
      ok: false, gone: false,
      error: error instanceof Error ? error.message : "Falha ao enviar pelo Firebase.",
    };
  }
}
