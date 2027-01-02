import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  MAX_GENERATION_BATCH, buildGenerationBrief, buildOfficialSiteCommand,
  buildPreviewMessage, canProviderExecuteGeneration, executorForMode,
  generationEligibility, mergeClientSiteSpecs, nextGenerationStatus,
  parseClientSiteSpecs, previewPath, previewSlug, selectSiteSkillPlan,
  taskGenerationExecutor, validateGeneratedSiteHtml,
  validateGenerationSelection,
} from "../src/lib/domain/studio-generation.ts";
import { formatActivityDetail } from "../src/lib/domain/activities.ts";

const lead = (patch = {}) => ({
  leadId: "lead-1", companyName: "Assistência Técnica São José",
  niche: "assistência técnica", city: "São José dos Campos", state: "SP",
  status: "frio", website: null, phone: "12999990000", source: "google_maps",
  ...patch,
});

test("slug do preview usa o nome do comércio, sem acento", () => {
  assert.equal(previewSlug("Assistência Técnica São José!"),
    "assistencia-tecnica-sao-jose");
  assert.equal(previewPath("loja-do-bairro"), "/preview/loja-do-bairro");
  assert.equal(previewSlug("!!!"), "comercio");
});

test("demonstrativo: só lote aprovado/Frios, sem site, com contato", () => {
  assert.equal(generationEligibility(lead(), "demonstrativo").ok, true);
  assert.equal(generationEligibility(
    lead({ status: "aguardando_aprovacao" }), "demonstrativo").ok, false);
  assert.equal(generationEligibility(
    lead({ status: "bloqueado" }), "demonstrativo").ok, false);
  assert.equal(generationEligibility(
    lead({ refusalCount: 3 }), "demonstrativo").ok, false);
  assert.equal(generationEligibility(
    lead({ website: "https://exemplo.com" }), "demonstrativo").ok, false);
  assert.equal(generationEligibility(
    lead({ phone: null }), "demonstrativo").ok, false);
});

test("final: só cliente cadastrado ou lead fechado", () => {
  assert.equal(generationEligibility(
    { clientId: "c1", companyName: "Cliente" }, "final").ok, true);
  assert.equal(generationEligibility(
    lead({ status: "fechado" }), "final").ok, true);
  assert.equal(generationEligibility(lead(), "final").ok, false);
});

test("seleção: máximo 10, sem repetir", () => {
  const many = Array.from({ length: MAX_GENERATION_BATCH + 1 }, (_, i) =>
    lead({ leadId: `lead-${i}`, companyName: `Loja ${i}` }));
  assert.equal(validateGenerationSelection(many, "demonstrativo").ok, false);
  assert.equal(validateGenerationSelection(
    many.slice(0, MAX_GENERATION_BATCH), "demonstrativo").ok, true);
  assert.equal(validateGenerationSelection(
    [lead(), lead()], "demonstrativo").ok, false);
  assert.equal(validateGenerationSelection([], "demonstrativo").ok, false);
});

test("briefing só com dado real e os 9 detalhes", () => {
  const brief = buildGenerationBrief({ mode: "demonstrativo", candidate: lead() });
  assert.equal(brief.business.name, "Assistência Técnica São José");
  const text = brief.instructions.join(" ");
  assert.match(text, /9 detalhes/);
  assert.match(text, /não inventar|Não inventar|nunca inventa|não existe/);
  assert.match(text, /#0A1628/);
  assert.match(text, /#0057FF/);
});

test("HTML devolvido precisa dos marcadores mínimos", () => {
  const good = `<!doctype html><html lang="pt-BR"><head>
    <meta name="viewport" content="width=device-width">
    <title>Loja</title><link rel="icon" href="data:image/svg+xml,x">
    <meta property="og:title" content="Loja">
    <style>html{scroll-behavior:smooth}
    @media (prefers-reduced-motion: reduce){*{animation:none}}</style>
    </head><body><footer>Loja</footer></body></html>`;
  assert.equal(validateGeneratedSiteHtml(good).ok, true);
  const bad = validateGeneratedSiteHtml("<html><body>oi</body></html>");
  assert.equal(bad.ok, false);
  assert.match(bad.error, /favicon/);
  assert.equal(validateGeneratedSiteHtml("").ok, false);
});

test("mensagem com link do preview, assinatura só primeiro nome", () => {
  const message = buildPreviewMessage({
    companyName: "Loja do Bairro", city: "Jacareí", mode: "demonstrativo",
    previewUrl: "https://sistema.exemplo/preview/loja-do-bairro",
    senderName: "Pablo Victor",
  });
  assert.match(message, /\/preview\/loja-do-bairro/);
  assert.match(message, /aqui em Jacareí/);
  assert.ok(message.endsWith("Pablo"));
  assert.doesNotMatch(message, /InVertex/);
});

test("transições de estado da geração", () => {
  assert.equal(nextGenerationStatus("aguardando_aprovacao", "aprovar"),
    "aprovado_publicado");
  assert.equal(nextGenerationStatus("na_fila", "aprovar"), null);
  assert.equal(nextGenerationStatus("aguardando_aprovacao", "rejeitar"),
    "rejeitado");
  assert.equal(nextGenerationStatus("rejeitado", "regenerar"), "na_fila");
  assert.equal(nextGenerationStatus("bloqueado_apagado", "regenerar"), null);
  assert.equal(nextGenerationStatus("gerando", "cancelar"), "cancelado");
});

test("migration 041: tabelas, RLS studio, trigger de bloqueio", () => {
  const sql = readFileSync(
    new URL("../supabase/migrations/202612240041_studio_geracao_sites.sql",
      import.meta.url), "utf8");
  assert.match(sql, /create table if not exists public\.studio_site_generations/);
  assert.match(sql, /create table if not exists public\.studio_site_versions/);
  assert.match(sql, /'site_generation'/);
  assert.match(sql, /'studio_sites'/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /has_permission\('studio','view'\)/);
  assert.match(sql, /has_permission\('studio','create'\)/);
  assert.match(sql, /has_permission\('studio','edit'\)/);
  assert.match(sql, /leads_bloqueio_apaga_preview/);
  assert.match(sql, /bloqueado_apagado/);
  assert.match(sql, /html = ''/);
  assert.match(sql, /^begin;/m);
  assert.match(sql, /commit;/);
  // Nenhum dado de cliente/lead nem credencial na migration.
  assert.doesNotMatch(sql, /insert into public\.(leads|clients)/i);
});

test("auditoria: detalhe em português, sem inglês técnico", () => {
  const detail = formatActivityDetail({
    transactions: 0, customer_name: "Loja", source: "threads",
    search_task_id: "abc",
  });
  assert.match(detail, /Transações: 0/);
  assert.match(detail, /Nome do cliente: Loja/);
  assert.match(detail, /Origem: Threads/);
  assert.match(detail, /Identificador da tarefa de busca: abc/);
  assert.doesNotMatch(detail, /Transactions|Customer name|Source:/);
});

test("menu e título sem truncar; botões Google legíveis", () => {
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.nav-label-text\{[^}]*white-space:normal/);
  assert.match(css, /\.page-head h1\{overflow-wrap:anywhere/);
  const expansion = readFileSync(
    new URL("../src/components/modules/ExpansionModule.tsx", import.meta.url),
    "utf8");
  assert.match(expansion, /Google Analytics \(GA4\)/);
  assert.match(expansion, /Conectar \{providerLabel\(provider\)\}/);
  assert.doesNotMatch(expansion, /provider\.replace/);
});

test("executor: demonstrativo é da Muse, final é do Claude Code", () => {
  assert.equal(executorForMode("demonstrativo"), "muse");
  assert.equal(executorForMode("final"), "claude_code");
  // Tarefa nova carrega executor; antiga infere pelo modo.
  assert.equal(taskGenerationExecutor("site_generation",
    { executor: "claude_code", mode: "final" }), "claude_code");
  assert.equal(taskGenerationExecutor("site_generation",
    { mode: "final" }), "claude_code");
  assert.equal(taskGenerationExecutor("site_generation",
    { mode: "demonstrativo" }), "muse");
  assert.equal(taskGenerationExecutor("search", {}), null);
  // Só a chave do executor enxerga/assume/devolve o site.
  assert.equal(canProviderExecuteGeneration("claude_code",
    "site_generation", { mode: "final" }), true);
  assert.equal(canProviderExecuteGeneration("muse",
    "site_generation", { mode: "final" }), false);
  assert.equal(canProviderExecuteGeneration("claude_code",
    "site_generation", { mode: "demonstrativo" }), false);
  assert.equal(canProviderExecuteGeneration("muse",
    "site_generation", { mode: "demonstrativo" }), true);
  assert.equal(canProviderExecuteGeneration("codex",
    "site_generation", { mode: "final" }), false);
  // Busca segue a regra atual, sem executor de site.
  assert.equal(canProviderExecuteGeneration("muse", "search", {}), true);
});

test("especificações do cliente: normaliza, limita e mescla com o briefing", () => {
  const specs = parseClientSiteSpecs({
    objective: " Captar pedidos ", pages: "Início, Serviços, Início",
    features: ["WhatsApp", "agendamento"], references: ["https://exemplo.test"],
  });
  assert.equal(specs.objective, "Captar pedidos");
  assert.deepEqual(specs.pages, ["Início", "Serviços"]);
  const merged = mergeClientSiteSpecs(
    parseClientSiteSpecs({ objective: "Do briefing", pages: ["Início"] }),
    parseClientSiteSpecs({ features: ["cardápio"] }));
  assert.equal(merged.objective, "Do briefing");
  assert.deepEqual(merged.pages, ["Início"]);
  assert.deepEqual(merged.features, ["cardápio"]);
  assert.deepEqual(parseClientSiteSpecs(null).pages, []);
});

test("plano de skills: núcleo em ordem, condicional só quando a spec pede", () => {
  const base = selectSiteSkillPlan(parseClientSiteSpecs({}), "final")
    .map((step) => step.skill);
  assert.deepEqual(base, [
    "caveman", "writing-plans", "design-taste-frontend", "avoid-ai-writing",
    "find-animation-opportunities", "gsap-core", "gsap-scrolltrigger",
    "gsap-performance", "emil-design-eng", "impeccable",
    "review-animations", "systematic-debugging",
    "verification-before-completion",
  ]);
  // Sem pedido na especificação, condicional não entra.
  for (const skill of ["prototype", "logo-designer", "apple-design",
    "pick-ui-library", "threejs-animation", "shader-glsl", "gsap-timeline"]) {
    assert.equal(base.includes(skill), false, skill);
  }
  const rich = selectSiteSkillPlan(parseClientSiteSpecs({
    objective: "Loja com agendamento e hero 3D, duas opções de layout",
    features: ["carrinho", "logo nova", "experiência mobile com gesto"],
  }), "final").map((step) => step.skill);
  for (const skill of ["prototype", "logo-designer", "apple-design",
    "pick-ui-library", "threejs-animation", "gsap-timeline"]) {
    assert.equal(rich.includes(skill), true, skill);
  }
  // Fora sempre, mesmo com especificação rica.
  for (const skill of ["using-superpowers", "indie-payment-kit",
    "google-maps-scraper", "scrapling-official", "reverse-engineering-saas"]) {
    assert.equal(rich.includes(skill), false, skill);
  }
  // Demonstrativo não planeja como cliente: sem writing-plans.
  const demo = selectSiteSkillPlan(parseClientSiteSpecs({}), "demonstrativo")
    .map((step) => step.skill);
  assert.equal(demo.includes("writing-plans"), false);
  assert.equal(demo[0], "design-taste-frontend");
});

test("comando oficial final: specs do cliente, skills em ordem, entrega MCP", () => {
  const brief = buildGenerationBrief({
    mode: "final",
    candidate: {
      clientId: "c1", companyName: "Loja do Cliente", niche: "varejo",
      city: "Jacareí", state: "SP", status: "fechado", phone: "12988887777",
    },
    specs: parseClientSiteSpecs({
      objective: "Captar pedidos pelo WhatsApp",
      pages: ["Início", "Cardápio", "Contato"],
      features: ["cardápio", "botão de WhatsApp"],
      approvedData: "Entrega grátis acima de R$ 80 (aprovado pelo cliente).",
    }),
  });
  assert.equal(brief.executor, "claude_code");
  const command = brief.officialCommand;
  assert.match(command, /SITE FINAL DE CLIENTE \(executor: Claude Code\)/);
  assert.match(command, /43 skills do kit instaladas/);
  assert.match(command, /Captar pedidos pelo WhatsApp/);
  assert.match(command, /Início, Cardápio, Contato/);
  assert.match(command, /Entrega grátis acima de R\$ 80/);
  assert.match(command, /12988887777/);
  assert.match(command, /Use a skill `writing-plans`/);
  assert.match(command, /Use a skill `design-taste-frontend`/);
  assert.match(command, /Use a skill `verification-before-completion`/);
  assert.ok(command.indexOf("writing-plans")
    < command.indexOf("design-taste-frontend"));
  assert.ok(command.indexOf("impeccable")
    < command.indexOf("verification-before-completion"));
  assert.match(command, /list_pending_tasks \(taskType: "site_generation"\)/);
  assert.match(command, /submit_site/);
  assert.match(command, /aguardando aprovação/);
  assert.match(command, /Não publicar, não fazer deploy/);
  assert.match(command, /9 detalhes profissionais/);
  // Campo não informado aparece como pendência, nunca inventado.
  assert.match(command, /não informado — não inventar/);
  // Craft Anything padronizado + economia de tokens no comando final.
  assert.match(command, /Craft Anything — padrão obrigatório/);
  assert.match(command, /storytold\/craft-anything/);
  assert.match(command, /Primeira criação de site nesta máquina: instalar primeiro/);
  assert.match(command, /skill de economia de tokens \(caveman\)/);
  assert.match(command, /Clean room sempre/);
  assert.match(command, /Use a skill `caveman`/);
});

test("comando demonstrativo: Muse modela as skills, sem fingir ativação", () => {
  const brief = buildGenerationBrief({ mode: "demonstrativo", candidate: lead() });
  assert.equal(brief.executor, "muse");
  assert.match(brief.officialCommand, /SITE DEMONSTRATIVO \(executor: Muse\)/);
  assert.match(brief.officialCommand, /modelando o pensamento das skills/);
  assert.match(brief.officialCommand, /sem fingir que ativou skill/);
  assert.match(brief.officialCommand, /site final de cliente é do Claude Code/);
  assert.doesNotMatch(brief.officialCommand, /submit_site/);
  const direct = buildOfficialSiteCommand({
    mode: "demonstrativo", business: brief.business, specs: brief.specs,
    skillPlan: brief.skillPlan,
  });
  assert.equal(direct, brief.officialCommand);
});

test("rotas da fila travam o executor e a tela mostra o comando oficial", () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  assert.match(read("src/app/api/agent/tasks/route.ts"),
    /canProviderExecuteGeneration/);
  assert.match(read("src/app/api/agent/tasks/[id]/claim/route.ts"),
    /generationExecutorError/);
  assert.match(read("src/app/api/agent/tasks/[id]/site/route.ts"),
    /canProviderExecuteGeneration/);
  const server = read("src/lib/server/studioGeneration.ts");
  assert.match(server, /executor: brief\.executor/);
  assert.match(server, /official_command: brief\.officialCommand/);
  assert.match(server, /return_mcp_tool: "submit_site"/);
  const screen = read("src/components/modules/StudioGeneration.tsx");
  assert.match(screen, /Especificações do cliente \(comando do Claude Code\)/);
  assert.match(screen, /Ver comando oficial deste site/);
  assert.match(screen, /Enviar .*sites finais para o Claude Code/);
  assert.match(screen, /demonstrativos com a Muse/);
});

import {
  applyVisualAdjustments, assessSiteBriefing, buildBriefingRequestMessage,
  parseVisualAdjustments, siteMotionCommandLines,
} from "../src/lib/domain/studio-generation.ts";

const briefingSpecs = (patch = {}) => parseClientSiteSpecs({
  objective: "Captar pedidos", services: "Corte e barba",
  photos: "10 fotos reais", logo: "não tem",
  testimonials: "não tem", references: ["referencia aprovada"],
  motion: { animation: "marcante", smoothScroll: "forte" },
  ...patch,
});

test("gerente: briefing completo libera; faltando essencial segura site final", () => {
  const candidate = lead({ status: "fechado" });
  assert.equal(assessSiteBriefing({
    mode: "final", candidate, specs: briefingSpecs(),
  }).blocked, false);
  const held = assessSiteBriefing({
    mode: "final", candidate, specs: briefingSpecs({ photos: "", logo: "" }),
  });
  assert.equal(held.blocked, true);
  assert.ok(held.missing.some((m) => m.includes("Fotos")));
  assert.match(buildBriefingRequestMessage({
    companyName: "Barbearia X", missing: held.missing,
  }), /Fotos/);
  // Demonstrativo de prospecção não trava.
  assert.equal(assessSiteBriefing({
    mode: "demonstrativo", candidate: lead(), specs: briefingSpecs({ photos: "" }),
  }).blocked, false);
});

test("movimento: intensidade e rolagem entram no comando oficial", () => {
  const lines = siteMotionCommandLines(
    { animation: "nenhuma", smoothScroll: "leve" }).join(" ");
  assert.match(lines, /Animação: nenhuma/);
  assert.match(lines, /Rolagem suave: leve/);
  const brief = buildGenerationBrief({
    mode: "final", candidate: lead({ status: "fechado" }),
    specs: briefingSpecs(),
  });
  assert.match(brief.officialCommand, /Animação: marcante/);
  assert.match(brief.officialCommand, /Rolagem suave: forte/);
  assert.equal(brief.briefing.complete, true);
});

test("editor visual: ajuste aplica na prévia e vai no comando", () => {
  const adjustments = parseVisualAdjustments([
    { kind: "texto", target: "Bem-vindo", value: "Peça pelo WhatsApp" },
    { kind: "cor_botoes", target: "botoes", value: "#0057ff" },
    { kind: "fonte_titulos", target: "titulos", value: "Montserrat" },
    { kind: "cor_botoes", target: "botoes", value: "vermelho" },
  ]);
  assert.equal(adjustments.length, 3);
  const html = applyVisualAdjustments(
    "<html><head></head><body><h1>Bem-vindo</h1></body></html>", adjustments);
  assert.match(html, /Peça pelo WhatsApp/);
  assert.match(html, /#0057ff/);
  assert.match(html, /Montserrat/);
  const brief = buildGenerationBrief({
    mode: "final", candidate: lead({ status: "fechado" }),
    specs: briefingSpecs(), visualAdjustments: adjustments,
  });
  assert.match(brief.officialCommand, /Ajustes do editor visual/);
  assert.match(brief.officialCommand, /Peça pelo WhatsApp/);
});
