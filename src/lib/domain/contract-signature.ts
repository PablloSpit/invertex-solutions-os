/**
 * Assinatura de contrato por link único (pedido do Pabllo em 26/12/2026):
 * o link vale 15 minutos, expira se o cliente não assinar e morre assim
 * que a assinatura é registrada. O download do contrato assinado sai na
 * mesma tela, logo após finalizar — reabrir o link não mostra mais nada.
 */

import { buildContractPdf } from "./contract-pdf.ts";
import { validateDocument } from "./expansion.ts";

export { jpegDimensions } from "./contract-pdf.ts";

export const SIGNATURE_LINK_TTL_MINUTES = 15;
export const SIGNATURE_LINK_TTL_MS = SIGNATURE_LINK_TTL_MINUTES * 60_000;

export const SIGNATURE_PRIVACY_VERSION = "2026-12-26";
export const SIGNATURE_PRIVACY_TEXT =
  "Autorizo o tratamento dos meus dados para formalizar este contrato: " +
  "nome, documento, assinatura desenhada, data/hora, IP e navegador ficam registrados " +
  "como evidência do aceite, conforme a política de privacidade e a LGPD.";

export const SIGNATURE_CONTRACT_ACCEPTANCE_TEXT =
  "Li todas as cláusulas acima, estou de acordo com o contrato e aceito " +
  "assiná-lo eletronicamente por este link.";

export type SignatureLinkState = "active" | "expired" | "signed" | "revoked";

export interface SignatureLinkTimes {
  expires_at: string;
  signed_at?: string | null;
  revoked_at?: string | null;
}

export function signatureExpiresAt(createdAt: Date = new Date()): string {
  return new Date(createdAt.getTime() + SIGNATURE_LINK_TTL_MS).toISOString();
}

export function signatureLinkState(
  link: SignatureLinkTimes,
  now: Date = new Date(),
): SignatureLinkState {
  if (link.signed_at) return "signed";
  if (link.revoked_at) return "revoked";
  if (new Date(link.expires_at).getTime() <= now.getTime()) return "expired";
  return "active";
}

export function signatureRemainingSeconds(
  expiresAt: string,
  now: Date = new Date(),
): number {
  return Math.max(
    0,
    Math.ceil((new Date(expiresAt).getTime() - now.getTime()) / 1000),
  );
}

export function formatSignatureCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export interface SignatureAcceptanceInput {
  signerName?: unknown;
  signerDocument?: unknown;
  signerEmail?: unknown;
  signerPhone?: unknown;
  signerAddress?: unknown;
  signerCity?: unknown;
  signerState?: unknown;
  signerPostalCode?: unknown;
  signaturePng?: unknown;
  signatureJpeg?: unknown;
  acceptedContract?: unknown;
  acceptedPrivacy?: unknown;
  /** Campo antigo: valia como aceite único; não substitui as duas caixas. */
  accepted?: unknown;
}

export type SignatureAcceptanceValidation =
  | {
    ok: true; signerName: string; signerDocument: string;
    signerEmail: string; signerPhone: string; signerAddress: string;
    signerCity: string; signerState: string; signerPostalCode: string;
    signaturePng: string; signatureJpeg: string;
  }
  | { ok: false; error: string };

const MAX_SIGNATURE_DATA_URL = 400_000;

/** CPF (11 números) ou CNPJ (14 posições, que podem ter letras). */
export function formatSignerDocument(value: unknown): string | null {
  const { ok, kind, normalized } = validateDocument(String(value ?? ""));
  if (!ok) return null;
  return kind === "cpf"
    ? normalized.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4")
    : normalized.replace(/(.{2})(.{3})(.{3})(.{4})(.{2})/, "$1.$2.$3/$4-$5");
}

export function validateSignatureAcceptance(
  input: SignatureAcceptanceInput,
): SignatureAcceptanceValidation {
  const signerName = typeof input.signerName === "string"
    ? input.signerName.trim()
    : "";
  if (signerName.length < 2 || signerName.length > 120) {
    return { ok: false, error: "Informe seu nome completo para assinar." };
  }
  const signerDocument = formatSignerDocument(input.signerDocument);
  if (!signerDocument) {
    return {
      ok: false,
      error: "Informe CPF ou CNPJ válido. O pagamento deve ser feito no mesmo documento.",
    };
  }
  const signerEmail = typeof input.signerEmail === "string"
    ? input.signerEmail.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(signerEmail)) {
    return { ok: false, error: "Informe um e-mail válido." };
  }
  const signerPhone = typeof input.signerPhone === "string"
    ? input.signerPhone.trim() : "";
  const signerAddress = typeof input.signerAddress === "string"
    ? input.signerAddress.trim() : "";
  const signerCity = typeof input.signerCity === "string"
    ? input.signerCity.trim() : "";
  const signerState = typeof input.signerState === "string"
    ? input.signerState.trim().toUpperCase() : "";
  const signerPostalCode = typeof input.signerPostalCode === "string"
    ? input.signerPostalCode.trim() : "";
  if (signerPhone.replace(/\D/g, "").length < 10 || signerAddress.length < 5
      || signerCity.length < 2 || !/^[A-Z]{2}$/.test(signerState)) {
    return { ok: false, error: "Preencha telefone, endereço, cidade e UF." };
  }
  if (input.acceptedContract !== true) {
    return {
      ok: false,
      error: "Marque a caixa confirmando que leu e aceita o contrato.",
    };
  }
  if (input.acceptedPrivacy !== true) {
    return {
      ok: false,
      error: "Marque a caixa da política de privacidade para finalizar.",
    };
  }
  const signaturePng = typeof input.signaturePng === "string"
    ? input.signaturePng
    : "";
  if (!signaturePng.startsWith("data:image/png;base64,")
      || signaturePng.length > MAX_SIGNATURE_DATA_URL) {
    return { ok: false, error: "Desenhe sua assinatura no quadro." };
  }
  const signatureJpeg = typeof input.signatureJpeg === "string"
    ? input.signatureJpeg
    : "";
  if (!signatureJpeg.startsWith("data:image/jpeg;base64,")
      || signatureJpeg.length > MAX_SIGNATURE_DATA_URL) {
    return { ok: false, error: "Desenhe sua assinatura no quadro." };
  }
  return {
    ok: true, signerName, signerDocument, signerEmail, signerPhone,
    signerAddress, signerCity, signerState, signerPostalCode,
    signaturePng, signatureJpeg,
  };
}

export function signedContractFileName(companyName?: string | null): string {
  const slug = (companyName ?? "cliente")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "cliente";
  return `contrato-assinado-${slug}.pdf`;
}

export interface SignedContractPdfInput {
  markdown: string;
  companyName?: string | null;
  signerName: string;
  signerDocument?: string | null;
  signerEmail?: string | null;
  signerAddress?: string | null;
  signedAt: string;
  signerIp?: string | null;
  /** JPEG da assinatura desenhada (fundo branco), para embutir no PDF. */
  signatureJpeg?: Uint8Array | null;
}

/** PDF do contrato assinado: cláusulas, desenho e registro do aceite. */
export function buildSignedContractPdf(
  input: SignedContractPdfInput,
): Uint8Array {
  return buildContractPdf({
    markdown: input.markdown,
    companyName: input.companyName,
    signature: {
      signerName: input.signerName,
      signerDocument: input.signerDocument,
      signerEmail: input.signerEmail,
      signerAddress: input.signerAddress,
      signedAt: input.signedAt,
      signerIp: input.signerIp,
      jpeg: input.signatureJpeg,
      acceptances: [SIGNATURE_CONTRACT_ACCEPTANCE_TEXT, SIGNATURE_PRIVACY_TEXT],
    },
  });
}

/** CPF/CNPJ numérico com dígito verificador (formulário de assinatura). */
export function validCpfCnpj(value:string){const d=value.replace(/\D/g,"");if(/^([0-9])\1+$/.test(d))return false;const digit=(base:string,weights:number[])=>{const sum=weights.reduce((a,w,i)=>a+Number(base[i])*w,0);const r=sum%11;return r<2?0:11-r};if(d.length===11)return digit(d,[10,9,8,7,6,5,4,3,2])===Number(d[9])&&digit(d,[11,10,9,8,7,6,5,4,3,2])===Number(d[10]);if(d.length===14)return digit(d,[5,4,3,2,9,8,7,6,5,4,3,2])===Number(d[12])&&digit(d,[6,5,4,3,2,9,8,7,6,5,4,3,2])===Number(d[13]);return false}
