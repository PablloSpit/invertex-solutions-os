import assert from "node:assert/strict";
import test from "node:test";
import {
  buildLeadMessage, leadMessageVariants, messagePainFor, whatsappMessageLink,
} from "../src/lib/domain/messages.ts";

test("mensagens: NFC usa avaliações reais, curta, assinatura só nome", () => {
  const lead = {
    id: "l1", companyName: "Barbearia do Zé", city: "Campinas", source: "google_maps",
    website: null, phone: "(19) 99999-0000",
    otherLinks: { origem_nfc: true, avaliacoes: 7, nota: 4.8 },
  };
  const { text, pain } = buildLeadMessage(lead, "Pablo");
  assert.equal(pain, "nfc_poucas_avaliacoes");
  assert.match(text, /7 avaliações/);
  assert.match(text, /plaquinha NFC/);
  assert.doesNotMatch(text, /InVertex/);
  assert.ok(text.length < 420, `mensagem curta (${text.length})`);
  const variants = leadMessageVariants(lead, "Pablo");
  assert.equal(variants.length, 3);
  assert.equal(new Set(variants).size, 3);
  for (const variant of variants) assert.match(variant, /Pablo/);
});

test("mensagens: sem dado real, não inventa número", () => {
  const lead = {
    id: "l2", companyName: "Loja X", source: "google_maps", website: null,
    otherLinks: { origem_nfc: true },
  };
  const { text } = buildLeadMessage(lead, "Matheus");
  assert.match(text, /poucas avaliações/);
  assert.doesNotMatch(text, /\d+ avaliações/);
});

test("mensagens: sem site e Instagram sem link na bio", () => {
  const semSite = { id: "l3", companyName: "Padaria Sol", city: "Jacareí", source: "google", website: null };
  assert.equal(messagePainFor(semSite), "sem_site");
  assert.match(buildLeadMessage(semSite, "Pablo", 0).text, /ainda não têm site/);

  const insta = {
    id: "l4", companyName: "Studio Bela", source: "instagram", website: null,
    instagramUrl: "https://instagram.com/studiobela",
    otherLinks: { seguidores: 12500, link_na_bio: false },
  };
  assert.equal(messagePainFor(insta), "instagram_sem_link");
  assert.match(buildLeadMessage(insta, "Pablo", 0).text, /12\.500 seguidores/);
  assert.match(buildLeadMessage(insta, "Pablo", 0).text, /link na bio/);

  const instaSemDado = { ...insta, otherLinks: {} };
  assert.doesNotMatch(buildLeadMessage(instaSemDado, "Pablo", 0).text, /seguidores/);
});

test("mensagens: com site cai na genérica curta; WhatsApp já com texto", () => {
  const lead = {
    id: "l5", companyName: "Clínica Vida", city: "São Paulo", source: "google_maps",
    website: "https://clinicavida.example", phone: "11 98888-7777",
  };
  assert.equal(messagePainFor(lead), "generica");
  const { text } = buildLeadMessage(lead, "Pablo");
  const link = whatsappMessageLink(lead.phone, text);
  assert.ok(link.startsWith("https://wa.me/5511988887777?text="));
  assert.equal(decodeURIComponent(link.split("?text=")[1]), text);
  assert.equal(whatsappMessageLink(null, text), null);
});

test("mensagens: variação estável por lead", () => {
  const lead = { id: "mesmo", companyName: "Loja Y", source: "google", website: null };
  assert.equal(buildLeadMessage(lead, "Pablo").text, buildLeadMessage(lead, "Pablo").text);
});
