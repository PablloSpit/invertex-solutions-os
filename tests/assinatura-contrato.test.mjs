import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import {
  SIGNATURE_LINK_TTL_MINUTES, buildSignedContractPdf,
  formatSignatureCountdown, jpegDimensions, signatureExpiresAt,
  signatureLinkState, signatureRemainingSeconds, signedContractFileName,
  validateSignatureAcceptance,
} from "../src/lib/domain/contract-signature.ts";
import { NAV_ITEMS } from "../src/lib/navigation.ts";
import { TOUR_TEXT_BY_HREF } from "../src/lib/domain/guided-tour.ts";

const read = (path) => readFileSync(path, "utf8");

// JPEG mínimo com SOF0 720x260 (só para dimensões/estrutura do PDF).
function fakeJpeg() {
  return Uint8Array.from([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x04, 0x02, 0xd0, 0x03,
    0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
    0xff, 0xd9,
  ]);
}

test("link único vale 15 minutos e expira sem assinar", () => {
  assert.equal(SIGNATURE_LINK_TTL_MINUTES, 15);
  const created = new Date("2026-12-26T23:00:00.000Z");
  const expiresAt = signatureExpiresAt(created);
  assert.equal(expiresAt, "2026-12-26T23:15:00.000Z");
  assert.equal(
    signatureLinkState({ expires_at: expiresAt }, new Date("2026-12-26T23:14:59Z")),
    "active");
  assert.equal(
    signatureLinkState({ expires_at: expiresAt }, new Date("2026-12-26T23:15:00Z")),
    "expired");
  assert.equal(signatureRemainingSeconds(expiresAt, created), 900);
  assert.equal(formatSignatureCountdown(900), "15:00");
  assert.equal(formatSignatureCountdown(61), "01:01");
});

test("link morre após assinar e ao ser substituído", () => {
  const expiresAt = "2026-12-26T23:15:00.000Z";
  const now = new Date("2026-12-26T23:05:00Z");
  assert.equal(signatureLinkState(
    { expires_at: expiresAt, signed_at: "2026-12-26T23:04:00Z" }, now),
  "signed");
  assert.equal(signatureLinkState(
    { expires_at: expiresAt, revoked_at: "2026-12-26T23:04:00Z" }, now),
  "revoked");
});

test("finalizar exige dados completos, desenho e as duas caixas de aceite", () => {
  const base = {
    signerName: "Maria Cliente",
    signerDocument: "529.982.247-25",
    signerEmail: "maria@exemplo.com.br",
    signerPhone: "(12) 99999-0000",
    signerAddress: "Rua Exemplo, 100",
    signerCity: "São José dos Campos",
    signerState: "SP",
    signerPostalCode: "12200-000",
    signaturePng: "data:image/png;base64,iVBORw0KGgo=",
    signatureJpeg: "data:image/jpeg;base64,/9j/4AAQ",
    acceptedContract: true,
    acceptedPrivacy: true,
  };
  assert.equal(validateSignatureAcceptance(base).ok, true);
  assert.equal(validateSignatureAcceptance(base).signerDocument, "529.982.247-25");
  assert.match(validateSignatureAcceptance({
    ...base, signerDocument: "111.111.111-11",
  }).error, /CPF ou CNPJ/);
  // Aceite antigo único não substitui contrato + privacidade.
  assert.equal(validateSignatureAcceptance({
    ...base, acceptedContract: undefined, acceptedPrivacy: undefined,
    accepted: true,
  }).ok, false);
  assert.match(validateSignatureAcceptance({
    ...base, acceptedPrivacy: false,
  }).error, /privacidade/);
  assert.match(validateSignatureAcceptance({
    ...base, acceptedContract: false,
  }).error, /contrato/);
  assert.equal(validateSignatureAcceptance({
    ...base, signaturePng: "",
  }).ok, false);
  // Formulário do pacote 29/12: contato e endereço são obrigatórios.
  assert.match(validateSignatureAcceptance({
    ...base, signerEmail: "sem-arroba",
  }).error, /e-mail/);
  assert.match(validateSignatureAcceptance({
    ...base, signerAddress: "",
  }).error, /telefone, endereço, cidade e UF/);
});

test("PDF assinado traz cláusulas, desenho embutido e evidência", () => {
  assert.deepEqual(jpegDimensions(fakeJpeg()), { width: 720, height: 260 });
  const pdf = buildSignedContractPdf({
    markdown: "# Contrato\n\n## Termos\n- Garantia de 15 dias após a entrega.\n"
      + "- 2 alterações gratuitas em até 1 semana.",
    companyName: "Loja Exemplo",
    signerName: "Maria Cliente",
    signedAt: "2026-12-26T23:05:00.000Z",
    signerIp: "203.0.113.10",
    signatureJpeg: fakeJpeg(),
  });
  const text = Buffer.from(pdf).toString("latin1");
  assert.ok(text.startsWith("%PDF-1.4"));
  assert.match(text, /Garantia de 15 dias/);
  assert.match(text, /Contrato assinado/);
  assert.match(text, /Maria Cliente/);
  assert.match(text, /\/Subtype \/Image/);
  assert.match(text, /\/Filter \/DCTDecode/);
  assert.match(text, /%%EOF/);
  assert.equal(signedContractFileName("Loja Exemplo Açaí"),
    "contrato-assinado-loja-exemplo-acai.pdf");
});

test("aba própria no menu, rota e texto do guia", () => {
  const item = NAV_ITEMS.find((i) => i.href === "/assinatura-contratos");
  assert.ok(item);
  assert.equal(item.label, "Assinatura de contratos");
  assert.equal(item.module, "contratos");
  assert.ok(TOUR_TEXT_BY_HREF["/assinatura-contratos"]);
  assert.ok(existsSync("src/app/(app)/assinatura-contratos/page.tsx"));
  const moduleSrc = read("src/components/modules/ContractSignaturesModule.tsx");
  assert.match(moduleSrc, /Gerar link de assinatura/);
  assert.match(moduleSrc, /15|SIGNATURE_LINK_TTL_MINUTES/);
});

test("servidor revoga anterior, bloqueia usado/expirado e devolve download", () => {
  const create = read("src/lib/server/contractSignature.ts");
  assert.match(create, /revoked_at/);
  assert.match(create, /signatureExpiresAt/);
  assert.match(create, /já foi assinado/);

  const route = read("src/app/api/sign/[token]/route.ts");
  assert.match(route, /code: "signed"/);
  assert.match(route, /code: "expired"/);
  assert.match(route, /accepted_contract_at/);
  assert.match(route, /accepted_privacy_at/);
  assert.match(route, /downloadPdfBase64/);
  assert.match(route, /\.gt\("expires_at", signedAt\)/);

  const page = read("src/app/assinar/[token]/page.tsx");
  assert.match(page, /Cláusulas do contrato/);
  assert.match(page, /signature-canvas/);
  assert.match(page, /acceptedContract/);
  assert.match(page, /acceptedPrivacy/);
  assert.match(page, /Finalizar assinatura/);
  assert.match(page, /Contrato assinado/);
  assert.match(page, /Baixar contrato/);

  const migration = read(
    "supabase/migrations/202612260053_assinatura_contrato_link_15min.sql");
  assert.match(migration, /interval '15 minutes'/);
  assert.match(migration, /accepted_contract_at/);
  assert.match(migration, /accepted_privacy_at/);
  assert.match(migration, /revoked_at/);
});
