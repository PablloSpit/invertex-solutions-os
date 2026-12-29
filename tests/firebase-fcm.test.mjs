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
  // Tipo da Central vira tipo interno (ícone/som); inválido cai em aviso.
  assert.equal(validateBroadcast({ title: "Oi", body: "T", type: "whatsapp_ia" }).value.type, "whatsapp_ia");
  assert.equal(validateBroadcast({ title: "Oi", body: "T", type: "cobranca" }).value.type, "cobranca_mensalidade");
  assert.equal(validateBroadcast({ title: "Oi", body: "T", type: "contrato" }).value.type, "contrato");
  assert.equal(validateBroadcast({ title: "Oi", body: "T", type: "lixo" }).value.type, "aviso");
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

test("erro do Firebase vira aviso curto em português, sem segredo", async () => {
  const { fcmErrorMessage } = await import("../src/lib/domain/fcm.ts");
  assert.match(fcmErrorMessage(404, "UNREGISTERED"), /token deste aparelho/);
  assert.match(fcmErrorMessage(403, "SENDER_ID_MISMATCH"), /não confere/);
  assert.match(fcmErrorMessage(503, "UNAVAILABLE"), /indisponível/);
  assert.doesNotMatch(fcmErrorMessage(400, "INVALID_ARGUMENT"), /private_key|BEGIN/);
});

test("log de push aceita todos os tipos e não bloqueia o envio", () => {
  const migration = read("supabase/migrations/202612280073_push_log_tipos.sql");
  for (const type of ["aviso", "whatsapp_ia", "lead_followup",
    "pagamento_cakto", "cobranca_mensalidade", "oferta_escalando"]) {
    assert.match(migration, new RegExp(`'${type}'`));
  }
  const sender = read("src/lib/server/pushNotifications.ts");
  assert.match(sender, /23514/);
  assert.match(sender, /fcmFailed/);
  const route = read("src/app/api/notifications/fcm/route.ts");
  assert.match(route, /fcm_sent: result\.fcmSent/);
  assert.doesNotMatch(route, /fcm_sent: 0, fcm_failed: 0/);
});

test("lista de integrações mostra o estado real do Firebase", () => {
  const settings = read("src/components/modules/SettingsModule.tsx");
  assert.match(settings, /firebase-fcm" && fcmStatus/);
});

test("FCM só-dados: sem campo notification, aviso não sai em branco", () => {
  // Defeito 28/12 22:32: android.notification sem título/corpo fazia o
  // Android exibir aviso em branco e o serviço do APK nem era chamado.
  const sender = read("src/lib/server/fcm.ts");
  assert.doesNotMatch(sender, /notification:\s*\{/);
  assert.match(sender, /android: \{ priority: "high" \}/);
  assert.match(sender, /data: \{ id: eventKey, title: payload\.title, body: payload\.body/);
  // Busca do APK: aviso manual (broadcast:) fura o silêncio igual ao FCM
  // e devolve o mesmo id para não duplicar.
  const apk = read("src/app/api/notifications/apk/route.ts");
  assert.match(apk, /startsWith\("broadcast:"\)/);
  assert.match(apk, /eventKey: row\.event_key/);
  // Android: resumo nomeia o grupo e id é a chave do fato nos dois caminhos.
  const icons = read("android/src/br/com/invertex/whatsapp/NotificationIcons.java");
  assert.match(icons, /setBigContentTitle\(groupTitle\(type\)\)/);
  assert.match(icons, /"WhatsApp IA" : "InVertex Solutions"/);
  const service = read("android/src-fcm/br/com/invertex/whatsapp/InVertexMessagingService.java");
  assert.match(service, /getData\(\)\.get\("id"\)/);
  const poll = read("android/src/br/com/invertex/whatsapp/NotificationPollReceiver.java");
  assert.match(poll, /optString\("eventKey"/);
});
