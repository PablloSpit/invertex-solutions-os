import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  SECURITY_HEADERS, rateLimitRetryAfter, rateRuleFor, scanFileBytes,
} from "../src/lib/domain/security.ts";
import {
  APPROVAL_DEFAULT_ACCEPTANCE_TEXT, APPROVAL_DEFAULT_PRIVACY_TEXT,
  approvalValidityDays,
} from "../src/lib/domain/expansion.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("cabeçalhos de segurança completos e espelhados no next.config", () => {
  const keys = SECURITY_HEADERS.map((h) => h.key);
  for (const key of ["Content-Security-Policy", "Strict-Transport-Security",
    "X-Frame-Options", "Permissions-Policy", "X-Content-Type-Options"]) {
    assert.ok(keys.includes(key), key);
    assert.ok(read("next.config.ts").includes(key), `config sem ${key}`);
  }
  const csp = SECURITY_HEADERS.find((h) => h.key === "Content-Security-Policy").value;
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /object-src 'none'/);
});

test("limite de requisições: login apertado, webhook fora, 429 com espera", () => {
  assert.equal(rateRuleFor("/api/auth/attempt", "POST").limit, 10);
  assert.equal(rateRuleFor("/api/webhooks/cakto", "POST"), null);
  assert.equal(rateRuleFor("/api/cron/x", "GET"), null);
  assert.equal(rateRuleFor("/dashboard", "GET"), null);
  const rule = { limit: 2, windowMs: 60_000 };
  assert.equal(rateLimitRetryAfter("teste-ip", rule, 1000), 0);
  assert.equal(rateLimitRetryAfter("teste-ip", rule, 2000), 0);
  assert.ok(rateLimitRetryAfter("teste-ip", rule, 3000) > 0);
  assert.equal(rateLimitRetryAfter("teste-ip", rule, 62_000), 0);
  assert.match(read("src/proxy.ts"), /status: 429/);
});

test("varredura local bloqueia EICAR, executável, script e macro", () => {
  const enc = new TextEncoder();
  assert.equal(scanFileBytes("ok.pdf", enc.encode("%PDF-1.7 conteudo")).ok, true);
  assert.equal(scanFileBytes("teste.txt",
    enc.encode("X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*")).ok, false);
  assert.equal(scanFileBytes("foto.jpg", new Uint8Array([0x4d, 0x5a, 0x90])).ok, false);
  assert.equal(scanFileBytes("doc.pdf", enc.encode("#!/bin/sh\nrm -rf /")).ok, false);
  assert.equal(scanFileBytes("planilha.xlsx",
    enc.encode("PK..xl/vbaProject.bin..")).ok, false);
  assert.equal(scanFileBytes("nota.pdf.exe", enc.encode("MZ")).ok, false);
  assert.match(read("src/app/api/documents/finalize/route.ts"), /scanFileBytes/);
});

test("aprovações: padrão seguro de validade e textos", () => {
  assert.equal(approvalValidityDays(null), 7);
  assert.equal(approvalValidityDays(0), 7);
  assert.equal(approvalValidityDays(15), 15);
  assert.equal(approvalValidityDays(90), 30);
  assert.ok(APPROVAL_DEFAULT_ACCEPTANCE_TEXT.length > 40);
  assert.match(APPROVAL_DEFAULT_PRIVACY_TEXT, /LGPD/);
  const route = read("src/app/api/expansao/route.ts");
  assert.doesNotMatch(route, /envio bloqueado \(DP-05\/DP-06\)/);
});

test("migration 052 destrava aprovação e ordem de cálculo sem preço", () => {
  const sql = read("supabase/migrations/202612260052_aprovacoes_orcamento_seguranca.sql");
  assert.match(sql, /client_approval/);
  assert.match(sql, /ordem_aprovada/);
  assert.match(sql, /max_discount_percent', 10/);
  assert.doesNotMatch(sql, /service_prices|unit_price/);
});

test("scripts de cofre e backup não imprimem segredo", () => {
  const vault = read("scripts/generate-vault-key.mjs");
  assert.match(vault, /mode: 0o600/);
  assert.doesNotMatch(vault, /console\.log\([^)]*\bkey\b/);
  const backup = read("scripts/backup-manual.mjs");
  assert.match(backup, /pg_dump/);
  assert.doesNotMatch(backup, /console\.log\([^)]*\burl\b/);
});
