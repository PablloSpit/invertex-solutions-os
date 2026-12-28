import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const worker = readFileSync(
  new URL("../worker/whatsapp-auto/src/index.mjs", import.meta.url), "utf8");
const mediaRoute = readFileSync(new URL(
  "../src/app/api/whatsapp-auto/worker/media/route.ts",
  import.meta.url), "utf8");
const content = readFileSync(new URL(
  "../src/components/WhatsappMessageContent.tsx", import.meta.url), "utf8");
const migration = readFileSync(new URL(
  "../supabase/migrations/202612280070_whatsapp_midia_retry_transcricao.sql",
  import.meta.url), "utf8");

test("mídia: retry com espera crescente e teto de tentativas", () => {
  assert.match(worker, /MEDIA_MAX_ATTEMPTS = 5/);
  assert.match(worker, /MEDIA_BACKOFF_MS/);
  assert.match(worker, /attempts < MEDIA_MAX_ATTEMPTS/);
});

test("mídia: falha registra erro, não morre em silêncio", () => {
  assert.match(worker, /etapa: "erro"/);
  assert.match(worker, /Arquivo maior que 16 MB/);
  assert.match(worker, /Tipo de arquivo não aceito/);
  assert.match(mediaRoute, /media_error/);
  assert.match(migration, /media_retry_at/);
});

test("áudio baixado transcreve; sem chave, pendente de configuração", () => {
  assert.match(worker, /mime\.startsWith\("audio\/"\)/);
  assert.match(worker, /pendente_configuracao/);
  assert.match(content, /Transcrição pendente de configuração/);
});

test("tela: erro curto + botão tentar de novo, sem placeholder cru", () => {
  assert.match(content, /Tentar de novo/);
  assert.match(content, /m\.media_error/);
  assert.doesNotMatch(content, /ainda não\s+baixado do WhatsApp/);
});
