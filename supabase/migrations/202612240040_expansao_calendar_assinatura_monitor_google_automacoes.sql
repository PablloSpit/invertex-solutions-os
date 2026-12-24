-- 24/12/2026 — Expansão (Especificação Mestra 24/12/2026), parte 2/2:
-- Google Calendar (4.5), assinatura eletrônica (4.6), InVertex Monitor
-- expandido (4.9), Google Connect somente leitura (4.10), Automation
-- Engine (4.11) e bucket privado de anexos/comprovantes.
-- ADITIVA, transacional e idempotente, sem apagar dados. Integração sem
-- credencial/fornecedor fica "Aguardando configuração" (feature_flags,
-- migration 039) e nunca simula sucesso. Tokens só em tabela sem policy
-- de leitura para usuário (servidor/service role), nunca no repo/log.
-- BACKUP OBRIGATÓRIO ANTES: exportação manual. Ordem: 039 -> 040 ->
-- merge -> deploy. Reversão: revert do PR; tabelas/bucket aditivos.

begin;

-- ------------------------------------------------ conexões externas
create table if not exists public.external_connections (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in (
    'google_calendar','google_ga4','google_search_console',
    'google_business','google_ads','assinatura','cakto')),
  owner_profile_id uuid references public.profiles (id),
  client_id uuid references public.clients (id),
  account_label text,
  scopes text[] not null default '{}',
  state text not null default 'nao_conectado' check (state in (
    'nao_conectado','conectado','sincronizando','parcial','erro',
    'reconexao_necessaria')),
  direction text check (direction is null
    or direction in ('somente_envio','bidirecional')),
  last_synced_at timestamptz,
  last_error text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists external_connections_provider_idx
  on public.external_connections (provider, state);
comment on table public.external_connections is
  'Conexões OAuth/adaptadores da expansão. Sem credencial = nao_conectado, aguardando configuração.';

-- Tokens criptografados no servidor; SEM policy para authenticated.
create table if not exists public.external_connection_secrets (
  connection_id uuid primary key
    references public.external_connections (id) on delete cascade,
  encrypted_token text not null,
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.external_connection_secrets enable row level security;
comment on table public.external_connection_secrets is
  'Tokens OAuth criptografados, somente servidor. Nenhuma policy de leitura para usuário.';

-- ------------------------------------------------ 4.5 Google Calendar
create table if not exists public.calendar_links (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid references public.external_connections (id),
  task_id uuid references public.tasks (id),
  project_id uuid references public.projects (id),
  client_id uuid references public.clients (id),
  external_event_id text,
  calendar_id text,
  title text not null,
  starts_at timestamptz,
  ends_at timestamptz,
  state text not null default 'pendente' check (state in (
    'pendente','sincronizado','conflito','falhou','cancelado')),
  conflict_detail text,
  last_synced_at timestamptz,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists calendar_links_external_idx
  on public.calendar_links (connection_id, external_event_id)
  where external_event_id is not null;
create index if not exists calendar_links_task_idx
  on public.calendar_links (task_id) where task_id is not null;
comment on table public.calendar_links is
  'Vínculo tarefa/projeto x evento do Google Calendar. Id externo evita duplicidade; exclusão no Google só sinaliza divergência.';

-- ------------------------------------------------ 4.6 Assinatura eletrônica
create table if not exists public.signature_documents (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid references public.contracts (id),
  client_id uuid references public.clients (id),
  provider text,
  external_id text,
  title text not null,
  document_hash text,
  storage_path text,
  signed_storage_path text,
  evidence_storage_path text,
  state text not null default 'rascunho' check (state in (
    'rascunho','enviado','visualizado','parcialmente_assinado','assinado',
    'recusado','expirado','cancelado','erro')),
  version integer not null default 1 check (version >= 1),
  supersedes_id uuid references public.signature_documents (id),
  deadline_at timestamptz,
  reviewed_by uuid references public.profiles (id),
  sent_at timestamptz,
  signed_at timestamptz,
  last_error text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists signature_documents_external_idx
  on public.signature_documents (provider, external_id)
  where external_id is not null;
create index if not exists signature_documents_contract_idx
  on public.signature_documents (contract_id) where contract_id is not null;
comment on table public.signature_documents is
  'Documento de assinatura por adaptador. Fornecedor pendente (DP-11): módulo desativado, sem envio simulado.';

create table if not exists public.signature_signers (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.signature_documents (id)
    on delete restrict,
  name text not null,
  email text not null,
  document_normalized text,
  sign_order integer not null default 1 check (sign_order >= 1),
  auth_method text,
  state text not null default 'pendente' check (state in (
    'pendente','visualizado','assinado','recusado','expirado')),
  signed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists signature_signers_document_idx
  on public.signature_signers (document_id, sign_order);

create table if not exists public.signature_events (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.signature_documents (id)
    on delete restrict,
  event text not null,
  detail jsonb not null default '{}'::jsonb
    check (jsonb_typeof(detail) = 'object'),
  webhook_event_id uuid references public.webhook_events (id),
  created_at timestamptz not null default now()
);
create index if not exists signature_events_document_idx
  on public.signature_events (document_id, created_at);
comment on table public.signature_events is
  'Trilha de eventos da assinatura (webhook validado + consulta de confirmação). Append-only.';

-- ------------------------------------------------ 4.9 Monitor expandido
-- Expande monitored_sites/site_checks existentes, sem ativo paralelo.
alter table public.monitored_sites
  add column if not exists check_type text not null default 'disponibilidade',
  add column if not exists timeout_ms integer not null default 10000,
  add column if not exists expected_status integer[] not null default '{}',
  add column if not exists expected_text text,
  add column if not exists failure_threshold integer not null default 3,
  add column if not exists success_threshold integer not null default 2,
  add column if not exists consecutive_successes integer not null default 0,
  add column if not exists asset_state text not null default 'desconhecido',
  add column if not exists maintenance_from timestamptz,
  add column if not exists maintenance_until timestamptz,
  add column if not exists ssl_alert_days integer,
  add column if not exists domain_expires_at date,
  add column if not exists domain_alert_days integer,
  add column if not exists monitoring_authorized boolean not null default false,
  add column if not exists assignee_id uuid references public.profiles (id);
do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'monitored_sites_asset_state_check') then
    alter table public.monitored_sites
      add constraint monitored_sites_asset_state_check check (asset_state in (
        'ativo','degradado','indisponivel','em_manutencao','pausado',
        'desconhecido'));
  end if;
  if not exists (select 1 from pg_constraint
                  where conname = 'monitored_sites_thresholds_check') then
    alter table public.monitored_sites
      add constraint monitored_sites_thresholds_check check (
        failure_threshold between 1 and 20
        and success_threshold between 1 and 20
        and timeout_ms between 1000 and 60000
        and consecutive_successes >= 0);
  end if;
end $$;
comment on column public.monitored_sites.failure_threshold is
  'N falhas consecutivas para abrir incidente (DP-16, configurável por ativo).';
comment on column public.monitored_sites.success_threshold is
  'M sucessos consecutivos para declarar recuperação (DP-16).';

create table if not exists public.monitor_incidents (
  id uuid primary key default gen_random_uuid(),
  monitored_site_id uuid not null references public.monitored_sites (id)
    on delete restrict,
  client_id uuid references public.clients (id),
  project_id uuid references public.projects (id),
  failure_type text not null default 'indisponibilidade',
  state text not null default 'suspeita' check (state in (
    'suspeita','aberto','reconhecido','em_tratamento','recuperado',
    'encerrado','falso_positivo')),
  severity text not null default 'media' check (severity in (
    'baixa','media','alta','critica')),
  started_at timestamptz not null default now(),
  recovered_at timestamptz,
  ended_at timestamptz,
  evidence jsonb not null default '{}'::jsonb
    check (jsonb_typeof(evidence) = 'object'),
  assignee_id uuid references public.profiles (id),
  task_id uuid references public.tasks (id),
  request_id uuid references public.change_requests (id),
  cause text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Um incidente aberto por ativo e tipo de falha.
create unique index if not exists monitor_incidents_one_open_idx
  on public.monitor_incidents (monitored_site_id, failure_type)
  where state in ('suspeita','aberto','reconhecido','em_tratamento');
create index if not exists monitor_incidents_state_idx
  on public.monitor_incidents (state, started_at desc);
comment on table public.monitor_incidents is
  'Incidentes do Monitor: início/fim/duração, severidade, evidências, responsável, tarefa e causa. Aviso ao cliente só interno (DP-17).';

create table if not exists public.monitor_incident_events (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.monitor_incidents (id)
    on delete restrict,
  event text not null,
  detail jsonb not null default '{}'::jsonb
    check (jsonb_typeof(detail) = 'object'),
  actor_id uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index if not exists monitor_incident_events_incident_idx
  on public.monitor_incident_events (incident_id, created_at);

-- ------------------------------------------------ 4.10 Google Connect
create table if not exists public.google_resources (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid references public.external_connections (id),
  client_id uuid references public.clients (id),
  product text not null check (product in (
    'ga4','search_console','business_profile','google_ads')),
  external_id text not null,
  label text,
  state text not null default 'nao_conectado' check (state in (
    'nao_conectado','conectado','sincronizando','parcial','erro',
    'reconexao_necessaria')),
  last_collected_at timestamptz,
  last_error text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product, external_id)
);
create index if not exists google_resources_client_idx
  on public.google_resources (client_id) where client_id is not null;
comment on table public.google_resources is
  'Recurso Google vinculado ao cliente (propriedade/site/perfil/conta). Somente leitura; nenhuma escrita externa.';

create table if not exists public.google_metrics (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references public.google_resources (id)
    on delete restrict,
  metric text not null,
  dimensions jsonb not null default '{}'::jsonb
    check (jsonb_typeof(dimensions) = 'object'),
  metric_date date not null,
  value numeric(18,4),
  presence text not null default 'valor' check (presence in (
    'valor','zero','sem_dado','sem_permissao')),
  collected_at timestamptz not null default now(),
  unique (resource_id, metric, metric_date, dimensions)
);
create index if not exists google_metrics_resource_idx
  on public.google_metrics (resource_id, metric_date desc);
comment on table public.google_metrics is
  'Métricas coletadas com data da coleta. Sem dado, zero e sem permissão são situações diferentes.';

-- ------------------------------------------------ 4.11 Automation Engine
create table if not exists public.automation_engine_rules (
  id uuid primary key default gen_random_uuid(),
  key text unique,
  name text not null check (char_length(trim(name)) between 2 and 200),
  description text,
  trigger_event text not null,
  conditions jsonb check (conditions is null
    or jsonb_typeof(conditions) = 'object'),
  actions jsonb not null default '[]'::jsonb
    check (jsonb_typeof(actions) = 'array'),
  state text not null default 'rascunho' check (state in (
    'rascunho','ativa','pausada','arquivada','com_erro')),
  version integer not null default 1 check (version >= 1),
  external_authorized boolean not null default false,
  external_authorized_by uuid references public.profiles (id),
  max_executions_per_period integer
    check (max_executions_per_period is null
      or max_executions_per_period > 0),
  max_depth integer not null default 3 check (max_depth between 1 and 10),
  created_by uuid references public.profiles (id),
  activated_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists automation_engine_rules_trigger_idx
  on public.automation_engine_rules (trigger_event, state);
comment on table public.automation_engine_rules is
  'Regras gatilho -> condições E/OU -> ações sobre eventos internos. Ação externa exige autorização de sócio.';

create table if not exists public.automation_engine_rule_versions (
  id uuid primary key default gen_random_uuid(),
  rule_id uuid not null references public.automation_engine_rules (id)
    on delete restrict,
  version integer not null check (version >= 1),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (rule_id, version)
);

create table if not exists public.automation_engine_runs (
  id uuid primary key default gen_random_uuid(),
  rule_id uuid not null references public.automation_engine_rules (id)
    on delete restrict,
  rule_version integer not null,
  event_id uuid references public.internal_events (id),
  correlation_id uuid,
  simulation boolean not null default false,
  state text not null default 'na_fila' check (state in (
    'na_fila','executando','concluida','parcial','falhou','ignorada',
    'bloqueada')),
  input jsonb not null default '{}'::jsonb
    check (jsonb_typeof(input) = 'object'),
  result text,
  depth integer not null default 0 check (depth >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists automation_engine_runs_rule_idx
  on public.automation_engine_runs (rule_id, created_at desc);

create table if not exists public.automation_engine_run_actions (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.automation_engine_runs (id)
    on delete restrict,
  action_type text not null,
  dedupe_key text not null unique,
  state text not null default 'na_fila' check (state in (
    'na_fila','concluida','falhou','ignorada','bloqueada')),
  result jsonb not null default '{}'::jsonb
    check (jsonb_typeof(result) = 'object'),
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists automation_engine_run_actions_run_idx
  on public.automation_engine_run_actions (run_id);
comment on table public.automation_engine_run_actions is
  'Ações executadas com chave única regra+versão+evento+ação (anti-duplicidade). Reprocessar só as que falharam.';

-- Regras iniciais sugeridas, DESATIVADAS para os sócios ativarem.
insert into public.automation_engine_rules
  (key, name, trigger_event, actions, state) values
('solicitacao_avisar', 'Nova solicitação → avisar responsável',
 'solicitacao.criada', '[{"type":"notificar"}]'::jsonb, 'pausada'),
('orcamento_cobranca',
 'Orçamento aprovado → gerar cobrança interna pendente',
 'orcamento.aprovado', '[{"type":"registrar_historico"}]'::jsonb, 'pausada'),
('liberada_tarefa', 'Execução liberada → criar tarefa e evento',
 'execucao.liberada', '[{"type":"criar_tarefa"}]'::jsonb, 'pausada'),
('incidente_alerta', 'Incidente aberto → alerta e tarefa',
 'incidente.aberto',
 '[{"type":"notificar"},{"type":"criar_tarefa"}]'::jsonb, 'pausada'),
('escopo_limite',
 'Limite de escopo próximo → avisar responsável pelo contrato',
 'escopo.limite_proximo', '[{"type":"notificar"}]'::jsonb, 'pausada')
on conflict (key) do nothing;

-- Parada geral do motor (configuração, não apaga regra nenhuma).
insert into public.feature_flags (module, enabled, config, pending_reason)
values ('automation_engine', true, '{"parada_geral": false}'::jsonb, null)
on conflict (module) do nothing;

-- ------------------------------------------------ bucket privado
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('expansao', 'expansao', false, 15728640,
  array['image/png','image/jpeg','image/webp','application/pdf'])
on conflict (id) do nothing;

-- ------------------------------------------------ RLS das tabelas novas
do $$
declare
  pair record;
begin
  for pair in
    select * from (values
      ('external_connections','configuracoes'),
      ('calendar_links','tarefas'),
      ('signature_documents','contratos'),
      ('signature_signers','contratos'),
      ('monitor_incidents','monitor'),
      ('google_resources','google_connect'),
      ('google_metrics','google_connect'),
      ('automation_engine_rules','automacoes'),
      ('automation_engine_rule_versions','automacoes'),
      ('automation_engine_runs','automacoes'),
      ('automation_engine_run_actions','automacoes')
    ) as t(tbl, module)
  loop
    execute format('alter table public.%I enable row level security', pair.tbl);
    execute format('drop policy if exists %I on public.%I',
      pair.tbl || '_exp_select', pair.tbl);
    execute format('drop policy if exists %I on public.%I',
      pair.tbl || '_exp_insert', pair.tbl);
    execute format('drop policy if exists %I on public.%I',
      pair.tbl || '_exp_update', pair.tbl);
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.has_permission(%L, ''view''))',
      pair.tbl || '_exp_select', pair.tbl, pair.module);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (public.has_permission(%L, ''create''))',
      pair.tbl || '_exp_insert', pair.tbl, pair.module);
    execute format(
      'create policy %I on public.%I for update to authenticated using (public.has_permission(%L, ''edit'')) with check (public.has_permission(%L, ''edit''))',
      pair.tbl || '_exp_update', pair.tbl, pair.module, pair.module);
  end loop;
end $$;

do $$
declare
  pair record;
begin
  for pair in
    select * from (values
      ('signature_events','contratos'),
      ('monitor_incident_events','monitor')
    ) as t(tbl, module)
  loop
    execute format('alter table public.%I enable row level security', pair.tbl);
    execute format('drop policy if exists %I on public.%I',
      pair.tbl || '_exp_select', pair.tbl);
    execute format('drop policy if exists %I on public.%I',
      pair.tbl || '_exp_insert', pair.tbl);
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.has_permission(%L, ''view''))',
      pair.tbl || '_exp_select', pair.tbl, pair.module);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (public.is_active_user())',
      pair.tbl || '_exp_insert', pair.tbl);
  end loop;
end $$;

commit;
