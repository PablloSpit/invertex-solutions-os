import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Google Connect tem OAuth real por produto, sem simulação", () => {
  const lib = read("src/lib/server/googleConnect.ts");
  for (const scope of [
    "calendar.readonly", "analytics.readonly", "webmasters.readonly",
    "auth/adwords", "business.manage",
  ]) assert.match(lib, new RegExp(scope.replace(".", "\\.")));
  assert.match(lib, /accounts\.google\.com\/o\/oauth2\/v2\/auth/);
  assert.match(lib, /oauth2\.googleapis\.com\/token/);
  assert.match(lib, /encryptSecret/);
  assert.match(lib, /googleads\.googleapis\.com\/v26/);
  assert.doesNotMatch(lib, /GOOGLE_ADS_DEVELOPER_TOKEN.*missing|missing\.push\("GOOGLE_ADS/);
});

test("botão inicia OAuth e erro de configuração é explicado", () => {
  const route = read("src/app/api/google-connect/route.ts");
  assert.match(route, /authUrl/);
  assert.match(route, /Falta configurar no servidor/);
  assert.match(route, /google_connect_oauth_states/);
  const callback = read("src/app/api/google-connect/callback/route.ts");
  assert.match(callback, /used_at/);
  assert.match(callback, /syncGoogleConnection/);
});

test("migration 078 é aditiva e state não tem policy de usuário", () => {
  const sql = read("supabase/migrations/202612290078_google_connect_oauth.sql");
  assert.match(sql, /google_connect_oauth_states/);
  assert.match(sql, /enable row level security/);
  assert.doesNotMatch(sql, /create policy/i);
  assert.match(sql, /'calendar','ga4'/);
});
