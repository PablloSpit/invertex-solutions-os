import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  ACTION_LABELS, MODULE_LABELS, PERMISSION_ACTIONS, PERMISSION_MODULES,
  canModule, defaultPermissionRows,
} from "../src/lib/domain/permissions.ts";
import { NAV_GROUPS, NAV_ITEMS } from "../src/lib/navigation.ts";

test("sócios (admin_master) têm acesso total a todo módulo e ação", () => {
  for (const mod of PERMISSION_MODULES) {
    for (const action of PERMISSION_ACTIONS) {
      assert.equal(canModule("admin_master", mod, action), true,
        `${mod}.${action}`);
    }
  }
  // Nem override gravado tira acesso do sócio.
  assert.equal(canModule("admin_master", "financeiro", "admin", [
    { role: "admin_master", module: "financeiro", action: "admin", allowed: false },
  ]), true);
});

test("acesso negado por papel: comercial não vê financeiro nem usuários", () => {
  assert.equal(canModule("comercial", "financeiro", "view"), false);
  assert.equal(canModule("comercial", "usuarios", "admin"), false);
  assert.equal(canModule("comercial", "auditoria", "view"), false);
  assert.equal(canModule("comercial", "leads", "edit"), true);
  assert.equal(canModule("comercial", "leads", "delete"), false);
});

test("leitura só consulta; financeiro não prospecta; estoque não vê clientes", () => {
  assert.equal(canModule("somente_leitura", "leads", "view"), true);
  assert.equal(canModule("somente_leitura", "leads", "create"), false);
  assert.equal(canModule("somente_leitura", "leads", "edit"), false);
  assert.equal(canModule("somente_leitura", "financeiro", "view"), false);
  assert.equal(canModule("financeiro", "financeiro", "export"), true);
  assert.equal(canModule("financeiro", "buscar", "view"), false);
  assert.equal(canModule("estoque", "estoque", "edit"), true);
  assert.equal(canModule("estoque", "clientes", "view"), false);
  assert.equal(canModule("criador_sites", "studio", "edit"), true);
  assert.equal(canModule("criador_sites", "financeiro", "view"), false);
});

test("override do banco vence o padrão nos dois sentidos", () => {
  const liberado = [
    { role: "comercial", module: "financeiro", action: "view", allowed: true },
  ];
  assert.equal(canModule("comercial", "financeiro", "view", liberado), true);
  const bloqueado = [
    { role: "comercial", module: "leads", action: "export", allowed: false },
  ];
  assert.equal(canModule("comercial", "leads", "export", bloqueado), false);
  assert.equal(canModule("comercial", "leads", "edit", bloqueado), true);
});

test("matriz completa: todo módulo/ação tem rótulo e linha padrão", () => {
  for (const mod of PERMISSION_MODULES) assert.ok(MODULE_LABELS[mod]);
  for (const action of PERMISSION_ACTIONS) assert.ok(ACTION_LABELS[action]);
  const rows = defaultPermissionRows();
  assert.equal(rows.length, 8 * PERMISSION_MODULES.length * PERMISSION_ACTIONS.length);
});

test("menu por áreas: Dashboard 1º, Buscar 2º, sem item para página vazia", () => {
  assert.equal(NAV_ITEMS[0].href, "/dashboard");
  assert.equal(NAV_ITEMS[1].href, "/buscar");
  const hrefs = NAV_ITEMS.map((item) => item.href);
  assert.equal(new Set(hrefs).size, hrefs.length);
  for (const item of NAV_ITEMS) {
    assert.ok(PERMISSION_MODULES.includes(item.module), item.href);
    assert.ok(item.hint.length > 0 && item.hint.length <= 40, item.href);
  }
  assert.deepEqual(NAV_GROUPS.map((g) => g.label), [
    "Visão geral", "Prospecção", "Comercial", "Operação", "Produtos",
    "Gestão", "Inteligência", "Administração",
  ]);
  // Nome exibido sem "OS" e Fideliza com selo de teste do comércio fictício.
  assert.ok(!NAV_ITEMS.some((item) => /\bOS\b/.test(item.label)));
  assert.equal(
    NAV_ITEMS.find((item) => item.href === "/comercio-fideliza")?.badge, "Teste");
});

test("migrations 033+034+035+036+037+038+039 semeiam a mesma matriz do domínio e protegem os logs", () => {
  const sql = readFileSync(
    new URL("../supabase/migrations/202612240033_fundacao_permissoes_notificacoes.sql",
      import.meta.url), "utf8")
    + readFileSync(
      new URL("../supabase/migrations/202612240034_fluxo_operacional.sql",
        import.meta.url), "utf8")
    + readFileSync(
      new URL("../supabase/migrations/202612240035_inteligencia_produtividade.sql",
        import.meta.url), "utf8")
    + readFileSync(
      new URL("../supabase/migrations/202612240036_portal_produtos.sql",
        import.meta.url), "utf8")
    + readFileSync(
      new URL("../supabase/migrations/202612240037_homologacao_permissoes.sql",
        import.meta.url), "utf8")
    + readFileSync(
      new URL("../supabase/migrations/202612240038_diagnostico_digital.sql",
        import.meta.url), "utf8")
    + readFileSync(
      new URL("../supabase/migrations/202612240039_expansao_solicitacoes_escopo_orcamentos_financeiro.sql",
        import.meta.url), "utf8");
  const allowed = defaultPermissionRows()
    .filter((row) => row.role !== "admin_master" && row.allowed);
  for (const row of allowed) {
    assert.ok(
      sql.includes(`('${row.role}','${row.module}','${row.action}',true)`),
      `${row.role}.${row.module}.${row.action} fora do seed`);
  }
  // Regressão 24/12: insert declarava 4 colunas (role, module, action,
  // allowed) com tuplas de 3 valores e o Postgres recusou a migration
  // inteira. Cada tupla do seed tem exatamente um valor por coluna
  // alvo, com allowed=true explícito (default false negaria tudo).
  const inserts = [...sql.matchAll(
    /insert into public\.role_permissions \(([^)]+)\) values([\s\S]*?)on conflict/g)];
  assert.ok(inserts.length >= 4, "seeds de role_permissions não encontrados");
  const targetColumns = inserts[0][1].split(",").map((c) => c.trim());
  assert.deepEqual(targetColumns, ["role", "module", "action", "allowed"]);
  const tuples = inserts.flatMap((insert) =>
    [...insert[2].matchAll(/\(([^()]*)\)/g)])
    .map((match) => match[1].split(",").map((v) => v.trim()));
  assert.equal(tuples.length, allowed.length,
    "seed e matriz do domínio divergem em quantidade");
  const seen = new Set();
  for (const tuple of tuples) {
    assert.equal(tuple.length, targetColumns.length,
      `tupla (${tuple.join(",")}) sem valor para cada coluna alvo`);
    assert.equal(tuple[3], "true",
      `tupla (${tuple.join(",")}) sem allowed=true explícito`);
    const key = tuple.slice(0, 3).join(".");
    assert.ok(!seen.has(key), `tupla duplicada no seed: ${key}`);
    seen.add(key);
  }
  assert.match(sql, /create or replace function public\.has_permission/);
  assert.match(sql, /current_role\(\) = 'admin_master' then true/);
  assert.match(sql, /revoke update, delete on public\.audit_log/);
  assert.match(sql, /notifications_profile_event_key/);
  assert.ok(!/drop table/i.test(sql), "migration não apaga tabela");
});
