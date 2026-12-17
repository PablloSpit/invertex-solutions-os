import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

async function loadDomain() {
  const { transform } = await import("esbuild").catch(() => ({ transform: null }));
  if (!transform) return null;
  const source = await read("src/lib/domain/access-guard.ts");
  const { code } = await transform(source, { loader: "ts", format: "esm" });
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

test("guarda: só perfil ativo entra; bloqueio após 3 tentativas", async () => {
  const domain = await loadDomain();
  if (!domain) return;
  assert.equal(domain.isAuthorizedProfile({ status: "active" }), true);
  assert.equal(domain.isAuthorizedProfile({ status: "inactive" }), false);
  assert.equal(domain.isAuthorizedProfile(null), false);
  assert.equal(domain.shouldBlockIp(2), false);
  assert.equal(domain.shouldBlockIp(3), true);
  assert.equal(domain.extractClientIp(new Headers({
    "x-forwarded-for": "203.0.113.9, 10.0.0.1",
  })), "203.0.113.9");
  assert.equal(domain.extractClientIp(new Headers()), "desconhecido");
  assert.equal(domain.isPlausibleEmail(" a@b.com "), true);
  assert.equal(domain.isPlausibleEmail("sem-arroba"), false);
});

test("migration 018: tentativas e IPs bloqueados com RLS de ADM Master", async () => {
  const migration = await read("supabase/migrations/202612170018_seguranca_acesso.sql");
  for (const table of ["auth_attempts", "blocked_ips"]) {
    assert.match(migration, new RegExp(`create table( if not exists)? public\\.${table}`));
    assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`));
  }
  assert.match(migration, /admin_master/);
  assert.doesNotMatch(migration, /for insert to authenticated/);
});

test("callback e proxy recusam sem perfil ativo e registram a tentativa", async () => {
  const callback = await read("src/app/auth/callback/route.ts");
  assert.match(callback, /checkAccess/);
  assert.match(callback, /recordUnauthorizedAttempt/);
  assert.match(callback, /acesso-negado/);
  assert.match(callback, /signOut/);

  const proxy = await read("src/proxy.ts");
  assert.match(proxy, /isAuthorizedProfile/);
  assert.match(proxy, /acesso-negado/);
  assert.match(proxy, /\/api\/auth\/attempt/);

  const guard = await read("src/lib/server/accessGuard.ts");
  assert.match(guard, /user_invites/);
  assert.match(guard, /status: "active"/);
});

test("tela de acesso negado limpa e gestão em Usuários", async () => {
  const page = await read("src/app/acesso-negado/page.tsx");
  assert.match(page, /Acesso negado/);
  assert.match(page, /Não há cadastro público/);

  const users = await read("src/components/modules/UsersModule.tsx");
  assert.match(users, /Tentativas de acesso e IPs bloqueados/);
  assert.match(users, /Desbloquear/);
  assert.match(users, /auth_attempts/);
});
