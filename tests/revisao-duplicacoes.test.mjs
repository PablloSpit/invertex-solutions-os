import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const nav = read("src/lib/navigation.ts");
const hrefs = [...nav.matchAll(/href: "([^"]+)"/g)].map((m) => m[1]);

test("menu: cada item abre rota própria existente, sem href duplicado", () => {
  assert.equal(new Set(hrefs).size, hrefs.length);
  for (const href of hrefs) {
    assert.ok(
      existsSync(new URL(`../src/app/(app)${href}/page.tsx`, import.meta.url)),
      `rota do menu sem página: ${href}`,
    );
  }
});

test("Financeiro não repete o Dashboard (KPIs/gráfico/rankings só lá)", () => {
  const finance = read("src/components/modules/FinanceModule.tsx");
  const dashboard = read("src/components/modules/DashboardModule.tsx");
  for (const block of ["SalesKpis", "SalesChartCard", "SalesRankings"]) {
    assert.doesNotMatch(finance, new RegExp(block), block);
    assert.match(dashboard, new RegExp(block), block);
  }
  // Pacote 29/12: filtro BRL/USD (sem conversão) também no Financeiro;
  // seletor de moeda não é KPI/gráfico/ranking duplicado.
  assert.match(finance, /CurrencySelector/);
  assert.match(dashboard, /CurrencySelector/);
  // Financeiro é a tela completa: assinaturas e Cakto/Infinity próprios.
  assert.match(finance, /Assinaturas e mensalidades/);
  assert.match(finance, /listBillingReminders/);
  assert.match(finance, /href="\/cakto-infinity"/);
  assert.match(finance, /href="\/cobrancas"/);
});

test("monitoramento mora só no InVertex Monitor, não em Automações", () => {
  const automations = read("src/components/modules/AutomationsModule.tsx");
  assert.doesNotMatch(automations, /Cadastrar site|Verificar agora/);
  assert.doesNotMatch(automations, /monitored_sites/);
  assert.match(automations, /href="\/monitor"/);
  assert.match(automations, /href="\/regras-automacao"/);
  const expansion = read("src/components/modules/ExpansionModule.tsx");
  assert.match(expansion, /title: "InVertex Monitor"/);
  assert.match(expansion, /Verificar agora/);
});

test("Google Connect só com produtos Google, título e grupo certos", () => {
  const expansion = read("src/components/modules/ExpansionModule.tsx");
  assert.match(expansion, /title: "Google Connect"/);
  assert.match(expansion, /title: "Regras de automação"/);
  assert.doesNotMatch(expansion, /"google_ads", "assinatura", "cakto"/);
  assert.doesNotMatch(expansion, /pendingBanner\("assinatura_eletronica"\)/);
});

test("Radar e Check-up: regras/metodologia recolhidas, foco no resultado", () => {
  const radar = read("src/components/modules/RadarModule.tsx");
  assert.match(radar, /<Accordion title="Regras de pontuação"/);
  assert.ok(
    radar.indexOf("Leads classificados") < radar.indexOf("Regras de pontuação"),
    "leads antes das regras",
  );
  const checkup = read("src/components/modules/CheckupModule.tsx");
  assert.match(checkup, /<Accordion title=\{`Metodologia e pesos/);
  assert.ok(
    checkup.indexOf("Histórico de check-ups") < checkup.indexOf("Metodologia e pesos"),
    "histórico antes da metodologia",
  );
});

test("Inteligência organizada: pendência acionável, sem simular", () => {
  const intelligence = read("src/components/modules/IntelligenceModule.tsx");
  assert.match(intelligence, /O que falta para IA generativa/);
  assert.match(intelligence, /href="\/usuarios"/);
  assert.doesNotMatch(intelligence, /type="date"/);
  const extras = read("src/components/modules/DiagnosticoExtrasModule.tsx");
  assert.match(extras, /Checklist \(\{checklist\.length\} itens\)/);
  assert.match(extras, />\s*Integrações\s*</);
  assert.match(extras, /integration\.missing/);
  const marketing = read("src/components/modules/MarketingModule.tsx");
  assert.match(marketing, /Ads e Creative AI: pendente de configuração/);
  assert.match(marketing, /<CreateBox open=\{box === "campanha"\}/);
  assert.match(marketing, /<CreateBox open=\{box === "criativo"\}/);
  const knowledge = read("src/components/modules/KnowledgeModule.tsx");
  assert.match(knowledge, /<CreateBox open=\{box\}/);
  const settings = read("src/components/modules/SettingsModule.tsx");
  assert.match(settings, /Ofertas: \$\{product\.offersCents/);
  const notifications = read("src/components/modules/NotificationsModule.tsx");
  assert.match(notifications, /Não lidas \(\{unread\}\)/);
  const audit = read("src/components/modules/ActivitiesModule.tsx");
  assert.match(audit, /Data inicial depois da final/);
});
