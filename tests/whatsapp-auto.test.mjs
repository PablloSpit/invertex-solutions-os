import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  DEFAULT_WHATSAPP_SETTINGS, canOfferNfcOrFideliza, clampTemperature,
  normalizeTags, temperatureLabel, whatsappPanelCounts,
  whatsappReplyMode, whatsappSessionExpired, whatsappSessionExpiresAt,
} from "../src/lib/domain/whatsapp-auto.ts";
import { NAV_ITEMS } from "../src/lib/navigation.ts";
import { TOUR_TEXT_BY_HREF } from "../src/lib/domain/guided-tour.ts";

test("sessão vence em 90 dias corridos", () => {
  assert.equal(
    whatsappSessionExpiresAt("2026-12-27T12:00:00.000Z"),
    "2027-03-27T12:00:00.000Z");
  assert.equal(whatsappSessionExpired(
    "2027-03-27T12:00:00.000Z", "2027-03-27T12:00:00.000Z"), true);
  assert.equal(whatsappSessionExpired(
    "2027-03-27T12:00:00.000Z", "2027-03-26T12:00:00.000Z"), false);
  assert.equal(whatsappSessionExpired(null, "2027-03-27T12:00:00.000Z"),
    false);
});

test("temperatura sempre entre 0 e 10", () => {
  assert.equal(clampTemperature(-3), 0);
  assert.equal(clampTemperature(14), 10);
  assert.equal(clampTemperature(7.6), 8);
  assert.equal(clampTemperature("x"), 0);
  assert.equal(temperatureLabel(9), "Quente");
  assert.equal(temperatureLabel(5), "Morno");
  assert.equal(temperatureLabel(2), "Frio");
});

test("etiquetas só as oficiais, sem repetição", () => {
  assert.deepEqual(
    normalizeTags(["fechado", "quente", "quente", "inventada"]),
    ["quente", "fechado"]);
  assert.deepEqual(normalizeTags(null), []);
});

test("Fideliza e placa NFC só nas duas cidades", () => {
  assert.equal(canOfferNfcOrFideliza("São José dos Campos"), true);
  assert.equal(canOfferNfcOrFideliza(" jacareí "), true);
  assert.equal(canOfferNfcOrFideliza("Taubaté"), false);
  assert.equal(canOfferNfcOrFideliza(null), false);
});

test("piloto ligado por padrão; emergência e assumir pausam", () => {
  assert.equal(DEFAULT_WHATSAPP_SETTINGS.pilotApproval, true);
  assert.equal(DEFAULT_WHATSAPP_SETTINGS.delaySeconds, 60);
  const base = {
    settings: DEFAULT_WHATSAPP_SETTINGS,
    humanTakeover: false, resolved: false, stage: "interessado",
  };
  assert.equal(whatsappReplyMode(base), "sugerir");
  assert.equal(whatsappReplyMode({
    ...base,
    settings: { ...DEFAULT_WHATSAPP_SETTINGS, pilotApproval: false },
  }), "automatico");
  assert.equal(whatsappReplyMode({ ...base, humanTakeover: true }),
    "pausado");
  assert.equal(whatsappReplyMode({
    ...base,
    settings: { ...DEFAULT_WHATSAPP_SETTINGS, emergencyPaused: true },
  }), "pausado");
  assert.equal(whatsappReplyMode({ ...base, stage: "bloqueado" }),
    "pausado");
});

test("painel conta só conversa real aberta", () => {
  const counts = whatsappPanelCounts([
    { stage: "interessado", temperature: 9, tags: ["quente"],
      humanTakeover: false, resolved: false, waitingOwner: true,
      waitingClient: false, closedToday: false },
    { stage: "qualificando", temperature: 4, tags: [],
      humanTakeover: false, resolved: false, waitingOwner: false,
      waitingClient: true, closedToday: false },
    { stage: "fechado", temperature: 10, tags: ["fechado"],
      humanTakeover: false, resolved: true, waitingOwner: false,
      waitingClient: false, closedToday: true },
    { stage: "recusado", temperature: 0, tags: [],
      humanTakeover: false, resolved: false, waitingOwner: true,
      waitingClient: false, closedToday: false },
  ]);
  assert.deepEqual(counts, {
    active: 2, waitingOwner: 1, waitingClient: 1, salesToday: 1,
  });
  assert.deepEqual(whatsappPanelCounts([]), {
    active: 0, waitingOwner: 0, waitingClient: 0, salesToday: 0,
  });
});

test("aba no menu Comercial com texto no tour", () => {
  const item = NAV_ITEMS.find((i) => i.href === "/whatsapp-auto");
  assert.ok(item);
  assert.equal(item.label, "WhatsApp Auto");
  assert.equal(item.group, "Comercial");
  assert.ok(TOUR_TEXT_BY_HREF["/whatsapp-auto"]?.length > 40);
});

test("migration 056: tabelas por dono com RLS, sem simular conexão", () => {
  const sql = readFileSync(new URL(
    "../supabase/migrations/202612270056_whatsapp_auto_fase1.sql",
    import.meta.url), "utf8");
  for (const table of ["whatsapp_sessions", "whatsapp_conversations",
    "whatsapp_messages", "whatsapp_settings", "whatsapp_audio_bank",
    "whatsapp_audit"]) {
    assert.match(sql, new RegExp(`create table if not exists public\\.${table}`));
    assert.match(sql, new RegExp(
      `alter table public\\.${table} enable row level security`));
  }
  assert.match(sql, /owner_profile_id = auth\.uid\(\)/);
  assert.match(sql, /pilot_approval boolean not null default true/);
  assert.match(sql, /temperature between 0 and 10/);
  assert.doesNotMatch(sql, /drop table|delete from/i);
});
