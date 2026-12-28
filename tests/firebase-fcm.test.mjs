import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  fcmStatus, fcmTokenGone, validateBroadcast, validateFcmToken,
} from "../src/lib/domain/fcm.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("estado do Firebase é honesto sem credencial", () => {
  assert.equal(fcmStatus({ enabled: true, hasProjectId: false, hasServiceAccount: false }),
    "pendente de configuração");
  assert.equal(fcmStatus({ enabled: true, hasProjectId: true, hasServiceAccount: false }),
    "incompleto");
  assert.equal(fcmStatus({ enabled: false, hasProjectId: true, hasServiceAccount: true }),
    "desativado");
  assert.equal(fcmStatus({ enabled: true, hasProjectId: true, hasServiceAccount: true }),
    "ativo");
});

test("token FCM e Central validam entrada", () => {
  assert.equal(validateFcmToken({ token: "abc:DEF-123_456.789xyz" }).ok, true);
  assert.equal(validateFcmToken({ token: "curto" }).ok, false);
  assert.equal(validateBroadcast({ title: "Oi", body: "Texto", audience: "socios" }).ok, true);
  assert.equal(validateBroadcast({ title: "", body: "Texto" }).ok, false);
  assert.equal(validateBroadcast(
    { title: "Oi", body: "Texto", audience: "usuarios", profileIds: [] }).ok, false);
  const external = validateBroadcast(
    { title: "Oi", body: "Texto", link: "https://exemplo.com" });
  assert.equal(external.ok && external.value.link, "/dashboard");
});

test("token morto do FCM é removido, erro comum não", () => {
  assert.equal(fcmTokenGone(404, "UNREGISTERED"), true);
  assert.equal(fcmTokenGone(400, "INVALID_ARGUMENT"), true);
  assert.equal(fcmTokenGone(500, "INTERNAL"), false);
});

test("credencial privada só no servidor, nunca no frontend/APK", () => {
  for (const path of [
    "src/components/FirebaseCard.tsx",
    "src/lib/client/pushClient.ts",
    "android/src/br/com/invertex/whatsapp/PanelActivity.java",
  ]) {
    assert.doesNotMatch(read(path), /SERVICE_ACCOUNT|private_key/);
  }
  assert.match(read("src/lib/server/fcm.ts"), /FIREBASE_SERVICE_ACCOUNT_JSON/);
});

test("FCM entra na estrutura existente, sem segundo painel", () => {
  assert.match(read("src/lib/domain/integrations.ts"), /firebase-fcm/);
  assert.match(read("src/components/modules/SettingsModule.tsx"), /FirebaseCard/);
  assert.match(read("src/lib/server/pushNotifications.ts"), /sendFcm/);
  assert.match(read("src/app/api/notifications/fcm/route.ts"), /admin_master|isMaster/);
});
