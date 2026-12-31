import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  contentApprovalIssue, defaultSocialHub, evaluateSocialAutomation, metaPartnerGuideMessage,
  parseSocialHub, viralScore,
} from "../src/lib/domain/socialHub.ts";
import { NAV_ITEMS } from "../src/lib/navigation.ts";
import { TOUR_TEXT_BY_HREF } from "../src/lib/domain/guided-tour.ts";

test("Social Media Hub entra no menu e no guia", () => {
  const item = NAV_ITEMS.find((x) => x.href === "/social-media-hub");
  assert.equal(item?.label, "Social Media Hub");
  assert.equal(item?.module, "marketing");
  assert.ok(TOUR_TEXT_BY_HREF["/social-media-hub"]);
});

test("padrões separam pessoal e empresa e publicação automática nasce desligada", () => {
  const config = defaultSocialHub("pabllocosta.001@gmail.com");
  assert.equal(config.accounts.find((a) => a.id === "ig-pessoal")?.handle, "pabloviicto_r");
  assert.equal(config.accounts.find((a) => a.id === "ig-empresa")?.handle, "invertexsolutions");
  assert.ok(config.patterns.some((p) => p.accountId === "ig-pessoal" && p.kind === "video_rosto"));
  assert.ok(config.patterns.some((p) => p.accountId === "ig-empresa" && p.kind === "reel_ia"));
  assert.equal(config.settings.autoPublish, false);
  assert.equal(parseSocialHub({ settings: { autoPublish: true } }).settings.autoPublish, false);
});

test("palavra-chave, outro comentário, boas-vindas e venda têm respostas distintas", () => {
  const account = defaultSocialHub("pabllocosta.001@gmail.com").accounts[1];
  account.welcomeEnabled = true;
  account.keywordEnabled = true;
  assert.equal(evaluateSocialAutomation(account, { type: "novo_seguidor" }).action, "boas_vindas");
  assert.equal(evaluateSocialAutomation(account, { type: "comentario", text: "SITE" }).action, "palavra_chave");
  assert.equal(evaluateSocialAutomation(account, { type: "comentario", text: "muito bom" }).action, "resposta_padrao");
  assert.equal(evaluateSocialAutomation(account, { type: "direct", text: "qual o preço do site?" }).action, "intencao_venda");
});

test("índice de viralização mostra componentes e falta de dado", () => {
  const result = viralScore({
    id: "t", accountId: "ig-empresa", competitor: "x", url: "", format: "Reel",
    theme: "site", hook: "erro", publishedAt: "", views: 10000,
    profileAverageViews: 1000, likes: 500, comments: 100, shares: null, saves: null,
    ageHours: 5, hookScore: 9, trendScore: 8, fitScore: 10, notes: "",
  });
  assert.ok(result.score > 50 && result.score <= 100);
  assert.equal(result.parts.gancho, 9);
  assert.equal(result.confidence, "alta");
});

test("aprovação exige legenda e exatamente cinco hashtags", () => {
  const content = {
    id: "c", accountId: "ig-empresa", platform: "instagram", format: "Carrossel",
    title: "Teste", objective: "", hook: "Gancho", script: "", scenes: "",
    caption: "Legenda", hashtags: "#a #b #c #d", cta: "", mediaUrl: "",
    status: "aguardando_aprovacao", scheduledAt: "", version: 1,
    approvedVersion: null, approvedAt: null, sourceTrendId: "", notes: "", updatedAt: "",
  };
  assert.match(contentApprovalIssue(content, 5), /exatamente 5/);
  content.hashtags += " #e";
  assert.equal(contentApprovalIssue(content, 5), null);
});

test("API usa dono da sessão e configuração cifrada por sócio", () => {
  const route = readFileSync("src/app/api/social-media-hub/route.ts", "utf8");
  const server = readFileSync("src/lib/server/socialHub.ts", "utf8");
  assert.match(route, /g\.profile\.id/);
  assert.doesNotMatch(route, /body\.owner/);
  assert.match(server, /social_media_hub:\$\{owner\}/);
  assert.match(server, /encryptSecret/);
  assert.match(server, /invertexsolutions/);
});

test("Makers: valores aprovados 157/257/357 e divisão Claude/Codex/Muse", () => {
  const config = defaultSocialHub("pabllocosta.001@gmail.com");
  assert.equal(config.packages.length, 3);
  assert.deepEqual(config.packages.map((p) => p.monthlyPriceCents),
    [15700, 25700, 35700]);
  assert.deepEqual(config.packages.map((p) => [
    p.carouselsPerMonth, p.videosPerMonth, p.storiesPerMonth]),
    [[4, 0, 8], [8, 8, 12], [8, 8, 16]]);
  assert.equal(config.aiAssignments.video, "agent:claude_code");
  assert.equal(config.aiAssignments.carrossel, "agent:codex");
  assert.equal(config.aiAssignments.calendario, "agent:muse");
  assert.equal(config.aiAssignments.publicacao, "agent:muse");
  assert.equal(config.aiAssignments.relatorio, "agent:muse");
  assert.equal(config.aiAssignments.captacao, "agent:muse");
  // Configuração antiga (tudo Muse) migra vídeo/carrossel; escolha
  // diferente do sócio é respeitada.
  const migrated = parseSocialHub({ aiAssignments: { video: "agent:muse", carrossel: "agent:muse" } });
  assert.equal(migrated.aiAssignments.video, "agent:claude_code");
  assert.equal(migrated.aiAssignments.carrossel, "agent:codex");
  const kept = parseSocialHub({ aiAssignments: { video: "agent:codex" } });
  assert.equal(kept.aiAssignments.video, "agent:codex");
});

test("Makers: cliente, captação e banco do cliente sobrevivem ao parse", () => {
  const config = parseSocialHub({
    clients: [{ id: "c1", businessName: "Padaria", packageId: "makers-completo", status: "ativo" }],
    captureLeads: [{ id: "l1", businessName: "Loja", status: "novo" }],
    clientAssets: [{ id: "a1", clientId: "c1", kind: "video", title: "Fachada", usageConfirmed: true }],
    contents: [{ id: "p1", accountId: "ig-empresa", clientId: "c1", title: "Post" }],
  });
  assert.equal(config.clients[0].status, "ativo");
  assert.equal(config.captureLeads[0].status, "novo");
  assert.equal(config.clientAssets[0].usageConfirmed, true);
  assert.equal(config.contents[0].clientId, "c1");
  const route = readFileSync("src/app/api/social-media-hub/route.ts", "utf8");
  assert.match(route, /social-makers\/\$\{g\.profile\.id\}\//);
  const migration = readFileSync(
    "supabase/migrations/202612300086_social_media_makers.sql", "utf8");
  assert.match(migration, /social-media-makers-completo/);
  assert.match(migration, /15700/);
  assert.match(migration, /service_prices/);
  assert.match(migration, /where not exists/);
  assert.match(migration, /makers_completo/);
});


test("passo a passo Meta parceiro leva ID, link e sem senha", () => {
  const msg = metaPartnerGuideMessage(
    { businessName: "Padaria", contactName: "Ana", handle: "padaria" }, "123456789");
  assert.match(msg, /business\.facebook\.com/);
  assert.match(msg, /Parceiros/);
  assert.match(msg, /123456789/);
  assert.match(msg, /sem precisar da sua senha/);
  const parsed = parseSocialHub({ settings: { metaBusinessId: "12a34" },
    clients: [{ businessName: "X", metaPartnerStatus: "conectado" }] });
  assert.equal(parsed.settings.metaBusinessId, "1234");
  assert.equal(parsed.clients[0].metaPartnerStatus, "conectado");
});

test("Adicionar abre card rolável e salvar fica dentro do card", () => {
  const hub = readFileSync("src/components/modules/SocialMediaHubModule.tsx", "utf8");
  for (const kind of ["pacote", "cliente", "interessado", "material", "conta",
    "concorrente", "tendencia", "conteudo", "padrao", "fluxo", "metrica"]) {
    assert.match(hub, new RegExp(`openEditor\\("${kind}"`));
  }
  assert.match(hub, /<Modal open wide title=\{editor\.title\}/);
  assert.match(hub, /if \(await save\(\)\) setEditor\(null\)/);
  assert.doesNotMatch(hub, /<details><summary>Editar pacote/);
  const diag = readFileSync(
    "src/components/modules/DiagnosticoDetalheModule.tsx", "utf8");
  assert.match(diag, /<Modal open title="Adicionar achado manual"/);
});
