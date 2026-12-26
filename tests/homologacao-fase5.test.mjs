import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

test("Fase 5: migration 037 unifica policies na matriz granular", () => {
  const sql = read("supabase/migrations/202612240037_homologacao_permissoes.sql");
  for (const pair of [
    "('payments','financeiro')", "('inventory_products','estoque')",
    "('low_ticket_offers','espiao_ticket')",
    "('otimizacao_google_projects','otimizacao_google')",
    "('after_sales','atendimento')",
  ]) assert.ok(sql.includes(pair), pair);
  assert.match(sql, /has_permission\('auditoria', 'view'\)/);
  assert.match(sql, /has_permission\('usuarios', 'admin'\)/);
  assert.match(sql, /has_permission\('contratos', 'view'\)/);
  // Fideliza: tenant preservado E permissão do módulo; público intacto.
  assert.match(sql, /loyalty_can_access\(id\)\s+and public\.loyalty_internal_allowed\('view'\)/);
  assert.match(sql, /merchant_users mu/);
  assert.match(sql, /begin;/);
  assert.match(sql, /commit;/);
  assert.ok(!/drop table|delete from|truncate/i.test(sql), "sem apagar dado");
});

test("Fase 5: matriz do código alinhada aos seeds da 037", async () => {
  const { DEFAULT_ROLE_PERMISSIONS } = await import(
    "../src/lib/domain/permissions.ts");
  assert.ok(DEFAULT_ROLE_PERMISSIONS.comercial.otimizacao_google.includes("create"));
  assert.ok(DEFAULT_ROLE_PERMISSIONS.criador_sites.espiao_ticket.includes("edit"));
  assert.ok(DEFAULT_ROLE_PERMISSIONS.atendimento.espiao_ticket.includes("create"));
  assert.ok(DEFAULT_ROLE_PERMISSIONS.estoque.estoque.includes("delete"));
  assert.equal(DEFAULT_ROLE_PERMISSIONS.somente_leitura.financeiro.length, 0);
});

test("Fase 5: ficha de integrações com status verdadeiro", async () => {
  const { INTEGRATIONS } = await import("../src/lib/domain/integrations.ts");
  const byId = Object.fromEntries(INTEGRATIONS.map((i) => [i.id, i]));
  assert.equal(byId.wallet.status, "ativo");
  assert.equal(byId.sheets.status, "ativo com divergência conhecida");
  assert.equal(byId.agentes.status, "preparado, sem conexão");
  assert.equal(byId.cakto.status, "ativo (Pabllo) · Matheus a conectar");
  assert.equal(byId.antivirus.status, "ativo (varredura local)");
  assert.equal(byId.assinatura.status, "preparado, aguardando contratação");
  assert.equal(byId.cofre.status, "preparado, aguardando cadastro da chave");
  for (const id of ["envio-proposta", "calendar", "whatsapp",
    "ads", "ia", "reviews", "apple-wallet"]) {
    assert.equal(byId[id].status, "pendente de configuração", id);
  }
  for (const item of INTEGRATIONS) {
    assert.ok(item.purpose && item.data && item.scopes && item.owner
      && item.lastSync && item.reconnect, item.id);
  }
  const settings = read("src/components/modules/SettingsModule.tsx");
  assert.match(settings, /INTEGRATIONS\.map/);
  assert.match(settings, /Ficha da integração/);
});

test("Fase 5: login e logout geram auditoria; recuperação sem senha", () => {
  const callback = read("src/app/auth/callback/route.ts");
  assert.match(callback, /auth\.login/);
  assert.match(callback, /auth\.portal_login/);
  const shell = read("src/components/AppShell.tsx");
  assert.match(shell, /logout-audit/);
  const portal = read("src/components/modules/PortalClientModule.tsx");
  assert.match(portal, /logout-audit/);
  const login = read("src/components/LoginForm.tsx");
  assert.match(login, /Não há senha para recuperar/);
});

test("Fase 5: plural pt-BR sem (s) e selos em português", async () => {
  const { plural } = await import("../src/lib/domain/plural.ts");
  assert.equal(plural(1, "documento", "documentos"), "1 documento");
  assert.equal(plural(2, "documento", "documentos"), "2 documentos");
  const shell = read("src/components/AppShell.tsx");
  assert.ok(!shell.includes('"Online"'));
  const sites = read("src/components/modules/SitesDomainsModule.tsx");
  assert.match(sites, /preview: "Prévia"/);
  const reports = read("src/components/modules/ReportsModule.tsx");
  assert.ok(!reports.includes("seção(ões)"));
  const css = read("src/app/globals.css");
  assert.match(css, /\.reports-filters \.filter-bar\{grid-template-columns:repeat\(3/);
});

test("Fase 5: backup documentado com limite do plano Free", () => {
  const doc = read("docs/BACKUP-RESTAURACAO.md");
  assert.match(doc, /plano Free/);
  assert.match(doc, /pg_dump/);
  assert.match(doc, /pg_restore/);
  assert.match(doc, /nunca no repositório/);
});

test("Fase 5: rotas sensíveis exigem permissão de módulo", () => {
  const sig = read("src/app/api/contracts/[id]/signature-link/route.ts");
  assert.match(sig, /requireModule\("contratos", "edit"/);
  const fin = read("src/app/api/documents/finalize/route.ts");
  assert.ok(fin.indexOf("Sem permissão para fechar") < fin.indexOf("alreadyReady"),
    "permissão antes de devolver versão pronta");
  const proxy = read("src/proxy.ts");
  assert.match(proxy, /share-download/);
  for (const route of ["src/app/api/checkup/route.ts",
    "src/app/api/checkup/export/route.ts", "src/app/api/radar/route.ts"]) {
    assert.match(read(route), /auditEvent/, route);
    assert.ok(!read(route).includes('from("audit_log")'), route);
  }
});
