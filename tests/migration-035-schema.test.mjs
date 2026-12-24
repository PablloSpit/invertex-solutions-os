import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sql035 = read(
  "supabase/migrations/202612240035_inteligencia_produtividade.sql");
const migrationsDir = new URL("../supabase/migrations/", import.meta.url);
const schemaAcumulado = readdirSync(migrationsDir)
  .filter((f) => f.endsWith(".sql") && !f.includes("035"))
  .sort()
  .map((f) => readFileSync(new URL(f, migrationsDir), "utf8"))
  .join("\n");
const buscaGlobal = read("src/app/api/search/global/route.ts");

// Colunas reais (schema 001–034) que a busca global consulta com ilike.
// clients NÃO tem "name": é company_name/contact_name (erro de produção
// em 24/12/2026: column "name" does not exist).
const indicesEsperados = [
  ["leads", "company_name"], ["leads", "city"], ["leads", "niche"],
  ["leads", "phone"], ["leads", "email"],
  ["clients", "company_name"], ["clients", "contact_name"],
  ["clients", "city"], ["clients", "email"], ["clients", "phone"],
  ["contracts", "city"],
  ["projects", "name"], ["projects", "product"], ["projects", "niche"],
  ["merchants", "display_name"], ["merchants", "slug"],
  ["otimizacao_google_projects", "company_name"],
  ["otimizacao_google_projects", "code"],
  ["otimizacao_google_projects", "city"],
];

test("035: nenhum índice trigram em coluna inexistente (clients.name)", () => {
  assert.ok(!sql035.includes("clients_name_trgm"));
  assert.ok(!/on public\.clients using gin \(name\b/.test(sql035));
  assert.ok(!sql035.includes("('clients','name')")
    && !sql035.includes("('clients', 'name')"));
});

test("035: índices trigram alinhados à busca global e ao schema real", () => {
  for (const [tabela, coluna] of indicesEsperados) {
    assert.ok(
      sql035.includes(`,'${tabela}','${coluna}')`),
      `035 sem índice para ${tabela}.${coluna}`);
    assert.ok(
      buscaGlobal.includes(`${coluna}.ilike`),
      `busca global não consulta ${coluna}`);
    assert.ok(
      new RegExp(`\\b${coluna}\\b`).test(schemaAcumulado),
      `${coluna} não existe nas migrations 001–034`);
  }
});

test("035: índice de performance nunca bloqueia a migration", () => {
  // Criação guardada por existência real da coluna de texto.
  assert.match(sql035, /information_schema\.columns/);
  assert.match(sql035, /data_type in \('text'/);
  assert.match(sql035, /trigram ignorado/);
  // Nenhum create index trigram direto em tabela preexistente.
  const diretos = sql035.match(
    /create index if not exists \w+_trgm_idx\s+on public\.(\w+)/g) ?? [];
  for (const trecho of diretos) {
    assert.ok(trecho.includes("knowledge_articles"),
      `índice trigram sem guarda: ${trecho}`);
  }
});
