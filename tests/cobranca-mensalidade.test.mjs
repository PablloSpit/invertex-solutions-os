import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  billingIdentityKey, billingKindFor, billingReminderMessage,
  billingSourceKey, billingUrgency, billingWhatsappLink,
  dateInSaoPaulo, firstDueOn, monthlyCentsForService, nextDueOn,
  parseBillingReminderSettings, paymentLinkKeyForService,
} from "../src/lib/domain/billing-reminders.ts";
import { DEFAULT_PRICING } from "../src/lib/domain/pricing.ts";
import { NAV_ITEMS } from "../src/lib/navigation.ts";

test("primeira mensalidade 30 dias após a venda e recorrência +30", () => {
  assert.equal(firstDueOn("2026-12-26"), "2027-01-25");
  assert.equal(nextDueOn("2027-01-25"), "2027-02-24");
  assert.equal(firstDueOn("2026-01-31"), "2026-03-02");
  // Data da venda no fuso de São Paulo, não UTC.
  assert.equal(dateInSaoPaulo("2026-12-27T01:30:00.000Z"), "2026-12-26");
});

test("serviço liga valor oficial e chave do link da mensalidade", () => {
  assert.equal(monthlyCentsForService("otimizacao_google", DEFAULT_PRICING), 11700);
  assert.equal(monthlyCentsForService("fideliza", DEFAULT_PRICING), 9700);
  assert.equal(paymentLinkKeyForService("otimizacao_google"), "otimizacao-assinatura");
  assert.equal(paymentLinkKeyForService("fideliza"), "fideliza-assinatura");
});

test("identidade e chave do ciclo não duplicam entrada + assinatura", () => {
  const identity = billingIdentityKey({ clientId: "abc", email: "x@y.z" });
  assert.equal(identity, "cliente:abc");
  assert.equal(
    billingIdentityKey({ document: "12.345.678/0001-90" }),
    "doc:12345678000190");
  const key = billingSourceKey({
    seller: "pabllo", service: "fideliza", identityKey: identity,
    dueOn: "2027-01-25",
  });
  assert.equal(key, "cobranca:pabllo:fideliza:cliente:abc:2027-01-25");
});

test("urgência: vencido, hoje, próximos 7 dias, futuro e fechado", () => {
  const today = "2026-12-26";
  const at = (dueOn, status = "pendente") =>
    billingUrgency({ dueOn, status }, today);
  assert.equal(at("2026-12-25"), "vencido");
  assert.equal(at("2026-12-26"), "hoje");
  assert.equal(at("2027-01-02"), "proximo");
  assert.equal(at("2027-01-25"), "futuro");
  assert.equal(at("2026-12-20", "pago"), "fechado");
  assert.equal(at("2026-12-20", "cancelado"), "fechado");
});

test("mensagem pronta com link da mensalidade e WhatsApp do cliente", () => {
  const message = billingReminderMessage({
    customerName: "Maria Silva", service: "otimizacao_google",
    monthlyCents: 11700,
    paymentLink: "https://pay.cakto.com.br/arhixa5_1556037",
    senderName: "Pablo", kind: "cobranca",
  });
  assert.match(message, /Olá, Maria!/);
  assert.match(message, /Otimização Google/);
  assert.match(message.replace(/\u00a0/g, " "), /R\$ 117\/mês/);
  assert.match(message, /https:\/\/pay\.cakto\.com\.br\/arhixa5_1556037/);
  const link = billingWhatsappLink("(12) 98852-6733", message);
  assert.ok(link.startsWith("https://wa.me/5512988526733?text="));
  assert.equal(billingWhatsappLink("123", message), null);
});

test("sem link cadastrado a mensagem sai sem URL inventada", () => {
  const message = billingReminderMessage({
    customerName: null, service: "fideliza", monthlyCents: 9700,
    paymentLink: null, senderName: null, kind: "cobranca",
  });
  assert.doesNotMatch(message, /https?:\/\//);
});

test("Cakto cobrando sozinha transforma o lembrete em conferência", () => {
  assert.equal(billingKindFor(false), "cobranca");
  assert.equal(billingKindFor(true), "conferencia");
  assert.deepEqual(parseBillingReminderSettings(null),
    { caktoChargesAfter30Days: false });
  assert.deepEqual(
    parseBillingReminderSettings({ cakto_charges_after_30_days: true }),
    { caktoChargesAfter30Days: true });
  const message = billingReminderMessage({
    customerName: "João", service: "fideliza", monthlyCents: 9700,
    paymentLink: "https://pay.cakto.com.br/abc", senderName: "Pablo",
    kind: "conferencia",
  });
  assert.match(message, /automaticamente/);
  assert.doesNotMatch(message, /pay\.cakto/);
});

test("tela Cobranças no menu e migration 050 aditiva com RLS", () => {
  const item = NAV_ITEMS.find((i) => i.href === "/cobrancas");
  assert.equal(item?.label, "Cobranças");
  assert.equal(item?.module, "financeiro");
  const migration = readFileSync(
    "supabase/migrations/202612260050_lembrete_cobranca_mensalidade.sql",
    "utf8");
  assert.match(migration, /create table if not exists public\.billing_reminders/);
  assert.match(migration, /enable row level security/);
  assert.match(migration, /source_key text not null unique/);
  assert.doesNotMatch(migration, /drop table|delete from/i);
});

test("webhook agenda lembrete e baixa na renovação (fail-soft)", () => {
  const route = readFileSync("src/app/api/webhooks/cakto/route.ts", "utf8");
  assert.match(route, /syncBillingReminderFromCakto/);
  const helper = readFileSync("src/lib/server/billingReminders.ts", "utf8");
  assert.match(helper, /aguardando migration 050/);
  assert.match(helper, /lembrete já existia/);
});

test("push de cobrança: payload celular/desktop e disparo deduplicado", async () => {
  const { billingDuePayload, deviceLabelFromUserAgent } =
    await import("../src/lib/domain/notifications.ts");
  const payload = billingDuePayload({
    reminderId: "r1", customerName: "Maria Silva",
    serviceLabel: "Otimização Google", monthlyCents: 11700,
    dueOn: "2027-01-25", timing: "hoje", kind: "cobranca",
  });
  assert.equal(payload.type, "cobranca_mensalidade");
  assert.equal(payload.url, "/cobrancas");
  assert.match(payload.title, /Cobrar mensalidade — Maria Silva/);
  assert.match(payload.body.replace(/\u00a0/g, " "), /R\$ 117,00\/mês vence hoje \(25\/01\/2027\)/);
  const conferencia = billingDuePayload({
    reminderId: "r1", customerName: "Maria", serviceLabel: "Fideliza",
    monthlyCents: 9700, dueOn: "2027-01-25", timing: "amanha",
    kind: "conferencia",
  });
  assert.match(conferencia.title, /Conferir mensalidade/);
  assert.match(conferencia.body, /só confira se caiu/);
  // Desktop/notebook é aparelho de push igual ao celular.
  assert.equal(
    deviceLabelFromUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"),
    "Windows (desktop/notebook)");
  assert.equal(
    deviceLabelFromUserAgent("Mozilla/5.0 (Linux; Android 14)"),
    "Celular Android");
  const server = readFileSync("src/lib/server/pushNotifications.ts", "utf8");
  assert.match(server, /notifyDueBillingReminders/);
  assert.match(server, /aguardando a migration 050/);
  const cron = readFileSync(
    "src/app/api/cron/scheduled-searches/route.ts", "utf8");
  assert.match(cron, /notifyDueBillingReminders/);
  const card = readFileSync("src/components/NotificationsCard.tsx", "utf8");
  assert.match(card, /Ativar notificações neste computador/);
  assert.match(card, /cobrança de mensalidade/);
});

test("Conexões IA pronta para registrar, sem conectar", async () => {
  const { parseAiConnections, DEFAULT_AI_CONNECTIONS } =
    await import("../src/lib/domain/agentBridge.ts");
  const defaults = parseAiConnections(null);
  assert.equal(defaults.muse.role, "Orquestra e confere");
  assert.equal(defaults.claude_code.role, "Implementa (código)");
  assert.equal(defaults.claude_code.status, "assinatura_paga");
  assert.equal(defaults.codex.role, "Revisa");
  assert.equal(DEFAULT_AI_CONNECTIONS.claude_code.status, "assinatura_paga");
  const edited = parseAiConnections({
    claude_code: { role: "Implementa e testa", status: "conectado", note: "ok" },
    codex: { status: "invalido" },
  });
  assert.equal(edited.claude_code.role, "Implementa e testa");
  assert.equal(edited.claude_code.status, "conectado");
  assert.equal(edited.codex.status, "preparado");
  const users = readFileSync("src/components/modules/UsersModule.tsx", "utf8");
  assert.match(users, /Salvar registro das IAs/);
  assert.match(users, /Salvar aqui não conecta/);
});
