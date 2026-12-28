import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  canRedeem, enrollmentUrl, extractMemberToken, loyaltyCan, memberCardUrl,
  normalizeBrandColor, parseCoordinate, relevantLocations, validateBranding,
  memberNameMatches, memberQrPayload, normalizePhone, normalizeSlug, programOperationPoints,
  transactionDelta,
  validateEnrollment, validateProgram, validateSlug, walletEnvStatus,
} from "../src/lib/domain/comercio-fideliza.ts";
import { qrMatrix, qrSvg } from "../src/lib/domain/qr-code.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("fideliza: slug, inscrição e programa validados", () => {
  assert.equal(normalizeSlug("Padaria do Zé!"), "padaria-do-ze");
  assert.equal(validateSlug("padaria-teste"), null);
  assert.ok(validateSlug("api"));
  assert.equal(normalizePhone("(12) 98852-6733"), "12988526733");
  assert.equal(validateEnrollment({ name: "Ana", phone: "12988526733", consent: true }), null);
  assert.equal(validateEnrollment({ name: "Ana", email: "ana@exemplo.com", consent: true }), null);
  assert.ok(validateEnrollment({ name: "Ana", consent: true }));
  assert.ok(validateEnrollment({ name: "Ana", phone: "12988526733", consent: false }));
  assert.ok(validateProgram({
    name: "Clube", rewardTitle: "", pointsPerTransaction: 1,
    rewardThreshold: 10, status: "active", earningMode: "visit",
  }));
  assert.equal(validateProgram({
    name: "Clube", rewardTitle: "1 café", pointsPerTransaction: 1,
    rewardThreshold: 10, status: "active", earningMode: "visit",
  }), null);
});

test("fideliza: recuperação confere nome do cadastro sem expor outro cliente", () => {
  assert.equal(memberNameMatches("PABLO VICTOR DA SILVA COSTA", "Pablo Victor da Silva Costa"), true);
  assert.equal(memberNameMatches("Pablo Victor da Silva Costa", "Pablo Costa"), true);
  assert.equal(memberNameMatches("Maria José Souza", "maria jose souza"), true);
  assert.equal(memberNameMatches("Pablo Victor da Silva Costa", "Pablo Silva"), false);
  assert.equal(memberNameMatches("Pablo Costa", "Matheus Costa"), false);
  assert.equal(memberNameMatches("", "Pablo"), false);
});

test("fideliza: ledger nunca deixa saldo negativo", () => {
  assert.deepEqual(
    transactionDelta({ type: "earn", points: 3, balance: 7 }),
    { ok: true, delta: 3, balanceAfter: 10 });
  assert.deepEqual(
    transactionDelta({ type: "redeem", points: 10, balance: 10 }),
    { ok: true, delta: -10, balanceAfter: 0 });
  assert.equal(transactionDelta({ type: "redeem", points: 10, balance: 9 }).ok, false);
  assert.equal(transactionDelta({ type: "adjustment", points: -5, balance: 3 }).ok, false);
  assert.equal(canRedeem(10, 10), true);
  assert.equal(canRedeem(9, 10), false);
});

test("fideliza: QR do cartão é URL do sistema; caixa aceita novo e legado", () => {
  assert.equal(
    enrollmentUrl("https://exemplo.com/", "Loja Teste"),
    "https://exemplo.com/fideliza/loja-teste");
  assert.equal(
    memberCardUrl("https://exemplo.com/", "token-opaco-123"),
    "https://exemplo.com/fideliza/cartao/token-opaco-123");
  const payload = memberQrPayload("https://exemplo.com", "token-opaco-123");
  assert.equal(payload, "https://exemplo.com/fideliza/cartao/token-opaco-123");
  assert.equal(extractMemberToken(payload), "token-opaco-123");
  assert.equal(
    extractMemberToken("https://exemplo.com/fideliza/cartao/token-opaco-123?x=1"),
    "token-opaco-123");
  // Cartões já salvos no formato antigo continuam valendo no caixa.
  assert.equal(extractMemberToken("FIDELIZA:token-opaco-123"), "token-opaco-123");
  assert.equal(extractMemberToken("token-opaco-123"), "token-opaco-123");
  assert.equal(memberQrPayload("", "token-opaco-123"), "FIDELIZA:token-opaco-123");
  assert.ok(validateSlug("cartao"));
});

test("fideliza: papéis — atendente só opera, dono configura, super tudo", () => {
  assert.equal(loyaltyCan("merchant_staff", "operate"), true);
  assert.equal(loyaltyCan("merchant_staff", "configure"), false);
  assert.equal(loyaltyCan("merchant_owner", "configure"), true);
  assert.equal(loyaltyCan("merchant_owner", "global"), false);
  assert.equal(loyaltyCan("super_admin", "global"), true);
});

test("fideliza: sem credencial Google, estado é não configurado honesto", () => {
  const empty = walletEnvStatus({});
  assert.equal(empty.configured, false);
  assert.equal(empty.enabled, false);
  assert.equal(empty.issuerMasked, null);
  assert.equal(empty.missing.length, 4);
  const full = walletEnvStatus({
    GOOGLE_WALLET_ISSUER_ID: "1234567890",
    GOOGLE_WALLET_SERVICE_ACCOUNT_JSON_BASE64: "e30=",
    GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL: "a@b.iam.gserviceaccount.com",
    GOOGLE_WALLET_PROJECT_ID: "projeto",
    GOOGLE_WALLET_ENABLED: "true",
  });
  assert.equal(full.configured, true);
  assert.equal(full.issuerMasked, "••••7890");
});

test("qr: matriz válida, finder e SVG com margem", () => {
  const qr = qrMatrix("HELLO");
  assert.equal(qr.version, 1);
  assert.equal(qr.size, 21);
  // Finder superior esquerdo.
  assert.equal(qr.modules[0].slice(0, 7).every(Boolean), true);
  assert.equal(qr.modules[1][0], true);
  assert.equal(qr.modules[1][1], false);
  const url = qrMatrix("https://invertex-solutions-os.vercel.app/fideliza/loja-teste");
  assert.ok(url.version >= 4);
  const svg = qrSvg("https://exemplo.com/fideliza/loja", "QR da loja");
  assert.match(svg, /<svg/);
  assert.match(svg, /aria-label="QR da loja"/);
  // Gerador até a versão 20 (QR longo do WhatsApp Auto, 27/12/2026).
  assert.ok(qrMatrix("x".repeat(500)).version > 10);
  assert.throws(() => qrMatrix("x".repeat(2000)));
});

test("fideliza: migration multiempresa, RLS e ledger imutável", () => {
  const sql = read("supabase/migrations/202612220028_comercio_fideliza.sql");
  for (const table of ["merchants", "merchant_users", "merchant_locations",
    "loyalty_programs", "loyalty_members", "loyalty_transactions",
    "wallet_sync_logs", "loyalty_audit_logs"]) {
    assert.ok(sql.includes(`create table if not exists public.${table}`), table);
    assert.ok(sql.includes(`alter table public.${table} enable row level security`), table);
  }
  assert.match(sql, /loyalty_apply_transaction/);
  assert.match(sql, /for update/);
  assert.match(sql, /Ledger de fidelidade é imutável/);
  assert.match(sql, /revoke insert, update, delete on public\.loyalty_transactions/);
  assert.match(sql, /wallet_qr_token_hash/);
  assert.ok(!sql.includes("wallet_qr_token text"));
});

test("fideliza: navegação com badge Teste e Apple em breve sem emissão", () => {
  const nav = read("src/lib/navigation.ts");
  assert.match(nav, /\/comercio-fideliza/);
  assert.match(nav, /badge: "Teste"/);
  const providers = read("src/lib/server/walletProviders.ts");
  assert.match(providers, /class GoogleWalletProvider/);
  assert.match(providers, /class AppleWalletProvider/);
  assert.match(providers, /not_configured/);
  assert.ok(!providers.includes(".pkpass"));
  const proxy = read("src/proxy.ts");
  assert.match(proxy, /\/fideliza\//);
  const env = read(".env.example");
  for (const key of ["GOOGLE_WALLET_ISSUER_ID",
    "GOOGLE_WALLET_SERVICE_ACCOUNT_JSON_BASE64", "GOOGLE_WALLET_ENABLED=false"]) {
    assert.ok(env.includes(key), key);
  }
});

test("fideliza: personalização do cartão validada (cor e imagens https)", () => {
  assert.equal(normalizeBrandColor("#0a1628"), "#0A1628");
  assert.equal(normalizeBrandColor("azul"), null);
  assert.equal(validateBranding({
    logoUrl: "https://loja.exemplo/logo.png",
    heroImageUrl: "https://loja.exemplo/faixa.jpg", brandColor: "#8A4B12",
  }), null);
  assert.equal(validateBranding({ logoUrl: "", heroImageUrl: "", brandColor: "" }), null);
  assert.ok(validateBranding({
    logoUrl: "http://loja.exemplo/logo.png", heroImageUrl: "", brandColor: "#0A1628",
  }));
  assert.ok(validateBranding({ logoUrl: "", heroImageUrl: "", brandColor: "vermelho" }));
});

test("fideliza: proximidade só com interruptor ligado e coordenada válida", () => {
  const locs = [
    { latitude: -23.2237, longitude: -45.9009, active: true },
    { latitude: -23.2237, longitude: -45.9009, active: true },
    { latitude: null, longitude: null, active: true },
    { latitude: 999, longitude: 0, active: true },
    { latitude: -23.1, longitude: -45.8, active: false },
  ];
  assert.deepEqual(relevantLocations(locs, false), []);
  assert.deepEqual(relevantLocations(locs, true),
    [{ latitude: -23.2237, longitude: -45.9009 }]);
  const many = Array.from({ length: 15 }, (_, i) => ({
    latitude: -23 - i / 100, longitude: -45 - i / 100, active: true,
  }));
  assert.equal(relevantLocations(many, true).length, 10);
  assert.equal(parseCoordinate("-23,2237", "lat"), -23.2237);
  assert.equal(parseCoordinate("999", "lat"), null);
  assert.equal(parseCoordinate("", "lng"), null);
});

test("fideliza: classe do Wallet recebe marca e locais relevantes", () => {
  const provider = read("src/lib/server/walletProviders.ts");
  assert.match(provider, /hexBackgroundColor/);
  assert.match(provider, /heroImage/);
  assert.match(provider, /programLogo/);
  assert.match(provider, /merchantLocations/);
  const migration = read(
    "supabase/migrations/202612230029_fideliza_personalizacao_proximidade.sql");
  assert.match(migration, /brand_color/);
  assert.match(migration, /hero_image_url/);
  assert.match(migration, /proximity_enabled/);
});

test("fideliza: classe do Wallet sempre UNDER_REVIEW (criação e sync)", () => {
  const provider = read("src/lib/server/walletProviders.ts");
  const start = provider.indexOf("async createProgramClass");
  const end = provider.indexOf("async issueMemberPass");
  assert.ok(start >= 0 && end > start);
  const segment = provider.slice(start, end);
  // O payload compartilhado (branding) carrega o status válido de gravação;
  // omitir no PATCH faz o Google recusar o APPROVED atual com 400.
  assert.match(segment, /const branding[^=]*=\s*\{[^}]*reviewStatus: "UNDER_REVIEW"/s);
  assert.match(segment, /"PATCH", `\/loyaltyClass\/\$\{encodeURIComponent\(classId\)\}`, branding\)/);
  assert.match(segment, /"POST", "\/loyaltyClass", \{[^}]*\.\.\.branding/s);
  assert.doesNotMatch(segment, /reviewStatus: "APPROVED"/);
});

test("fideliza: upload de imagem da marca validado com tamanho recomendado", async () => {
  const domain = await import("../src/lib/domain/comercio-fideliza.ts");
  assert.equal(domain.BRAND_IMAGE_SPECS.logo.width, 660);
  assert.equal(domain.BRAND_IMAGE_SPECS.logo.height, 660);
  assert.equal(domain.BRAND_IMAGE_SPECS.hero.width, 1032);
  assert.equal(domain.BRAND_IMAGE_SPECS.hero.height, 336);
  assert.equal(domain.validateBrandImageFile("logo",
    { type: "image/png", size: 1000, width: 660, height: 660 }).error, null);
  assert.ok(domain.validateBrandImageFile("logo",
    { type: "image/gif", size: 1000 }).error);
  assert.ok(domain.validateBrandImageFile("hero",
    { type: "image/jpeg", size: 3 * 1024 * 1024 }).error);
  const warn = domain.validateBrandImageFile("hero",
    { type: "image/png", size: 1000, width: 1869, height: 362 });
  assert.equal(warn.error, null);
  assert.ok(warn.warning);
  const path = domain.brandImagePath(
    "123e4567-e89b-12d3-a456-426614174000", "logo", "image/png", "abc-123");
  assert.equal(path, "123e4567-e89b-12d3-a456-426614174000/logo-abc-123.png");
  assert.equal(domain.brandImagePath("../etc", "logo", "image/png", "x"), null);
});

test("fideliza: migration 030 bucket seguro e exclusão lógica de cliente", () => {
  const sql = read(
    "supabase/migrations/202612230030_fideliza_upload_exclusao_cliente.sql");
  assert.match(sql, /fideliza-brand/);
  assert.match(sql, /loyalty_can_configure/);
  assert.match(sql, /2097152/);
  assert.match(sql, /deleted_at/);
  const route = read("src/app/api/comercio-fideliza/members/[id]/delete/route.ts");
  assert.match(route, /merchant_owner/);
  assert.match(route, /confirmName/);
  assert.match(route, /member\.deleted/);
  assert.doesNotMatch(route, /\.delete\(\)/);
  const module_ = read("src/components/modules/ComercioFidelizaModule.tsx");
  assert.match(module_, /Selecionar imagem do aparelho/);
  assert.match(module_, /Apagar cliente/);
  assert.match(module_, /BRAND_IMAGE_SPECS/);
});

test("fideliza: regra de pontos 100% — visita/compra, meta e resgate", () => {
  const visitas = { earningMode: "visit", pointsPerTransaction: 5, rewardThreshold: 10 };
  const compras = { earningMode: "points", pointsPerTransaction: 3, rewardThreshold: 10 };
  // Visita vale sempre 1, compra vale o configurado, resgate custa a meta.
  assert.equal(programOperationPoints(visitas, "earn"), 1);
  assert.equal(programOperationPoints(compras, "earn"), 3);
  assert.equal(programOperationPoints(visitas, "redeem"), 10);
  assert.equal(programOperationPoints(compras, "adjustment"), null);

  // Fluxo visitas: 10 visitas = meta, resgate zera.
  let balance = 0;
  for (let i = 0; i < 10; i += 1) {
    const r = transactionDelta({
      type: "earn", points: programOperationPoints(visitas, "earn"), balance });
    assert.equal(r.ok, true); balance = r.balanceAfter;
  }
  assert.equal(balance, 10);
  assert.equal(canRedeem(balance, visitas.rewardThreshold), true);
  const redeem = transactionDelta({
    type: "redeem", points: programOperationPoints(visitas, "redeem"), balance });
  assert.deepEqual(redeem, { ok: true, delta: -10, balanceAfter: 0 });

  // Fluxo compras: 3+3+3+3=12, resgate desconta só a meta e sobra 2.
  balance = 0;
  for (let i = 0; i < 4; i += 1) {
    balance = transactionDelta({
      type: "earn", points: programOperationPoints(compras, "earn"), balance }).balanceAfter;
  }
  assert.equal(balance, 12);
  assert.equal(transactionDelta({
    type: "redeem", points: programOperationPoints(compras, "redeem"), balance,
  }).balanceAfter, 2);
  // Abaixo da meta não resgata.
  assert.equal(canRedeem(9, 10), false);
  assert.equal(transactionDelta({ type: "redeem", points: 10, balance: 9 }).ok, false);

  // Servidor impõe a regra (não aceita quantidade da tela) e sincroniza Wallet.
  const route = read("src/app/api/comercio-fideliza/operations/route.ts");
  assert.match(route, /programOperationPoints/);
  assert.match(route, /p_points: points/);
  assert.match(route, /syncMemberWallet/);
});

test("fideliza: excluir comércio/programa só ADM Master com confirmação", () => {
  const sql = read("supabase/migrations/202612240031_fideliza_excluir_comercio_programa.sql");
  assert.match(sql, /loyalty_delete_merchant/);
  assert.match(sql, /loyalty_delete_program/);
  assert.match(sql, /grant execute .* to service_role/);
  assert.match(sql, /revoke all .* from public, anon, authenticated/);
  for (const route of [
    "src/app/api/comercio-fideliza/merchants/[id]/delete/route.ts",
    "src/app/api/comercio-fideliza/programs/[id]/delete/route.ts",
  ]) {
    const code = read(route);
    assert.match(code, /admin_master/);
    assert.match(code, /confirmName/);
  }
  const ui = read("src/components/modules/ComercioFidelizaModule.tsx");
  assert.match(ui, /Excluir comércio/);
  assert.match(ui, /Excluir programa/);
  assert.match(ui, /<strong>Teste<\/strong>/);
  assert.match(ui, /<strong>Real<\/strong>/);
});

test("fideliza: botão no topo e abas com estado vazio sem comércio", () => {
  const ui = read("src/components/modules/ComercioFidelizaModule.tsx");
  // Botão no topo abre o cadastro (Teste/Real mantidos).
  assert.match(ui, /Adicionar comércio/);
  assert.match(ui, /openNewMerchant/);
  assert.match(ui, /<CreateBox open=\{isSuper && showNewMerchant\} title="Adicionar comércio"/);
  assert.match(ui, /<strong>Teste<\/strong>/);
  assert.match(ui, /<strong>Real<\/strong>/);
  // Sem comércio, cada aba mostra estado vazio próprio orientando cadastrar,
  // em vez de tela morta (conteúdo das abas só existe com comércio).
  assert.match(ui, /TAB_EMPTY_DESCRIPTIONS/);
  for (const tab of ["Programa", "Cartão", "Clientes", "Operações", "Equipe",
    "Página pública", "Carteiras", "Auditoria"]) {
    assert.match(ui, new RegExp(`"${tab}":`));
  }
  assert.match(ui, /\{tab\}: nenhum comércio cadastrado ainda/);
});
