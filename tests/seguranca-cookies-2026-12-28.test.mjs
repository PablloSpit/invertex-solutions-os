import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { SECURITY_HEADERS } from "../src/lib/domain/security.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("cookie de sessão: Secure em produção, SameSite=Lax, nos 3 clientes", () => {
  const config = read("src/lib/supabase/config.ts");
  assert.match(config, /sessionCookieOptions/);
  assert.match(config, /secure: process\.env\.NODE_ENV === "production"/);
  assert.match(config, /sameSite: "lax"/);
  // HttpOnly desligado de propósito: o cliente JS do Supabase lê o cookie.
  assert.match(config, /httpOnly: false/);
  for (const file of ["src/lib/supabase/server.ts",
    "src/lib/supabase/client.ts", "src/proxy.ts"]) {
    assert.match(read(file), /cookieOptions: sessionCookieOptions/, file);
  }
});

test("CSP apertada e espelhada: script-src-attr none + upgrade-insecure", () => {
  const csp = SECURITY_HEADERS
    .find((h) => h.key === "Content-Security-Policy").value;
  assert.match(csp, /script-src-attr 'none'/);
  assert.match(csp, /upgrade-insecure-requests/);
  const config = read("next.config.ts");
  assert.match(config, /script-src-attr 'none'/);
  assert.match(config, /upgrade-insecure-requests/);
});

test("banner LGPD só nas páginas públicas e página /cookies pública", () => {
  const banner = read("src/components/CookieConsent.tsx");
  for (const prefix of ["/fideliza/", "/link/", "/app/"]) {
    assert.ok(banner.includes(prefix), prefix);
  }
  assert.match(banner, /\/cookies/);
  assert.match(read("src/app/layout.tsx"), /CookieConsent/);
  assert.match(read("src/proxy.ts"), /"\/cookies"/);
  const page = read("src/app/cookies/page.tsx");
  assert.match(page, /essenciais/);
  assert.match(page, /Não usamos cookies de publicidade/);
});

test("migration 074 fecha client_references só para ADM Master", () => {
  const sql = read(
    "supabase/migrations/202612280074_client_references_admin_master.sql");
  assert.match(sql, /enable row level security/);
  assert.equal((sql.match(/is_admin_master\(\)/g) ?? []).length >= 4, true);
  assert.doesNotMatch(sql, /^\s*(using|with check) \(true\)/m);
});
