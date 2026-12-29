import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import test from "node:test";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("menu: Dashboard primeiro, Buscar segundo", () => {
  const nav = read("src/lib/navigation.ts");
  assert.ok(nav.indexOf('"/dashboard"') < nav.indexOf('"/buscar"'));
  for (const href of ["/leads","/contratos","/studio","/projetos","/financeiro","/estoque","/usuarios","/configuracoes"]) {
    assert.ok(nav.includes(`"${href}"`), href);
  }
});

test("login: Google principal, e-mail alternativo, sem cadastro público", () => {
  const login = read("src/components/LoginForm.tsx");
  assert.match(login, /Continuar com Google/);
  assert.match(login, /login-divider/);
  assert.match(login, /login-google-btn/);
  assert.match(login, /shouldCreateUser: false/);
  assert.match(login, /Não há cadastro público/);
});

test("Studio: geração de sites em massa dentro da aba, com aprovação", () => {
  const studio = read("src/components/modules/StudioModule.tsx");
  assert.match(studio, /StudioGeneration/);
  assert.match(studio, /Preview só publica depois da sua aprovação/);
  const generation = read("src/components/modules/StudioGeneration.tsx");
  assert.match(generation, /Gerar sites em massa/);
  assert.match(generation, /Ver mensagem/);
});

test("Manifest de instalação presente e service worker sem cache autenticado", () => {
  assert.ok(existsSync(new URL("../public/manifest.webmanifest", import.meta.url)));
  // Manifest existe/conferido, mas não ligado: Chrome travava no WebAPK (29/12/2026); Android = APK.
  assert.doesNotMatch(read("src/app/layout.tsx"), /manifest: "\/manifest\.webmanifest"/);
  const sw = read("public/sw.js");
  assert.match(sw, /Nunca cacheia HTML autenticado/);
  assert.ok(!existsSync(new URL("../src/app/pwa-icons/[name]/route.tsx", import.meta.url)));
  for (const icon of ["public/favicon.ico", "public/brand/icon.png"]) {
    assert.ok(existsSync(new URL(`../${icon}`, import.meta.url)), icon);
  }
  assert.match(read("src/app/layout.tsx"), /favicon\.ico\?v=4/);
  assert.doesNotMatch(read("src/components/InstallApp.tsx"), />Extensão</);
  assert.doesNotMatch(read("src/components/InstallApp.tsx"), />Windows</);
  assert.match(read("src/app/api/app-version/route.ts"), /ANDROID_APP_VERSION/);
});

test("migration: RLS e tabelas centrais presentes", () => {
  const sql = read("supabase/migrations/202612160001_foundation.sql");
  for (const t of ["profiles","user_invites","leads","lead_events","search_batches","search_tasks",
    "message_templates","contracts","clients","projects","project_markdowns","domains",
    "project_finance","payments","costs","commissions","goals","inventory_products",
    "inventory_units","inventory_movements","sheet_sync_queue","sheet_mappings",
    "audit_log","notifications","settings","people"]) {
    assert.ok(sql.includes(`create table public.${t}`), t);
  }
  assert.match(sql, /enable row level security/);
});
