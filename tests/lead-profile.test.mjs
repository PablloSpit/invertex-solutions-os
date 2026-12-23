import assert from "node:assert/strict";
import test from "node:test";
import { buildLeadProfile } from "../src/lib/domain/lead-profile.ts";

const NOW = "2026-12-22T12:00:00-03:00";
const base = {
  id: "l1", companyName: "Clínica Sorrir Bem", niche: "clínica odontológica",
  city: "Campinas", state: "SP", source: "google_maps", status: "frio", attempts: 0,
};

test("ficha: nota soma os componentes e premia dor real registrada", () => {
  const lead = {
    ...base, website: null, phone: "(19) 99999-0000",
    instagramUrl: "https://instagram.com/clinicasorrirbem",
    lastActivityAt: "2026-12-21T12:00:00-03:00",
    otherLinks: {
      origem_otimizacao: true, avaliacoes: 8, nota: 4.2, fotos: 2,
      perfil_incompleto: true, fotos_desatualizadas: true,
      problemas: ["sem horário"], seguidores: 2400, link_na_bio: false,
    },
  };
  const profile = buildLeadProfile(lead, NOW);
  assert.equal(profile.score,
    profile.components.reduce((sum, c) => sum + c.points, 0));
  assert.ok(profile.score >= 85, `nota alta com dor completa (${profile.score})`);
  assert.equal(profile.scoreLabel, "Prioridade alta");
  assert.equal(profile.pain, "otimizacao_google");
  assert.match(profile.whyProspect.join(" "), /8 avaliações/);
  assert.ok(profile.questions.length >= 4);
  assert.ok(profile.objections.length >= 3);
  assert.match(profile.bestMoment.label, /Agora/);
});

test("ficha: sem dado registrado não inventa número nem presença", () => {
  const lead = { ...base, source: "manual", website: null };
  const profile = buildLeadProfile(lead, NOW);
  const byKey = Object.fromEntries(profile.presence.map((p) => [p.key, p]));
  assert.equal(byKey.site.state, "nao_encontrado");
  assert.equal(byKey.instagram.state, "sem_registro");
  assert.equal(byKey.google.state, "sem_registro");
  assert.equal(byKey.whatsapp.state, "sem_registro");
  assert.doesNotMatch(JSON.stringify(profile), /\d+ avaliações|\d+ seguidores/);
  // Só pontua o que é fato: nenhum site registrado.
  assert.equal(profile.score, 20);
  assert.match(profile.bestMoment.detail, /Sem data/);
});

test("ficha: presença encontrado/não com detalhe real", () => {
  const lead = {
    ...base, website: "https://clinica.example", phone: "19 98888-7777",
    instagramUrl: "https://instagram.com/clinica",
    otherLinks: { avaliacoes: 120, nota: 4.9, seguidores: 800, link_na_bio: true },
  };
  const profile = buildLeadProfile(lead, NOW);
  const byKey = Object.fromEntries(profile.presence.map((p) => [p.key, p]));
  assert.equal(byKey.site.state, "encontrado");
  assert.equal(byKey.instagram.state, "encontrado");
  assert.match(byKey.instagram.detail, /800 seguidores/);
  assert.equal(byKey.google.state, "encontrado");
  assert.match(byKey.google.detail, /120 avaliações/);
  assert.equal(byKey.whatsapp.state, "encontrado");
  assert.ok(byKey.whatsapp.url.startsWith("https://wa.me/"));
  // Com site e muitas avaliações, dor pontua pouco.
  const dor = profile.components.filter((c) => c.key !== "contato" && c.key !== "audiencia");
  assert.equal(dor.reduce((sum, c) => sum + c.points, 0), 0);
});

test("ficha: bloqueado zera a nota e manda não prospectar", () => {
  const lead = {
    ...base, website: null, phone: "19 99999-0000", status: "bloqueado",
    refusalCount: 3, otherLinks: { avaliacoes: 3 },
  };
  const profile = buildLeadProfile(lead, NOW);
  assert.equal(profile.score, 0);
  assert.equal(profile.scoreLabel, "Não prospectar");
  assert.equal(profile.bestMoment.label, "Não prospectar");
});

test("ficha: melhor momento segue o pipeline (follow-up vencido)", () => {
  const lead = {
    ...base, website: null, phone: "19 99999-0000", status: "enviado",
    attempts: 1, nextContactAt: "2026-12-20T12:00:00-03:00",
  };
  const profile = buildLeadProfile(lead, NOW);
  assert.equal(profile.bestMoment.label, "Follow-up agora");
});

test("ficha: nota nunca passa de 100 e componentes têm teto", () => {
  const lead = {
    ...base, website: null, phone: "19 99999-0000", email: "a@b.com",
    instagramUrl: "https://instagram.com/x",
    lastActivityAt: NOW,
    otherLinks: {
      avaliacoes: 0, fotos: 0, perfil_incompleto: true,
      fotos_desatualizadas: true, problemas: ["a", "b", "c", "d"],
      seguidores: 50000, link_na_bio: false,
    },
  };
  const profile = buildLeadProfile(lead, NOW);
  assert.ok(profile.score <= 100);
  for (const component of profile.components) {
    assert.ok(component.points <= component.max, component.key);
  }
});

test("ficha: decisor só com nome real registrado, sem inventar", () => {
  const withDecisor = buildLeadProfile({
    ...base, website: null,
    otherLinks: { decisor_nome: "Carlos Silva", decisor_cargo: "dono",
      decisor_fonte: "bio do Instagram" },
  }, NOW);
  assert.equal(withDecisor.decisionMaker.name, "Carlos Silva");
  assert.equal(withDecisor.decisionMaker.role, "dono");
  assert.match(withDecisor.whyProspect[0], /Decisor identificado: Carlos Silva/);
  const without = buildLeadProfile({ ...base, website: null }, NOW);
  assert.equal(without.decisionMaker, null);
  const sameAsCompany = buildLeadProfile({
    ...base, website: null, otherLinks: { decisor_nome: base.companyName },
  }, NOW);
  assert.equal(sameAsCompany.decisionMaker, null);
});
