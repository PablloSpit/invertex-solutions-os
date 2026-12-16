import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildStudioClients, generateProjectMarkdown, nicheCoverage,
  normalizeRepoUrl, parseStudioBrief, searchReferences,
  summarizeStudioPayments, validateReferenceInput,
} from "../src/lib/domain/studio.ts";
import {
  categoryForNiche, STUDIO_NICHE_CATEGORIES, STUDIO_NICHES,
} from "../src/lib/domain/studio-niches.ts";

const lead = {
  id: "lead-1", company_name: "Barbearia do Zé", niche: "barbearia",
  city: "Jacareí", state: "SP", phone: "12999990000", email: null,
  instagram_url: "https://instagram.com/barbearia", status: "interessado",
};

test("catálogo do Studio antigo: 17 categorias e 266 nichos", () => {
  assert.equal(STUDIO_NICHE_CATEGORIES.length, 17);
  assert.equal(STUDIO_NICHES.length, 266);
  assert.equal(categoryForNiche("Barbearia"), "Beleza e estética");
  assert.equal(categoryForNiche("nicho inventado"), null);
});

test("cliente interligado: lead interessado + contrato + pagamento sem duplicar", () => {
  const cards = buildStudioClients({
    leads: [lead, { ...lead, id: "lead-2", company_name: "Frio SA", status: "frio" }],
    clients: [{
      id: "client-1", lead_id: "lead-1", company_name: "Barbearia do Zé",
      email: "ze@exemplo.com", phone: null, city: "Jacareí", state: "SP", status: "active",
    }],
    contracts: [{
      id: "contract-1", lead_id: "lead-1", client_id: "client-1",
      services: [{ name: "Site", amount: 1500 }], total_amount: 1500,
      status: "fechado", city: "Jacareí", created_at: "2026-12-16T10:00:00Z",
    }],
    payments: [
      { id: "pay-1", project_id: "project-1", client_id: null, amount: 750, status: "pago", created_at: "2026-12-16T11:00:00Z" },
      { id: "pay-2", project_id: null, client_id: "client-1", amount: 750, status: "previsto", created_at: "2026-12-16T11:00:00Z" },
    ],
    projects: [{
      id: "project-1", client_id: "client-1", lead_id: "lead-1",
      contract_id: "contract-1", name: "Barbearia do Zé", niche: "Barbearia",
      status: "aguardando_criacao", product: "Site",
      reference_repo: null, reference_license: null,
    }],
  });
  assert.equal(cards.length, 1); // lead frio fora; mesmo cliente uma vez só
  const card = cards[0];
  assert.equal(card.name, "Barbearia do Zé");
  assert.equal(card.niche, "Barbearia");
  assert.equal(card.city, "Jacareí/SP");
  assert.match(card.contact, /12999990000/);
  assert.match(card.contact, /ze@exemplo\.com/);
  assert.equal(card.contractStatus, "fechado");
  assert.equal(card.paidAmount, 750);
  assert.equal(card.pendingAmount, 750);
  assert.match(card.paymentStatus, /pago/);
  assert.deepEqual(card.origins, ["Lead interessado", "Cliente", "Contrato", "Pagamento"]);
  assert.equal(card.projects.length, 1);
});

test("lead interessado sem contrato/pagamento aparece honesto", () => {
  const [card] = buildStudioClients({
    leads: [lead], clients: [], contracts: [], payments: [], projects: [],
  });
  assert.equal(card.contractStatus, null);
  assert.equal(card.paymentStatus, "Sem pagamento registrado");
  assert.equal(summarizeStudioPayments([]).label, "Sem pagamento registrado");
});

test("referência manual: só repo real com licença permissiva verificada", () => {
  assert.equal(normalizeRepoUrl("dono/repo"), "https://github.com/dono/repo");
  assert.equal(normalizeRepoUrl("https://github.com/dono/repo.git"), "https://github.com/dono/repo");
  assert.equal(normalizeRepoUrl("não é repo"), null);

  const okRef = validateReferenceInput({
    niche: "barbearia", repoUrl: "dono/barber-site", license: "mit", licenseVerified: true,
  });
  assert.equal(okRef.ok, true);
  assert.equal(okRef.value.niche, "Barbearia");
  assert.equal(okRef.value.category, "Beleza e estética");
  assert.equal(okRef.value.license, "MIT");

  assert.equal(validateReferenceInput({
    niche: "Barbearia", repoUrl: "dono/repo", license: "GPL-3.0", licenseVerified: true,
  }).ok, false);
  assert.equal(validateReferenceInput({
    niche: "Barbearia", repoUrl: "dono/repo", license: "MIT", licenseVerified: false,
  }).ok, false);
  assert.equal(validateReferenceInput({
    niche: "", repoUrl: "dono/repo", license: "MIT", licenseVerified: true,
  }).ok, false);
});

test("cobertura por nicho: lacuna honesta sem referência verificada", () => {
  const refs = [{
    id: "r1", niche: "Barbearia", category: "Beleza e estética",
    repo_url: "https://github.com/dono/repo", license: "MIT",
    license_verified: true, demo_url: null, tech: null, kind: "especifico",
    visual_verified: false, notes: null, created_at: "2026-12-16T00:00:00Z",
  }, {
    id: "r2", niche: "Pizzaria", category: "Alimentação",
    repo_url: "https://github.com/dono/pizza", license: "MIT",
    license_verified: false, demo_url: null, tech: null, kind: "especifico",
    visual_verified: false, notes: null, created_at: "2026-12-16T00:00:00Z",
  }];
  const coverage = nicheCoverage(refs);
  assert.equal(coverage.length, 266);
  assert.equal(coverage.find((c) => c.niche === "Barbearia").gap, false);
  // Licença não verificada não cobre o nicho.
  assert.equal(coverage.find((c) => c.niche === "Pizzaria").gap, true);
  assert.equal(coverage.filter((c) => c.gap).length, 265);
  assert.equal(searchReferences(refs, { niche: "barbearia" }).length, 1);
  assert.equal(searchReferences(refs, { query: "pizza" }).length, 1);
  assert.equal(searchReferences(refs, { onlyVerified: true }).length, 1);
});

test("briefing persistido: parse sem inventar e Markdown completo", () => {
  const brief = parseStudioBrief({
    objective: "Pedidos no WhatsApp", pages: ["Início"], colorPalette: "azul e branco",
    referenceUrls: ["https://github.com/dono/repo", 42],
  });
  assert.equal(brief.objective, "Pedidos no WhatsApp");
  assert.deepEqual(brief.pages, ["Início"]);
  assert.deepEqual(brief.referenceUrls, ["https://github.com/dono/repo"]);
  assert.equal(parseStudioBrief(null).security, "");

  const md = generateProjectMarkdown({
    projectName: "Barbearia do Zé", clientName: "Barbearia do Zé",
    niche: "Barbearia", objective: brief.objective,
    contact: "12999990000", city: "Jacareí/SP",
    contractStatus: "Fechado", paymentStatus: "pago R$ 750,00",
    colorPalette: brief.colorPalette, security: "Só nome e telefone no formulário.",
    pages: brief.pages, features: ["Botão de WhatsApp"],
    references: [{ niche: "Barbearia", repoUrl: "https://github.com/dono/repo", license: "MIT" }],
    checklist: [{ label: "Preview aprovado pelo cliente", status: "pendente" }],
  });
  assert.equal(md.ok, true);
  assert.match(md.value, /Paleta: azul e branco/);
  assert.match(md.value, /Segurança, privacidade e LGPD/);
  assert.match(md.value, /licença verificada: MIT/);
  assert.match(md.value, /Checklist e critérios de aceite/);
  assert.match(md.value, /Preview primeiro/);
});

test("Studio sem texto do provedor e com rota de página inteira", () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  for (const path of [
    "src/components/modules/StudioModule.tsx",
    "src/components/modules/StudioProjectModule.tsx",
    "src/components/modules/StudioReferences.tsx",
  ]) {
    assert.doesNotMatch(read(path), /supabase/i, path);
  }
  assert.match(read("src/components/modules/StudioModule.tsx"), /Criar site/);
  assert.match(read("src/components/modules/StudioProjectModule.tsx"), /Gerar texto Markdown/);
  assert.match(read("src/app/(app)/studio/[id]/page.tsx"), /StudioProjectModule/);
  assert.match(
    read("supabase/migrations/202612160010_studio_interligado.sql"),
    /add column if not exists brief/);
});
