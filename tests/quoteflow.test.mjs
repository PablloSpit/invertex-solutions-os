import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  calculateQuoteFlow, filterQuotes, formatQuoteMoney, overdueFollowUps,
  publicQuoteView, quotePdfLines, quoteWhatsappMessage, quoteWhatsappUrl,
  sellerReport, suggestFollowUp, summarizeQuotes, whatsappDigits,
} from "../src/lib/domain/quoteflow.ts";
import { NAV_ITEMS } from "../src/lib/navigation.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const quote = (values) => ({
  id: "q1", number: 1, client_id: "c1", lead_id: null, state: "enviado",
  currency: "BRL", one_time_cents: 100000, recurring_cents: 0,
  total_cents: 100000, valid_until: null, deadline: null, conditions: null,
  created_by: "u1", created_at: "2026-12-20T12:00:00-03:00",
  party_name: "Loja Exemplo", seller_name: "Pablo", ...values,
});

test("cálculo: item com desconto/aumento, geral e recorrente separados", () => {
  const result = calculateQuoteFlow([
    { name: "Site", quantity: 1, unitPriceCents: 100000, discountPercent: 10 },
    { name: "Mensalidade", quantity: 2, unitPriceCents: 10000, recurring: true, increasePercent: 10 },
  ], { discountPercent: 10, increasePercent: 0 });
  assert.equal(result.ok, true);
  assert.equal(result.subtotalCents, 120000);
  // Site: 100000-10% item=90000; -10% geral=81000.
  assert.equal(result.oneTimeCents, 81000);
  // Mensal: 20000+10% item=22000; -10% geral=19800.
  assert.equal(result.recurringCents, 19800);
  assert.equal(result.totalCents, 100800);
  assert.equal(result.discountCents, 11200);
});

test("cálculo recusa preço ausente e desconto acima de 100%", () => {
  const result = calculateQuoteFlow(
    [{ name: "Item", quantity: 1, unitPriceCents: null }],
    { discountPercent: 101 });
  assert.equal(result.ok, false);
  assert.match(result.errors.join(" "), /Preço não informado/);
  assert.match(result.errors.join(" "), /desconto geral/);
});

test("KPIs e relatório separam BRL de USD, sem converter nem somar", () => {
  const rows = [
    quote({ id: "a", state: "aprovado", total_cents: 100000 }),
    quote({ id: "b", state: "recusado", total_cents: 50000 }),
    quote({ id: "c", state: "aprovado", currency: "USD", total_cents: 19700 }),
    quote({ id: "d", state: "enviado", currency: "USD", total_cents: 29700 }),
  ];
  const brl = summarizeQuotes(rows, "BRL", "2026-12-29");
  assert.equal(brl.total, 2);
  assert.equal(brl.conversaoPercent, 50);
  assert.equal(brl.ticketMedioAprovadoCents, 100000);
  const usd = summarizeQuotes(rows, "USD", "2026-12-29");
  assert.equal(usd.total, 2);
  assert.equal(usd.valorAbertoCents, 29700);
  assert.equal(usd.valorAprovadoCents, 19700);
  const report = sellerReport(rows);
  assert.equal(report.length, 2);
  assert.deepEqual(report.map((r) => r.currency).sort(), ["BRL", "USD"]);
  assert.match(formatQuoteMoney(19700, "USD"), /US\$/);
});

test("filtros de período, moeda, estado, vendedor e busca", () => {
  const rows = [
    quote({ id: "a", created_at: "2026-12-01T12:00:00-03:00" }),
    quote({ id: "b", currency: "USD", state: "aprovado",
      created_at: "2026-12-28T12:00:00-03:00", party_name: "Outra Loja" }),
  ];
  assert.deepEqual(filterQuotes(rows, { from: "2026-12-10", to: "2026-12-29" })
    .map((r) => r.id), ["b"]);
  assert.deepEqual(filterQuotes(rows, { currency: "BRL" }).map((r) => r.id), ["a"]);
  assert.deepEqual(filterQuotes(rows, { search: "outra" }).map((r) => r.id), ["b"]);
  assert.deepEqual(filterQuotes(rows, { sellerId: "ninguem" }), []);
});

test("follow-up vencido só lista aberto com data passada", () => {
  const rows = [
    quote({ id: "a", follow_up_on: "2026-12-20" }),
    quote({ id: "b", follow_up_on: "2026-12-20", state: "aprovado" }),
    quote({ id: "c", follow_up_on: "2027-01-05" }),
  ];
  assert.deepEqual(overdueFollowUps(rows, "2026-12-29").map((r) => r.id), ["a"]);
});

test("IA por regras usa só dados reais e sugere pela validade/envio", () => {
  const nearExpiry = suggestFollowUp(quote({
    valid_until: "2026-12-31", sent_at: "2026-12-27T12:00:00-03:00",
    public_view_count: 2,
  }), "2026-12-29");
  assert.equal(nearExpiry.date, "2026-12-29");
  assert.match(nearExpiry.reason, /Validade termina/);
  assert.match(nearExpiry.summary, /link aberto 2 vez/);
  assert.doesNotMatch(nearExpiry.summary, /probabilidade|vai fechar|garantido/);

  const decided = suggestFollowUp(quote({ state: "aprovado" }), "2026-12-29");
  assert.equal(decided.date, null);
  assert.equal(decided.messageDraft, null);

  const draft = suggestFollowUp(quote({ state: "rascunho" }), "2026-12-29");
  assert.match(draft.reason, /Ainda não foi enviado/);
});

test("WhatsApp é link wa.me manual com mensagem e link do orçamento", () => {
  assert.equal(whatsappDigits("(12) 98852-6733"), "5512988526733");
  assert.equal(whatsappDigits("123"), null);
  const message = quoteWhatsappMessage({
    partyName: "Loja Exemplo", number: 7, totalCents: 100000,
    currency: "BRL", validUntil: "2027-01-10",
    publicUrl: "https://exemplo.test/orcamento/token",
    senderName: "Pablo",
  });
  assert.match(message, /orçamento nº 7/);
  assert.match(message, /aprovar ou recusar/);
  const url = quoteWhatsappUrl("12988526733", message);
  assert.match(url, /^https:\/\/wa\.me\/5512988526733\?text=/);
  assert.equal(quoteWhatsappUrl("", message), null);
});

test("visão pública e PDF não vazam custo, margem nem hash", () => {
  const view = publicQuoteView(quote({
    internal_cost_cents: 1, margin_cents: 2, public_token_hash: "segredo",
  }), [{
    name: "Site", description: null, unit: "unidade", quantity: 1,
    unitPriceCents: 100000, discountPercent: 0, increasePercent: 0,
    recurring: false, lineTotalCents: 100000,
  }]);
  const text = JSON.stringify(view) + quotePdfLines(view).join("\n");
  assert.doesNotMatch(text, /internal_cost|margin|segredo|custo interno/);
  assert.match(text, /Total:/);
});

test("menu Comercial tem QuoteFlow com permissão orcamentos", () => {
  const item = NAV_ITEMS.find((nav) => nav.href === "/quoteflow");
  assert.ok(item);
  assert.equal(item.group, "Comercial");
  assert.equal(item.module, "orcamentos");
});

test("migration 082 é aditiva: lead, moeda, token hash, eventos, follow-up", () => {
  const sql = read("supabase/migrations/202612290082_quoteflow.sql");
  assert.match(sql, /add column if not exists lead_id/);
  assert.match(sql, /currency in \('BRL', 'USD'\)/);
  assert.match(sql, /public_token_hash/);
  assert.match(sql, /create table if not exists public\.quote_events/);
  assert.match(sql, /follow_up_on/);
  assert.match(sql, /quotes_client_or_lead_check/);
  assert.doesNotMatch(sql, /drop table|delete from|truncate/i);
});

test("rotas públicas e API interna estão ligadas sem envio automático", () => {
  const proxy = read("src/proxy.ts");
  assert.match(proxy, /\/orcamento\//);
  assert.match(proxy, /\/api\/orcamento-publico\//);
  const api = read("src/app/api/quoteflow/route.ts");
  assert.match(api, /requireModule\(\s*"orcamentos"/);
  assert.match(api, /calculateQuoteFlow/);
  assert.match(api, /newApprovalToken/);
  const publicApi = read("src/app/api/orcamento-publico/[token]/route.ts");
  assert.match(publicApi, /hashToken\(token\)/);
  assert.match(publicApi, /notifyQuoteDecision/);
  const screen = read("src/components/modules/QuoteFlowModule.tsx");
  assert.match(screen, /WhatsApp \(manual\)/);
  assert.match(screen, /makePdf/);
  assert.match(screen, /Converter em contrato \+ projeto/);
  assert.doesNotMatch(screen, /fetch\([^)]*whatsapp/i);
});
