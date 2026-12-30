import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  WHATSAPP_IMAGE_BANK_MAX_BYTES, renderWhatsappCaption,
  whatsappBankImageError, whatsappBankImageMime,
  whatsappBankImageMimeFromName, whatsappBankImageSignatureError,
  whatsappImageCategories, whatsappImageSendPlan,
} from "../src/lib/domain/whatsapp-image-bank.ts";
import {
  whatsappFileError, whatsappFileKind,
} from "../src/lib/domain/whatsapp-auto.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const MB = 1024 * 1024;

test("formatos aceitos: png/jpg/jpeg/webp/gif/avif/bmp/heic/heif", () => {
  for (const type of ["image/png", "image/jpeg", "image/webp",
    "image/gif", "image/avif", "image/bmp", "image/x-ms-bmp",
    "image/heic", "image/heif"]) {
    assert.equal(whatsappBankImageError({ size: 10, type }), null, type);
  }
  // Aliases e tipo ausente com extensão conhecida (HEIC no Windows).
  assert.equal(whatsappBankImageMime("image/jpg"), "image/jpeg");
  assert.equal(whatsappBankImageError(
    { size: 10, type: "", name: "foto.HEIC" }), null);
  assert.equal(whatsappBankImageMimeFromName("a.jpeg"), "image/jpeg");
  // Qualquer dimensão: regra não olha largura/altura, só bytes.
  assert.equal(whatsappBankImageError(
    { size: 49 * MB, type: "image/png" }), null);
});

test("limite técnico generoso e erro claro; SVG recusado por segurança", () => {
  assert.equal(WHATSAPP_IMAGE_BANK_MAX_BYTES, 50 * MB);
  assert.match(whatsappBankImageError(
    { size: 51 * MB, type: "image/png" }), /50 MB/);
  assert.match(whatsappBankImageError({ size: 0, type: "image/png" }),
    /vazio/);
  assert.match(whatsappBankImageError(
    { size: 10, type: "image/svg+xml", name: "logo.svg" }),
    /SVG não entra.*segurança.*PNG/);
  assert.match(whatsappBankImageError(
    { size: 10, type: "image/tiff", name: "a.tiff" }), /não aceito/);
  assert.match(whatsappBankImageError(
    { size: 10, type: "text/html", name: "a.html" }), /não aceito/);
});

test("assinatura: conteúdo tem que ser a imagem declarada", () => {
  const head = (bytes) => new Uint8Array(bytes);
  const ascii = (text) => [...text].map((c) => c.charCodeAt(0));
  assert.equal(whatsappBankImageSignatureError(
    head([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg"), null);
  assert.equal(whatsappBankImageSignatureError(
    head([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    "image/png"), null);
  assert.equal(whatsappBankImageSignatureError(
    head(ascii("GIF89a")), "image/gif"), null);
  assert.equal(whatsappBankImageSignatureError(
    head([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP")]),
    "image/webp"), null);
  assert.equal(whatsappBankImageSignatureError(
    head(ascii("BMxxxx")), "image/bmp"), null);
  for (const [brand, mime] of [["avif", "image/avif"],
    ["heic", "image/heic"], ["mif1", "image/heif"]]) {
    assert.equal(whatsappBankImageSignatureError(
      head([0, 0, 0, 24, ...ascii("ftyp"), ...ascii(brand)]), mime),
      null, brand);
  }
  // SVG/HTML renomeado para .png não entra.
  assert.match(whatsappBankImageSignatureError(
    head(ascii("<svg xmlns=")), "image/png"), /não é uma imagem/);
  assert.match(whatsappBankImageSignatureError(
    head(ascii("<html>")), "image/jpeg"), /não é uma imagem/);
  // Marca trocada: AVIF declarado como HEIC não passa.
  assert.match(whatsappBankImageSignatureError(
    head([0, 0, 0, 24, ...ascii("ftyp"), ...ascii("avif")]),
    "image/heic"), /não é uma imagem/);
});

test("variáveis da legenda trocam pelos dados da conversa", () => {
  const values = { nome: "Maria", comercio: "Padaria Sol",
    cidade: "Jacareí", telefone: "5512999990000" };
  assert.equal(renderWhatsappCaption(
    "{{nome}}, olha o site da {{comercio}} em {{cidade}}!", values),
    "Maria, olha o site da Padaria Sol em Jacareí!");
  assert.equal(renderWhatsappCaption("{nome} / {comércio}", values),
    "Maria / Padaria Sol");
  // Sem dado ou variável desconhecida fica visível p/ adaptar.
  assert.equal(renderWhatsappCaption("Oi {{nome}} de {{cidade}}",
    { nome: "Maria" }), "Oi Maria de {{cidade}}");
  assert.equal(renderWhatsappCaption("{{preco}}", values), "{{preco}}");
});

test("plano de envio: original, GIF arquivo, resto converte p/ JPG", () => {
  assert.equal(whatsappImageSendPlan("image/png", 5 * MB).action,
    "original");
  assert.equal(whatsappImageSendPlan("image/jpeg", 16 * MB).action,
    "original");
  assert.equal(whatsappImageSendPlan("image/webp", 1 * MB).action,
    "original");
  assert.equal(whatsappImageSendPlan("image/gif", 2 * MB).action,
    "documento");
  for (const [mime, size] of [["image/png", 20 * MB],
    ["image/avif", 1 * MB], ["image/bmp", 1 * MB],
    ["image/heic", 3 * MB], ["image/heif", 3 * MB],
    ["image/gif", 20 * MB]]) {
    const plan = whatsappImageSendPlan(mime, size);
    assert.equal(plan.action, "converter", mime);
    assert.match(plan.note, /original.*banco/);
  }
  // Fila existente: convertido JPG entra como imagem; HEIC/GIF como
  // arquivo, nunca imagem quebrada no WhatsApp.
  assert.equal(whatsappFileKind("image/jpeg"), "imagem");
  assert.equal(whatsappFileKind("image/heic"), "documento");
  assert.equal(whatsappFileError({ size: 10, type: "image/heic" }), null);
  assert.equal(whatsappFileError({ size: 10, type: "image/avif" }), null);
});

test("categorias do dono, sem repetir", () => {
  assert.deepEqual(whatsappImageCategories([
    { category: "Sites" }, { category: "" }, { category: "Preços" },
    { category: "Sites" }, { category: "  " },
  ]), ["Preços", "Sites"]);
});

test("migration 085: tabela nova vazia, RLS, bucket ampliado, sem seed", () => {
  const sql = read(
    "supabase/migrations/202612300085_whatsapp_bancos_midia_ia.sql");
  assert.match(sql, /create table if not exists public\.whatsapp_image_bank/);
  assert.match(sql, /caption_template/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /whatsapp_image_bank_owner/);
  assert.match(sql, /52428800/);
  for (const mime of ["image/avif", "image/bmp", "image/heic",
    "image/heif"]) assert.match(sql, new RegExp(mime.replace("/", "\\/")));
  assert.doesNotMatch(sql, /image\/svg/);
  // Banco nasce vazio e nada é apagado: sem insert na tabela nova,
  // sem delete/drop de tabela, usuário ou conexão.
  assert.doesNotMatch(sql, /insert into public\.whatsapp_image_bank/i);
  assert.doesNotMatch(sql, /delete from|drop table|truncate/i);
  assert.match(sql, /whatsapp_media_owner_delete/);
});

test("UI/dados: banco vazio manual, enviar na conversa pela fila real", () => {
  const bank = read("src/components/WhatsappImageBank.tsx");
  const data = read("src/lib/data/whatsappAuto.ts");
  const module_ = read("src/components/modules/WhatsappAutoModule.tsx");
  const floating = read("src/components/WhatsappFloating.tsx");
  assert.match(bank, /Banco de imagens/);
  assert.match(bank, /começa vazio/);
  assert.match(bank, /Editar/); assert.match(bank, /Excluir/);
  assert.match(bank, /Enviar na conversa/);
  assert.match(bank, /renderWhatsappCaption/);
  assert.match(module_, /id: "imagens", label: "Banco de imagens"/);
  assert.match(module_, /sendBankImage/);
  assert.match(floating, /sendBankImage/);
  // Envio reaproveita a fila aprovada existente (worker/Baileys).
  assert.match(data, /sendBankImage/);
  assert.match(data, /prepareWhatsappBankImage/);
  assert.match(data, /status: "aprovada"/);
  assert.match(data, /imagesReady/);
  // Nenhum seed/demo de imagem, pré-roteiro ou áudio recriado.
  assert.doesNotMatch(bank + data, /seed|demonstração.*imagem/i);
  const domain = read("src/lib/domain/whatsapp-auto.ts");
  assert.match(domain, /DEFAULT_WHATSAPP_SCRIPTS/);
  assert.doesNotMatch(domain, /abertura: "[^"]/);
});
