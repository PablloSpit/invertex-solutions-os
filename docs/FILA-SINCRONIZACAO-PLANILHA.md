# Fila de sincronização com as planilhas cérebro

Estado em 2026-12-16: as ações reais de leads gravam no Supabase, enfileiram
a sincronização e disparam o worker na hora. O worker que escreve na planilha
Google está implementado (`src/lib/server/syncWorker.ts`); ele só roda com as
variáveis de servidor configuradas — sem elas, as rotas respondem 503 honesto
e os jobs ficam na fila, sem fingir que a planilha mudou.

## Quem enfileira

Tela Leads e CRM (`LeadsModule`) → camada de dados
(`src/lib/data/repositories.ts`):

- **Assumir lead**: RPC `claim_lead` (trava atômica, grava evento `claimed`),
  depois enfileira evento `claimed`.
- **Marcar enviado / Respondeu / Interessado / Sem interesse / Nunca abordar**:
  update em `public.leads` com trava otimista por `version`, insert em
  `public.lead_events`, depois enfileira o evento correspondente
  (`message_sent`, `replied`, `interested`, `not_interested`, `never_contact`).

O enfileiramento usa a RPC `enqueue_sheet_sync` (migration
`202612160003_lead_actions_sync.sql` libera a função para usuário autenticado
com papel operacional; a RLS da tabela continua sem insert direto do cliente).

## Formato do job (`public.sheet_sync_queue`)

- `entity`: `lead`
- `entity_id`: `external_lead_id` do lead (ID na planilha); sem ele, o UUID interno
- `operation`: `upsert`
- `destination`: `crm`
- `status`: `pending`
- `idempotency_key`: `lead:<uuid>:<evento>:v<version>` — repetir a mesma ação
  na mesma versão não duplica job
- `payload`: `external_lead_id`, `lead_id`, `company_name`, `status`,
  `attempts`, `assigned_to`, `claimed_at`, `last_contact_at`,
  `next_contact_at`, `event_type`, `version`

## Worker implementado

- `POST /api/sync/kick` — disparo imediato após a ação do lead, autenticado
  pela sessão Supabase; nenhum segredo vai ao cliente.
- `POST`/`GET /api/sync/process` — cron/ponte, exige `CRON_SECRET` ou
  `AGENT_BRIDGE_SECRET` em `Authorization: Bearer` ou `x-sync-secret`.
  O `vercel.json` agenda o GET a cada 2 horas como rede de segurança
  (a Vercel envia o `CRON_SECRET` automaticamente).
- Claim atômico por job (`pending`, `error` vencido e `processing` preso há
  mais de 10 minutos), em ordem de `created_at`, até 20 jobs por execução.
- O estado gravado na planilha é o **atual do banco**, não o payload antigo:
  job atrasado nunca regride o lead.
- Localiza pelo ID do Lead nas 4 abas; edita status, Entrou em contato,
  tentativas, último/próximo contato, última atividade/resposta e quem
  chamou/prospectou, resolvendo as colunas pelo cabeçalho real da aba.
  Cadastro editado à mão na planilha não é sobrescrito.
- Move de aba conforme o status (respondeu/interessado/fechado → Quentes;
  sem interesse/morno → Mornos; nunca abordar/bloqueado → Bloqueados),
  gravando a linha no destino antes de remover a de origem — um lead em uma
  aba só, sem duplicar e sem o lead sumir no meio.
- Lead aprovado ainda fora da planilha entra por append na aba de destino;
  aguardando aprovação é ignorado (job fechado sem escrever).
- Sucesso marca `done`; falha marca `error` com `last_error`, `attempts + 1`
  e `next_retry_at` com backoff exponencial (teto de 1 hora).
- Mapeamento puro e testado em `src/lib/domain/sheetSync.ts`
  (`tests/sheet-sync.test.mjs`).

## Contratos, financeiro e Otimização Google (worker ligado)

O mesmo worker consome também:

- `contract` → aba **Contratos Fechados** da CRM (chave: ID do contrato)
  e as parcelas na aba **Pagamentos** da planilha financeira.
- `payment` → aba **Pagamentos** da planilha financeira (chave: ID do
  pagamento).
- `otimizacao_google` → planilha mestre **CRM — OTIMIZACAO PERFIL DA
  EMPRESA NO GOOGLE** inteira para a ficha: LEADS, PROPOSTAS E VENDAS,
  CLIENTES, ONBOARDING, ACESSO GOOGLE, AUDITORIA, METRICAS INICIAIS,
  CHECKLIST DE OTIMIZACAO, FINANCEIRO e MENSAL RECORRENTE (upsert por
  CL-0001; checklist por CL-0001+etapa+tarefa; mensal por CL-0001+período),
  mais as cobranças mensais em Pagamentos.

Tudo a partir do estado atual do banco (job atrasado não regride a
planilha), casando colunas pelo cabeçalho real da aba. Aba ou cabeçalho
que falta é criado (`ensureTab`) sem sobrescrever o que existe; linha
nunca é apagada nem duplicada. Mapeamento puro em
`src/lib/domain/sheetRows.ts` (`tests/sheet-rows.test.mjs`).

Pendente fora deste worker: regenerar o Controle de Envio a partir das abas
e a conferência planilha → sistema (edição manual voltando), que são a
próxima etapa da ponte.

Meta definida por Pabllo: refletir na planilha em segundos em condições
normais (por evento), com a conferência de 2 horas apenas como rede de
segurança. Leads aguardando aprovação não entram na CRM antes da aprovação.

## Transportes para escrever na planilha

O worker escolhe o transporte em `resolveSheetsTransport`
(`src/lib/server/googleSheets.ts`), nesta ordem:

1. **Google Apps Script (preferencial)** — `GOOGLE_APPS_SCRIPT_URL` +
   `GOOGLE_APPS_SCRIPT_SECRET`. O worker envia POST JSON
   `{ secret, action, spreadsheet, ... }` (`readTab`, `updateCells`,
   `appendRow`, `appendRows`, `ensureTab`, `addHeaders`, `deleteRow`; `spreadsheet` é
   `crm`, `otimizacao` ou `financeiro`) para o Web App de
   `spreadsheet/apps-script/Code.gs`, que executa como o dono das
   planilhas. É a alternativa adotada porque a política da organização
   Google bloqueou criar chave de service account
   (`iam.disableServiceAccountKeyCreation`).
2. **Sheets API com service account** — `GOOGLE_SERVICE_ACCOUNT_JSON` +
   `GOOGLE_SHEETS_CRM_ID` (+ `GOOGLE_SHEETS_OTIMIZACAO_ID` e
   `GOOGLE_SHEETS_FINANCE_ID` para as outras planilhas), só quando o
   Apps Script não está configurado.

Par parcial do Apps Script (só URL ou só segredo) é erro de configuração
explícito: as rotas respondem 503 listando o que falta, sem cair
silenciosamente para a service account.

### Implantação do Apps Script (uma vez, na conta dona da planilha)

1. Em script.google.com, criar um projeto novo e colar o conteúdo de
   `spreadsheet/apps-script/Code.gs`.
2. Trocar a constante `SYNC_SECRET` no código implantado por um valor
   aleatório forte (o placeholder é recusado). O valor real **não** volta
   para o repositório.
3. Configurações do projeto → Propriedades do script: adicionar os IDs
   das três planilhas cérebro — `CRM_SPREADSHEET_ID` (CRM LEADS
   PROSPECT), `OTIMIZACAO_SPREADSHEET_ID` (CRM — OTIMIZACAO PERFIL DA
   EMPRESA NO GOOGLE) e `FINANCEIRO_SPREADSHEET_ID` (Dashboard
   Financeiro). Só essas planilhas, e só nas abas permitidas de cada uma
   (lista fechada no `Code.gs`); propriedade que faltar recusa só a
   ação daquela planilha, com erro claro no job.
4. Implantar → Nova implantação → App da Web: executar como **eu (dono
   da planilha)**, acesso **qualquer pessoa** (a URL pública sem o
   segredo não executa nada). Autorizar os escopos pedidos.
5. Copiar a URL `/exec` para `GOOGLE_APPS_SCRIPT_URL` e o segredo para
   `GOOGLE_APPS_SCRIPT_SECRET` na Vercel (Production e Preview), junto
   de `SUPABASE_SERVICE_ROLE_KEY` e `CRON_SECRET`. Ver `.env.example`.
6. Ao alterar o `Code.gs`, implantar **nova versão** da mesma
   implantação para a URL `/exec` não mudar. **Reimplantar é obrigatório**
   para a escrita de contratos/financeiro/Otimização Google funcionar:
   a versão antiga só conhece as 4 abas de leads da CRM e recusa as
   demais. Passo: colar o `Code.gs` novo no projeto, conferir as três
   propriedades do item 3, Implantar → Gerenciar implantações → editar
   → Nova versão → Implantar (mesma URL, mesmo segredo).

Proteções do script: segredo obrigatório, planilha/aba fora da lista
recusadas, cabeçalho existente nunca sobrescrito (`ensureTab` só cria o
que falta e `addHeaders` só acrescenta colunas depois da última em uso), nenhuma ação de limpar aba/planilha, `deleteRow`
só como segundo passo do move (destino já gravado pelo worker),
escritas serializadas com `LockService` e texto começando com `=`
gravado como texto, nunca como fórmula.

### Alternativa por service account (se a política um dia liberar)

1. No Google Cloud, ativar a **Google Sheets API** e criar uma
   **service account** com chave JSON.
2. Compartilhar as três planilhas cérebro com o `client_email` da
   service account como **editora**.
3. Na Vercel: `GOOGLE_SHEETS_CRM_ID`, `GOOGLE_SHEETS_OTIMIZACAO_ID`,
   `GOOGLE_SHEETS_FINANCE_ID` e `GOOGLE_SERVICE_ACCOUNT_JSON`
   (JSON completo em uma linha), sem as variáveis do Apps Script.

Depois de qualquer transporte: redeploy e teste marcando um lead como
enviado, conferindo a linha na planilha em segundos e o job `done` em
`sheet_sync_queue`.
