import assert from "node:assert/strict";
import test from "node:test";
import {
  allowedSearchEntities, countSearchResults, groupSearchResults,
  isSearchableTerm, sanitizeSearchTerm,
} from "../src/lib/domain/global-search.ts";

test("termo da busca é saneado e exige tamanho mínimo", () => {
  assert.equal(sanitizeSearchTerm("  padaria%_(),*  "), "padaria");
  assert.equal(sanitizeSearchTerm("a   b"), "a b");
  assert.equal(isSearchableTerm("a"), false);
  assert.equal(isSearchableTerm("ab"), true);
  assert.ok(sanitizeSearchTerm("x".repeat(200)).length <= 80);
});

test("busca respeita permissão: comercial não busca financeiro nem auditoria", () => {
  const comercial = allowedSearchEntities("comercial");
  assert.ok(comercial.includes("lead"));
  assert.ok(comercial.includes("contrato"));
  const leitura = allowedSearchEntities("somente_leitura");
  assert.ok(leitura.includes("lead"));
  const estoque = allowedSearchEntities("estoque");
  assert.ok(!estoque.includes("cliente"));
  assert.ok(!estoque.includes("contrato"));
  assert.ok(!estoque.includes("projeto"));
  const financeiro = allowedSearchEntities("financeiro");
  assert.ok(financeiro.includes("contrato"));
  assert.equal(allowedSearchEntities("admin_master").length, 7);
});

test("override libera entidade na busca", () => {
  const entities = allowedSearchEntities("estoque", [
    { role: "estoque", module: "clientes", action: "view", allowed: true },
  ]);
  assert.ok(entities.includes("cliente"));
});

test("resultados agrupados na ordem, sem duplicar e com limite", () => {
  const items = [
    { entity: "projeto", id: "p1", title: "Site", detail: "", href: "/projetos" },
    { entity: "lead", id: "l1", title: "Padaria", detail: "", href: "/leads" },
    { entity: "lead", id: "l1", title: "Padaria dup", detail: "", href: "/leads" },
    ...Array.from({ length: 9 }, (_, i) => ({
      entity: "lead", id: `lx${i}`, title: `Lead ${i}`, detail: "", href: "/leads",
    })),
  ];
  const groups = groupSearchResults(items);
  assert.equal(groups[0].entity, "lead");
  assert.equal(groups[0].label, "Leads");
  assert.equal(groups[0].items.length, 6);
  assert.equal(groups[1].entity, "projeto");
  assert.equal(countSearchResults(groups), 7);
  assert.deepEqual(groupSearchResults([]), []);
});
