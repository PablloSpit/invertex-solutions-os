import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import {
  buildContractMarkdown, contractNumberLabel, contractPendencies,
  isFullContract, parseContractBlocks,
} from "../src/lib/domain/contract-document.ts";
import { buildContractPdf, textWidth, wrapText } from "../src/lib/domain/contract-pdf.ts";
import { planContractPayments } from "../src/lib/domain/finance.ts";
import {
  canTransitionRequest, nextRequestStates, QUOTE_DECIDABLE, QUOTE_ISSUABLE,
} from "../src/lib/domain/expansion.ts";
import { friendlyError } from "../src/lib/domain/display-text.ts";

const read = (path) => readFileSync(path, "utf8");

const facts = {
  number: 7, issuedOn: "2026-12-29T15:00:00Z",
  company: { document: "00.000.000/0001-00", address: "Rua A, 1", city: "São José dos Campos", state: "SP" },
  sellerName: "Pablo",
  client: {
    name: "Padaria Exemplo", document: "529.982.247-25", contactName: "Maria",
    address: "Rua B, 2", city: "Jacareí", state: "SP", phone: "(12) 90000-0000",
  },
  services: [
    { name: "Criação de site", amount: 997 },
    { name: "Otimização do Google Maps", amount: 297 },
  ],
  domain: { years: 1, totalAmount: 40, includedAmount: 40, clientAdditionalAmount: 0 },
  total: 1294, entryAmount: 294, paymentMethodId: "cakto",
  paymentMethod: "Cartão via Cakto", installments: 10, installmentValue: 100,
  dueDate: "2027-01-29", monthlyAmount: 117, monthlyStartsOn: "2027-02-01",
  deadline: "7 dias úteis",
};

test("contrato completo tem todas as partes, sem nada a preencher", () => {
  const text = buildContractMarkdown(facts);
  assert.equal(contractPendencies(facts).length, 0);
  assert.doesNotMatch(text, /\[preencher\]/);
  assert.ok(isFullContract(text));
  for (const expected of [
    /CT-2026-0007/, /29\/12\/2026/, /São José dos Campos/, /Representada por: Pablo Victor da Silva Costa/,
    /Padaria Exemplo/, /529\.982\.247-25/, /O que está incluso/, /O que não está incluso/,
    /Entrada: R\$\s294,00/, /Parcelas: 10x/, /Mensalidade: R\$\s117,00 por mês/,
    /Início da mensalidade: 01\/02\/2027/, /juros e as taxas da operadora são por conta/,
    /7 dias úteis/, /aprovação da referência visual/, /Registro\.br/,
    /renovação do domínio é por conta do CONTRATANTE/, /Garantia de 15 dias/,
    /2 alterações gratuitas em até 1 semana/, /somente como gerente convidado/,
    /Atraso no pagamento/, /Cancelamento/, /suspenso por falta de pagamento/,
  ]) assert.match(text, expected);
});

test("dado que falta vira pendência e nunca é inventado", () => {
  const missing = {
    ...facts, company: null, sellerName: null, deadline: null, monthlyAmount: null,
    client: { name: "Loja" },
  };
  const fields = contractPendencies(missing).map((p) => p.field).join("|");
  for (const word of ["CNPJ ou CPF do cliente", "Endereço do cliente", "Quem vendeu",
    "Prazo de entrega", "Mensalidade"]) {
    assert.ok(fields.includes(word), word);
  }
  // InVertex sem CNPJ por enquanto: CPF pessoal nunca entra nem vira pendência.
  assert.ok(!fields.includes("InVertex Solutions"), fields);
  const text = buildContractMarkdown(missing);
  assert.match(text, /Representada por: \[preencher\]/);
  assert.match(text, /Prazo: \[preencher\]/);
});

test("número do contrato usa o ano da emissão", () => {
  assert.equal(contractNumberLabel(12, "2026-12-29"), "CT-2026-0012");
  assert.equal(contractNumberLabel(null, "2026-12-29"), null);
});

test("PDF do contrato: acentos certos, logo, várias páginas e assinatura", () => {
  const markdown = buildContractMarkdown(facts);
  const blank = Buffer.from(buildContractPdf({ markdown, companyName: "Padaria Exemplo" }))
    .toString("latin1");
  assert.ok(blank.startsWith("%PDF-1.4"));
  assert.match(blank, /Contrato de prestação de serviços \x97 Padaria Exemplo/);
  assert.match(blank, /CONTRATANTE/);
  assert.match(blank, /Página 1 de \d/);
  assert.doesNotMatch(blank, /Contrato assinado/);
  // Posição de cada objeto confere com a tabela do arquivo.
  const at = Number(/startxref\n(\d+)/.exec(blank)[1]);
  assert.equal(blank.slice(at, at + 4), "xref");
  const offsets = [...blank.slice(at).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
  offsets.forEach((offset, index) =>
    assert.ok(blank.slice(offset).startsWith(`${index + 1} 0 obj`)));
  const signed = Buffer.from(buildContractPdf({
    markdown, companyName: "Padaria Exemplo",
    signature: {
      signerName: "Maria", signerDocument: "529.982.247-25",
      signedAt: "2026-12-29T15:00:00Z", signerIp: "203.0.113.10",
    },
  })).toString("latin1");
  assert.match(signed, /Contrato assinado/);
  assert.match(signed, /CPF\/CNPJ: 529\.982\.247-25/);
});

test("linha do PDF nunca passa da largura da página", () => {
  const long = "palavra ".repeat(40) + "https://exemplo.com.br/" + "a".repeat(200);
  for (const line of wrapText(long, 300, 10.5)) {
    assert.ok(textWidth(line, 10.5) <= 300, line);
  }
  assert.ok(parseContractBlocks("# T\n- Prazo: 7 dias").some((b) => b.kind === "field"));
});

test("entrada vira a primeira cobrança e a soma fecha com o contrato", () => {
  const plan = planContractPayments({
    netAmount: 1000, method: "pix", installments: 3, dueDate: "2027-01-10", entryAmount: 400,
  });
  assert.ok(plan.ok);
  assert.deepEqual(plan.value.payments.map((p) => p.amount), [400, 200, 200, 200]);
  assert.deepEqual(plan.value.payments.map((p) => p.dueDate),
    ["2027-01-10", "2027-02-10", "2027-03-10", "2027-04-10"]);
  assert.deepEqual(plan.value.payments.map((p) => p.installmentNumber), [1, 2, 3, 4]);
  assert.equal(planContractPayments({
    netAmount: 1000, method: "pix", dueDate: "2027-01-10", entryAmount: 1000,
  }).ok, false);
});

test("orçamento só emite antes de emitido e só é respondido depois", () => {
  assert.ok(QUOTE_ISSUABLE.every((state) => !QUOTE_DECIDABLE.includes(state)));
  const route = read("src/app/api/expansao/route.ts");
  assert.match(route, /\.in\("state", QUOTE_ISSUABLE\)/);
  assert.match(route, /\.in\("state", QUOTE_DECIDABLE\)/);
});

test("solicitação só oferece a próxima situação permitida", () => {
  for (const from of ["recebida", "em_analise", "liberada"]) {
    for (const to of nextRequestStates(from)) assert.ok(canTransitionRequest(from, to));
  }
});

test("nenhuma tela usa caixa do navegador", () => {
  const files = readdirSync("src", { recursive: true })
    .map(String).filter((file) => file.endsWith(".tsx"));
  for (const file of files) {
    const code = read(`src/${file.replaceAll("\\", "/")}`);
    assert.doesNotMatch(code, /(?:window\.|[^.\w])(?:confirm|prompt|alert)\(/, file);
  }
});

test("etiqueta e botão de tabela não quebram letra por letra", () => {
  const css = read("src/app/visual.css");
  assert.match(css, /\.btn-sm,td \.btn,td \.badge\{white-space:nowrap\}/);
  assert.match(css, /content:var\(--c1\)/);
});

test("ver como cliente: só ADM Master, só leitura e mesma consulta do cliente", () => {
  const sql = read("supabase/migrations/202612290077_contrato_completo_portal_visao.sql");
  assert.match(sql, /portal_preview_dashboard[\s\S]*?stable security definer[\s\S]*?is_admin_master/);
  assert.match(sql, /revoke all on function public\.portal_dashboard_data\(uuid\)\s+from public, anon, authenticated/);
  assert.equal(sql.match(/public\.portal_dashboard_data\(/g).length >= 4, true);
  const preview = sql.slice(sql.indexOf("function public.portal_preview_dashboard"),
    sql.indexOf("function public.portal_contract"));
  assert.doesNotMatch(preview, /\b(insert into|update public|delete from)\b/);
  const route = read("src/app/api/portal/preview/route.ts");
  assert.match(route, /admin_master/);
  assert.doesNotMatch(route, /export async function (POST|PUT|PATCH|DELETE)/);
  const panel = read("src/components/modules/PortalClientModule.tsx");
  assert.match(panel, /Você está vendo como/);
  assert.match(panel, /if \(preview\) return false;/);
});

test("falha dentro de uma aba não derruba o menu", () => {
  const page = read("src/app/(app)/error.tsx");
  assert.match(page, /Tentar de novo/);
  assert.match(page, /isStaleVersionError/);
});

test("aviso técnico vira português", () => {
  for (const raw of ["faltam SUPABASE_SERVICE_ROLE_KEY", "Supabase não conectado neste ambiente.",
    "location_id deve ser numérico."]) {
    assert.doesNotMatch(friendlyError(raw), /SUPABASE|Supabase|location_id/);
  }
});

test("contratada: endereço oficial, nome completo do Pablo e sem CPF", () => {
  const text = buildContractMarkdown({
    ...facts, company: null, sellerName: "Pabllo",
  });
  const contratada = text.split("CONTRATANTE")[0];
  assert.match(contratada, /Endereço: Rua Sérgio Silva dos Santos, 186, São José dos Campos\/SP/);
  assert.match(contratada, /Representada por: Pablo Victor da Silva Costa/);
  assert.doesNotMatch(contratada, /CNPJ|CPF/);
  assert.match(text, /- Local: São José dos Campos\/SP/);
  // Mesmo se um CPF estiver cadastrado na empresa, ele não é impresso.
  const comCpf = buildContractMarkdown({
    ...facts, company: { document: "529.982.247-25" }, sellerName: "Matheus",
  });
  assert.doesNotMatch(comCpf.split("CONTRATANTE")[0], /529\.982\.247-25|CNPJ|CPF/);
  assert.match(comCpf, /Representada por: Matheus/);
  // "Equipe" não representa ninguém: vira pendência, não nome no contrato.
  const equipe = buildContractMarkdown({ ...facts, sellerName: "Equipe" });
  assert.match(equipe, /Representada por: \[preencher\]/);
});
