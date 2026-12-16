# Fila de sincronização com a planilha CRM

Estado em 2026-12-16: as ações reais de leads já gravam no Supabase e
**enfileiram** a sincronização. O worker que escreve na planilha Google é a
etapa seguinte e consome esta fila — nada aqui finge que a planilha já mudou.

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

## O que o worker deve fazer (etapa seguinte)

1. Ler jobs `pending` (e `error` com `next_retry_at` vencido) em ordem de
   `created_at`, marcando `processing` com claim atômico.
2. Localizar o lead na planilha CRM pelo `external_lead_id` (ID do Lead),
   **nunca apagar nada, apenas editar**; um lead em uma aba só
   (Frios/Quentes/Mornos/Bloqueados conforme o status).
3. Refletir status, tentativas, último/próximo contato e quem chamou;
   regenerar o Controle de Envio a partir das abas (nunca o contrário).
4. Marcar o job `done`; em falha, `error` com `last_error`, `attempts + 1` e
   `next_retry_at` com backoff; divergência de versão vira `conflict` para
   revisão manual, sem sobrescrever a planilha no escuro.
5. Credencial Google e IDs das planilhas somente em variáveis de servidor,
   nunca no repositório nem no cliente.

Meta definida por Pabllo: refletir na planilha em segundos em condições
normais (por evento), com a conferência de 2 horas apenas como rede de
segurança. Leads aguardando aprovação não entram na CRM antes da aprovação.
