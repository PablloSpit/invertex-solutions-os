import {
  createCipheriv, createDecipheriv, createHash, randomBytes,
  timingSafeEqual,
} from "node:crypto";

/**
 * Utilidades de servidor da Fase 4 (portal, documentos/cofre, NFC/QR,
 * Reviews). Token bruto só existe na resposta única/URL do convite ou
 * compartilhamento; no banco fica SHA-256. Segredo do cofre e token OAuth
 * do Google são cifrados AES-256-GCM com chave fora do banco.
 */

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256Hex(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

export function safeEqualHex(left: string, right: string): boolean {
  const a = Buffer.from(left, "hex");
  const b = Buffer.from(right, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function appBaseUrl(request?: Request): string {
  const configured = process.env.APP_BASE_URL?.trim()
    || process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  if (request) return new URL(request.url).origin;
  return "https://invertex-solutions-os.vercel.app";
}

function vaultKey(): Buffer | null {
  const raw = process.env.VAULT_ENCRYPTION_KEY?.trim();
  if (!raw) return null;
  try {
    const key = Buffer.from(raw, "base64");
    return key.length === 32 ? key : null;
  } catch {
    return null;
  }
}

export function vaultConfigured(): boolean {
  return vaultKey() !== null;
}

export interface EncryptedSecret {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: number;
}

export function encryptSecret(plaintext: string): EncryptedSecret {
  const key = vaultKey();
  if (!key) {
    throw new Error(
      "Cofre pendente de configuração: defina VAULT_ENCRYPTION_KEY no servidor.",
    );
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"), cipher.final(),
  ]);
  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    keyVersion: 1,
  };
}

export function decryptSecret(input: {
  ciphertext: string; iv: string; authTag: string;
}): string {
  const key = vaultKey();
  if (!key) {
    throw new Error(
      "Cofre pendente de configuração: defina VAULT_ENCRYPTION_KEY no servidor.",
    );
  }
  const decipher = createDecipheriv(
    "aes-256-gcm", key, Buffer.from(input.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(input.authTag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(input.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

/** Arquivo grande cifrado com a mesma chave: iv, selo e conteúdo juntos. */
export function encryptBytes(plain: Buffer): Buffer {
  const key = vaultKey();
  if (!key) throw new Error("Falta uma configuração do servidor para guardar a cópia.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

export function decryptBytes(sealed: Buffer): Buffer {
  const key = vaultKey();
  if (!key) throw new Error("Falta uma configuração do servidor para abrir a cópia.");
  const decipher = createDecipheriv("aes-256-gcm", key, sealed.subarray(0, 12));
  decipher.setAuthTag(sealed.subarray(12, 28));
  return Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]);
}

export interface GoogleBusinessConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export function googleBusinessConfig(
  request?: Request,
): GoogleBusinessConfig | null {
  const clientId = process.env.GOOGLE_BUSINESS_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_BUSINESS_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret || !vaultConfigured()) return null;
  return {
    clientId,
    clientSecret,
    redirectUri: `${appBaseUrl(request)}/api/reviews/oauth/callback`,
  };
}

export function googleBusinessMissing(request?: Request): string[] {
  const missing: string[] = [];
  if (!process.env.GOOGLE_BUSINESS_CLIENT_ID?.trim()) {
    missing.push("GOOGLE_BUSINESS_CLIENT_ID");
  }
  if (!process.env.GOOGLE_BUSINESS_CLIENT_SECRET?.trim()) {
    missing.push("GOOGLE_BUSINESS_CLIENT_SECRET");
  }
  if (!vaultConfigured()) missing.push("VAULT_ENCRYPTION_KEY");
  void request;
  return missing;
}
