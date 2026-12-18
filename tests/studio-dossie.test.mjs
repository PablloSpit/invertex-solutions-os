import assert from "node:assert/strict";
import test from "node:test";
import {
  applyDossierToBrief, buildStudioDossier, dossierMarkdown,
} from "../src/lib/domain/studio-dossier.ts";
import { EMPTY_STUDIO_BRIEF, generateProjectMarkdown } from "../src/lib/domain/studio.ts";

const contract = {
  id: "c1", lead_id: "l1", client_id: "cl1",
  services: [{ name: "Site", amount: 1500 }], total_amount: 1500,
  status: "fechado", city: "Jacareí", created_at: "2026-12-18T10:00:00Z",
  payment_method: "Pix", installments: 1, deadline: "7 dias",
  terms: null, domain_years: 1,
};

test("dossiê Google Maps: contrato + avaliações/nota/fotos, sem inventar", () => {
  const dossier = buildStudioDossier({
    lead: {
      id: "l1", company_name: "Barbearia do Zé", niche: "barbearia",
      city: "Jacareí", state: "SP", phone: "12999990000", email: null,
      instagram_url: null, status: "fechado", source: "google_maps",
      address: "Rua A, 10", website: null,
      other_links: { avaliacoes: 12, nota: 4.8, fotos: 3, problemas: ["horário errado"] },
      pain: null, notes: null,
    },
    client: null, contract, payments: [],
  });
  assert.equal(dossier.sourceLabel, "Google Maps");
  assert.match(dossier.approvedDataText, /Avaliações no Google: 12/);
  assert.match(dossier.approvedDataText, /Nota no Google: 4.8/);
  assert.match(dossier.approvedDataText, /Site \(R\$\s?1\.500,00\)/);
  assert.match(dossierMarkdown(dossier), /Coletar com o cliente/);
  assert.ok(dossier.missing.some((m) => m.includes("Fotos reais")));
});

test("dossiê Instagram: seguidores, bio, logo, cores e imagens registrados", () => {
  const dossier = buildStudioDossier({
    lead: {
      id: "l2", company_name: "Loja X", niche: "loja de roupas",
      city: "São José dos Campos", state: "SP", phone: null, email: null,
      instagram_url: "https://instagram.com/lojax", status: "fechado",
      source: "instagram", address: null, website: null,
      other_links: {
        seguidores: 5200, bio: "Moda feminina", link_na_bio: false,
        logo_url: "https://exemplo.com/logo.png", cores: ["preto", "dourado"],
        imagens: ["https://exemplo.com/foto1.jpg"],
      },
      pain: null, notes: null,
    },
    client: null, contract, payments: [],
  });
  assert.match(dossier.approvedDataText, /5\.200 seguidores|Seguidores registrados na busca: 5\.200/);
  assert.equal(dossier.colorPaletteText, "preto, dourado");
  assert.match(dossier.visualIdentityText, /logo\.png/);
  assert.ok(!dossier.missing.some((m) => m.includes("Logo")));
});

test("sem dado registrado vira pendência, nunca inventa; briefing preserva texto", () => {
  const dossier = buildStudioDossier({
    lead: {
      id: "l3", company_name: "Sem Dados", niche: null, city: null, state: null,
      phone: null, email: null, instagram_url: null, status: "fechado",
      source: "instagram", address: null, website: null, other_links: {},
      pain: null, notes: null,
    },
    client: null, contract: null, payments: [],
  });
  assert.ok(dossier.missing.length >= 4);
  assert.equal(dossier.colorPaletteText, "");
  const brief = applyDossierToBrief(
    { ...EMPTY_STUDIO_BRIEF, approvedData: "texto meu" }, dossier);
  assert.equal(brief.approvedData, "texto meu");
  assert.match(brief.pendingDecisions, /Coletar com o cliente/);
  const md = generateProjectMarkdown({
    projectName: "Sem Dados", clientName: "Sem Dados", niche: "",
    objective: "", pages: [], features: [], dossier: dossierMarkdown(dossier),
  });
  assert.ok(md.ok && md.value.includes("Dossiê do contrato e da origem"));
});
