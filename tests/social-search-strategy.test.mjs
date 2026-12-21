import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  VALE_DO_PARAIBA_CITIES,
  buildSocialSearchStrategy,
  nicheSynonyms,
} from "../src/lib/domain/search.ts";
import { createSearch } from "../src/lib/data/search.ts";
import { validateAgentLead } from "../src/lib/domain/agentBridge.ts";
import { filterNewLeads, leadEligibility } from "../src/lib/domain/leads.ts";

const NOW = "2026-12-21T12:00:00.000Z";
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("sinônimos: assistência técnica busca como o comércio se chama na rede", () => {
  const terms = nicheSynonyms("assistência técnica");
  for (const expected of [
    "assistência técnica", "conserto de celular", "troca de tela",
    "manutenção de celular", "manutenção de notebook",
  ]) assert.ok(terms.includes(expected), expected);
  // Nicho digitado já como sinônimo cai no mesmo grupo, sem repetir termo.
  const bySynonym = nicheSynonyms("conserto de celular");
  assert.equal(bySynonym[0], "conserto de celular");
  assert.ok(bySynonym.includes("troca de tela"));
  assert.equal(new Set(bySynonym).size, bySynonym.length);
  // Nicho sem grupo conhecido: termo original + gerar equivalentes.
  assert.deepEqual(nicheSynonyms("vidraçaria"), ["vidraçaria"]);
});

test("estratégia social: todas as cidades do Vale, prioritária só é o início", () => {
  for (const source of ["instagram", "threads", "facebook", "google"]) {
    const strategy = buildSocialSearchStrategy({
      source, niche: "assistência técnica", city: "Jacareí", state: "SP",
      quantity: 30,
    });
    assert.equal(strategy.fonte, source);
    assert.equal(strategy.abrangencia.cidades.length, 39);
    assert.deepEqual(
      [...strategy.abrangencia.cidades].sort(),
      [...VALE_DO_PARAIBA_CITIES].sort(),
    );
    assert.equal(strategy.abrangencia.cidades[0], "Jacareí");
    assert.equal(strategy.abrangencia.cidade_prioritaria, "Jacareí");
    assert.equal(strategy.abrangencia.varrer_todas_as_cidades, true);
    assert.equal(strategy.abrangencia.nao_limitar_a_cidade_prioritaria, true);
    assert.ok(strategy.termos_busca.includes("troca de tela"));
  }
  // Programada: região explícita + prioritária do dia entram na varredura.
  const scheduled = buildSocialSearchStrategy({
    source: "instagram", niche: "barbearia", city: "Taubaté",
    regionCities: VALE_DO_PARAIBA_CITIES, priorityCity: "Taubaté", quantity: 30,
  });
  assert.equal(scheduled.abrangencia.cidades[0], "Taubaté");
  assert.equal(scheduled.abrangencia.cidades.length, 39);
  // Google Maps não recebe estratégia social.
  assert.equal(buildSocialSearchStrategy({
    source: "google_maps", niche: "assistência técnica",
    city: "Jacareí", quantity: 30,
  }), null);
});

test("estratégia social: contato, cidade, atividade, exclusões e reposição", () => {
  const strategy = buildSocialSearchStrategy({
    source: "instagram", niche: "assistência técnica",
    city: "São José dos Campos", quantity: 30,
  });
  assert.equal(strategy.contato_valido.direct_ou_perfil_conta_como_contato, true);
  assert.ok(strategy.contato_valido.aceita.includes("direct"));
  assert.ok(strategy.contato_valido.aceita.includes("perfil_da_rede"));
  assert.deepEqual(strategy.cidade_comprovacao.evidencias_aceitas,
    ["bio", "endereco", "ddd_telefone", "localizacao_do_post"]);
  assert.equal(strategy.cidade_comprovacao.sem_evidencia_descartar, true);
  assert.equal(strategy.atividade.max_dias, 7);
  assert.equal(strategy.atividade.referencia, "post_ou_reel_mais_recente");
  assert.equal(strategy.atividade.nao_afrouxar, true);
  assert.deepEqual(strategy.exclusoes_obrigatorias.map((e) => e.tipo),
    ["site", "link_agendamento", "wa_me_na_bio"]);
  assert.equal(strategy.reposicao.completar_quantidade, true);
  assert.equal(strategy.reposicao.quantidade_alvo, 30);
  assert.equal(strategy.reposicao.descartado_nao_conta, true);
  assert.equal(strategy.reposicao.sem_duplicar, true);
  assert.equal(strategy.reposicao.consultar_check_leads_antes_de_devolver, true);

  // Facebook não afrouxa: 48h, post do próprio dono.
  const facebook = buildSocialSearchStrategy({
    source: "facebook", niche: "assistência técnica",
    city: "São José dos Campos", quantity: 10,
  });
  assert.equal(facebook.atividade.max_dias, 2);
  assert.equal(facebook.atividade.max_horas, 48);
  assert.match(facebook.atividade.regra, /48h/);
  assert.equal(facebook.reposicao.quantidade_alvo, 10);
});

test("manual: createSearch grava estrategia_busca só nas fontes sociais", async () => {
  const inserted = { batches: [], tasks: [] };
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
    from(table) {
      return {
        insert(rows) {
          if (table === "search_batches") {
            inserted.batches.push(rows);
            return {
              select: () => ({
                single: async () => ({ data: { id: "batch-1" }, error: null }),
              }),
            };
          }
          inserted.tasks.push(...rows);
          return Promise.resolve({ error: null });
        },
        update: () => ({ eq: () => Promise.resolve({ error: null }) }),
      };
    },
  };
  const result = await createSearch(client, {
    sources: [
      { source: "google_maps", quantity: 30 },
      { source: "instagram", quantity: 30 },
      { source: "facebook", quantity: 30 },
    ],
    niche: "assistência técnica", country: "Brasil", state: "SP",
    city: "São José dos Campos",
  });
  assert.equal(result.error, undefined);
  const bySource = Object.fromEntries(inserted.tasks.map((t) => [t.source, t]));
  assert.equal(bySource.google_maps.filters.estrategia_busca, undefined);
  const instagram = bySource.instagram.filters.estrategia_busca;
  assert.ok(instagram.termos_busca.includes("conserto de celular"));
  assert.equal(instagram.abrangencia.cidades.length, 39);
  assert.equal(instagram.atividade.max_dias, 7);
  assert.equal(bySource.facebook.filters.atividade_max_dias, 2);
  assert.equal(bySource.facebook.filters.estrategia_busca.atividade.max_horas, 48);
});

test("contato só por direct/perfil entra; atividade continua ≤7d/48h", () => {
  const lead = {
    companyName: "Conserto Exemplo", city: "Jacareí", phone: null, email: null,
    instagramUrl: null,
    otherLinks: { perfil_url: "https://facebook.com/consertoexemplo" },
    lastActivityAt: "2026-12-20T12:00:00.000Z",
  };
  assert.deepEqual(validateAgentLead(lead, "facebook", NOW).errors, []);
  assert.deepEqual(validateAgentLead({
    ...lead, otherLinks: { direct_url: "https://threads.net/@consertoexemplo" },
  }, "threads", NOW).errors, []);
  // Sem nenhum contato continua fora; velho continua fora (sem afrouxar).
  assert.ok(validateAgentLead({ ...lead, otherLinks: {} }, "facebook", NOW)
    .errors.some((e) => /contato/.test(e)));
  assert.ok(validateAgentLead({
    ...lead, lastActivityAt: "2026-12-18T12:00:00.000Z",
  }, "facebook", NOW).errors.some((e) => /48h/.test(e)));
  assert.ok(validateAgentLead({
    ...lead, lastActivityAt: "2026-12-13T12:00:00.000Z",
  }, "instagram", NOW).errors.some((e) => /7 dias/.test(e)));

  // Elegibilidade da aprovação também aceita perfil como contato.
  assert.equal(leadEligibility({
    id: "l1", companyName: "Conserto Exemplo", source: "facebook",
    city: "Jacareí", otherLinks: lead.otherLinks,
    lastActivityAt: lead.lastActivityAt, status: "aguardando_aprovacao",
    attempts: 0,
  }, NOW).ok, true);

  // Mesmo perfil não duplica na reposição, mesmo com cidade grafada igual.
  const { fresh, duplicates } = filterNewLeads(
    [{ companyName: "Outra Loja", city: "Taubaté", otherLinks: lead.otherLinks }],
    [{ companyName: "Conserto Exemplo", city: "Jacareí", otherLinks: lead.otherLinks }],
  );
  assert.equal(fresh.length, 0);
  assert.deepEqual(duplicates[0].matchedKeyTypes, ["perfil"]);
});

test("programada e aprovação: estratégia ligada e migration do contato social", () => {
  const scheduled = read("src/lib/server/scheduledSearches.ts");
  assert.match(scheduled, /buildSocialSearchStrategy/);
  assert.match(scheduled, /estrategia_busca: estrategiaBusca/);
  assert.match(scheduled, /regionCities: isVale \? valeCities/);
  assert.match(scheduled, /priorityCity: cityOfDay/);

  const migration = read("supabase/migrations/202612210026_contato_perfil_social.sql");
  assert.match(migration, /create or replace function public\.approve_batch\(/);
  assert.match(migration, /create or replace function public\.approve_batch_source\(/);
  assert.match(migration, /other_links->>'perfil_url'/);
  assert.match(migration, /other_links->>'direct_url'/);
});
