import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  WHATSAPP_VIDEO_BANK_MAX_BYTES, WHATSAPP_VIDEO_CATEGORY_SUGGESTIONS,
  whatsappBankVideoError, whatsappBankVideoFileMime,
  whatsappBankVideoMime, whatsappBankVideoSignatureError,
  whatsappVideoSendPlan,
} from "../src/lib/domain/whatsapp-video-bank.ts";
import {
  DEFAULT_WHATSAPP_AI_COMMAND, WHATSAPP_COMMANDERS,
  normalizeWhatsappAiCommand, whatsappMediaRuleDecision,
  whatsappTextNeedsApproval,
} from "../src/lib/domain/whatsapp-ai-command.ts";
import { outgoingContent } from "../worker/whatsapp-auto/src/rules.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const MB = 1024 * 1024;
const ascii = (text) => [...text].map((c) => c.charCodeAt(0));
const head = (bytes) => new Uint8Array(bytes);

test("formatos aceitos: mp4/mov/webm/mkv/avi/m4v/3gp/mpeg/mpg/wmv/flv/ogv/ts/mts", () => {
  for (const [type, name] of [
    ["video/mp4", "a.mp4"], ["video/quicktime", "a.mov"],
    ["video/webm", "a.webm"], ["video/x-matroska", "a.mkv"],
    ["video/x-msvideo", "a.avi"], ["video/x-m4v", "a.m4v"],
    ["video/3gpp", "a.3gp"], ["video/mpeg", "a.mpeg"],
    ["video/mpeg", "a.mpg"], ["video/x-ms-wmv", "a.wmv"],
    ["video/x-flv", "a.flv"], ["video/ogg", "a.ogv"],
    ["video/mp2t", "a.ts"], ["video/mp2t", "a.mts"],
    // Aliases e tipo ausente com extensão conhecida.
    ["video/avi", "a.avi"], ["", "a.MKV"], ["", "a.mts"],
    ["application/octet-stream", "a.mov"],
  ]) {
    assert.equal(whatsappBankVideoError({ size: 10, type, name }),
      null, name);
  }
  assert.equal(whatsappBankVideoMime("video/avi"), "video/x-msvideo");
  assert.equal(whatsappBankVideoFileMime(
    { type: "", name: "site.MP4" }), "video/mp4");
  // Sugestões Sites/NFC são só datalist, sem seed.
  assert.deepEqual(WHATSAPP_VIDEO_CATEGORY_SUGGESTIONS,
    ["Sites", "NFC"]);
});

test("limite técnico generoso de 200 MB e erro claro", () => {
  assert.equal(WHATSAPP_VIDEO_BANK_MAX_BYTES, 200 * MB);
  assert.equal(whatsappBankVideoError(
    { size: 199 * MB, type: "video/mp4", name: "a.mp4" }), null);
  assert.match(whatsappBankVideoError(
    { size: 201 * MB, type: "video/mp4", name: "a.mp4" }), /200 MB/);
  assert.match(whatsappBankVideoError(
    { size: 0, type: "video/mp4", name: "a.mp4" }), /vazio/);
  assert.match(whatsappBankVideoError(
    { size: 10, type: "text/html", name: "a.html" }), /não aceito/);
});

test("assinatura: conteúdo tem que ser o vídeo declarado", () => {
  const ftyp = (brand) => head([0, 0, 0, 24, ...ascii("ftyp"),
    ...ascii(brand)]);
  for (const [brand, mime] of [["isom", "video/mp4"],
    ["qt  ", "video/quicktime"], ["M4V ", "video/x-m4v"],
    ["3gp4", "video/3gpp"]]) {
    assert.equal(whatsappBankVideoSignatureError(ftyp(brand), mime),
      null, brand);
  }
  // Imagem HEIC/AVIF renomeada para .mp4 não entra.
  assert.match(whatsappBankVideoSignatureError(ftyp("heic"),
    "video/mp4"), /não é um vídeo/);
  assert.match(whatsappBankVideoSignatureError(
    head(ascii("<html>")), "video/mp4"), /não é um vídeo/);
  const ebml = (doc) => head([0x1a, 0x45, 0xdf, 0xa3,
    ...ascii(`....${doc}`)]);
  assert.equal(whatsappBankVideoSignatureError(
    ebml("webm"), "video/webm"), null);
  assert.equal(whatsappBankVideoSignatureError(
    ebml("matroska"), "video/x-matroska"), null);
  // MKV declarado como WEBM (e vice-versa) não passa.
  assert.match(whatsappBankVideoSignatureError(
    ebml("matroska"), "video/webm"), /não é um vídeo/);
  assert.equal(whatsappBankVideoSignatureError(
    head([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("AVI ")]),
    "video/x-msvideo"), null);
  assert.equal(whatsappBankVideoSignatureError(
    head([0, 0, 1, 0xba]), "video/mpeg"), null);
  assert.equal(whatsappBankVideoSignatureError(
    head([0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11,
      0xa6, 0xd9, 0, 0xaa, 0, 0x62, 0xce, 0x6c]),
    "video/x-ms-wmv"), null);
  assert.equal(whatsappBankVideoSignatureError(
    head([...ascii("FLV"), 1]), "video/x-flv"), null);
  assert.equal(whatsappBankVideoSignatureError(
    head([...ascii("OggS"), ...ascii("....theora")]),
    "video/ogg"), null);
  // Áudio OGG renomeado para .ogv não entra.
  assert.match(whatsappBankVideoSignatureError(
    head([...ascii("OggS"), ...ascii("....vorbis")]),
    "video/ogg"), /não é um vídeo/);
  const ts = new Uint8Array(188 * 3);
  ts[0] = 0x47; ts[188] = 0x47; ts[376] = 0x47;
  assert.equal(whatsappBankVideoSignatureError(ts, "video/mp2t"),
    null);
  const mts = new Uint8Array(192 * 3);
  mts[4] = 0x47; mts[196] = 0x47; mts[388] = 0x47;
  assert.equal(whatsappBankVideoSignatureError(mts, "video/mp2t"),
    null);
});

test("plano de envio: vídeo até 16 MB, resto documento, sem conversão", () => {
  for (const mime of ["video/mp4", "video/quicktime", "video/3gpp"]) {
    assert.equal(whatsappVideoSendPlan(mime, 16 * MB).action, "video");
    const big = whatsappVideoSendPlan(mime, 40 * MB);
    assert.equal(big.action, "documento");
    assert.match(big.note, /documento.*sem conversão/);
  }
  for (const mime of ["video/webm", "video/x-matroska",
    "video/x-msvideo", "video/x-m4v", "video/mpeg",
    "video/x-ms-wmv", "video/x-flv", "video/ogg", "video/mp2t"]) {
    const plan = whatsappVideoSendPlan(mime, 2 * MB);
    assert.equal(plan.action, "documento", mime);
    assert.match(plan.note, /documento.*legenda.*sem conversão/);
  }
  assert.equal(whatsappVideoSendPlan("video/mp4", 201 * MB).action,
    "erro");
});

test("worker: MP4/MOV/3GP pequeno é vídeo; grande/outro é documento", () => {
  const midia = (mime, tamanho) => ({
    url: "https://exemplo.test/v", tipo: "documento", mime,
    nome: "video.mp4", tamanho });
  for (const mime of ["video/mp4", "video/quicktime", "video/3gpp"]) {
    const out = outgoingContent("Veja", midia(mime, 5 * MB));
    assert.ok(out.video, mime);
    assert.equal(out.caption, "Veja");
  }
  const big = outgoingContent("Veja", midia("video/mp4", 40 * MB));
  assert.ok(big.document);
  assert.equal(big.fileName, "video.mp4");
  assert.ok(outgoingContent("Veja",
    midia("video/x-matroska", 5 * MB)).document);
  // Rótulo interno nunca vira legenda.
  assert.equal(outgoingContent("[vídeo]",
    midia("video/mp4", 5 * MB)).caption, undefined);
});

test("IA comandante nasce manual, regras desligadas e vazias", () => {
  const config = normalizeWhatsappAiCommand(null);
  assert.deepEqual(config, DEFAULT_WHATSAPP_AI_COMMAND);
  assert.equal(config.commander, "manual");
  for (const kind of ["imagem", "audio", "video"]) {
    const rule = config.mediaRules[kind];
    assert.equal(rule.enabled, false, kind);
    assert.equal(rule.trigger, "");
    assert.equal(rule.instruction, "");
    assert.equal(rule.approvalRequired, true);
    assert.equal(rule.maxPerMoment, 1);
    assert.equal(rule.waitForReply, true);
    assert.equal(rule.noRepeat, true);
    assert.ok(rule.cooldownMinutes > 0);
  }
  // Comandante desconhecido volta ao manual; opções são as existentes.
  assert.equal(normalizeWhatsappAiCommand(
    { commander: "inventada" }).commander, "manual");
  const ids = WHATSAPP_COMMANDERS.map((c) => c.id);
  for (const id of ["manual", "agent:muse", "agent:claude_code",
    "agent:codex", "ai_hub", "hub:openrouter", "hub:groq"]) {
    assert.ok(ids.includes(id), id);
  }
});

test("decisão de mídia: sem rajada, cooldown, espera, não repetir", () => {
  const base = normalizeWhatsappAiCommand({
    commander: "agent:muse",
    mediaRules: { video: { enabled: true, stage: "interessado",
      cooldownMinutes: 60 } },
  });
  const now = Date.parse("2026-12-30T15:00:00Z");
  // Manual nunca dispara.
  assert.equal(whatsappMediaRuleDecision(
    DEFAULT_WHATSAPP_AI_COMMAND, "video").action, "manual");
  // Regra desligada bloqueia.
  assert.equal(whatsappMediaRuleDecision(base, "imagem").action,
    "bloqueado");
  // Etapa errada bloqueia.
  assert.equal(whatsappMediaRuleDecision(base, "video",
    { stage: "novo", now }).action, "bloqueado");
  // Encaixou: no máximo sugerir p/ aprovação, nunca enviar direto.
  const ok = whatsappMediaRuleDecision(base, "video",
    { stage: "interessado", now });
  assert.equal(ok.action, "sugerir");
  assert.match(ok.reason, /aprovação/);
  // Teto por momento (1 mídia certa por vez).
  assert.equal(whatsappMediaRuleDecision(base, "video",
    { stage: "interessado", sentThisMoment: 1, now }).action,
    "bloqueado");
  const usage = [{ media_kind: "video", media_id: "v1",
    conversation_id: "c1",
    created_at: new Date(now - 10 * 60_000).toISOString() }];
  // Cooldown ainda não passou.
  assert.match(whatsappMediaRuleDecision(base, "video",
    { stage: "interessado", conversationId: "c1", usage, now })
    .reason, /Cooldown/);
  // Mesma mídia não repete mesmo depois do cooldown.
  const later = now + 2 * 60 * 60_000;
  assert.match(whatsappMediaRuleDecision(base, "video",
    { stage: "interessado", conversationId: "c1", mediaId: "v1",
      usage, now: later }).reason, /não repetir/);
  // Esperando resposta do cliente.
  assert.match(whatsappMediaRuleDecision(base, "video",
    { stage: "interessado", awaitingReply: true, now: later })
    .reason, /Esperando/);
  // Preço/desconto/promessa: aprovação sempre, mesmo dispensada.
  const noApproval = normalizeWhatsappAiCommand({
    commander: "ai_hub",
    mediaRules: { imagem: { enabled: true,
      approvalRequired: false } },
  });
  const price = whatsappMediaRuleDecision(noApproval, "imagem",
    { caption: "Sai por R$ 997 com desconto", now });
  assert.equal(price.action, "sugerir");
  assert.match(price.reason, /aprovação do dono obrigatória/);
  assert.ok(whatsappTextNeedsApproval("garantia de resultado"));
  assert.ok(!whatsappTextNeedsApproval("olha o vídeo do site"));
});

test("migration 085: vídeo, uso e config por dono, sem seed", () => {
  const sql = read(
    "supabase/migrations/202612300085_whatsapp_bancos_midia_ia.sql");
  assert.match(sql, /create table if not exists public\.whatsapp_video_bank/);
  assert.match(sql, /create table if not exists public\.whatsapp_media_usage/);
  assert.match(sql, /whatsapp_video_bank_owner/);
  assert.match(sql, /whatsapp_media_usage_owner/);
  assert.match(sql, /add column if not exists ai_command jsonb/);
  assert.match(sql, /"commander":"manual"/);
  assert.match(sql, /209715200/);
  for (const mime of ["video/x-matroska", "video/3gpp",
    "video/x-ms-wmv", "video/mp2t"]) {
    assert.match(sql, new RegExp(mime.replace("/", "\\/")));
  }
  assert.doesNotMatch(sql, /insert into public\.whatsapp_(image|video)_bank/i);
  assert.doesNotMatch(sql, /delete from|drop table|truncate/i);
  // RLS do dono em todas as tabelas do arsenal/config.
  for (const table of ["whatsapp_image_bank", "whatsapp_video_bank",
    "whatsapp_media_usage"]) {
    assert.match(sql, new RegExp(
      `alter table public\\.${table} enable row level security`));
  }
});

test("isolamento por sócio e persistência no banco, sem localStorage", () => {
  const data = read("src/lib/data/whatsappAuto.ts");
  // Toda leitura do arsenal/config filtra pelo dono logado.
  for (const table of ["whatsapp_image_bank", "whatsapp_video_bank",
    "whatsapp_audio_bank", "whatsapp_media_usage",
    "whatsapp_settings"]) {
    const idx = data.indexOf(`from("${table}")`);
    assert.ok(idx >= 0, table);
    assert.match(data.slice(idx, idx + 600),
      /eq\("owner_profile_id", owner\)|owner_profile_id: owner/,
      table);
  }
  assert.match(data, /saveAiCommand/);
  assert.match(data, /ai_command: clean/);
  assert.match(data, /recordMediaUsage/);
  assert.match(data, /sendBankVideo/);
  const ui = read("src/components/WhatsappVideoBank.tsx")
    + read("src/components/WhatsappAiCommand.tsx")
    + read("src/components/WhatsappImageBank.tsx");
  assert.doesNotMatch(ui, /localStorage|sessionStorage/);
  assert.match(ui, /Banco de vídeos/);
  assert.match(ui, /começa vazio/);
  assert.match(ui, /<video controls/);
  assert.match(ui, /prévia indisponível neste aparelho/);
  assert.match(ui, /IA comandante/);
  assert.match(ui, /salva no banco/);
  const module_ = read("src/components/modules/WhatsappAutoModule.tsx");
  const floating = read("src/components/WhatsappFloating.tsx");
  assert.match(module_, /id: "videos", label: "Banco de vídeos"/);
  assert.match(module_, /sendBankVideo/);
  assert.match(module_, /WhatsappAiCommandSection/);
  assert.match(floating, /sendBankVideo/);
});
