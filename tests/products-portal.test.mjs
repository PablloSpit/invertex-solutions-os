import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  accessAreaForPath, brDateToIso, canAccessArea, domainExpiryState,
  fileSignatureMatches, inviteClaimError, isoToBRDate, maskBRDate,
  normalizeDynamicCode, portalCanSee, validateDestinationUrl,
  validateDocumentFile, validateDynamicCode, validateReviewLink,
} from "../src/lib/domain/products.ts";
import { canModule } from "../src/lib/domain/permissions.ts";

const migration = readFileSync(
  new URL("../supabase/migrations/202612240036_portal_produtos.sql",
    import.meta.url), "utf8");
const proxy = readFileSync(
  new URL("../src/proxy.ts", import.meta.url), "utf8");
const callback = readFileSync(
  new URL("../src/app/auth/callback/route.ts", import.meta.url), "utf8");

test("portal isolado entre dois clientes: ID de outro nunca libera", () => {
  assert.equal(portalCanSee("cliente-a", "cliente-a"), true);
  assert.equal(portalCanSee("cliente-a", "cliente-b"), false);
  assert.equal(portalCanSee(null, "cliente-a"), false);
  assert.equal(portalCanSee("cliente-a", null), false);
  // No banco, o cliente vem do vínculo da sessão, nunca do parâmetro.
  assert.match(migration, /current_portal_client_id\(\)/);
  assert.match(migration, /where p\.client_id = v_client_id and p\.portal_visible/);
  assert.match(migration, /d\.client_id = v_client_id and d\.portal_visible/);
  assert.match(migration, /pay\.client_id = v_client_id and pay\.portal_visible/);
});

test("cliente externo não entra na área interna; interno administra tudo", () => {
  const portal = { internalActive: false, portalActive: true };
  assert.equal(canAccessArea(portal, "/portal"), true);
  assert.equal(canAccessArea(portal, "/api/portal/dashboard"), true);
  assert.equal(canAccessArea(portal, "/dashboard"), false);
  assert.equal(canAccessArea(portal, "/api/documents"), false);
  assert.equal(canAccessArea(portal, "/financeiro"), false);
  assert.equal(canAccessArea(
    { internalActive: true, portalActive: false }, "/portal-clientes"), true);
  assert.equal(canAccessArea(
    { internalActive: false, portalActive: false }, "/portal"), false);
  assert.equal(accessAreaForPath("/r/padaria-centro"), "publico");
  assert.equal(accessAreaForPath("/compartilhado/token"), "publico");
  assert.match(proxy, /internal_access_denied/);
  assert.match(proxy, /client_portal_users/);
  assert.match(callback, /next\.startsWith\("\/portal\/"\)/);
});

test("convite expira, revoga, é uso único e exige mesmo e-mail", () => {
  const now = new Date("2026-12-24T12:00:00-03:00");
  const base = {
    status: "pending", inviteEmail: "cliente@empresa.com.br",
    expiresAt: "2026-12-31T12:00:00-03:00", now,
  };
  assert.equal(inviteClaimError(
    { ...base, sessionEmail: "CLIENTE@empresa.com.br" }), null);
  assert.match(inviteClaimError({
    ...base, expiresAt: "2026-12-24T11:59:00-03:00",
    sessionEmail: base.inviteEmail,
  }), /expirou/);
  assert.match(inviteClaimError({
    ...base, status: "accepted", sessionEmail: base.inviteEmail,
  }), /já foi usado/);
  assert.match(inviteClaimError({
    ...base, status: "revoked", sessionEmail: base.inviteEmail,
  }), /revogado/);
  assert.match(inviteClaimError({
    ...base, sessionEmail: "outro@empresa.com.br",
  }), /mesmo e-mail/);
  assert.match(migration, /digest\(p_token, 'sha256'\)/);
  assert.match(migration, /status = 'accepted'[\s\S]*where id = v_invite\.id and status = 'pending'/);
  assert.match(migration, /v_email <> lower\(v_invite\.email\)/);
});

test("QR/NFC dinâmico troca destino sem trocar código", () => {
  const code = normalizeDynamicCode(" Padaria Centro ");
  assert.equal(code, "padaria-centro");
  assert.equal(validateDynamicCode(code), null);
  assert.match(validateDynamicCode("ab"), /pelo menos 4/);
  assert.match(validateDynamicCode("portal"), /reservado/);
  assert.equal(validateDestinationUrl("https://empresa.com.br/cardapio").ok, true);
  assert.match(validateDestinationUrl("http://empresa.com.br").error, /https/);
  assert.match(validateDestinationUrl("https://127.0.0.1/admin").error, /interno/);
  assert.match(validateDestinationUrl("https://usuario:senha@empresa.com.br").error, /senha/);
  const update = migration.slice(
    migration.indexOf("create or replace function public.update_dynamic_link"),
    migration.indexOf("create or replace function public.resolve_dynamic_link"));
  assert.match(update, /destination_url = coalesce/);
  assert.doesNotMatch(update, /set code\s*=/);
  assert.match(migration, /dynamic_link_history/);
  assert.match(migration, /'dynamic-link:' \|\| v_link\.id::text/);
  assert.match(migration, /status = 'instalado'/);
});

test("documento valida tipo, tamanho e assinatura; share expira e tem teto", () => {
  assert.equal(validateDocumentFile({
    name: "contrato.pdf", mimeType: "application/pdf", sizeBytes: 100,
  }).ok, true);
  assert.match(validateDocumentFile({
    name: "contrato.exe", mimeType: "application/pdf", sizeBytes: 100,
  }).error, /Tipo não aceito/);
  assert.match(validateDocumentFile({
    name: "contrato.pdf", mimeType: "application/pdf",
    sizeBytes: 26 * 1024 * 1024,
  }).error, /25 MB/);
  assert.equal(fileSignatureMatches(
    "pdf", [...new TextEncoder().encode("%PDF-1.7")]), true);
  assert.equal(fileSignatureMatches(
    "pdf", [...new TextEncoder().encode("MZ executavel")]), false);
  assert.match(migration, /'client-documents', 'client-documents', false/);
  assert.match(migration, /v_link\.expires_at <= now\(\)/);
  assert.match(migration, /download_count >= v_link\.max_downloads/);
  assert.match(migration, /legal_hold/);
  assert.match(migration, /retention_until/);
});

test("permissão negada nos módulos novos e cofre só para sócio", () => {
  assert.equal(canModule("estoque", "documentos", "view"), false);
  assert.equal(canModule("estoque", "portal", "view"), false);
  assert.equal(canModule("somente_leitura", "portal", "view"), false);
  assert.equal(canModule("financeiro", "portal", "create"), false);
  assert.equal(canModule("atendimento", "produtos", "create"), false);
  assert.equal(canModule("comercial", "portal", "create"), false);
  assert.equal(canModule("admin", "documentos", "admin"), false);
  assert.equal(canModule("admin_master", "documentos", "admin"), true);
  assert.match(migration, /has_permission\('documentos','admin'\)/);
});

test("segredos e hashes ficam fora de policy do cliente", () => {
  for (const table of [
    "client_portal_invite_tokens", "document_share_link_tokens",
    "vault_secrets", "google_business_tokens", "google_oauth_states",
  ]) {
    assert.match(migration,
      new RegExp(`alter table public\\.${table} enable row level security`));
    assert.doesNotMatch(migration,
      new RegExp(`create policy [^;]*on public\\.${table}`));
  }
  assert.match(migration, /AES-256-GCM/);
  assert.doesNotMatch(migration, /VAULT_ENCRYPTION_KEY\s*=/);
});

test("Reviews exige OAuth/API real e domínio alerta vencimento", () => {
  assert.equal(validateReviewLink("https://g.page/r/abc/review"), null);
  assert.match(validateReviewLink("https://exemplo.com/review"), /Google/);
  assert.match(migration, /business\.manage/);
  assert.match(migration, /pendente_configuracao/);
  assert.match(migration, /reply_draft/);
  const now = new Date("2026-12-24T12:00:00-03:00");
  assert.equal(domainExpiryState("2026-12-20", 30, now).state, "vencido");
  assert.equal(domainExpiryState("2027-01-10", 30, now).state, "vence_em_breve");
  assert.equal(domainExpiryState("2027-12-24", 30, now).state, "ok");
  assert.equal(domainExpiryState(null, 30, now).state, "sem_data");
  assert.match(migration, /dns_source text not null default 'manual'/);
});

test("data pt-BR dd/mm/aaaa com máscara e ISO interno", () => {
  assert.equal(isoToBRDate("2026-12-24"), "24/12/2026");
  assert.equal(maskBRDate("24122026"), "24/12/2026");
  assert.equal(brDateToIso("24/12/2026"), "2026-12-24");
  assert.equal(brDateToIso("31/02/2026"), null);
});

test("migration 036 aditiva, transacional e com guarda de índice", () => {
  assert.match(migration, /^-- Fase 4/m);
  assert.match(migration, /\nbegin;/);
  assert.match(migration, /\ncommit;\s*$/);
  assert.doesNotMatch(migration, /drop table/i);
  assert.doesNotMatch(migration, /truncate/i);
  assert.doesNotMatch(migration, /delete from public\./i);
  assert.match(migration, /information_schema\.columns/);
  assert.match(migration, /portal_visible boolean not null default false/);
  assert.match(migration, /BACKUP OBRIGATÓRIO/);
});

test("cofre cifra e decifra sem guardar texto aberto", async () => {
  process.env.VAULT_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  const { encryptSecret, decryptSecret, vaultConfigured } = await import(
    "../src/lib/server/products.ts");
  assert.equal(vaultConfigured(), true);
  const encrypted = encryptSecret("segredo-de-teste");
  assert.notEqual(encrypted.ciphertext, "segredo-de-teste");
  assert.equal(decryptSecret(encrypted), "segredo-de-teste");
});
