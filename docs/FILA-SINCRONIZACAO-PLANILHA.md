# Fila de sincronização com a planilha CRM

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

Pendente fora deste worker: regenerar o Controle de Envio a partir das abas
e a conferência planilha → sistema (edição manual voltando), que são a
próxima etapa da ponte.

Meta definida por Pabllo: refletir na planilha em segundos em condições
normais (por evento), com a conferência de 2 horas apenas como rede de
segurança. Leads aguardando aprovação não entram na CRM antes da aprovação.

## Configuração necessária (uma vez)

1. No Google Cloud (projeto já usado no login Google), ativar a
   **Google Sheets API** e criar uma **service account** com chave JSON.
2. Compartilhar a planilha CRM LEADS PROSPECT com o `client_email` da
   service account como **editora**.
3. Na Vercel (Production e Preview), variáveis somente de servidor:
   `SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_SHEETS_CRM_ID`,
   `GOOGLE_SERVICE_ACCOUNT_JSON` (JSON completo em uma linha) e
   `CRON_SECRET` (valor aleatório forte). Ver `.env.example`.
4. Redeploy e teste: marcar um lead como enviado e conferir a linha na
   planilha em segundos; job em `sheet_sync_queue` deve fechar `done`.
