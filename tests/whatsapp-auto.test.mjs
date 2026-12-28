import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  DEFAULT_WHATSAPP_SETTINGS, canOfferNfcOrFideliza, clampTemperature,
  normalizeTags, parseWhatsappSyncBatch, parseWhatsappWorkerEvent, temperatureLabel, whatsappFileError, whatsappFileKind, whatsappLinkKind,
  whatsappPanelCounts, whatsappQrValido, whatsappReplyMode,
  DEFAULT_WHATSAPP_SCRIPTS, normalizeWhatsappScripts, whatsappSimReply,
} from "../src/lib/domain/whatsapp-auto.ts";
import { qrMatrix, qrSvg } from "../src/lib/domain/qr-code.ts";
import { NAV_ITEMS } from "../src/lib/navigation.ts";
import { TOUR_TEXT_BY_HREF } from "../src/lib/domain/guided-tour.ts";

test("conexão sem prazo: nada vence sozinho", () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  assert.match(read("../src/app/api/whatsapp-auto/worker/route.ts"),
    /expires_at: null/);
  for (const path of ["../src/components/WhatsappFloating.tsx",
    "../src/components/modules/WhatsappAutoModule.tsx"]) {
    assert.doesNotMatch(read(path), /90 dias|SessionExpired/);
  }
});

test("painel: tela cheia no celular e segurar abre etiquetas", () => {
  const src = readFileSync(new URL(
    "../src/components/WhatsappFloating.tsx", import.meta.url), "utf8");
  assert.match(src, /innerWidth <= MOBILE_MAX \? "full" : "panel"/);
  assert.match(src, /onContextMenu/);
  assert.match(src, /db\.toggleSystemTag\(/);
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

test("evento do worker: QR, conectado, desconectado e mensagem validados", () => {
  const now = "2026-12-27T20:00:00.000Z";
  const qr = parseWhatsappWorkerEvent(
    { type: "qr", qrCode: "2@abc", qrTtlSeconds: 60 }, now);
  assert.equal(qr.event.type, "qr");
  assert.equal(qr.event.qrExpiresAt, "2026-12-27T20:01:00.000Z");
  assert.ok(parseWhatsappWorkerEvent({ type: "qr", qrCode: "" }, now).error);
  assert.deepEqual(
    parseWhatsappWorkerEvent(
      { type: "conectado", phone: "+55 (12) 98852-6733" }, now).event,
    { type: "conectado", slot: 1, phone: "5512988526733" });
  assert.deepEqual(
    parseWhatsappWorkerEvent({ type: "desconectado" }, now).event,
    { type: "desconectado", slot: 1 });
  const msg = parseWhatsappWorkerEvent({
    type: "mensagem", phone: "5512999998888", name: "Loja X",
    kind: "audio", body: null, transcription: "quanto custa?",
    externalId: "ABC123",
  }, now);
  assert.equal(msg.event.kind, "audio");
  assert.equal(msg.event.transcription, "quanto custa?");
  assert.ok(parseWhatsappWorkerEvent(
    { type: "mensagem", phone: "123" }, now).error);
  assert.ok(parseWhatsappWorkerEvent({ type: "inventado" }, now).error);
  assert.ok(parseWhatsappWorkerEvent(null, now).error);
});

test("QR da aba só aparece dentro da validade", () => {
  assert.equal(whatsappQrValido("2@abc", "2026-12-27T20:01:00.000Z",
    "2026-12-27T20:00:30.000Z"), true);
  assert.equal(whatsappQrValido("2@abc", "2026-12-27T20:01:00.000Z",
    "2026-12-27T20:01:00.000Z"), false);
  assert.equal(whatsappQrValido(null, null, "2026-12-27T20:00:00.000Z"),
    false);
});

test("QR longo do WhatsApp cabe no gerador próprio da aba", () => {
  const payload = `2@${"aB3dEf6h".repeat(40)},${"x".repeat(44)}`;
  const matrix = qrMatrix(payload);
  assert.ok(matrix.version > 10);
  assert.match(qrSvg(payload, "QR WhatsApp"), /<svg/);
});

test("migration 057 aditiva: qr_code e qr_expires_at na sessão", () => {
  const sql = readFileSync(new URL(
    "../supabase/migrations/202612270057_whatsapp_auto_qr_na_aba.sql",
    import.meta.url), "utf8");
  assert.match(sql, /add column if not exists qr_code text/);
  assert.match(sql, /add column if not exists qr_expires_at timestamptz/);
  assert.doesNotMatch(sql, /drop table|delete from|drop column/i);
});

test("API ponte exige chave de agente e dono vem da chave", () => {
  const route = readFileSync(new URL(
    "../src/app/api/whatsapp-auto/worker/route.ts", import.meta.url), "utf8");
  assert.match(route, /authenticateAgent\(request\)/);
  assert.match(route, /requireAgentScope\(auth\.agent, "tasks:work"\)/);
  assert.match(route, /const owner = auth\.agent\.profileId/);
  assert.doesNotMatch(route, /sendMessage|sendText/);
  const proxy = readFileSync(new URL("../src/proxy.ts", import.meta.url), "utf8");
  assert.match(proxy, /"\/api\/whatsapp-auto\/worker"/);
});

test("worker ponte lê chave de arquivo local e não envia mensagem", () => {
  const worker = readFileSync(new URL(
    "../worker/whatsapp-auto/src/index.mjs", import.meta.url), "utf8");
  assert.match(worker, /WHATSAPP_BRIDGE_URL/);
  assert.match(worker, /WHATSAPP_AGENT_KEY_FILE/);
  assert.match(worker, /readFileSync\(keyFile/);
  const bridge = worker.slice(worker.indexOf("function bridgePoster"),
    worker.indexOf("async function localTestMain"));
  assert.doesNotMatch(bridge, /console\.log\(.*key|log\(.*\$\{key/);
});

test("scripts guiados: padrão por produto e normalização", () => {
  assert.match(DEFAULT_WHATSAPP_SCRIPTS.otimizacao.oferta, /R\$ 297/);
  assert.match(DEFAULT_WHATSAPP_SCRIPTS.nfc_fideliza.qualificacao,
    /São José dos Campos e Jacareí/);
  const n = normalizeWhatsappScripts(
    { sites: { abertura: "Minha abertura" } });
  assert.equal(n.sites.abertura, "Minha abertura");
  assert.equal(n.sites.oferta, DEFAULT_WHATSAPP_SCRIPTS.sites.oferta);
});

test("simulação: preço só depois da apresentação", () => {
  const profile = { product: "sites", niche: "loja", city: "Jacareí",
    pain: "sem site", objection: "" };
  const state = { stage: "novo", temperature: 5, nextAction: "",
    presented: false, priced: false };
  const first = whatsappSimReply(profile, DEFAULT_WHATSAPP_SCRIPTS,
    state, "Quanto custa?");
  assert.equal(first.state.presented, true);
  assert.equal(first.state.priced, false);
  const second = whatsappSimReply(profile, DEFAULT_WHATSAPP_SCRIPTS,
    first.state, "Quanto custa?");
  assert.equal(second.state.priced, true);
  const robot = whatsappSimReply(profile, DEFAULT_WHATSAPP_SCRIPTS,
    second.state, "Isso é robô?");
  assert.match(robot.state.nextAction, /áudio próprio/);
});

test("migration 058 aditiva: scripts jsonb", () => {
  const sql = readFileSync(new URL(
    "../supabase/migrations/202612270058_whatsapp_auto_scripts.sql",
    import.meta.url), "utf8");
  assert.match(sql, /add column if not exists scripts jsonb/);
  assert.doesNotMatch(sql, /drop table|delete from|drop column/i);
});

test("sincronização do painel: grupo e @lid recusados, fromMe e recibo entram", () => {
  const now = "2026-12-27T20:00:00.000Z";
  const { batch, error } = parseWhatsappSyncBatch({
    type: "sincronizar",
    chats: [
      { jid: "5511999999999@s.whatsapp.net", name: "Cliente",
        unreadCount: 3, lastMessageAt: "2026-12-27T19:00:00.000Z",
        avatarUrl: "https://pps.whatsapp.net/foto.jpg" },
      { jid: "120207123456@g.us", name: "Grupo da família",
        unreadCount: 1 },
      { jid: "status@broadcast", name: "Status" },
      { jid: "123456789012345@lid", name: "Duplicada" },
    ],
    messages: [
      { jid: "120207123456@g.us", externalId: "A1", fromMe: false,
        kind: "texto", body: "oi", sentAt: "2026-12-27T19:01:00.000Z",
        participantName: "Rafaela", participantPhone: "5511988887777" },
      { jid: "5511999999999@s.whatsapp.net", externalId: "A2",
        fromMe: true, realtime: true, kind: "texto", body: "resposta minha",
        sentAt: "2026-12-27T19:02:00.000Z" },
    ],
    receipts: [{ externalId: "A2", status: "lida",
      at: "2026-12-27T19:03:00.000Z" }],
  }, now);
  assert.equal(error, undefined);
  assert.equal(batch.chats.length, 1);
  assert.equal(batch.chats[0].isGroup, false);
  assert.equal(batch.chats[0].avatarUrl,
    "https://pps.whatsapp.net/foto.jpg");
  assert.equal(batch.messages.length, 1);
  assert.equal(batch.messages[0].fromMe, true);
  assert.equal(batch.receipts[0].status, "lida");
  assert.equal(parseWhatsappSyncBatch({
    type: "sincronizar", chats: [], messages: [],
    receipts: [{ externalId: "A3", status: "apagada" }],
  }).batch.receipts[0].status, "apagada");
  assert.ok(parseWhatsappSyncBatch(
    { type: "sincronizar", chats: [], messages: [] }, now).error);
  assert.ok(parseWhatsappSyncBatch({
    type: "sincronizar",
    messages: Array.from({ length: 201 }, () => ({})),
  }, now).error);
});

test("migration 059: painel completo aditivo, sem apagar", () => {
  const sql = readFileSync(new URL(
    "../supabase/migrations/202612270059_whatsapp_auto_painel_completo.sql",
    import.meta.url), "utf8");
  for (const col of ["external_jid", "is_group", "unread_count",
    "last_message_preview", "sent_at", "participant_name", "read_at"]) {
    assert.match(sql, new RegExp(`add column if not exists ${col}`));
  }
  assert.match(sql, /whatsapp_messages_external_idx/);
  assert.doesNotMatch(sql, /drop table|delete from/i);
});

test("flutuante: desconectado conecta via QR, conectado mostra conversas", () => {
  const src = readFileSync(new URL(
    "../src/components/WhatsappFloating.tsx", import.meta.url), "utf8");
  assert.match(src, /WhatsApp IA/);
  assert.match(src, /Conectar WhatsApp via QR Code/);
  assert.match(src, /requestConnection\(slot\)/);
  assert.match(src, /whatsappQrValido/);
  assert.match(src, /qrSvg\(qrCode/);
  assert.match(src, /!connected \? \(/);
});

test("link de referência entra, spam de terceiro é ignorado", () => {
  assert.equal(whatsappLinkKind(
    "gostei desse visual https://exemplo.com/site"), "referencia");
  assert.equal(whatsappLinkKind(
    "cadastre-se e ganhe https://spam.example"), "ignorar");
  assert.equal(whatsappLinkKind("sem link"), null);
});

test("arquivo da conversa: tipo, tamanho e formato aceitos", () => {
  assert.equal(whatsappFileKind("image/png"), "imagem");
  assert.equal(whatsappFileKind("audio/mp4"), "audio");
  assert.equal(whatsappFileKind("video/mp4"), "documento");
  assert.equal(whatsappFileError({ size: 10, type: "application/pdf" }), null);
  assert.match(whatsappFileError({ size: 0, type: "application/pdf" }), /vazio/);
  assert.match(whatsappFileError({ size: 17 * 1024 * 1024, type: "image/png" }), /16 MB/);
  assert.match(whatsappFileError({ size: 10, type: "text/html" }), /não pode/);
});
