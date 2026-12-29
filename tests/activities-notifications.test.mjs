import assert from "node:assert/strict";
import test from "node:test";
import {
  activityActionLabel, activityEntityLabel, fromAuditLog, fromAuthAttempt,
  fromLeadEvent, fromLoyaltyAudit, fromPushLog, mergeActivities,
  moduleForEntity, sanitizeActivityDetail,
} from "../src/lib/domain/activities.ts";
import {
  bellToNotificationRow, missingNotificationRows, rowToCenterNotification,
  sortCenterNotifications, unreadCount,
} from "../src/lib/domain/notification-center.ts";

test("atividades: fontes reais normalizadas numa visão única", () => {
  const items = mergeActivities([
    fromAuditLog({
      id: "1", actor_profile: "p1", action: "lead.aprovado", entity: "lead",
      entity_id: "l1", detail: { lote: "b1" }, created_at: "2026-12-24T10:00:00Z",
    }),
    fromLoyaltyAudit({
      id: "2", merchant_id: "m1", actor_user_id: "p1",
      action: "merchant.deleted", entity: "merchant", entity_id: "m1",
      detail: {}, created_at: "2026-12-24T11:00:00Z",
    }),
    fromLeadEvent({
      id: "3", lead_id: "l1", event_type: "respondeu", channel: "whatsapp",
      actor_profile: "p2", detail: {}, created_at: "2026-12-24T09:00:00Z",
    }),
    fromAuthAttempt({
      id: "4", email: "x@exemplo.com", method: "google", reason: "sem_convite",
      created_at: "2026-12-24T08:00:00Z",
    }),
    fromPushLog({
      id: "5", event_type: "venda", title: "Venda fechada", sent_count: 2,
      created_at: "2026-12-24T12:00:00Z",
    }),
  ]);
  assert.equal(items.length, 5);
  assert.equal(items[0].source, "push_notification_log");
  assert.equal(items.find((i) => i.source === "loyalty_audit_logs")?.module, "fideliza");
  assert.equal(items.find((i) => i.source === "auth_attempts")?.result, "erro");
  // IP/user-agent não entram na visão unificada.
  assert.ok(!JSON.stringify(items).includes("user_agent"));
});

test("atividades: filtros por módulo, ação, autor e período", () => {
  const items = [
    fromAuditLog({
      id: "1", actor_profile: "p1", action: "contrato.fechado",
      entity: "contract", entity_id: "c1", detail: {},
      created_at: "2026-12-20T10:00:00Z",
    }),
    fromAuditLog({
      id: "2", actor_profile: "p2", action: "lead.aprovado", entity: "lead",
      entity_id: "l1", detail: {}, created_at: "2026-12-24T10:00:00Z",
    }),
  ];
  assert.equal(mergeActivities(items, { module: "contratos" }).length, 1);
  assert.equal(mergeActivities(items, { action: "aprovado" }).length, 1);
  assert.equal(mergeActivities(items, { actorId: "p2" }).length, 1);
  assert.equal(
    mergeActivities(items, { from: "2026-12-23T00:00:00Z" }).length, 1);
  assert.equal(
    mergeActivities(items, { to: "2026-12-21T00:00:00Z" }).length, 1);
});

test("metadado sensível nunca aparece na auditoria", () => {
  const clean = sanitizeActivityDetail({
    token: "abc", senha: "x", api_key: "y", lote: "b1",
    aninhado: { authorization: "Bearer z", ok: 1 },
  });
  assert.deepEqual(clean, { lote: "b1", aninhado: { ok: 1 } });
});

test("notificações: materialização idempotente por event_key", () => {
  const derived = [
    { id: "lote:b1:3", kind: "lote_pronto", title: "Lote pronto",
      detail: "3 leads", href: "/buscar", count: 3 },
    { id: "respondeu:l1:respondeu", kind: "lead_respondeu",
      title: "Padaria respondeu", detail: "Abra a ficha",
      href: "/leads", count: 1 },
  ];
  const missing = missingNotificationRows(
    derived, new Set(["lote:b1:3"]), "perfil-1");
  assert.equal(missing.length, 1);
  assert.equal(missing[0].event_key, "respondeu:l1:respondeu");
  assert.equal(missing[0].profile_id, "perfil-1");
  const row = bellToNotificationRow(derived[0], "perfil-1");
  assert.equal(row.link, "/buscar");
});

test("notificações: não lidas primeiro e contagem certa", () => {
  const items = sortCenterNotifications([
    rowToCenterNotification({
      id: "1", kind: "venda", title: "Venda", body: "", link: "/financeiro",
      event_key: "venda:1", read_at: "2026-12-24T12:00:00Z",
      created_at: "2026-12-24T11:00:00Z",
    }),
    rowToCenterNotification({
      id: "2", kind: "lote_pronto", title: "Lote", body: "", link: "/buscar",
      event_key: "lote:1", read_at: null, created_at: "2026-12-24T10:00:00Z",
    }),
  ]);
  assert.equal(items[0].id, "2");
  assert.equal(unreadCount(items), 1);
});

test("auditoria: ações e entidades exibidas em pt-BR, filtro aceita o rótulo", () => {
  assert.equal(activityActionLabel("member.deleted"),
    "Cliente do programa excluído");
  assert.equal(activityActionLabel("update"), "Registro atualizado");
  assert.equal(activityEntityLabel("search_batches"), "Lote de busca");
  assert.equal(moduleForEntity("search_batches"), "buscar");
  const items = [fromAuditLog({
    id: "9", actor_profile: "p1", action: "member.deleted",
    entity: "loyalty_member", entity_id: "m9", detail: {},
    created_at: "2026-12-24T12:00:00Z",
  })];
  assert.equal(mergeActivities(items, { action: "excluído" }).length, 1);
  assert.equal(mergeActivities(items, { action: "member.deleted" }).length, 1);
});

test("limpar notificações: só as próprias, com confirmação, sem voltar", async () => {
  const { readFileSync } = await import("node:fs");
  const api = readFileSync("src/app/api/notifications/route.ts", "utf8");
  assert.match(api, /body\.clear/);
  assert.match(api, /cleared_at: readAt/);
  assert.match(api, /\.eq\("profile_id", profile\.id\)\.is\("cleared_at", null\)/);
  const bell = readFileSync("src/components/NotificationBell.tsx", "utf8");
  assert.match(bell, /Limpar notificações/);
  assert.match(bell, /Limpar todas as suas notificações\?/);
  const migration = readFileSync(
    "supabase/migrations/202612280076_notifications_cleared.sql", "utf8");
  assert.match(migration, /add column if not exists cleared_at/);
});
