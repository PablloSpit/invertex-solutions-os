import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildPortalAccessMessage, decidePortalProvision,
  isValidPortalEmail, portalMustChangePassword, validatePortalPassword,
} from "../src/lib/domain/portal-access.ts";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const migration = read(
  "../supabase/migrations/202612260051_portal_acesso_automatico.sql");
const webhook = read("../src/app/api/webhooks/cakto/route.ts");
const modules = read("../src/lib/data/modules.ts");
const provision = read("../src/lib/server/portalAccess.ts");
const adminModule = read("../src/components/modules/PortalAdminModule.tsx");
const clientModule = read("../src/components/modules/PortalClientModule.tsx");
const loginForm = read("../src/components/LoginForm.tsx");
const dashboardRoute = read("../src/app/api/portal/dashboard/route.ts");
const passwordRoute = read("../src/app/api/portal/password/route.ts");

test("acesso automático só com cliente identificado e e-mail da compra", () => {
  assert.equal(decidePortalProvision({
    clientId: null, email: "cliente@empresa.com.br",
  }).decision, "sem_cliente");
  assert.equal(decidePortalProvision({
    clientId: "c1", email: "invalido",
  }).decision, "sem_email");
  assert.equal(decidePortalProvision({
    clientId: "c1", email: " Cliente@Empresa.com.br ",
  }).decision, "provisionar");
  assert.equal(isValidPortalEmail("a@b.co"), true);
});

test("renovação não reseta acesso ativo nem convite pendente válido", () => {
  assert.equal(decidePortalProvision({
    clientId: "c1", email: "a@b.co",
    existingUser: { clientId: "c1", status: "active" },
  }).decision, "ja_ativo");
  assert.equal(decidePortalProvision({
    clientId: "c1", email: "a@b.co",
    pendingInvite: { clientId: "c1", expired: false },
  }).decision, "convite_pendente");
  // Reenvio manual explícito gera novo link e nova senha provisória.
  assert.equal(decidePortalProvision({
    clientId: "c1", email: "a@b.co", force: true,
    existingUser: { clientId: "c1", status: "active" },
  }).decision, "provisionar");
  // Convite expirado não trava novo acesso automático.
  assert.equal(decidePortalProvision({
    clientId: "c1", email: "a@b.co",
    pendingInvite: { clientId: "c1", expired: true },
  }).decision, "provisionar");
});

test("e-mail de outro cliente ou de usuário interno nunca é tocado", () => {
  assert.equal(decidePortalProvision({
    clientId: "c1", email: "a@b.co",
    existingUser: { clientId: "c2", status: "active" },
  }).decision, "outro_cliente");
  assert.equal(decidePortalProvision({
    clientId: "c1", email: "socio@invertex.com.br", internalActive: true,
    force: true,
  }).decision, "usuario_interno");
});

test("senha definitiva: mínimo, letra+número e diferente da provisória", () => {
  assert.equal(validatePortalPassword("curta1").ok, false);
  assert.equal(validatePortalPassword("semnumero").ok, false);
  assert.equal(validatePortalPassword("12345678").ok, false);
  assert.equal(validatePortalPassword("empresa2026").ok, true);
  assert.equal(
    validatePortalPassword("Inv-Abc123", "Inv-Abc123").ok, false);
  assert.equal(portalMustChangePassword(
    { portal_must_change_password: true }), true);
  assert.equal(portalMustChangePassword({}), false);
  assert.equal(portalMustChangePassword(null), false);
});

test("mensagem pronta leva link único, e-mail e senha provisória", () => {
  const message = buildPortalAccessMessage({
    companyName: "Padaria Teste",
    email: "Cliente@Empresa.com.br",
    inviteUrl: "https://invertex-solutions-os.vercel.app/portal/convite/abc",
    provisionalPassword: "Inv-Abc123-Xy9",
  });
  assert.match(message, /Portal do Cliente/);
  assert.match(message, /portal\/convite\/abc/);
  assert.match(message, /cliente@empresa\.com\.br/);
  assert.match(message, /Senha provisória: Inv-Abc123-Xy9/);
  assert.match(message, /senha definitiva/);
});

test("gatilhos: Cakto confirmado identificado e contrato gerado", () => {
  assert.match(webhook, /provisionPortalAccess\(supabase/);
  assert.match(webhook, /state === "confirmado" && portalClientId/);
  assert.match(webhook, /origin: "cakto"/);
  assert.match(modules, /\/api\/portal\/provision/);
  assert.match(modules, /origin: "contrato"/);
});

test("senha provisória no Auth, e-mail real do Supabase, sem simular", () => {
  assert.match(provision, /inviteUserByEmail/);
  assert.match(provision, /signInWithOtp/);
  assert.match(provision, /updateUserById\(authUserId, \{\s+password,/);
  assert.match(provision, /portal_must_change_password: true/);
  assert.match(provision, /PORTAL_PROVISIONAL_PASSWORD_EMAIL_NOTE/);
  // Senha nunca gravada em tabela/log.
  assert.doesNotMatch(provision, /provisional_password:/);
  assert.doesNotMatch(migration, /provisional_password text/);
});

test("primeiro acesso obriga criar senha antes de abrir o portal", () => {
  assert.match(dashboardRoute, /must_change_password/);
  assert.match(clientModule, /Crie sua senha definitiva/);
  assert.match(clientModule, /\/api\/portal\/password/);
  assert.match(passwordRoute, /updateUserById\(auth\.user\.id, \{\s+password,/);
  assert.match(passwordRoute, /portal_mark_password_changed/);
  assert.match(migration, /must_change_password boolean/);
  assert.match(migration, /portal_mark_password_changed/);
  assert.match(migration, /provisional_password_issued_at is not null/);
});

test("aba Enviar acesso e login com senha provisória existem", () => {
  assert.match(adminModule, /Enviar acesso/);
  assert.match(adminModule, /Reenviar acesso \(novo link e senha\)/);
  assert.match(adminModule, /Copiar mensagem pronta/);
  assert.match(loginForm, /signInWithPassword/);
  assert.match(loginForm, /Senha provisória ou sua senha/);
});
