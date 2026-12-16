import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildContractSyncPayload, contractBreakdown, contractTotal,
  DOMAIN_OPTIONS, domainPricing, generateContractMarkdown, validateContract,
} from "../src/lib/domain/contracts.ts";
import {
  addMonthsToDate, deriveFinance, planContractPayments, profitSplitDefined,
} from "../src/lib/domain/finance.ts";
import { contractStockSale, validateMovement } from "../src/lib/domain/inventory.ts";
import { summarizeStock, validateStockMovement } from "../src/lib/domain/modules.ts";

const baseInput = {
  companyName: "Empresa Fictícia", city: "Cidade Exemplo",
  services: [{ name: "Criação de site", amount: 1000 }],
  domainYears: 1, paymentMethod: "Pix direto no banco",
  paymentMethodId: "pix", installments: 1, dueDate: "2026-12-20",
  sellerName: "Pablo",
};

test("domínio Registro.br: tabela total e adicional além do 1º ano incluso", () => {
  assert.deepEqual(
    DOMAIN_OPTIONS.map((o) => [o.years, o.totalAmount]),
    [[1, 40], [2, 76], [3, 112], [4, 148], [5, 184], [10, 364]],
  );
  for (const [years, total, additional] of [
    [1, 40, 0], [2, 76, 36], [3, 112, 72], [4, 148, 108], [5, 184, 144], [10, 364, 324],
  ]) {
    const pricing = domainPricing(years);
    assert.equal(pricing.totalAmount, total);
    assert.equal(pricing.includedAmount, 40);
    assert.equal(pricing.clientAdditionalAmount, additional);
  }
  assert.equal(domainPricing(6), null);
  assert.equal(domainPricing(0), null);
  assert.equal(validateContract({ ...baseInput, domainYears: 6 }).ok, false);
  assert.equal(validateContract({ ...baseInput, domainYears: 7 }).ok, false);
});

test("contrato: total = serviços + produtos adicionais + adicional do domínio", () => {
  const input = {
    ...baseInput, domainYears: 2,
    services: [
      { name: "Criação de site", amount: 1000 },
      { name: "Otimização do Google Maps", amount: 300 },
    ],
    items: [{ productId: "p1", sku: "NFC-1", name: "Placa NFC", quantity: 3, unitAmount: 50 }],
  };
  const breakdown = contractBreakdown(input);
  assert.equal(breakdown.servicesTotal, 1300);
  assert.equal(breakdown.itemsTotal, 150);
  assert.equal(breakdown.domain.clientAdditionalAmount, 36);
  assert.equal(breakdown.total, 1486);
  assert.equal(contractTotal(input), 1486);
  assert.equal(validateContract(input).ok, true);
  assert.equal(validateContract({
    ...input, items: [{ name: "Placa NFC", quantity: 0, unitAmount: 50 }],
  }).ok, false);
  assert.equal(validateContract({
    ...input, items: [{ name: "Placa NFC", quantity: 1.5, unitAmount: 50 }],
  }).ok, false);
  assert.equal(validateContract({ ...baseInput, services: [{ name: "Site", amount: 0 }] }).ok, false);
});

test("contrato Markdown inclui domínio, produtos, pagamento, parcelas e link", () => {
  const md = generateContractMarkdown({
    ...baseInput, domainYears: 5,
    paymentMethod: "Cartão via link Cakto", paymentMethodId: "cakto",
    paymentLink: "https://pay.cakto.com.br/exemplo",
    installments: 12, chargeAmount: 1862.4, feeAmount: 718.4,
    feePercent: 35.94, installmentValue: 155.2,
    items: [{ sku: "NFC-1", name: "Placa NFC", quantity: 2, unitAmount: 50 }],
  }).value;
  assert.match(md, /Produtos adicionais/);
  assert.match(md, /2x Placa NFC \(NFC-1\): R\$\s?50,00 cada = R\$\s?100,00/);
  assert.match(md, /5 ano\(s\) — Registro\.br R\$\s?184,00/);
  assert.match(md, /Adicional pago pelo cliente.*R\$\s?144,00/);
  assert.match(md, /Total: \*\*R\$\s?1\.244,00\*\*/);
  assert.match(md, /Cartão via link Cakto/);
  assert.match(md, /Parcelas: 12x de R\$\s?155,20/);
  assert.match(md, /Link de pagamento: https:\/\/pay\.cakto\.com\.br\/exemplo/);
  assert.match(md, /Vencimento da 1ª parcela: 20\/12\/2026/);
  // Cakto sem link não fecha.
  assert.equal(validateContract({
    ...baseInput, paymentMethodId: "cakto", paymentLink: undefined,
  }).ok, false);
});

test("pagamentos do contrato: 1 por parcela, soma exata, vencimento mensal", () => {
  const pix = planContractPayments({
    netAmount: 1000, method: "pix", installments: 3, dueDate: "2027-01-31",
  });
  assert.equal(pix.ok, true);
  assert.deepEqual(pix.value.payments.map((p) => p.amount), [333.33, 333.33, 333.34]);
  assert.deepEqual(pix.value.payments.map((p) => p.dueDate),
    ["2027-01-31", "2027-02-28", "2027-03-31"]);
  assert.deepEqual(pix.value.payments.map((p) => p.installmentNumber), [1, 2, 3]);
  assert.ok(pix.value.payments.every((p) => p.method === "pix" && p.gateway === null
    && p.feeAmount === 0 && p.status === "previsto"));
  assert.equal(addMonthsToDate("2026-12-15", 1), "2027-01-15");

  const cakto = planContractPayments({
    netAmount: 1000, method: "cakto", installments: 12,
    paymentLink: "https://pay.cakto.com.br/exemplo", dueDate: "2026-12-20",
  });
  assert.equal(cakto.ok, true);
  assert.equal(cakto.value.payments.length, 12);
  const sum = (key) => Math.round(
    cakto.value.payments.reduce((s, p) => s + p[key], 0) * 100) / 100;
  assert.equal(sum("amount"), cakto.value.charge.chargeAmount);
  assert.equal(sum("feeAmount"), cakto.value.charge.feeAmount);
  assert.equal(sum("netAmount"), 1000);
  assert.ok(cakto.value.payments.every((p) => p.gateway === "Cakto"
    && p.paymentLink === "https://pay.cakto.com.br/exemplo"));

  // Taxa não confirmada não é inventada; com taxa real, calcula.
  assert.equal(planContractPayments({
    netAmount: 1000, method: "cakto", installments: 6,
    paymentLink: "https://pay.cakto.com.br/exemplo", dueDate: "2026-12-20",
  }).ok, false);
  assert.equal(planContractPayments({
    netAmount: 1000, method: "infinity", installments: 2, dueDate: "2026-12-20",
  }).ok, false);
  const infinity = planContractPayments({
    netAmount: 1000, method: "infinity", installments: 2,
    manualFeePercent: 10, dueDate: "2026-12-20",
  });
  assert.equal(infinity.ok, true);
  assert.equal(infinity.value.charge.chargeAmount, 1111.11);
  assert.ok(infinity.value.payments.every((p) => p.gateway === "Infinity Pay"));
  // Cakto sem link e vencimento ausente são recusados.
  assert.equal(planContractPayments({
    netAmount: 100, method: "cakto", installments: 1, dueDate: "2026-12-20",
  }).ok, false);
  assert.equal(planContractPayments({
    netAmount: 100, method: "pix", installments: 1, dueDate: "",
  }).ok, false);
});

test("financeiro derivado: recebido, a receber e custos sem dupla contagem", () => {
  const summary = deriveFinance({
    payments: [
      { amount: 500, fee_amount: 0, net_amount: 500, status: "pago", contract_id: "c1" },
      { amount: 500, fee_amount: 0, net_amount: 500, status: "previsto", due_date: "2026-12-10", contract_id: "c1" },
      { amount: 300, fee_amount: 30, net_amount: 270, status: "previsto", due_date: "2027-01-10", contract_id: "c2" },
      { amount: 999, status: "cancelado", contract_id: "c2" },
    ],
    contracts: [
      { id: "c1", total_amount: 1000, status: "gerado" },
      { id: "c2", total_amount: 270, status: "fechado" },
      { id: "c3", total_amount: 800, status: "gerado" }, // legado sem pagamento
      { id: "c4", total_amount: 5000, status: "cancelado" },
      { id: "c5", total_amount: 7000, status: "rascunho" },
    ],
    costs: [{ amount: 112 }, { amount: 40 }],
    todayIso: "2026-12-16T12:00:00.000Z",
  });
  assert.equal(summary.receivedNet, 500);
  assert.equal(summary.pendingFromPayments, 800);
  assert.equal(summary.overdue, 500);
  assert.equal(summary.pendingFromContractsWithoutPayments, 800);
  assert.equal(summary.contractsWithoutPayments, 1);
  assert.equal(summary.receivable, 1600);
  assert.equal(summary.contractedTotal, 2070);
  assert.equal(summary.costs, 152);
  assert.equal(summary.balance, 348);
});

test("divisão de lucro só com percentuais e reserva definidos", () => {
  const base = { commissionPercent: null, cashReserveAmount: null, cashReservePercent: null };
  assert.equal(profitSplitDefined({ ...base, profitSharePercent: {} }), false);
  assert.equal(profitSplitDefined({
    ...base, profitSharePercent: { Pablo: 50, Matheus: 50 },
  }), false); // sem reserva
  assert.equal(profitSplitDefined({
    ...base, profitSharePercent: { Pablo: 60, Matheus: 30 }, cashReserveAmount: 500,
  }), false); // não soma 100
  assert.equal(profitSplitDefined({
    ...base, profitSharePercent: { Pablo: 50, Matheus: null }, cashReserveAmount: 500,
  }), false);
  assert.equal(profitSplitDefined({
    ...base, profitSharePercent: { Pablo: 50, Matheus: 50 }, cashReserveAmount: 500,
  }), true);
});

test("estoque: venda via contrato negativa com faltante; manual continua travado", () => {
  const sale = contractStockSale({ balance: 2, reserved: 0 }, 5);
  assert.equal(sale.balanceAfter, -3);
  assert.equal(sale.shortfall, 3);
  assert.equal(contractStockSale({ balance: 10, reserved: 8 }, 5).shortfall, 0);
  assert.equal(contractStockSale({ balance: 10, reserved: 8 }, 5).availableAfter, 2);

  const product = { id: "p1", name: "Placa NFC", sku: "NFC-1", min_stock: 1 };
  const summary = summarizeStock(product, [
    { product_id: "p1", movement_type: "entrada", quantity: 2 },
    { product_id: "p1", movement_type: "venda", quantity: 5 },
  ], []);
  assert.equal(summary.balance, -3);
  assert.equal(summary.shortfall, 3);
  assert.equal(summary.lowStock, true);

  const low = summarizeStock(product, [
    { product_id: "p1", movement_type: "entrada", quantity: 2 },
  ], []);
  // Manual: trava mantida. Via contrato: só a venda passa.
  assert.equal(validateStockMovement(low, "venda", 5).ok, false);
  assert.equal(validateStockMovement(low, "venda", 5, { contractSale: true }).ok, true);
  assert.equal(validateStockMovement(low, "reserva", 5, { contractSale: true }).ok, false);
  assert.equal(validateStockMovement(low, "perda", 5, { contractSale: true }).ok, false);
  assert.equal(validateStockMovement(low, "instalacao", 5, { contractSale: true }).ok, false);
  assert.equal(validateStockMovement(low, "ajuste", -5, { contractSale: true }).ok, false);

  const movements = [{
    id: "m1", productSku: "NFC-1", kind: "entrada", quantity: 2,
    createdAt: "2026-12-16T12:00:00.000Z",
  }];
  const venda = {
    id: "m2", productSku: "NFC-1", kind: "venda", quantity: 5,
    createdAt: "2026-12-16T12:00:00.000Z",
  };
  assert.equal(validateMovement(movements, venda).ok, false);
  assert.equal(validateMovement(movements, venda, { allowNegativeBalance: true }).ok, true);
  assert.equal(validateMovement(movements,
    { ...venda, kind: "perda" }, { allowNegativeBalance: true }).ok, false);
});

test("payload da fila da planilha: entidade contract com valores e produtos", () => {
  const input = {
    ...baseInput, domainYears: 3,
    items: [{ productId: "p1", sku: "NFC-1", name: "Placa NFC", quantity: 2, unitAmount: 50 }],
  };
  const payload = buildContractSyncPayload({
    contractId: "c1", leadId: "l1", externalLeadId: "ext-1",
    companyName: input.companyName, city: input.city,
    services: input.services, items: input.items,
    breakdown: contractBreakdown(input),
    paymentMethod: "cakto", gateway: "Cakto",
    paymentLink: "https://pay.cakto.com.br/exemplo",
    installments: 12, chargeAmount: 1828.8, feeAmount: 656.8,
    dueDate: "2026-12-20", status: "gerado", soldBy: "pessoa-1", createdBy: "perfil-1",
  });
  assert.equal(payload.contract_id, "c1");
  assert.equal(payload.total_amount, 1172);
  assert.equal(payload.domain_years, 3);
  assert.equal(payload.domain_amount, 112);
  assert.equal(payload.domain_additional_amount, 72);
  assert.equal(payload.items_total, 100);
  assert.deepEqual(payload.items, [{
    product_id: "p1", sku: "NFC-1", name: "Placa NFC",
    quantity: 2, unit_amount: 50, amount: 100,
  }]);
  assert.equal(payload.installments, 12);
  assert.equal(payload.payment_method, "cakto");
  assert.equal(payload.payment_link, "https://pay.cakto.com.br/exemplo");
  assert.equal(payload.event_type, "contract_created");
});

test("Financeiro sem cadastro manual nem textos técnicos visíveis", () => {
  const finance = readFileSync(
    new URL("../src/components/modules/FinanceModule.tsx", import.meta.url), "utf8");
  for (const forbidden of [
    "Nova cobrança", "Novo custo", "[DEFINIR]", "Supabase",
    "createPayment", "createCost",
  ]) {
    assert.equal(finance.includes(forbidden), false, `FinanceModule contém "${forbidden}"`);
  }
  assert.match(finance, /a definir em/);
  assert.match(finance, /Pix direto|link Cakto|Infinity/);

  const data = readFileSync(
    new URL("../src/lib/data/modules.ts", import.meta.url), "utf8");
  assert.equal(data.includes("createPayment:"), false);
  assert.equal(data.includes("createCost:"), false);
  // Fechamento idempotente: chaves por contrato/parcela/produto.
  assert.match(data, /payment:contract:/);
  assert.match(data, /movement:contract:/);
  assert.match(data, /cost:contract:/);
  assert.match(data, /enqueue\("contract"/);
});

test("migration 009: colunas do interligado sem apagar nada", () => {
  const sql = readFileSync(new URL(
    "../supabase/migrations/202612160009_contrato_financeiro_estoque.sql",
    import.meta.url), "utf8");
  for (const column of [
    "domain_years", "domain_amount", "domain_additional_amount", "items",
    "contract_id", "installment_number", "idempotency_key",
  ]) {
    assert.match(sql, new RegExp(column));
  }
  assert.equal(/drop table|delete from/i.test(sql), false);
});
