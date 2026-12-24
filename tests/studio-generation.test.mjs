import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  MAX_GENERATION_BATCH, buildGenerationBrief, buildPreviewMessage,
  generationEligibility, nextGenerationStatus, previewPath, previewSlug,
  validateGeneratedSiteHtml, validateGenerationSelection,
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
