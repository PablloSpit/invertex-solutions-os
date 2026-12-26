import assert from "node:assert/strict";
import test from "node:test";
import {
  LEAD_LIST_MIN_SCORE, buildLeadListCsv, buildLeadListFilters,
  buildLeadListHistory, filterRankedByMinScore, focusProgress,
  leadListCsvFilename, leadListMapPlace, nextFocusIndex,
  searchBrazilCities, validateLeadList,
} from "../src/lib/domain/lead-list.ts";
import { buildBellNotifications, bellSignature } from "../src/lib/domain/notification-bell.ts";
import {
  agendaToday, buildPartnerRanking, countContactsTodayBySource,
  dailyGoalProgress, stageMoveAction,
} from "../src/lib/domain/leads.ts";
import {
  messageLibraryForNiche, renderMessageTemplate,
} from "../src/lib/domain/message-library.ts";

const NOW = "2026-12-22T12:00:00-03:00";
const lead = (patch) => ({
  id: "l1", companyName: "Empresa", niche: "barbearia", city: "Campinas",
  state: "SP", source: "google_maps", status: "frio", attempts: 0, ...patch,
});

test("criar lista: autocomplete Brasil inteiro e cidade livre aceita", () => {
  assert.ok(searchBrazilCities("camp").some((c) => c.city === "Campinas" && c.uf === "SP"));
  assert.ok(searchBrazilCities("sao jose").length >= 2);
  assert.ok(searchBrazilCities("manaus").some((c) => c.uf === "AM"));
  assert.equal(leadListMapPlace("Campinas", "SP")?.uf, "SP");
  assert.equal(leadListMapPlace("Cidade Inventada", "SP"), null);
  const input = {
    niche: "barbearia", city: "Cidade Inventada", state: "SP",
    sources: ["google_maps", "instagram"], quantityPerSource: 30,
    quality: ["sem_site", "contato_direto"],
  };
  assert.equal(validateLeadList(input), null);
  assert.match(validateLeadList({ ...input, state: "XX" }), /estado/);
  const filters = buildLeadListFilters(input);
  assert.equal(filters.criar_lista, true);
  assert.equal(filters.nota_minima, 20);
  assert.equal(filters.ordenar_por, "nota_desc");
  assert.equal(filters.qualidade.sem_site, true);
});

test("lista: nota mínima 20 e ordena pela nota", () => {
  const strong = lead({ id: "a", companyName: "Forte", website: null,
    phone: "19 99999-0000", lastActivityAt: NOW,
    otherLinks: { avaliacoes: 5, decisor_nome: "Carlos", decisor_cargo: "dono" } });
  const weak = lead({ id: "b", companyName: "Fraca",
    website: "https://x.example", otherLinks: { avaliacoes: 300 } });
  const { ranked, belowMin } = filterRankedByMinScore([weak, strong], LEAD_LIST_MIN_SCORE, NOW);
  assert.deepEqual(ranked.map((x) => x.lead.id), ["a"]);
  assert.deepEqual(belowMin.map((x) => x.lead.id), ["b"]);
});

test("csv: nota, decisor e contato, sem inventar decisor", () => {
  const csv = buildLeadListCsv([
    lead({ companyName: "Barbearia; Central", website: null, phone: "19 99999-0000",
      otherLinks: { decisor_nome: "Carlos", decisor_cargo: "dono" } }),
    lead({ id: "l2", companyName: "Outra", website: null }),
  ], NOW);
  assert.match(csv, /Empresa;Nicho;Cidade;UF;Fonte;Nota;Decisor/);
  assert.match(csv, /"Barbearia; Central"/);
  assert.match(csv, /Carlos;dono;19 99999-0000/);
  assert.equal(leadListCsvFilename("Barbearia · Campinas/SP"), "barbearia-campinas-sp.csv");
});

test("histórico de listas: nicho, cidade, quantidade e nota média", () => {
  const tasks = [{
    batchId: "b1", source: "google_maps", niche: "barbearia",
    city: "Campinas", state: "SP", quantity: 30, resultCount: 2,
    filters: { criar_lista: true, lista_nome: "Barbearia · Campinas/SP" },
  }, {
    batchId: "b2", source: "instagram", niche: "restaurante",
    city: "Jacareí", state: "SP", quantity: 30, resultCount: 5, filters: {},
  }];
  const batches = [
    { id: "b1", status: "aguardando_aprovacao", createdAt: NOW },
    { id: "b2", status: "aprovado", createdAt: NOW },
  ];
  const leads = [
    { ...lead({ website: null, phone: "19 99999-0000" }), batchId: "b1" },
    { ...lead({ id: "l2", website: null }), batchId: "b1" },
  ];
  const history = buildLeadListHistory(tasks, batches, leads, NOW);
  assert.equal(history.length, 1);
  assert.equal(history[0].niche, "barbearia");
  assert.equal(history[0].city, "Campinas");
  assert.equal(history[0].quantity, 2);
  assert.ok(history[0].averageScore > 0);
});

test("foco, quadro, meta por fonte, agenda e ranking", () => {
  assert.equal(nextFocusIndex(0, 3), 1);
  assert.equal(nextFocusIndex(2, 3), null);
  assert.equal(focusProgress(0, 4), 25);
  assert.equal(stageMoveAction("frios", "aguardando_resposta"), "marcar_enviado");
  assert.equal(stageMoveAction("respondido", "interessado"), "interessado");
  assert.equal(stageMoveAction("interessado", "fechou_contrato"), null);
  assert.equal(stageMoveAction("aguardando_resposta", "followups"), null);
  const leads = [
    lead({ source: "instagram", lastContactAt: NOW, status: "respondeu",
      contactedBy: "p1" }),
    lead({ id: "l2", source: "instagram", lastContactAt: NOW,
      status: "fechado", contactedBy: "p2", soldBy: "p2" }),
    lead({ id: "l3", source: "google_maps", lastContactAt: "2026-12-20T12:00:00-03:00",
      status: "enviado", nextContactAt: "2026-12-21T12:00:00-03:00" }),
  ];
  const bySource = countContactsTodayBySource(leads, new Date(NOW));
  assert.equal(bySource.instagram, 2);
  assert.equal(bySource.google_maps, 0);
  assert.equal(dailyGoalProgress(15, 30), 50);
  assert.equal(agendaToday(leads, new Date(NOW)).overdue.length, 1);
  const ranking = buildPartnerRanking(leads, [
    { id: "p1", fullName: "Pablo Victor" },
    { id: "p2", fullName: "Matheus" },
  ]);
  assert.equal(ranking[0].name, "Matheus");
  assert.equal(ranking[0].sales, 1);
  assert.equal(ranking[1].replies, 1);
});

test("sino: lote pronto, respondeu e follow-up vencido", () => {
  const items = buildBellNotifications({
    pendingByBatch: [{ batchId: "b1", count: 35 }],
    repliedLeads: [{ id: "l1", companyName: "Barbearia Central", status: "respondeu" }],
    overdueFollowUps: [{ id: "l2", companyName: "Oficina Boa" }],
  });
  assert.deepEqual(items.map((i) => i.kind),
    ["lote_pronto", "lead_respondeu", "followup_vencido"]);
  assert.match(items[0].detail, /35 lead/);
  assert.ok(bellSignature(items).includes("lote:b1:35"));
  assert.deepEqual(buildBellNotifications({
    pendingByBatch: [], repliedLeads: [], overdueFollowUps: [],
  }), []);
});

test("biblioteca de mensagens por nicho reutilizável", () => {
  const templates = messageLibraryForNiche("barbearia");
  assert.ok(templates.some((t) => t.niche === "barbearia"));
  assert.ok(templates.some((t) => t.niche === "geral"));
  const text = renderMessageTemplate(templates[0],
    { empresa: "Barbearia Central", cidade: "Campinas", nicho: "barbearia" },
    "Pablo");
  assert.match(text, /Barbearia Central/);
  assert.match(text, /Pablo/);
  assert.doesNotMatch(text, /\{empresa\}|\{assinatura\}/);
});

import { compareLeadWithSheet, missingExtraHeaders } from "../src/lib/domain/sheetSync.ts";
import { funnelBySource, weeklyReport } from "../src/lib/domain/leads.ts";
import { buildProposalHtml } from "../src/lib/domain/proposal.ts";

test("sync CRM: colunas novas e divergência site x planilha", () => {
  assert.deepEqual(missingExtraHeaders(["Nome da Empresa", "Status"]),
    ["Nota", "Decisor", "Cargo do decisor", "Lista", "País", "Idioma", "Moeda"]);
  assert.deepEqual(missingExtraHeaders(
    ["Nota", "Decisor", "Cargo do decisor", "Lista", "País", "Idioma", "Moeda"]), []);
  const state = {
    externalLeadId: "L-1", companyName: "Barbearia Central", status: "frio",
    attempts: 0, score: 55, decisionMakerName: "Carlos",
  };
  const tabs = new Map([["Leads Frios", [
    ["ID do Lead", "Status", "Nota", "Decisor"],
    ["L-1", "Não contatado", "40", ""],
  ]]]);
  const divergences = compareLeadWithSheet(state, tabs);
  assert.deepEqual(divergences.map((d) => d.kind),
    ["nota_divergente", "decisor_divergente"]);
  assert.equal(compareLeadWithSheet(state, new Map())[0].kind,
    "ausente_na_planilha");
});

test("funil por fonte, relatório semanal e proposta da ficha", () => {
  const leads = [
    lead({ source: "instagram", status: "fechado", attempts: 2,
      lastContactAt: NOW, createdAt: NOW, website: null }),
    lead({ id: "l2", source: "instagram", status: "respondeu", attempts: 1,
      lastContactAt: NOW, createdAt: NOW }),
    lead({ id: "l3", source: "google_maps", status: "frio", attempts: 0 }),
  ];
  const funnel = funnelBySource(leads);
  assert.equal(funnel[0].source, "instagram");
  assert.equal(funnel[0].replyRate, 100);
  assert.equal(funnel[0].saleRate, 50);
  const weekly = weeklyReport(leads, new Date(NOW));
  assert.equal(weekly.contacts, 2);
  assert.equal(weekly.sales, 1);
  const html = buildProposalHtml(
    { ...leads[0], otherLinks: { decisor_nome: "Carlos" } }, "Pablo");
  assert.match(html, /Proposta/);
  assert.match(html, /Carlos/);
  assert.match(html, /R\$ __________/);
  assert.doesNotMatch(html, /garantia de|1ª posição/i);
});

test("sino: lead quente parado", () => {
  const items = buildBellNotifications({
    pendingByBatch: [], repliedLeads: [], overdueFollowUps: [],
    hotStaleLeads: [{ id: "l9", companyName: "Oficina Boa", days: 4 }],
  });
  assert.equal(items[0].kind, "lead_quente_parado");
  assert.match(items[0].detail, /4 dia/);
});

import { cityHeatMap, followUpCalendar } from "../src/lib/domain/leads.ts";

test("calendário de follow-ups e mapa de calor por cidade", () => {
  const leads = [
    lead({ status: "enviado", nextContactAt: "2026-12-21T12:00:00-03:00" }),
    lead({ id: "l2", status: "enviado", nextContactAt: NOW }),
    lead({ id: "l3", status: "fechado", city: "Campinas" }),
    lead({ id: "l4", status: "respondeu", city: "Jacareí" }),
  ];
  const calendar = followUpCalendar(leads, 14, new Date(NOW));
  assert.equal(calendar[0].label, "Vencidos");
  assert.equal(calendar[1].label, "Hoje");
  const heat = cityHeatMap(leads);
  assert.equal(heat[0].city, "Campinas");
  assert.equal(heat[0].heat, 100);
});

import { BRAZIL_STATE_SHAPES } from "../src/lib/domain/brazil-map.ts";

test("mapa da busca: 27 estados separados e selecionáveis", () => {
  assert.equal(BRAZIL_STATE_SHAPES.length, 27);
  const ufs = BRAZIL_STATE_SHAPES.map((s) => s.uf);
  assert.equal(new Set(ufs).size, 27);
  for (const shape of BRAZIL_STATE_SHAPES) {
    assert.match(shape.path, /^M[\d.,]+(L[\d.,]+)+Z/);
    assert.ok(shape.name.length > 1);
  }
});
