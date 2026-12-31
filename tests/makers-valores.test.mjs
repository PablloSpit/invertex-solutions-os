import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MAKERS_PACKAGES, makersContractRules, makersPackageForName,
} from "../src/lib/domain/makers.ts";
import { defaultSocialHub, parseSocialHub } from "../src/lib/domain/socialHub.ts";
import { caktoServiceForProduct } from "../src/lib/domain/cakto.ts";
import {
  DEFAULT_PRICING, KNOWN_CAKTO_PRODUCT_IDS, OFFICIAL_PRODUCTS, officialProductForCakto,
  parsePricingSettings, pricingScriptLines,
} from "../src/lib/domain/pricing.ts";
import { buildPaymentLinks } from "../src/lib/domain/payment-links.ts";
import { generateContractMarkdown } from "../src/lib/domain/contracts.ts";
import {
  contractPendencies, serviceKind,
} from "../src/lib/domain/contract-document.ts";
import { draftFromConversation } from "../src/lib/domain/whatsapp-contract.ts";

test("Makers: pacotes aprovados com quantidades coerentes", () => {
  assert.deepEqual(MAKERS_PACKAGES.map((p) => p.monthlyPriceCents),
    [15700, 25700, 35700]);
  const [captacao, conteudo, completo] = MAKERS_PACKAGES;
  assert.match(captacao.deliverables, /Diagnóstico/);
  assert.match(captacao.deliverables, /palavra-chave/);
  assert.match(captacao.deliverables, /Sem edição de vídeo e sem captação presencial/);
  assert.match(conteudo.deliverables, /material enviado pelo cliente/);
  assert.match(conteudo.deliverables, /aprovação da versão exata/);
  assert.match(completo.deliverables, /captação presencial mensal de até 2h/);
  assert.match(completo.deliverables, /20 fotos\/mês/);
  assert.match(completo.deliverables, /16 stories\/mês/);
  for (const pkg of MAKERS_PACKAGES) {
    assert.match(pkg.deliverables, /primeiros 5 clientes de cada sócio/);
    assert.match(pkg.deliverables, /31\/01\/2027/);
    assert.match(pkg.deliverables, /preço mantido nas 3 primeiras mensalidades/);
    assert.match(pkg.deliverables, /2 revisões por peça/);
    assert.match(pkg.deliverables, /Mínimo de 3 meses/);
    assert.match(pkg.deliverables, /anúncio à parte/);
    assert.match(pkg.deliverables, /Cakto/);
  }
});

test("Makers: config salva sem preço recebe aprovado; editado é preservado", () => {
  const legacy = parseSocialHub({
    packages: [
      { id: "makers-captacao", name: "Makers Captação", monthlyPriceCents: null,
        deliverables: "Diagnóstico do perfil, oferta e palavra-chave de captação, bio e destaques orientados, roteiro de abordagem e direcionamento para o WhatsApp." },
      { id: "makers-conteudo", name: "Makers Conteúdo", monthlyPriceCents: 29900,
        carouselsPerMonth: 10, deliverables: "Meu pacote editado" },
      { id: "makers-completo", name: "Makers Completo", monthlyPriceCents: 0 },
    ],
  });
  assert.equal(legacy.packages[0].monthlyPriceCents, 15700);
  assert.equal(legacy.packages[0].carouselsPerMonth, 4);
  assert.match(legacy.packages[0].deliverables, /4 carrosséis\/mês/);
  assert.equal(legacy.packages[1].monthlyPriceCents, 29900);
  assert.equal(legacy.packages[1].carouselsPerMonth, 10);
  assert.equal(legacy.packages[1].deliverables, "Meu pacote editado");
  assert.equal(legacy.packages[1].videosPerMonth, 8);
  assert.equal(legacy.packages[2].monthlyPriceCents, 35700);
  assert.equal(legacy.packages[2].storiesPerMonth, 16);
  assert.equal(defaultSocialHub().packages[2].monthlyPriceCents, 35700);
});

test("Makers: produto oficial, pricing e links de pagamento", () => {
  const makers = OFFICIAL_PRODUCTS.filter((p) => p.id.startsWith("makers_"));
  assert.deepEqual(makers.map((p) => p.monthlyCents), [15700, 25700, 35700]);
  assert.ok(makers.every((p) => p.kind === "assinatura" && p.setupCents === null));
  assert.equal(DEFAULT_PRICING.makersCaptacaoMonthlyCents, 15700);
  assert.equal(parsePricingSettings({}).makersCompletoMonthlyCents, 35700);
  assert.match(pricingScriptLines().makers, /157\/mês/);
  const links = buildPaymentLinks().filter((i) => i.key.startsWith("makers-"));
  assert.deepEqual(links.map((i) => i.priceCents), [15700,69700,89700,119700,25700,149700,179700,209700,35700,249700,299700,349700]);
  // Sem dono, link do Pabllo não vaza; para o Pabllo, os 12 reais.
  assert.ok(links.every((i) => i.url === null));
  const pablloLinks = buildPaymentLinks(undefined, {}, "pabllo")
    .filter((i) => i.key.startsWith("makers-"));
  assert.ok(pablloLinks.every((i) => i.url?.startsWith("https://pay.cakto.com.br/")));
  assert.deepEqual(MAKERS_PACKAGES.map((p) => p.caktoProductId), [
    "e91ec73f-21e9-41df-b0fc-f9e64f9b992a",
    "333db317-d9d4-4be6-b243-23c603a65ad5",
    "5b5335e8-2252-40e6-bc33-b8fe1870322e",
  ]);
  for (const pkg of MAKERS_PACKAGES) {
    assert.equal(KNOWN_CAKTO_PRODUCT_IDS[pkg.serviceId], pkg.caktoProductId);
    assert.deepEqual(pkg.checkoutOffers.map((o) => o.priceCents),
      [pkg.monthlyPriceCents, ...pkg.offerPricesCents]);
    assert.equal(officialProductForCakto({
      productExternalId: pkg.caktoProductId, productName: null,
    })?.id, pkg.serviceId);
  }
});

test("Webhook Cakto: Makers por ID, por nome+nível e por nome+valor", () => {
  // ID configurado (Pabllo e Matheus usam a mesma função, IDs por conta).
  assert.equal(caktoServiceForProduct({
    productExternalId: "prod-1", productName: "Qualquer nome",
    configured: { makers_conteudo: "prod-1" },
  }), "makers_conteudo");
  assert.equal(officialProductForCakto({
    productExternalId: "prod-2", productName: null,
    configured: { makers_completo: "prod-2" },
  })?.id, "makers_completo");
  // Nome com nível.
  assert.equal(caktoServiceForProduct({
    productExternalId: null,
    productName: "INVERTEX SOLUTIONS | Social Media Makers Captação",
    grossCents: 15700, configured: {},
  }), "makers_captacao");
  // Nome sem nível + valor aprovado exato.
  assert.equal(officialProductForCakto({
    productExternalId: null, productName: "Social Media Makers",
    grossCents: 35700, configured: {},
  })?.id, "makers_completo");
  // Valor sozinho nunca basta: R$ 257 também é oferta do site.
  assert.equal(makersPackageForName("Seu Site Profissional", 25700), null);
  assert.equal(caktoServiceForProduct({
    productExternalId: null, productName: "Seu Site Profissional",
    grossCents: 25700, configured: {},
  }), null);
  assert.equal(officialProductForCakto({
    productExternalId: null, productName: "Social Media Makers",
    grossCents: 99900, configured: {},
  }), null);
  const route = readFileSync("src/app/api/webhooks/cakto/route.ts", "utf8");
  assert.match(route, /CAKTO_PRODUCT_MAKERS_CAPTACAO/);
  assert.match(route, /CAKTO_PRODUCT_MAKERS_CONTEUDO/);
  assert.match(route, /CAKTO_PRODUCT_MAKERS_COMPLETO/);
  assert.match(route, /syncMakersClientFromCakto/);
  assert.match(route, /isMakersService\(service\)/);
});

test("Contrato: serviço Makers gera cláusulas detalhadas do pacote", () => {
  for (const pkg of MAKERS_PACKAGES) {
    assert.equal(serviceKind(pkg.contractName), pkg.serviceId);
    const generated = generateContractMarkdown({
      companyName: "Padaria Teste", contactName: "Ana",
      document: "12.345.678/0001-90", address: "Rua A, 1",
      city: "São José dos Campos", state: "SP", phone: "12999999999",
      services: [{ name: pkg.contractName, amount: pkg.monthlyPriceCents / 100 }],
      domainYears: 0, domainMode: "none",
      paymentMethod: "Cakto (assinatura mensal)", paymentMethodId: "cakto",
      paymentLink: "https://pay.cakto.com.br/exemplo",
      monthlyAmount: pkg.monthlyPriceCents / 100,
      monthlyStartsOn: "2027-01-05",
      sellerName: "Pablo",
    });
    assert.equal(generated.ok, true, generated.ok ? "" : generated.error);
    const text = generated.value;
    assert.match(text, /permanência mínima de 3 meses/);
    assert.match(text, /mensalidade é paga mensalmente pela Cakto/);
    assert.match(text, /aprovação da versão exata/);
    assert.match(text, /direito de uso e de imagem/);
    assert.match(text, /Anúncios pagos/);
    assert.match(text, /Cancelamento:/);
    assert.match(text, /material necessário/);
    assert.match(text, /primeiros 5 clientes de cada sócio/);
    assert.match(text, /31\/01\/2027/);
    assert.match(text, /2 revisões por peça/);
    assert.match(text, /quantidades são mensais, fechadas/);
  }
  const completo = makersContractRules(MAKERS_PACKAGES[2]).join("\n");
  assert.match(completo, /captação presencial mensal de até 2 horas/);
  assert.match(completo, /20 fotos/);
  // Makers mensal não pede prazo único; pede mensalidade/início.
  const pendencies = contractPendencies({
    client: { name: "X", document: "1", contactName: "A", address: "R",
      phone: "1", city: "SJC" },
    services: [{ name: "Social Media / Makers — Conteúdo", amount: 257 }],
    total: 257, paymentMethod: "Cakto", sellerName: "Pablo",
  });
  assert.ok(!pendencies.some((p) => p.field === "Prazo de entrega"));
  assert.ok(pendencies.some((p) => /Mensalidade/.test(p.field)));
});

test("Contrato pelo WhatsApp reconhece pacote Makers e valor", () => {
  const draft = draftFromConversation([
    "Quero fechar o Social Media Makers Completo para minha loja",
  ]);
  assert.equal(draft.services[0]?.name, "Social Media / Makers — Completo");
  assert.equal(draft.services[0]?.amount, 357);
  assert.ok(draft.rules.some((r) => /permanência mínima de 3 meses/.test(r)));
  assert.equal(draft.domainMode, "none");
});

test("Migration 086: catálogo, preços sem sobrescrever e constraints", () => {
  const sql = readFileSync(
    "supabase/migrations/202612300086_social_media_makers.sql", "utf8");
  assert.match(sql, /15700/);
  assert.match(sql, /25700/);
  assert.match(sql, /35700/);
  assert.match(sql, /insert into public\.service_prices/);
  assert.match(sql, /where not exists/);
  assert.match(sql, /on conflict \(code\) do update/);
  assert.match(sql, /makers_captacao/);
  assert.match(sql, /31\/01\/2027/);
  assert.match(sql, /2 revisões por peça/);
  assert.doesNotMatch(sql, /delete from|drop table|truncate/i);
  const hub = readFileSync(
    "src/components/modules/SocialMediaHubModule.tsx", "utf8");
  assert.match(hub, /157 \/ 257 \/ 357 por mês/);
  assert.match(hub, /lançamento: 5 primeiros clientes/);
  assert.match(hub, /5 primeiros clientes ou até 31\/01\/2027/);
  assert.match(hub, /31\/01\/2027/);
});
