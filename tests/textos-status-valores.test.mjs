import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import {
  displayLabel, friendlyError, parseReais, reaisInput, reaisToCents,
} from "../src/lib/domain/display-text.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Status interno vira português e texto comum passa igual", () => {
  assert.equal(displayLabel("aguardando_informacoes"), "Aguardando informações");
  assert.equal(displayLabel("pending"), "Pendente");
  assert.equal(displayLabel("orcamento.aprovado"), "Orçamento aprovado");
  assert.equal(displayLabel("valor_novo"), "Valor novo");
  assert.equal(displayLabel("constructor"), "Constructor");
  assert.equal(displayLabel("Já legível"), "Já legível");
  for (const empty of [null, undefined, ""]) assert.equal(displayLabel(empty), "—");
});

test("Erro técnico vira aviso e aviso em português fica igual", () => {
  assert.match(friendlyError("TypeError: Failed to fetch"), /Sem conexão/);
  assert.match(friendlyError("JWT expired"), /sessão expirou/);
  assert.match(friendlyError("permission denied for table clients"), /permissão/);
  assert.match(friendlyError("duplicate key value violates unique constraint"), /já existe/);
  assert.match(friendlyError("relation \"x\" does not exist"), /ainda não está disponível/);
  const own = "Informe o WhatsApp do estabelecimento.";
  assert.equal(friendlyError(own), own);
});

test("Valor em reais aceita ponto e vírgula sem multiplicar", () => {
  const cases = {
    "1500": 1500, "1.500": 1500, "1.500,50": 1500.5, "1500,5": 1500.5,
    "1500.50": 1500.5, "297.5": 297.5, "4.8": 4.8, "R$ 1.234.567,89": 1234567.89, "0": 0,
  };
  for (const [typed, expected] of Object.entries(cases)) {
    assert.equal(parseReais(typed), expected, typed);
  }
  for (const bad of ["", "abc", "-5", "1,2,3", "1.50.0", "12,345"]) {
    assert.equal(parseReais(bad), null, bad);
  }
  assert.equal(reaisToCents("1.500,29"), 150029);
  assert.equal(reaisToCents("297,00"), 29700);
  assert.equal(reaisToCents("abc"), null);
});

test("Campo reaberto e salvo mantém o mesmo valor", () => {
  for (const value of [0, 48, 297.5, 1000, 1234.56]) {
    assert.equal(parseReais(reaisInput(value)), value);
  }
  assert.equal(reaisInput(null), "");
});

test("Telas de valor pedem reais e gravam centavos", () => {
  const expansion = read("src/components/modules/ExpansionModule.tsx");
  assert.doesNotMatch(expansion, /label="[^"]*centavos/);
  assert.match(expansion, /price_cents: priceCents/);
  assert.match(expansion, /gross_cents: grossCents/);
});

test("Textos de tela sem variável de ambiente nem migration", () => {
  const dir = "src/components/modules";
  const files = readdirSync(new URL(`../${dir}`, import.meta.url))
    .filter((name) => name.endsWith(".tsx")).map((name) => `${dir}/${name}`);
  for (const file of [...files, "src/components/LoginForm.tsx", "src/lib/domain/integrations.ts"]) {
    const code = read(file);
    assert.doesNotMatch(code, /NEXT_PUBLIC_|VAULT_ENCRYPTION_KEY|aplique a migration/, file);
  }
});

test("Marca de tela do navegador fica na primeira linha", () => {
  const root = new URL("../src/", import.meta.url);
  for (const name of readdirSync(root, { recursive: true })) {
    if (!name.endsWith(".tsx")) continue;
    const code = readFileSync(new URL(name.replaceAll("\\", "/"), root), "utf8");
    if (/^"use client";/m.test(code)) assert.match(code, /^"use client";/, name);
  }
});
