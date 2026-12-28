import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  agentKeyExpired, agentProviderLabel, hasAgentScope,
  normalizeAgentProvider, normalizeAgentScopes,
} from "../src/lib/domain/agentBridge.ts";
import { MCP_TOOLS, mcpTool, mcpToolRoute } from "../src/lib/domain/mcp.ts";
import { agentManifest, agentOpenApi } from "../src/lib/domain/agentManifest.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("conexões IA: provedor e escopos normalizados com padrão seguro", () => {
  assert.equal(normalizeAgentProvider("codex"), "codex");
  assert.equal(normalizeAgentProvider("claude_code"), "claude_code");
  assert.equal(normalizeAgentProvider("inventado"), "muse");
  assert.equal(agentProviderLabel("codex"), "Codex (ChatGPT)");
  assert.deepEqual(normalizeAgentScopes(undefined), ["tasks:read", "tasks:work"]);
  assert.deepEqual(normalizeAgentScopes(["tasks:read"]), ["tasks:read"]);
  // Trabalhar implica ler; escopo inventado cai fora.
  assert.deepEqual(normalizeAgentScopes(["tasks:work", "admin"]), ["tasks:read", "tasks:work"]);
  assert.deepEqual(normalizeAgentScopes([]), ["tasks:read"]);
  assert.equal(hasAgentScope(["tasks:read"], "tasks:work"), false);
  assert.equal(hasAgentScope(["tasks:read", "tasks:work"], "tasks:work"), true);
  // Chave antiga sem escopos mantém o comportamento atual.
  assert.equal(hasAgentScope(null, "tasks:work"), true);
  assert.equal(agentKeyExpired("2026-12-01T00:00:00Z", "2026-12-24T00:00:00Z"), true);
  assert.equal(agentKeyExpired("2027-01-01T00:00:00Z", "2026-12-24T00:00:00Z"), false);
  assert.equal(agentKeyExpired(null, "2026-12-24T00:00:00Z"), false);
});

test("MCP: ferramentas equivalentes à ponte, com escopo por ferramenta", () => {
  assert.deepEqual(MCP_TOOLS.map((t) => t.name), [
    "list_pending_tasks", "claim_task", "submit_site", "submit_leads",
    "complete_task", "fail_task",
  ]);
  assert.equal(mcpTool("list_pending_tasks").scope, "tasks:read");
  assert.equal(mcpTool("submit_leads").scope, "tasks:work");
  assert.equal(mcpTool("apagar_tudo"), null);
  assert.deepEqual(mcpToolRoute("list_pending_tasks", {}),
    { method: "GET", path: "/api/agent/tasks" });
  // Sites do Studio listam pelo tipo; executor é travado na rota.
  assert.deepEqual(
    mcpToolRoute("list_pending_tasks", { taskType: "site_generation" }),
    { method: "GET", path: "/api/agent/tasks?type=site_generation" });
  assert.equal(mcpTool("submit_site").scope, "tasks:work");
  assert.equal(mcpToolRoute("submit_site", { taskId: "abc" }), null);
  assert.deepEqual(
    mcpToolRoute("submit_site",
      { taskId: "abc", html: "<html></html>", summary: "ok" }),
    {
      method: "POST", path: "/api/agent/tasks/abc/site",
      body: { html: "<html></html>", summary: "ok" },
    });
  assert.equal(mcpToolRoute("claim_task", { taskId: "abc" }).path,
    "/api/agent/tasks/abc/claim");
  assert.equal(mcpToolRoute("claim_task", {}), null);
  assert.equal(mcpToolRoute("submit_leads", { taskId: "abc" }), null);
  assert.deepEqual(
    mcpToolRoute("submit_leads", { taskId: "abc", leads: [{ companyName: "X" }] }).body,
    { leads: [{ companyName: "X" }] });
  const route = read("src/app/api/mcp/route.ts");
  assert.match(route, /authenticateAgent/);
  assert.match(route, /hasAgentScope/);
  assert.match(route, /tools\/list/);
  // Sem chave válida o MCP responde o status da autenticação (401).
  assert.match(route, /status: auth\.status/);
  // O proxy de sessão não pode barrar o MCP (auth é a chave Bearer).
  assert.match(read("src/proxy.ts"), /"\/api\/mcp"/);
});

test("manifesto e OpenAPI públicos, sem segredo", () => {
  const manifest = agentManifest("https://exemplo.test");
  assert.equal(manifest.mcp.url, "https://exemplo.test/api/mcp");
  assert.deepEqual(manifest.providers, ["muse", "codex", "claude_code", "outra"]);
  const openapi = agentOpenApi("https://exemplo.test");
  assert.equal(openapi.openapi, "3.1.0");
  assert.ok(openapi.paths["/api/mcp"]);
  assert.ok(openapi.paths["/api/agent/tasks"]);
  assert.doesNotMatch(JSON.stringify({ manifest, openapi }), /invx_[A-Za-z0-9_-]{20}/);
});

test("migration 032: provedor/escopos e exclusão lógica com ledger preservado", () => {
  const sql = read("supabase/migrations/202612240032_conexoes_ia_exclusao_logica.sql");
  assert.match(sql, /provider text not null default 'muse'/);
  assert.match(sql, /'codex','claude_code','outra'/);
  assert.match(sql, /scopes text\[\]/);
  assert.match(sql, /expires_at timestamptz/);
  assert.match(sql, /deleted_at timestamptz/);
  assert.match(sql, /merchant\.deleted/);
  assert.match(sql, /status = 'archived'/);
  // Exclusão lógica: nada de apagar ledger/comércio fisicamente.
  assert.doesNotMatch(sql, /delete from public\.loyalty_transactions/);
  assert.doesNotMatch(sql, /delete from public\.merchants/);
  assert.doesNotMatch(sql, /loyalty_purge/);
  // Tabela real das chaves é agent_keys (migration 202612160006, ponte
  // /api/agent). Nome traduzido não existe no banco e derruba a migration.
  assert.match(sql, /alter table public\.agent_keys/);
  assert.doesNotMatch(sql, /agente_chaves_acesso/);
  // Execução integral no SQL Editor: transação tudo-ou-nada e
  // reexecução segura (drops das assinaturas antiga e nova).
  assert.match(sql, /^begin;$/m);
  assert.match(sql, /^commit;$/m);
  assert.match(sql, /drop function if exists public\.create_agent_key\(uuid, text, text, text\);/);
  assert.match(sql, /public\.create_agent_key\(uuid, text, text, text, text, text\[\], timestamptz\);/);
  assert.match(sql, /drop function if exists public\.loyalty_delete_merchant\(uuid, uuid\);/);
  assert.match(sql, /drop function if exists public\.loyalty_delete_program\(uuid, uuid\);/);
});

test("Fideliza: abas no topo e excluir comércio com digitar o nome", () => {
  const ui = read("src/components/modules/ComercioFidelizaModule.tsx");
  const tabsAt = ui.indexOf('className="fid-tabs-top"');
  const kpisAt = ui.indexOf('aria-label="Indicadores"');
  const newMerchantAt = ui.indexOf("<CreateBox open={isSuper && showNewMerchant}");
  const addButtonAt = ui.indexOf("Adicionar comércio");
  assert.ok(addButtonAt > 0 && addButtonAt < tabsAt);
  assert.ok(tabsAt > 0 && tabsAt < kpisAt && kpisAt < newMerchantAt);
  assert.match(ui, /Digite o nome do comércio para confirmar/);
  assert.match(ui, /danger-zone/);
  const data = read("src/lib/data/comercioFideliza.ts");
  assert.match(data, /filter\(\(m\) => !m\.deleted_at\)/);
});

test("Usuários/Configurações: linhas compactas e Conexões IA honesta", () => {
  const users = read("src/components/modules/UsersModule.tsx");
  assert.match(users, /Conexões IA/);
  assert.match(users, /Preparado — não conectado/);
  assert.match(users, /compact-rows/);
  assert.match(users, /codex mcp add invertex/);
  assert.match(users, /claude mcp add --transport http invertex/);
  assert.doesNotMatch(users, /invx_[A-Za-z0-9_-]{20}/);
  const settings = read("src/components/modules/SettingsModule.tsx");
  assert.match(settings, /compact-rows/);
  assert.match(settings, /Conexões IA/);
  const css = read("src/app/globals.css");
  assert.match(css, /\.compact-rows \.row\{flex-direction:row;flex-wrap:nowrap/);
});

test("botão Gerar chave do provedor gera direto e mostra uma vez", () => {
  const users = read("src/components/modules/UsersModule.tsx");
  // Regressão 26/12: o botão só rolava para formulário em acordeão
  // fechado e nada era gerado ao clicar em Gerar chave Claude Code.
  assert.match(users, /void createKey\(provider\.id\)/);
  assert.doesNotMatch(users, /getElementById\("gerar-chave-ia"\)/);
  assert.match(users, /id="chave-gerada-ia"/);
  assert.match(users, /ela não aparece de novo/);
  assert.match(users, /Copiar chave/);
  assert.match(users, /Não foi possível gerar a chave\. Tente de novo\./);
});

test("escopos: trabalhar sem ler normaliza e não vaza erro técnico", () => {
  const users = read("src/components/modules/UsersModule.tsx");
  assert.match(users, /p_scopes: normalizeAgentScopes\(keyScopes\)/);
  assert.doesNotMatch(users, /agent_keys_scopes_check/);
  // Erro diagnosticável sem segredo: código na tela, mensagens PT da
  // RPC liberadas, chave/hash nunca registrados.
  assert.match(users, /erro \$\{rpcError\.code/);
  assert.match(users, /known\.includes\(rpcError\.message\)/);
  assert.doesNotMatch(users, /console\.error\([^)]*hash/);
  const sql = read("supabase/migrations/202612260054_agent_keys_escopos.sql");
  assert.match(sql, /drop constraint if exists agent_keys_scopes_check/);
  assert.match(sql, /array\['tasks:read'\] \|\| scopes/);
  assert.match(sql, /^begin;$/m);
  assert.match(sql, /^commit;$/m);
});

test("migration 055: reconcilia agent_keys divergente de produção", () => {
  const sql = read("supabase/migrations/202612260055_agent_keys_reconciliacao.sql");
  // Produção tinha constraint que não existe no repo (variante da 032):
  // a 055 substitui todas as checks pelas canônicas e remove uniques
  // extras preservando a do key_hash.
  assert.match(sql, /contype = 'c'/);
  assert.match(sql, /agent_keys_provider_check/);
  assert.match(sql, /'claude_code'/);
  assert.match(sql, /attname = 'key_hash'/);
  assert.match(sql, /drop function if exists public\.create_agent_key\(uuid, text, text, text\);/);
  assert.match(sql, /exception when others then/);
  assert.match(sql, /notify pgrst, 'reload schema';/);
  assert.match(sql, /^begin;$/m);
  assert.match(sql, /^commit;$/m);
  // Regressão produção: linha muse/{tasks:read} com coluna legada
  // {leitura} recusava a recriação da constraint. Ordem obrigatória:
  // dropar constraints ANTES de qualquer UPDATE de normalização,
  // normalizar scopes + coluna legada, recriar por último.
  const dropChecks = sql.indexOf("contype = 'c'");
  const firstUpdate = sql.indexOf("update public.agent_keys");
  const recreate = sql.indexOf("add constraint agent_keys_scopes_check");
  assert.ok(dropChecks > -1 && firstUpdate > dropChecks,
    "drop das constraints precisa vir antes da normalização");
  assert.ok(recreate > firstUpdate,
    "constraints canônicas só depois de normalizar");
  assert.match(sql, /when 'leitura' then 'tasks:read'/);
  assert.match(sql, /information_schema\.columns/);
  assert.match(sql, /column_name <> 'scopes'/);
  assert.match(sql, /set %I = scopes/);
});
