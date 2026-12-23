import { createSign } from "node:crypto";
import {
  extractMemberToken, memberCardUrl, walletEnvStatus,
} from "@/lib/domain/comercio-fideliza";

/**
 * Carteiras do Comércio Fideliza — somente servidor.
 * Google Wallet direto na API oficial (sem white label); Apple é stub
 * seguro "not_configured" até existir conta/certificado. Sem credencial,
 * nada é emitido nem fingido.
 */

export type WalletResult =
  | { ok: true; id?: string; saveUrl?: string; qrFormat?: "url" | "legacy" }
  | { ok: false; status: "not_configured" | "error"; error: string };

export interface WalletProgramInput {
  merchantName: string;
  programName: string;
  rewardTitle: string | null;
  classSuffix: string;
  locations: { latitude: number; longitude: number }[];
  logoUrl?: string | null;
  heroImageUrl?: string | null;
  brandColor?: string | null;
}

export interface WalletMemberInput {
  classId: string;
  objectSuffix: string;
  customerName: string;
  pointsBalance: number;
  qrToken: string;
}

export interface WalletProvider {
  validateConfiguration(): { configured: boolean; enabled: boolean; missing: string[] };
  createProgramClass(input: WalletProgramInput): Promise<WalletResult>;
  issueMemberPass(input: WalletMemberInput): Promise<WalletResult>;
  updateMemberPass(objectId: string, pointsBalance: number): Promise<WalletResult>;
  ensureMemberPassBarcodeUrl(objectId: string): Promise<WalletResult>;
  getPassStatus(objectId: string): Promise<WalletResult>;
  buildSaveUrl(objectId: string): Promise<WalletResult>;
}

const NOT_CONFIGURED: WalletResult = {
  ok: false, status: "not_configured",
  error: "Integração Google ainda não configurada.",
};

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

interface ServiceAccount { client_email: string; private_key: string }

function serviceAccount(): ServiceAccount | null {
  const encoded = process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_JSON_BASE64?.trim();
  if (!encoded) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64").toString("utf8")) as ServiceAccount;
    return parsed.client_email && parsed.private_key ? parsed : null;
  } catch {
    return null;
  }
}

function signJwt(claims: Record<string, unknown>, account: ServiceAccount): string {
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64url(JSON.stringify(claims));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${payload}`);
  const signature = signer.sign(account.private_key).toString("base64url");
  return `${header}.${payload}.${signature}`;
}

async function googleAccessToken(account: ServiceAccount): Promise<string | null> {
  const now = Math.floor(Date.now() / 1000);
  const assertion = signJwt({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/wallet_object.issuer",
    aud: "https://oauth2.googleapis.com/token",
    iat: now, exp: now + 3600,
  }, account);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  }).catch(() => null);
  if (!response?.ok) return null;
  const data = await response.json().catch(() => null) as { access_token?: string } | null;
  return data?.access_token ?? null;
}

const WALLET_API = "https://walletobjects.googleapis.com/walletobjects/v1";

function appBaseUrl(): string {
  return (process.env.APP_BASE_URL?.trim()
    || process.env.NEXT_PUBLIC_APP_URL?.trim() || "").replace(/\/$/, "");
}

/** Conteúdo do QR do cartão: URL do sistema (legado só sem URL base). */
function barcodeValue(qrToken: string): { value: string; qrFormat: "url" | "legacy" } {
  const baseUrl = appBaseUrl();
  return baseUrl
    ? { value: memberCardUrl(baseUrl, qrToken), qrFormat: "url" }
    : { value: `FIDELIZA:${qrToken}`, qrFormat: "legacy" };
}

export class GoogleWalletProvider implements WalletProvider {
  validateConfiguration() {
    const status = walletEnvStatus(process.env);
    return {
      configured: status.configured && serviceAccount() !== null,
      enabled: status.enabled,
      missing: status.missing,
    };
  }

  private ready(): { issuerId: string; account: ServiceAccount } | null {
    const { configured, enabled } = this.validateConfiguration();
    const issuerId = process.env.GOOGLE_WALLET_ISSUER_ID?.trim();
    const account = serviceAccount();
    if (!configured || !enabled || !issuerId || !account) return null;
    return { issuerId, account };
  }

  private async call(
    method: string, path: string, body?: Record<string, unknown>,
  ): Promise<WalletResult & { data?: Record<string, unknown> }> {
    const ready = this.ready();
    if (!ready) return NOT_CONFIGURED;
    const token = await googleAccessToken(ready.account);
    if (!token) return { ok: false, status: "error", error: "Falha ao autenticar no Google Wallet." };
    const response = await fetch(`${WALLET_API}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    }).catch(() => null);
    if (!response) return { ok: false, status: "error", error: "Google Wallet não respondeu." };
    const data = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (!response.ok) {
      // Erro sanitizado: só a mensagem do Google, nunca corpo bruto/credencial.
      const detail = (data as { error?: { message?: string } }).error?.message;
      return { ok: false, status: "error", error: `Google Wallet recusou (${response.status})${detail ? `: ${detail.slice(0, 200)}` : "."}` };
    }
    return { ok: true, id: typeof data.id === "string" ? data.id : undefined, data };
  }

  /**
   * Cria ou atualiza a classe do programa: personalização do comércio
   * (logo, cor de fundo, faixa hero) e locais relevantes de proximidade
   * refletem nos cartões já emitidos. Layout é fixo do Google Wallet:
   * logo pequeno no topo, nome do programa e faixa de imagem larga.
   */
  async createProgramClass(input: WalletProgramInput): Promise<WalletResult> {
    const ready = this.ready();
    if (!ready) return NOT_CONFIGURED;
    const classId = `${ready.issuerId}.${input.classSuffix}`;
    const baseUrl = appBaseUrl();
    const logoUri = input.logoUrl?.trim()
      || (baseUrl ? `${baseUrl}/brand/icon.png` : null);
    const branding: Record<string, unknown> = {
      // Criação e atualização da classe sempre UNDER_REVIEW: é o único
      // status aceito ao gravar (a plataforma promove para APPROVED).
      // Omitir no PATCH faz o Google validar o APPROVED atual e recusar
      // com 400 'Invalid review status "APPROVED"'. Vale em Demo e em
      // produção — atualizar classe aprovada exige reenviar UNDER_REVIEW.
      reviewStatus: "UNDER_REVIEW",
      issuerName: input.merchantName,
      programName: input.programName,
      hexBackgroundColor: input.brandColor?.trim() || "#0A1628",
      // Lista vazia limpa os locais quando a proximidade é desligada.
      merchantLocations: input.locations.map(
        (l) => ({ latitude: l.latitude, longitude: l.longitude })),
    };
    if (logoUri) branding.programLogo = { sourceUri: { uri: logoUri } };
    if (input.heroImageUrl?.trim()) {
      branding.heroImage = { sourceUri: { uri: input.heroImageUrl.trim() } };
    }
    const existing = await this.call("GET", `/loyaltyClass/${encodeURIComponent(classId)}`);
    if (existing.ok) {
      const patched = await this.call(
        "PATCH", `/loyaltyClass/${encodeURIComponent(classId)}`, branding);
      return patched.ok ? { ok: true, id: classId } : patched;
    }
    const created = await this.call("POST", "/loyaltyClass", {
      id: classId,
      countryCode: "BR",
      ...branding,
    });
    return created.ok ? { ok: true, id: classId } : created;
  }

  async issueMemberPass(input: WalletMemberInput): Promise<WalletResult> {
    const ready = this.ready();
    if (!ready) return NOT_CONFIGURED;
    const objectId = `${ready.issuerId}.${input.objectSuffix}`;
    const barcode = barcodeValue(input.qrToken);
    const existing = await this.call("GET", `/loyaltyObject/${encodeURIComponent(objectId)}`);
    if (!existing.ok) {
      const created = await this.call("POST", "/loyaltyObject", {
        id: objectId,
        classId: input.classId,
        state: "ACTIVE",
        accountName: input.customerName,
        loyaltyPoints: { balance: { int: input.pointsBalance }, label: "Pontos" },
        barcode: { type: "QR_CODE", value: barcode.value },
      });
      if (!created.ok) return created;
    } else {
      // Objeto já existe: garante o QR no formato URL com o mesmo token.
      const patched = await this.call("PATCH", `/loyaltyObject/${encodeURIComponent(objectId)}`, {
        barcode: { type: "QR_CODE", value: barcode.value },
      });
      if (!patched.ok) return patched;
    }
    const save = await this.buildSaveUrl(objectId);
    return save.ok
      ? { ok: true, id: objectId, saveUrl: save.saveUrl, qrFormat: barcode.qrFormat }
      : save;
  }

  /**
   * Migra o QR de um cartão já salvo do formato legado "FIDELIZA:<token>"
   * para a URL do cartão, com o mesmo token (cadastro e saldo intactos).
   * O token puro só existe no objeto do Google — o banco guarda o hash.
   */
  async ensureMemberPassBarcodeUrl(objectId: string): Promise<WalletResult> {
    if (!this.ready()) return NOT_CONFIGURED;
    const baseUrl = appBaseUrl();
    if (!baseUrl) return { ok: true, id: objectId, qrFormat: "legacy" };
    const current = await this.call("GET", `/loyaltyObject/${encodeURIComponent(objectId)}`);
    if (!current.ok) return current;
    const value = (current.data as { barcode?: { value?: string } } | undefined)
      ?.barcode?.value ?? "";
    if (value.includes("/fideliza/cartao/")) {
      return { ok: true, id: objectId, qrFormat: "url" };
    }
    const token = extractMemberToken(value);
    if (token.length < 20) {
      return { ok: false, status: "error", error: "QR atual do cartão não reconhecido." };
    }
    const expected = memberCardUrl(baseUrl, token);
    const patched = await this.call("PATCH", `/loyaltyObject/${encodeURIComponent(objectId)}`, {
      barcode: { type: "QR_CODE", value: expected },
    });
    if (!patched.ok) return patched;
    const confirmed = (patched.data as { barcode?: { value?: string } } | undefined)
      ?.barcode?.value;
    if (confirmed !== expected) {
      return { ok: false, status: "error", error: "Google não confirmou o novo QR do cartão." };
    }
    return { ok: true, id: objectId, qrFormat: "url" };
  }

  async updateMemberPass(objectId: string, pointsBalance: number): Promise<WalletResult> {
    if (!this.ready()) return NOT_CONFIGURED;
    return this.call("PATCH", `/loyaltyObject/${encodeURIComponent(objectId)}`, {
      loyaltyPoints: { balance: { int: pointsBalance }, label: "Pontos" },
    });
  }

  async getPassStatus(objectId: string): Promise<WalletResult> {
    if (!this.ready()) return NOT_CONFIGURED;
    return this.call("GET", `/loyaltyObject/${encodeURIComponent(objectId)}`);
  }

  async buildSaveUrl(objectId: string): Promise<WalletResult> {
    const ready = this.ready();
    if (!ready) return NOT_CONFIGURED;
    const now = Math.floor(Date.now() / 1000);
    const jwt = signJwt({
      iss: ready.account.client_email,
      aud: "google",
      typ: "savetowallet",
      iat: now,
      payload: { loyaltyObjects: [{ id: objectId }] },
      origins: [process.env.APP_BASE_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim() || ""]
        .filter(Boolean),
    }, ready.account);
    return { ok: true, id: objectId, saveUrl: `https://pay.google.com/gp/v/save/${jwt}` };
  }
}

/** Apple Wallet: estrutura pronta, emissão bloqueada até conta/certificado. */
export class AppleWalletProvider implements WalletProvider {
  private blocked(): WalletResult {
    return {
      ok: false, status: "not_configured",
      error: "Apple Wallet não configurado / em breve.",
    };
  }
  validateConfiguration() {
    return { configured: false, enabled: false, missing: ["APPLE_DEVELOPER_PROGRAM"] };
  }
  async createProgramClass(): Promise<WalletResult> { return this.blocked(); }
  async issueMemberPass(): Promise<WalletResult> { return this.blocked(); }
  async updateMemberPass(): Promise<WalletResult> { return this.blocked(); }
  async ensureMemberPassBarcodeUrl(): Promise<WalletResult> { return this.blocked(); }
  async getPassStatus(): Promise<WalletResult> { return this.blocked(); }
  async buildSaveUrl(): Promise<WalletResult> { return this.blocked(); }
}
