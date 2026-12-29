import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  isInVertexApk, parseApkSince, validateApkDevice,
} from "../src/lib/domain/notifications.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("APK detectado pelo user agent, navegador comum não", () => {
  assert.equal(isInVertexApk("Mozilla/5.0 InVertexApp/2.9 Android"), true);
  assert.equal(isInVertexApk("Mozilla/5.0 Chrome/140 Android"), false);
  assert.equal(isInVertexApk(null), false);
});

test("registro de aparelho do APK valida id e rótulo", () => {
  assert.deepEqual(
    validateApkDevice({ deviceId: "abc-123_XYZ" }),
    { ok: true, value: { deviceId: "abc-123_XYZ", deviceLabel: "Celular Android (app)" } },
  );
  assert.equal(validateApkDevice({ deviceId: "curto" }).ok, false);
  assert.equal(validateApkDevice({ deviceId: "tem espaço aqui!" }).ok, false);
  assert.equal(validateApkDevice(null).ok, false);
});

test("cursor since só aceita ISO válido", () => {
  assert.equal(parseApkSince("2026-12-28T20:00:00.000Z"), "2026-12-28T20:00:00.000Z");
  assert.equal(parseApkSince("ontem"), null);
  assert.equal(parseApkSince(null), null);
});

test("tela ativa dentro do app, sem mandar para o Chrome", () => {
  const client = read("src/lib/client/pushClient.ts");
  assert.doesNotMatch(client, /ative os avisos pelo Chrome/);
  assert.match(client, /setNotificationsEnabled\?\.\(true, apkDeviceId\(\)\)/);
  assert.match(client, /\/api\/notifications\/apk/);
  const prompt = read("src/components/NotificationPrompt.tsx");
  assert.doesNotMatch(prompt, /ative também pelo Chrome/);
});

test("aviso persiste na central mesmo sem VAPID (APK recebe pela busca)", () => {
  const server = read("src/lib/server/pushNotifications.ts");
  const insertAt = server.indexOf('from("notifications").insert');
  const vapidAt = server.indexOf("if (!config) {");
  assert.ok(insertAt > 0 && vapidAt > insertAt);
});

test("APK 2.12 com FCM, busca nativa e versão pública alinhadas", () => {
  const manifest = read("android/AndroidManifest.xml");
  assert.match(manifest, /versionCode="14"/);
  assert.match(manifest, /versionName="2\.12"/);
  assert.match(manifest, /NotificationPollReceiver/);
  assert.match(manifest, /InVertexMessagingService/);
  assert.match(manifest, /com\.google\.firebase\.MESSAGING_EVENT/);
  const version = read("src/app/api/app-version/route.ts");
  // Temporário 28/12/2026: download ainda serve 2.11 (limite Hobby);
  // anunciar 2.12 gerava loop do pop-up. Voltar p/ 14/"2.12" no redeploy.
  assert.match(version, /versionCode: 13, versionName: "2.11"/);
  const receiver = read(
    "android/src/br/com/invertex/whatsapp/NotificationPollReceiver.java");
  assert.match(receiver, /\/api\/notifications\/apk/);
  assert.match(receiver, /setInexactRepeating/);
});
