# Conexões IA — Muse, Codex e Claude Code

Preparado em 24/12/2026. **Claude Code conectado em 26/12/2026** pelo
MCP do sistema (chave do provedor Claude Code, conector personalizado
no notebook do Pabllo). Codex segue só preparado, sem conexão.

## Como funciona

- Cada IA usa uma **chave de agente do dono** (Pabllo ou Matheus). A chave
  só enxerga e executa tarefas pedidas pelo dono dela
  (`search_tasks.requested_by`); tarefa de outra pessoa responde 404.
- Ao gerar a chave em **Usuários > Conexões IA**, escolhe-se o provedor
  (**Muse**, **Codex (ChatGPT)**, **Claude Code** ou **Outra IA**), as
  permissões e a validade. A chave aparece **uma única vez**; no banco
  (`agent_keys`, migrations `202612160006` e `202612240032`) fica só o
  hash SHA-256, o prefixo curto, provedor, escopos e validade.
- Permissões (escopos): `tasks:read` (ler a fila e conferir repetidos) e
  `tasks:work` (assumir tarefa, devolver leads, concluir, falhar).
  Padrão seguro: as duas. Sem o escopo, a rota responde 403.
- Revogar em Usuários corta o acesso na hora. Chave vencida responde 401.
- Leads devolvidos por qualquer IA entram **aguardando aprovação manual**
  do dono. Nada é aprovado nem enviado automaticamente.

## Superfícies de conexão

| Superfície | Endereço |
| --- | --- |
| MCP remoto (Streamable HTTP, sem sessão) | `POST /api/mcp` |
| REST da ponte | `GET /api/agent/tasks`, `POST /api/agent/tasks/:id/claim|leads|complete|fail`, `POST /api/agent/check-leads` |
| Manifesto público (sem segredos) | `GET /api/agent/manifest` |
| OpenAPI público (sem segredos) | `GET /api/agent/openapi.json` |

Autenticação em todas (menos manifesto/OpenAPI):
`Authorization: Bearer <chave de agente>`. Sem chave válida: 401.

Ferramentas MCP: `list_pending_tasks`, `claim_task`, `submit_site`,
`submit_leads`, `complete_task`, `fail_task`. Cada ferramenta chama a
rota REST equivalente com a mesma chave, então isolamento, escopos,
anti-repetição e aprovação manual valem igual. `tools/list` só mostra
as ferramentas que o escopo da chave permite.

Divisão de sites do Studio (26/12/2026): demonstrativo é da Muse,
final de cliente é do Claude Code. `list_pending_tasks` com
`taskType: "site_generation"` lista os sites do executor da chave, com
briefing, especificações, plano de skills e comando oficial em
`filters.brief`; `submit_site` devolve o HTML para aprovação no
Studio. Provedor errado não enxerga, não assume e não devolve o site
do outro executor.

## Conectar o Codex (quando quiser)

1. Em **Usuários > Conexões IA**, gere uma chave do provedor **Codex**
   para o dono certo e copie na hora (ela não aparece de novo).
2. Guarde a chave na variável de ambiente `INVERTEX_AGENT_KEY` do seu
   computador. Nunca cole a chave no chat, no repositório ou em arquivo
   versionado.
3. Rode (sintaxe conferida na documentação do Codex em 24/12/2026):

   ```bash
   codex mcp add invertex --url https://invertex-solutions-os.vercel.app/api/mcp --bearer-token-env-var INVERTEX_AGENT_KEY
   ```

   Equivale a gravar em `~/.codex/config.toml`:

   ```toml
   [mcp_servers.invertex]
   url = "https://invertex-solutions-os.vercel.app/api/mcp"
   bearer_token_env_var = "INVERTEX_AGENT_KEY"
   ```

4. Abra o Codex e confira as ferramentas `invertex` com `/mcp`.

## Conectar o Claude Code (conectado em 26/12/2026)

1. Gere a chave do provedor **Claude Code** e guarde em
   `INVERTEX_AGENT_KEY`, como acima.
2. Rode (sintaxe conferida na documentação do Claude Code em 24/12/2026):

   ```bash
   claude mcp add --transport http invertex https://invertex-solutions-os.vercel.app/api/mcp --header "Authorization: Bearer $INVERTEX_AGENT_KEY"
   ```

3. Confira com `claude mcp list` ou `/mcp` dentro do Claude Code.

## Segurança

- Uma chave por IA e por pessoa: nunca compartilhe a chave do Pabllo com
  a IA do Matheus nem o contrário.
- Prefira validade curta (30/90 dias) para IA nova; renove gerando outra
  chave e revogando a antiga.
- Se uma chave vazar, revogue em Usuários — o corte é imediato.
- O repositório é público e contém só código: nenhuma chave, dado de
  cliente ou ID de planilha entra nele.
