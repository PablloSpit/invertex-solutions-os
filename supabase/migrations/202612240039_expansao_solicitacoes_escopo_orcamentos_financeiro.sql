-- 24/12/2026 — Expansão (Especificação Mestra 24/12/2026), parte 1/2:
-- fundações (eventos internos, fila, feature flags, CPF/CNPJ),
-- Change Request (4.1), Scope Guard (4.2), Client Approval (4.3),
-- Scope Calculator (4.4), cobranças/pagamentos em centavos, Infinity
-- Pay manual (4.8) e Cakto (4.7). Migration ADITIVA, transacional e
-- idempotente: nada é apagado, nenhum preço é inventado (catálogo nasce
-- vazio), unicidade de CPF/CNPJ NÃO é criada antes da revisão de
-- duplicados (view client_document_duplicates), função dependente de
-- decisão/credencial nasce desativada ("Aguardando configuração").
-- BACKUP OBRIGATÓRIO ANTES: exportação manual (plano Free sem backup
-- automático verificável). Ordem: exportação -> 039 -> 040 -> merge ->
-- deploy -> conferência. Reversão: revert do PR; tabelas aditivas não
-- quebram o código anterior. Nunca apagar evidência/pagamento: só
-- cancelamento/estorno com motivo e autor (sem policy de delete).

begin;

-- ------------------------------------------------ permissões novas
alter table public.role_permissions
  drop constraint if exists role_permissions_module_check;
alter table public.role_permissions
  add constraint role_permissions_module_check check (module in (
    'dashboard','buscar','leads','clientes','propostas','contratos',
    'projetos','tarefas','atendimento','studio','financeiro','fideliza',
    'estoque','otimizacao_google','espiao_ticket','checkup','radar',
    'relatorios','automacoes','intelligence','marketing','conhecimento',
    'portal','documentos','produtos','diagnostico',
    'solicitacoes','escopo','orcamentos','monitor','google_connect',
    'usuarios','configuracoes','auditoria','notificacoes'));

-- Seed espelhando src/lib/domain/permissions.ts (função sensível continua
-- só sócio na API até DP-21). on conflict do nothing preserva ajuste.
insert into public.role_permissions (role, module, action, allowed) values
('admin','solicitacoes','view',true),
('admin','solicitacoes','create',true),
('admin','solicitacoes','edit',true),
('admin','escopo','view',true),
('admin','escopo','create',true),
('admin','escopo','edit',true),
('admin','orcamentos','view',true),
('admin','orcamentos','create',true),
('admin','orcamentos','edit',true),
('admin','monitor','view',true),
('admin','monitor','create',true),
('admin','monitor','edit',true),
('admin','google_connect','view',true),
('comercial','solicitacoes','view',true),
('comercial','solicitacoes','create',true),
('comercial','solicitacoes','edit',true),
('comercial','escopo','view',true),
('comercial','orcamentos','view',true),
('comercial','orcamentos','create',true),
('comercial','orcamentos','edit',true),
('comercial','orcamentos','export',true),
('comercial','monitor','view',true),
('comercial','google_connect','view',true),
('criador_sites','solicitacoes','view',true),
('criador_sites','solicitacoes','edit',true),
('criador_sites','escopo','view',true),
('criador_sites','orcamentos','view',true),
('criador_sites','monitor','view',true),
('criador_sites','monitor','edit',true),
('criador_sites','google_connect','view',true),
('financeiro','solicitacoes','view',true),
('financeiro','escopo','view',true),
('financeiro','orcamentos','view',true),
('atendimento','solicitacoes','view',true),
('atendimento','solicitacoes','create',true),
('atendimento','solicitacoes','edit',true),
('atendimento','solicitacoes','export',true),
('atendimento','escopo','view',true),
('atendimento','orcamentos','view',true),
('atendimento','monitor','view',true),
('atendimento','google_connect','view',true),
('somente_leitura','solicitacoes','view',true),
('somente_leitura','escopo','view',true),
('somente_leitura','orcamentos','view',true),
('somente_leitura','monitor','view',true),
('somente_leitura','google_connect','view',true)
on conflict (role, module, action) do nothing;

-- ------------------------------------------------ CPF/CNPJ normalizado
-- Coluna aditiva + backfill; índice NÃO único: duplicados vão para
-- revisão manual antes de qualquer restrição (especificação §6).
alter table public.clients
  add column if not exists document_normalized text;
update public.clients
   set document_normalized = nullif(
     upper(regexp_replace(coalesce(document, ''), '[^0-9A-Za-z]', '', 'g')), '')
 where document_normalized is null and document is not null;
comment on column public.clients.document_normalized is
  'CPF/CNPJ normalizado (CNPJ alfanumérico em maiúsculas). Unicidade só após revisão de duplicados.';
do $$
begin
  if to_regclass('public.clients') is not null then
    execute 'create index if not exists clients_document_normalized_idx '
      || 'on public.clients (document_normalized) '
      || 'where document_normalized is not null';
  end if;
end $$;
create or replace view public.client_document_duplicates as
  select document_normalized, count(*) as total,
         array_agg(id) as client_ids
    from public.clients
   where document_normalized is not null
   group by document_normalized
  having count(*) > 1;
comment on view public.client_document_duplicates is
  'Duplicados de CPF/CNPJ para revisão manual. Nunca mesclar automaticamente.';

-- ------------------------------------------------ feature flags (§3.4)
create table if not exists public.feature_flags (
  module text primary key check (module in (
    'change_request','scope_guard','client_approval','scope_calculator',
    'google_calendar','assinatura_eletronica','cakto','infinity_manual',
    'monitor','google_connect','automation_engine')),
  enabled boolean not null default false,
  config jsonb not null default '{}'::jsonb
    check (jsonb_typeof(config) = 'object'),
  pending_reason text,
  updated_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.feature_flags is
  'Chave de funcionalidade por módulo da expansão. Dependente de decisão/credencial nasce desativada com motivo.';
insert into public.feature_flags (module, enabled, pending_reason) values
('change_request', true, null),
('scope_guard', true, null),
('client_approval', false, 'Aguardando configuração: validade dos links e textos de aceite (DP-05/DP-06). Estrutura pronta, envio bloqueado.'),
('scope_calculator', true, 'Catálogo e preços são cadastrados pelos sócios (DP-07); ordem de cálculo calc-v1 aguardando confirmação para emitir (DP-09).'),
('google_calendar', false, 'Aguardando configuração: credencial OAuth do Google (DP-18).'),
('assinatura_eletronica', false, 'Aguardando configuração: fornecedor e tipo de assinatura (DP-11/DP-12).'),
('cakto', false, 'Aguardando configuração: secret do webhook e produtos cobertos (DP-14).'),
('infinity_manual', true, null),
('monitor', true, 'Parâmetros N/M e alertas configuráveis por ativo (DP-16); aviso ao cliente só interno (DP-17).'),
('google_connect', false, 'Aguardando configuração: projeto Google Cloud e acessos (DP-18).'),
('automation_engine', true, 'Regras iniciais criadas desativadas; ação externa exige autorização de sócio.')
on conflict (module) do nothing;

-- ------------------------------------------------ eventos internos (§3.3)
create table if not exists public.internal_events (
  id uuid primary key default gen_random_uuid(),
  type text not null check (char_length(type) between 3 and 80),
  origin text not null default 'app',
  entity_type text not null,
  entity_id uuid,
  client_id uuid references public.clients (id),
  correlation_id uuid not null default gen_random_uuid(),
  payload jsonb not null default '{}'::jsonb
    check (jsonb_typeof(payload) = 'object'),
  actor_id uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index if not exists internal_events_type_idx
  on public.internal_events (type, created_at desc);
create index if not exists internal_events_correlation_idx
  on public.internal_events (correlation_id, created_at);
create index if not exists internal_events_client_idx
  on public.internal_events (client_id, created_at desc)
  where client_id is not null;
comment on table public.internal_events is
  'Eventos internos entre módulos: id, tipo, origem, entidade, data e correlação. Append-only para usuário.';

-- ------------------------------------------------ fila de jobs (§3.2)
create table if not exists public.job_queue (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (char_length(kind) between 2 and 80),
  payload jsonb not null default '{}'::jsonb
    check (jsonb_typeof(payload) = 'object'),
  dedupe_key text unique,
  correlation_id uuid,
  state text not null default 'na_fila' check (state in (
    'na_fila','executando','concluido','aguardando_retry','falhou',
    'cancelado')),
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 5 check (max_attempts between 1 and 20),
  next_attempt_at timestamptz not null default now(),
  last_error text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists job_queue_due_idx
  on public.job_queue (state, next_attempt_at);
comment on table public.job_queue is
  'Fila com tentativas limitadas, espera progressiva, fila de falhas e reprocessamento manual autorizado.';

-- ------------------------------------------------ 4.1 Change Request
create sequence if not exists public.change_request_number_seq;
create table if not exists public.change_requests (
  id uuid primary key default gen_random_uuid(),
  number bigint not null unique
    default nextval('public.change_request_number_seq'),
  client_id uuid not null references public.clients (id),
  contract_id uuid references public.contracts (id),
  project_id uuid references public.projects (id),
  requester_name text,
  requester_email text,
  origin_channel text not null default 'equipe' check (origin_channel in (
    'equipe','portal_cliente','email','whatsapp','telefone','presencial',
    'outro')),
  type text not null check (type in (
    'correcao_entrega','alteracao','novo_servico','conteudo','suporte',
    'manutencao','urgencia','duvida')),
  title text not null check (char_length(trim(title)) between 2 and 200),
  description text,
  affected_url text,
  priority text not null default 'normal' check (priority in (
    'baixa','normal','alta','critica')),
  desired_due_on date,
  assignee_id uuid references public.profiles (id),
  state text not null default 'rascunho' check (state in (
    'rascunho','aberta','em_analise','aguardando_informacoes',
    'classificada','aguardando_orcamento','aguardando_aprovacao',
    'aguardando_pagamento','liberada','em_execucao','em_revisao',
    'concluida','recusada','cancelada','expirada')),
  state_reason text,
  quote_id uuid,
  approval_id uuid,
  charge_id uuid,
  task_id uuid references public.tasks (id),
  released_by uuid references public.profiles (id),
  released_at timestamptz,
  release_reason text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists change_requests_client_idx
  on public.change_requests (client_id, created_at desc);
create index if not exists change_requests_state_idx
  on public.change_requests (state, created_at desc);
create index if not exists change_requests_contract_idx
  on public.change_requests (contract_id) where contract_id is not null;

create table if not exists public.change_request_items (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.change_requests (id)
    on delete restrict,
  description text not null check (char_length(trim(description)) >= 2),
  quantity numeric(12,3) not null default 1 check (quantity > 0),
  unit text,
  classification text check (classification is null or classification in (
    'correcao_entrega','incluido','excedente','adicional','indefinido',
    'cortesia')),
  suggested_classification text check (suggested_classification is null
    or suggested_classification in (
    'correcao_entrega','incluido','excedente','adicional','indefinido',
    'cortesia')),
  state text not null default 'aberta' check (state in (
    'aberta','em_analise','classificada','aguardando_orcamento',
    'aguardando_aprovacao','aguardando_pagamento','liberada',
    'em_execucao','concluida','recusada','cancelada')),
  scope_item_id uuid,
  quote_item_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists change_request_items_request_idx
  on public.change_request_items (request_id);

create table if not exists public.change_request_comments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.change_requests (id)
    on delete restrict,
  visibility text not null default 'interno'
    check (visibility in ('interno','externo')),
  author_id uuid references public.profiles (id),
  author_label text,
  body text not null check (char_length(trim(body)) >= 1),
  created_at timestamptz not null default now()
);
create index if not exists change_request_comments_request_idx
  on public.change_request_comments (request_id, created_at);

create table if not exists public.change_request_timeline (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.change_requests (id)
    on delete restrict,
  from_state text,
  to_state text not null,
  reason text,
  actor_id uuid references public.profiles (id),
  correlation_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists change_request_timeline_request_idx
  on public.change_request_timeline (request_id, created_at);
comment on table public.change_request_timeline is
  'Linha do tempo de estados da solicitação. Append-only para usuário.';

create table if not exists public.expansion_attachments (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id uuid not null,
  client_id uuid references public.clients (id),
  file_name text not null,
  mime_type text not null check (mime_type in (
    'image/png','image/jpeg','image/webp','application/pdf')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 15728640),
  storage_path text not null unique,
  visibility text not null default 'interno'
    check (visibility in ('interno','externo')),
  uploaded_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index if not exists expansion_attachments_entity_idx
  on public.expansion_attachments (entity_type, entity_id);
comment on table public.expansion_attachments is
  'Anexos/comprovantes privados da expansão (bucket expansao, migration 040). Tipo e tamanho validados; acesso por link temporário.';

-- ------------------------------------------------ 4.2 Scope Guard
create table if not exists public.scope_versions (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.contracts (id)
    on delete restrict,
  version integer not null check (version >= 1),
  origin text not null default 'manual' check (origin in (
    'proposta','contrato','aditivo','manual')),
  proposal_id uuid references public.proposals (id),
  valid_from date,
  valid_until date,
  state text not null default 'rascunho' check (state in (
    'rascunho','vigente','substituida','encerrada')),
  notes text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (contract_id, version)
);
create index if not exists scope_versions_contract_idx
  on public.scope_versions (contract_id, version desc);

create table if not exists public.scope_items (
  id uuid primary key default gen_random_uuid(),
  scope_version_id uuid not null references public.scope_versions (id)
    on delete restrict,
  service_code text,
  description text not null check (char_length(trim(description)) >= 2),
  quantity numeric(12,3) not null default 1 check (quantity >= 0),
  unit text not null default 'unidade',
  periodicity text not null default 'projeto' check (periodicity in (
    'projeto','mensal','anual')),
  accumulates_balance boolean not null default false,
  exclusions text,
  warranty_days integer check (warranty_days is null or warranty_days >= 0),
  acceptance_criteria text,
  origin_clause text,
  alert_percent numeric(5,2)
    check (alert_percent is null or (alert_percent > 0 and alert_percent <= 100)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists scope_items_version_idx
  on public.scope_items (scope_version_id);

create table if not exists public.scope_consumptions (
  id uuid primary key default gen_random_uuid(),
  scope_item_id uuid not null references public.scope_items (id)
    on delete restrict,
  request_item_id uuid references public.change_request_items (id),
  task_id uuid references public.tasks (id),
  quantity numeric(12,3) not null check (quantity <> 0),
  kind text not null default 'consumo'
    check (kind in ('consumo','entrega','estorno')),
  reason text,
  reversal_of uuid references public.scope_consumptions (id),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index if not exists scope_consumptions_item_idx
  on public.scope_consumptions (scope_item_id, created_at);
comment on table public.scope_consumptions is
  'Consumo/entrega/estorno de escopo. Reabertura/cancelamento estorna com registro, nunca apaga.';

create table if not exists public.scope_decisions (
  id uuid primary key default gen_random_uuid(),
  request_item_id uuid not null references public.change_request_items (id)
    on delete restrict,
  scope_version_id uuid references public.scope_versions (id),
  scope_item_id uuid references public.scope_items (id),
  suggested text,
  classification text not null check (classification in (
    'correcao_entrega','incluido','excedente','adicional','indefinido',
    'cortesia')),
  balance_at_decision numeric(12,3),
  reason text not null check (char_length(trim(reason)) >= 2),
  decided_by uuid not null references public.profiles (id),
  correlation_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists scope_decisions_item_idx
  on public.scope_decisions (request_item_id, created_at desc);
comment on table public.scope_decisions is
  'Decisão humana de classificação: versão do escopo, item, saldo na data, autor e motivo. Append-only.';

-- ------------------------------------------------ 4.4 Scope Calculator
create table if not exists public.service_catalog (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (char_length(trim(code)) between 1 and 60),
  name text not null check (char_length(trim(name)) between 2 and 200),
  category text not null check (category in (
    'projetos_completos','servicos_avulsos','adicionais','pacotes',
    'mensalidades','manutencao','urgencias','renovacoes')),
  client_description text,
  unit text not null default 'unidade',
  billing_model text not null default 'fixo' check (billing_model in (
    'fixo','por_unidade','por_hora','faixa_progressiva','recorrente',
    'renovacao')),
  included_items text,
  limits text,
  dependencies text,
  estimated_deadline text,
  active boolean not null default true,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.service_catalog is
  'Catálogo configurável pelos sócios. Nasce vazio: nenhum serviço/preço inventado (DP-07).';

create table if not exists public.service_prices (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.service_catalog (id)
    on delete restrict,
  price_cents bigint check (price_cents is null or price_cents >= 0),
  internal_cost_cents bigint
    check (internal_cost_cents is null or internal_cost_cents >= 0),
  estimated_hours numeric(10,2)
    check (estimated_hours is null or estimated_hours >= 0),
  third_party_cost_cents bigint
    check (third_party_cost_cents is null or third_party_cost_cents >= 0),
  min_margin_percent numeric(6,3),
  valid_from date not null default current_date,
  valid_until date,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index if not exists service_prices_service_idx
  on public.service_prices (service_id, valid_from desc);
comment on table public.service_prices is
  'Preço/custo com vigência, cadastrado pelos sócios. Custo/margem são sigilosos: nunca em PDF/link/API pública.';

create table if not exists public.price_rules (
  id uuid primary key default gen_random_uuid(),
  version integer not null unique check (version >= 1),
  calc_version text not null default 'calc-v1',
  rules jsonb not null default '{}'::jsonb
    check (jsonb_typeof(rules) = 'object'),
  state text not null default 'rascunho'
    check (state in ('rascunho','vigente','substituida')),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.price_rules is
  'Regras comerciais versionadas (DP-08) e ordem de cálculo (DP-09). Regra não configurada não é aplicada.';

create sequence if not exists public.quote_number_seq;
create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  number bigint not null unique default nextval('public.quote_number_seq'),
  client_id uuid not null references public.clients (id),
  contract_id uuid references public.contracts (id),
  project_id uuid references public.projects (id),
  request_id uuid references public.change_requests (id),
  proposal_id uuid references public.proposals (id),
  state text not null default 'rascunho' check (state in (
    'rascunho','aguardando_revisao_interna','emitido','enviado','aprovado',
    'recusado','expirado','substituido','cancelado')),
  calc_version text not null default 'calc-v1',
  price_rules_version integer,
  one_time_cents bigint not null default 0 check (one_time_cents >= 0),
  recurring_cents bigint not null default 0 check (recurring_cents >= 0),
  total_cents bigint not null default 0 check (total_cents >= 0),
  internal_cost_cents bigint not null default 0,
  margin_cents bigint not null default 0,
  calc_memory jsonb not null default '[]'::jsonb
    check (jsonb_typeof(calc_memory) = 'array'),
  needs_partner_approval boolean not null default false,
  partner_approved_by uuid references public.profiles (id),
  partner_approved_at timestamptz,
  valid_until date,
  deadline text,
  conditions text,
  issued_at timestamptz,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists quotes_client_idx
  on public.quotes (client_id, created_at desc);
create index if not exists quotes_state_idx on public.quotes (state, created_at desc);
comment on table public.quotes is
  'Orçamento da calculadora. Emitido preserva preços da época; custo/margem só na visão interna.';

create table if not exists public.quote_versions (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes (id) on delete restrict,
  version integer not null check (version >= 1),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  client_snapshot jsonb not null check (jsonb_typeof(client_snapshot) = 'object'),
  content_hash text not null,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (quote_id, version)
);
comment on table public.quote_versions is
  'Versões imutáveis do orçamento. client_snapshot é allowlist sem custo/margem.';

create table if not exists public.quote_items (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes (id) on delete restrict,
  service_id uuid references public.service_catalog (id),
  request_item_id uuid references public.change_request_items (id),
  name text not null,
  client_description text,
  unit text,
  quantity numeric(12,3) not null default 1 check (quantity > 0),
  unit_price_cents bigint check (unit_price_cents is null or unit_price_cents >= 0),
  internal_cost_cents bigint,
  complexity_multiplier numeric(8,4),
  recurring boolean not null default false,
  scope_limits text,
  exclusions text,
  created_at timestamptz not null default now()
);
create index if not exists quote_items_quote_idx on public.quote_items (quote_id);
comment on table public.quote_items is
  'Itens com cópia dos preços da época. Alterar catálogo não muda orçamento emitido.';

-- ------------------------------------------------ 4.3 Client Approval
create table if not exists public.client_approvals (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id),
  contract_id uuid references public.contracts (id),
  project_id uuid references public.projects (id),
  request_id uuid references public.change_requests (id),
  quote_id uuid references public.quotes (id),
  quote_version_id uuid references public.quote_versions (id),
  deliverable_id uuid references public.deliverables (id),
  kind text not null default 'orcamento' check (kind in (
    'layout','conteudo','orcamento','entrega','outro')),
  title text not null check (char_length(trim(title)) between 2 and 200),
  summary text,
  version integer not null default 1 check (version >= 1),
  content_snapshot jsonb not null default '{}'::jsonb
    check (jsonb_typeof(content_snapshot) = 'object'),
  content_hash text not null,
  value_cents bigint check (value_cents is null or value_cents >= 0),
  deadline text,
  acceptance_text text,
  privacy_text text,
  approver_rule text not null default 'um' check (approver_rule in ('um','todos')),
  state text not null default 'rascunho' check (state in (
    'rascunho','enviada','visualizada','aprovada','ajustes_solicitados',
    'recusada','expirada','revogada','substituida')),
  supersedes_id uuid references public.client_approvals (id),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists client_approvals_client_idx
  on public.client_approvals (client_id, created_at desc);
create index if not exists client_approvals_state_idx
  on public.client_approvals (state, created_at desc);
comment on table public.client_approvals is
  'Aprovação formal versionada e imutável após envio. Envio bloqueado até DP-05/DP-06.';

create table if not exists public.client_approval_links (
  id uuid primary key default gen_random_uuid(),
  approval_id uuid not null references public.client_approvals (id)
    on delete restrict,
  approver_name text not null,
  approver_email text not null,
  token_hash text not null unique,
  state text not null default 'rascunho' check (state in (
    'rascunho','enviada','visualizada','aprovada','ajustes_solicitados',
    'recusada','expirada','revogada','substituida')),
  expires_at timestamptz,
  sent_at timestamptz,
  first_viewed_at timestamptz,
  view_count integer not null default 0 check (view_count >= 0),
  responded_at timestamptz,
  response_name text,
  response_comment text,
  response_ip text,
  response_user_agent text,
  acceptance_text_shown text,
  attempts integer not null default 0 check (attempts >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists client_approval_links_approval_idx
  on public.client_approval_links (approval_id);
comment on table public.client_approval_links is
  'Um link por aprovador/versão. Token >=128 bits guardado só como hash; uma resposta final por link.';

create table if not exists public.client_approval_evidence (
  id uuid primary key default gen_random_uuid(),
  approval_id uuid not null references public.client_approvals (id)
    on delete restrict,
  link_id uuid references public.client_approval_links (id),
  event text not null check (event in (
    'criada','enviada','visualizada','aprovada','ajustes_solicitados',
    'recusada','expirada','revogada','substituida','comprovante_gerado')),
  detail jsonb not null default '{}'::jsonb
    check (jsonb_typeof(detail) = 'object'),
  ip text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists client_approval_evidence_approval_idx
  on public.client_approval_evidence (approval_id, created_at);
comment on table public.client_approval_evidence is
  'Evidências da aprovação: versão, hash, destinatário, envio, visualizações, resposta, IP, navegador. Append-only.';

-- ------------------------------------------------ financeiro da expansão
create table if not exists public.charges (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id),
  contract_id uuid references public.contracts (id),
  project_id uuid references public.projects (id),
  request_id uuid references public.change_requests (id),
  quote_id uuid references public.quotes (id),
  description text not null,
  amount_cents bigint not null check (amount_cents >= 0),
  currency text not null default 'BRL' check (currency = 'BRL'),
  due_on date,
  state text not null default 'pendente' check (state in (
    'pendente','parcial','paga','vencida','cancelada','estornada')),
  cancel_reason text,
  cancelled_by uuid references public.profiles (id),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists charges_client_idx
  on public.charges (client_id, created_at desc);
create index if not exists charges_state_idx on public.charges (state, due_on);

create table if not exists public.expansion_payments (
  id uuid primary key default gen_random_uuid(),
  charge_id uuid references public.charges (id),
  client_id uuid references public.clients (id),
  contract_id uuid references public.contracts (id),
  request_id uuid references public.change_requests (id),
  origin text not null check (origin in (
    'cakto','Manual — Infinity Pay','pix','cartao_cakto',
    'presencial_infinity','outro')),
  external_id text,
  gross_cents bigint not null check (gross_cents >= 0),
  fee_cents bigint check (fee_cents is null or fee_cents >= 0),
  net_cents bigint check (net_cents is null or net_cents >= 0),
  installments integer check (installments is null
    or installments between 1 and 12),
  payment_method text,
  state text not null default 'pendente' check (state in (
    'pendente','confirmado','recusado','cancelado','reembolsado',
    'chargeback','em_revisao','registrado','aguardando_conferencia',
    'rejeitado','estornado')),
  paid_at timestamptz,
  idempotency_key text unique,
  legacy_payment_id uuid references public.payments (id),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists expansion_payments_external_idx
  on public.expansion_payments (origin, external_id)
  where external_id is not null;
create index if not exists expansion_payments_client_idx
  on public.expansion_payments (client_id, created_at desc)
  where client_id is not null;
comment on table public.expansion_payments is
  'Pagamentos da expansão em centavos (Cakto/Infinity manual). Nunca apagar: estorno com motivo/autor.';

create table if not exists public.payment_reversals (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.expansion_payments (id)
    on delete restrict,
  kind text not null check (kind in ('estorno','reembolso','chargeback','cancelamento')),
  amount_cents bigint not null check (amount_cents >= 0),
  reason text not null check (char_length(trim(reason)) >= 2),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index if not exists payment_reversals_payment_idx
  on public.payment_reversals (payment_id, created_at);

create table if not exists public.external_objects (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  object_type text not null,
  external_id text not null,
  entity_type text,
  entity_id uuid,
  client_id uuid references public.clients (id),
  snapshot jsonb not null default '{}'::jsonb
    check (jsonb_typeof(snapshot) = 'object'),
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, object_type, external_id)
);
comment on table public.external_objects is
  'Objetos externos sincronizados (Cakto/Google/assinatura), único por provedor/tipo/id.';

-- ------------------------------------------------ 4.8 Infinity Pay manual
create table if not exists public.infinity_manual_entries (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id),
  document_normalized text,
  service_description text not null,
  contract_id uuid references public.contracts (id),
  quote_id uuid references public.quotes (id),
  charge_id uuid references public.charges (id),
  payment_id uuid references public.expansion_payments (id),
  gross_cents bigint not null check (gross_cents > 0),
  fee_cents bigint check (fee_cents is null or fee_cents >= 0),
  net_cents bigint check (net_cents is null or net_cents >= 0),
  received_on date not null,
  payment_method text not null,
  installments integer check (installments is null
    or installments between 1 and 12),
  received_installment integer check (received_installment is null
    or received_installment >= 1),
  transaction_id text,
  receipt_attachment_id uuid references public.expansion_attachments (id),
  observation text,
  origin text not null default 'Manual — Infinity Pay'
    check (origin = 'Manual — Infinity Pay'),
  state text not null default 'registrado' check (state in (
    'registrado','aguardando_conferencia','confirmado','rejeitado',
    'estornado')),
  duplicate_warning text,
  registered_by uuid not null references public.profiles (id),
  checked_by uuid references public.profiles (id),
  checked_at timestamptz,
  reversal_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists infinity_entries_client_idx
  on public.infinity_manual_entries (client_id, received_on desc);
create index if not exists infinity_entries_state_idx
  on public.infinity_manual_entries (state, created_at desc);
comment on table public.infinity_manual_entries is
  'Lançamento manual Infinity Pay (sem integração automática). Origem fixa visível; comprovante+conferência para liberar (DP-15).';

-- ------------------------------------------------ 4.7 Cakto
create table if not exists public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('cakto','assinatura')),
  event_type text not null,
  external_id text,
  idempotency_key text not null unique,
  payload jsonb not null default '{}'::jsonb
    check (jsonb_typeof(payload) = 'object'),
  state text not null default 'recebido' check (state in (
    'recebido','processando','processado','ignorado_duplicado','falhou',
    'rejeitado')),
  attempts integer not null default 0 check (attempts >= 0),
  last_error text,
  correlation_id uuid,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists webhook_events_state_idx
  on public.webhook_events (provider, state, received_at desc);
comment on table public.webhook_events is
  'Eventos de webhook validados e persistidos sem segredo, com idempotência única e reprocessamento.';

create table if not exists public.cakto_unidentified (
  id uuid primary key default gen_random_uuid(),
  webhook_event_id uuid references public.webhook_events (id),
  external_id text,
  document_normalized text,
  customer_name text,
  customer_email text,
  customer_phone text,
  product_external_id text,
  amount_cents bigint,
  state text not null default 'aguardando' check (state in (
    'aguardando','vinculado','descartado')),
  linked_client_id uuid references public.clients (id),
  linked_by uuid references public.profiles (id),
  linked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cakto_unidentified_state_idx
  on public.cakto_unidentified (state, created_at desc);
comment on table public.cakto_unidentified is
  'Fila não identificado da Cakto: vínculo só por CPF/CNPJ exato ou decisão manual. Nome parecido nunca vincula.';

create table if not exists public.reconciliations (
  id uuid primary key default gen_random_uuid(),
  charge_id uuid references public.charges (id),
  payment_id uuid references public.expansion_payments (id),
  provider text not null default 'cakto',
  external_id text,
  expected_cents bigint,
  received_cents bigint,
  fee_cents bigint,
  net_cents bigint,
  state text not null default 'em_revisao' check (state in (
    'conciliado','divergente','parcial','duplicado','em_revisao')),
  detail text,
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists reconciliations_state_idx
  on public.reconciliations (state, created_at desc);

create table if not exists public.sync_runs (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  kind text not null default 'manual',
  cursor text,
  state text not null default 'executando' check (state in (
    'executando','concluido','falhou','parcial')),
  items_processed integer not null default 0,
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  created_by uuid references public.profiles (id)
);
create index if not exists sync_runs_provider_idx
  on public.sync_runs (provider, started_at desc);

-- ------------------------------------------------ RLS das tabelas novas
-- Leitura/escrita por permissão do módulo; sem policy de delete nas
-- tabelas financeiras/contratuais/evidência (cancelamento/estorno).
do $$
declare
  pair record;
begin
  for pair in
    select * from (values
      ('feature_flags','configuracoes'),
      ('job_queue','automacoes'),
      ('change_requests','solicitacoes'),
      ('change_request_items','solicitacoes'),
      ('change_request_comments','solicitacoes'),
      ('expansion_attachments','solicitacoes'),
      ('scope_versions','escopo'),
      ('scope_items','escopo'),
      ('scope_consumptions','escopo'),
      ('service_catalog','orcamentos'),
      ('service_prices','orcamentos'),
      ('price_rules','orcamentos'),
      ('quotes','orcamentos'),
      ('quote_versions','orcamentos'),
      ('quote_items','orcamentos'),
      ('client_approvals','solicitacoes'),
      ('client_approval_links','solicitacoes'),
      ('charges','financeiro'),
      ('expansion_payments','financeiro'),
      ('payment_reversals','financeiro'),
      ('external_objects','configuracoes'),
      ('infinity_manual_entries','financeiro'),
      ('webhook_events','financeiro'),
      ('cakto_unidentified','financeiro'),
      ('reconciliations','financeiro'),
      ('sync_runs','configuracoes')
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

-- Append-only: eventos, timeline, decisões e evidências.
do $$
declare
  pair record;
begin
  for pair in
    select * from (values
      ('internal_events','automacoes'),
      ('change_request_timeline','solicitacoes'),
      ('scope_decisions','escopo'),
      ('client_approval_evidence','solicitacoes')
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
