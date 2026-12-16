import {
  createCipheriv, createECDH, createHmac, createPrivateKey, createSign,
  randomBytes,
} from "node:crypto";
import type { PushPayload } from "@/lib/domain/notifications";

/**
 * Web Push real (RFC 8291 + VAPID RFC 8292), somente servidor, sem
 * dependência externa: criptografia aes128gcm e JWT ES256 com node:crypto.
 *
 * Envs (Vercel > Settings > Environment Variables, Production + Preview):
 * - NEXT_PUBLIC_VAPID_PUBLIC_KEY: chave pública (vai ao navegador).
 * - VAPID_PRIVATE_KEY: chave privada — NUNCA commitar, nunca NEXT_PUBLIC_.
 * - VAPID_SUBJECT: "mailto:email-do-dono" (identifica quem envia).
 * Gere o par com: node scripts/generate-vapid.mjs
 */

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export function vapidConfigFromEnv(env: NodeJS.ProcessEnv = process.env): VapidConfig | null {
  const publicKey = env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  const subject = env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) return null;
  if (base64UrlDecode(publicKey).length !== 65) return null;
  if (base64UrlDecode(privateKey).length !== 32) return null;
  if (!/^(mailto:|https:\/\/)/.test(subject)) return null;
  return { publicKey, privateKey, subject };
}

export const VAPID_ENV_HINT =
  "Notificações não configuradas no servidor: faltam NEXT_PUBLIC_VAPID_PUBLIC_KEY, " +
  "VAPID_PRIVATE_KEY e VAPID_SUBJECT nas variáveis de ambiente da Vercel.";

export function base64UrlEncode(buffer: Buffer): string {
  return buffer.toString("base64url");
}
export function base64UrlDecode(value: string): Buffer {
  return Buffer.from(value, "base64url");
}

/** Gera um par VAPID novo (P-256). A privada só vai para a env do servidor. */
export function generateVapidKeys(): { publicKey: string; privateKey: string } {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const publicKey = ecdh.getPublicKey(null, "uncompressed");
  const privateRaw = ecdh.getPrivateKey();
  const privateKey = Buffer.concat([
    Buffer.alloc(Math.max(0, 32 - privateRaw.length)), privateRaw,
  ]);
  return {
    publicKey: base64UrlEncode(publicKey),
    privateKey: base64UrlEncode(privateKey),
  };
}

function hkdfSha256(ikm: Buffer, salt: Buffer, info: Buffer, length: number): Buffer {
  const prk = createHmac("sha256", salt).update(ikm).digest();
  const blocks: Buffer[] = [];
  let previous = Buffer.alloc(0);
  for (let counter = 1; Buffer.concat(blocks).length < length; counter += 1) {
    previous = createHmac("sha256", prk)
      .update(Buffer.concat([previous, info, Buffer.from([counter])]))
      .digest();
    blocks.push(previous);
  }
  return Buffer.concat(blocks).subarray(0, length);
}

/**
 * Criptografa o payload para um aparelho (aes128gcm, RFC 8291).
 * Exportado para teste de ida e volta; em produção só o envio usa.
 */
export function encryptPushPayload(
  plaintext: Buffer, p256dh: string, auth: string,
): Buffer {
  const uaPublic = base64UrlDecode(p256dh);
  const authSecret = base64UrlDecode(auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) {
    throw new Error("Chave pública do aparelho inválida.");
  }
  if (authSecret.length < 16) throw new Error("Segredo do aparelho inválido.");

  const ephemeral = createECDH("prime256v1");
  ephemeral.generateKeys();
  const asPublic = ephemeral.getPublicKey(null, "uncompressed");
  const sharedSecret = ephemeral.computeSecret(uaPublic);
  const salt = randomBytes(16);

  const ikm = hkdfSha256(
    sharedSecret, authSecret,
    Buffer.concat([Buffer.from("WebPush: info\0", "utf8"), uaPublic, asPublic]), 32,
  );
  const cek = hkdfSha256(ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0", "utf8"), 16);
  const nonce = hkdfSha256(ikm, salt, Buffer.from("Content-Encoding: nonce\0", "utf8"), 12);

  // Registro único: texto + delimitador 0x02 (último registro, sem padding).
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const ciphertext = Buffer.concat([
    cipher.update(Buffer.concat([plaintext, Buffer.from([0x02])])),
    cipher.final(), cipher.getAuthTag(),
  ]);

  const header = Buffer.alloc(16 + 4 + 1);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16); // record size
  header[20] = asPublic.length;
  return Buffer.concat([header, asPublic, ciphertext]);
}

/** Cabeçalho Authorization VAPID (JWT ES256) para a origem do endpoint. */
export function buildVapidAuthorization(
  endpoint: string, config: VapidConfig, nowSeconds = Math.floor(Date.now() / 1000),
): string {
  const audience = new URL(endpoint).origin;
  const header = base64UrlEncode(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = base64UrlEncode(Buffer.from(JSON.stringify({
    aud: audience, exp: nowSeconds + 12 * 3600, sub: config.subject,
  })));
  const unsigned = `${header}.${payload}`;

  const publicRaw = base64UrlDecode(config.publicKey);
  const key = createPrivateKey({
    format: "jwk",
    key: {
      kty: "EC", crv: "P-256",
      d: config.privateKey,
      x: base64UrlEncode(publicRaw.subarray(1, 33)),
      y: base64UrlEncode(publicRaw.subarray(33, 65)),
    },
  });
  const signature = createSign("SHA256").update(unsigned)
    .sign({ key, dsaEncoding: "ieee-p1363" });
  return `vapid t=${unsigned}.${base64UrlEncode(signature)}, k=${config.publicKey}`;
}

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushSendResult {
  ok: boolean;
  status: number;
  /** 404/410: assinatura morta — apagar do banco. */
  gone: boolean;
  error?: string;
}

/** Envia uma notificação para um aparelho. Nunca lança: devolve o resultado. */
export async function sendWebPush(
  target: PushTarget, payload: PushPayload, config: VapidConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<PushSendResult> {
  try {
    const body = encryptPushPayload(
      Buffer.from(JSON.stringify(payload), "utf8"), target.p256dh, target.auth,
    );
    const response = await fetchImpl(target.endpoint, {
      method: "POST",
      headers: {
        Authorization: buildVapidAuthorization(target.endpoint, config),
        "Content-Type": "application/octet-stream",
        "Content-Encoding": "aes128gcm",
        TTL: "86400",
        Urgency: payload.type === "venda" ? "high" : "normal",
      },
      body: new Uint8Array(body),
    });
    return {
      ok: response.status >= 200 && response.status < 300,
      status: response.status,
      gone: response.status === 404 || response.status === 410,
      error: response.ok ? undefined : `Serviço de push respondeu ${response.status}.`,
    };
  } catch (error) {
    return {
      ok: false, status: 0, gone: false,
      error: error instanceof Error ? error.message : "Falha ao enviar notificação.",
    };
  }
}
