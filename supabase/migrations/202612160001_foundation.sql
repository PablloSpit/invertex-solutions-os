-- InVertex Solutions OS — fundação (Fase 1)
-- Modelo mínimo amplo. Sem dados reais. RLS habilitada nas tabelas do negócio.
-- Aplicar via Supabase CLI (supabase db push) ou SQL Editor, primeiro em projeto de teste.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- papéis
create type public.app_role as enum (
  'admin_master','admin','comercial','criador_sites','financeiro',
  'estoque','atendimento','somente_leitura'
);
create type public.record_status as enum ('active','inactive','archived');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete restrict,
  full_name text,
  email text not null unique,
  avatar_url text,
  phone text,
  role public.app_role not null default 'somente_leitura',
  status public.record_status not null default 'inactive',
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.profiles is 'Perfil vinculado ao Supabase Auth. Novo usuário nasce inativo; ADM Master ativa por convite.';

create table public.user_invites (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  role public.app_role not null default 'somente_leitura',
  status text not null default 'pending' check (status in ('pending','accepted','revoked','expired')),
  invited_by uuid references public.profiles (id),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index user_invites_pending_email on public.user_invites (lower(email)) where status = 'pending';

create table public.people (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles (id),
  full_name text not null,
  kind text not null default 'equipe' check (kind in ('socio','equipe','fornecedor','outro')),
  is_partner boolean not null default false,
  status public.record_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.people is 'Pessoas para quem prospectou/chamou/criou/vendeu/atendeu. is_partner só com decisão expressa dos sócios.';

-- helpers de RLS (security definer, search_path fixo)
create or replace function public.current_role()
returns public.app_role language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and status = 'active';
$$;
create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'active');
$$;
create or replace function public.is_admin_master()
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_role() = 'admin_master';
$$;
create or replace function public.has_role(roles public.app_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_role() = any (roles);
$$;
revoke all on function public.current_role(), public.is_active_user(), public.is_admin_master(), public.has_role(public.app_role[]) from public;
grant execute on function public.current_role(), public.is_active_user(), public.is_admin_master(), public.has_role(public.app_role[]) to authenticated;

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end; $$;

-- novo usuário do Auth nasce inativo e sem poder; ativação só por ADM Master/convite
create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url, role, status)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name',
          new.raw_user_meta_data ->> 'avatar_url', 'somente_leitura', 'inactive')
  on conflict (id) do nothing;
  return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ---------------------------------------------------------------- leads / CRM
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  external_lead_id text unique,
  company_name text not null,
  niche text,
  source text check (source in ('google_maps','instagram','threads','facebook','google','manual','planilha')),
  country text, state text, city text, address text,
  phone text, email text, website text, instagram_url text, other_links jsonb not null default '{}'::jsonb,
  last_activity_at timestamptz,
  score integer check (score between 0 and 100),
  pain text,
  status text not null default 'aguardando_aprovacao'
    check (status in ('aguardando_aprovacao','frio','morno','quente','enviado','respondeu',
                      'interessado','em_negociacao','fechado','sem_interesse','bloqueado','nunca_abordar','arquivado')),
  assigned_to uuid references public.people (id),
  claimed_at timestamptz,
  attempts integer not null default 0,
  last_contact_at timestamptz,
  next_contact_at timestamptz,
  prospected_by uuid references public.people (id),
  contacted_by uuid references public.people (id),
  created_by_person uuid references public.people (id),
  sold_by uuid references public.people (id),
  served_by uuid references public.people (id),
  notes text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index leads_status_idx on public.leads (status);
create index leads_city_niche_idx on public.leads (city, niche);
create index leads_next_contact_idx on public.leads (next_contact_at);
create index leads_phone_idx on public.leads (phone) where phone is not null;

create table public.lead_events (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete restrict,
  event_type text not null,
  channel text,
  actor_profile uuid references public.profiles (id),
  actor_person uuid references public.people (id),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index lead_events_lead_idx on public.lead_events (lead_id, created_at desc);

create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  channel text not null,
  niche text,
  lead_kind text,
  body text not null,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.message_templates is 'Modelos editáveis. Assinatura somente com o nome de quem chama, conforme regra vigente.';

-- ---------------------------------------------------------------- buscas / fila Muse
create table public.search_batches (
  id uuid primary key default gen_random_uuid(),
  origin text not null default 'manual' check (origin in ('manual','programada','automatica_07h')),
  status text not null default 'aguardando_aprovacao'
    check (status in ('em_execucao','aguardando_aprovacao','aprovado','descartado','erro')),
  approved_by uuid references public.profiles (id),
  approved_at timestamptz,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.search_tasks (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid references public.search_batches (id),
  task_type text not null default 'search' check (task_type in ('search','sheet_check','sheet_sync')),
  source text check (source in ('google_maps','instagram','threads','facebook','google')),
  niche text, country text, state text, city text,
  quantity integer check (quantity between 1 and 30),
  filters jsonb not null default '{}'::jsonb,
  status text not null default 'queued'
    check (status in ('queued','claimed','running','done','partial','error','cancelled')),
  requested_by uuid references public.profiles (id),
  claimed_at timestamptz,
  claimed_by text,
  started_at timestamptz, finished_at timestamptz,
  result_count integer,
  error_message text,
  idempotency_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index search_tasks_queue_idx on public.search_tasks (status, created_at);
comment on table public.search_tasks is 'Fila da ponte Muse: tipos pré-definidos, trava de claim único e resultado volta ao lote aguardando aprovação.';

create table public.scheduled_searches (
  id uuid primary key default gen_random_uuid(),
  label text,
  sources text[] not null default '{}',
  niche text, country text, state text, city text,
  quantity_per_source integer not null default 30 check (quantity_per_source between 1 and 30),
  run_time time not null default '07:00',
  timezone text not null default 'America/Sao_Paulo',
  is_active boolean not null default true,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- lead pertence a lote (busca) sem duplicar
alter table public.leads add column search_batch_id uuid references public.search_batches (id);

-- ---------------------------------------------------------------- contratos / clientes / projetos
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid unique references public.leads (id),
  company_name text not null,
  legal_name text, document text, contact_name text, contact_document text,
  email text, phone text, address text, city text, state text, country text,
  status public.record_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.contracts (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads (id),
  client_id uuid references public.clients (id),
  services jsonb not null default '[]'::jsonb,
  total_amount numeric(14,2) check (total_amount >= 0),
  currency text not null default 'BRL',
  payment_method text, gateway text, installments integer check (installments between 1 and 12),
  city text, deadline text, terms text,
  markdown text,
  status text not null default 'rascunho' check (status in ('rascunho','gerado','fechado','cancelado')),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients (id),
  lead_id uuid references public.leads (id),
  contract_id uuid references public.contracts (id),
  name text not null,
  product text, niche text,
  status text not null default 'aguardando_criacao'
    check (status in ('aguardando_criacao','em_producao','em_revisao','entregue','pausado','arquivado')),
  reference_repo text, reference_license text,
  production_url text, preview_url text,
  created_by_person uuid references public.people (id),
  sold_by uuid references public.people (id),
  served_by uuid references public.people (id),
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.project_markdowns (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects (id) on delete restrict,
  kind text not null default 'projeto' check (kind in ('projeto','contrato','demonstrativo','outro')),
  title text not null,
  content text not null,
  version integer not null default 1,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (project_id, kind, version)
);
comment on table public.project_markdowns is 'Studio gera somente texto Markdown: visualizar, copiar, baixar e versionar.';
create table public.domains (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects (id),
  client_id uuid references public.clients (id),
  domain text not null unique,
  registrar text,
  status text not null default 'pendente',
  expires_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- financeiro
create table public.project_finance (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references public.projects (id),
  gross_amount numeric(14,2) not null default 0,
  currency text not null default 'BRL',
  status text not null default 'previsto',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects (id),
  client_id uuid references public.clients (id),
  amount numeric(14,2) not null check (amount >= 0),
  fee_amount numeric(14,2) not null default 0,
  net_amount numeric(14,2),
  currency text not null default 'BRL',
  method text, gateway text, installments integer check (installments between 1 and 12),
  status text not null default 'previsto' check (status in ('previsto','pago','atrasado','cancelado','estornado')),
  due_date date, paid_at timestamptz,
  idempotency_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.costs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects (id),
  category text not null,
  description text,
  amount numeric(14,2) not null check (amount >= 0),
  currency text not null default 'BRL',
  incurred_at date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.commissions (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid references public.payments (id),
  person_id uuid not null references public.people (id),
  percent numeric(6,3),
  amount numeric(14,2) not null default 0,
  status text not null default 'prevista' check (status in ('prevista','paga','cancelada')),
  idempotency_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  period_start date not null,
  period_end date not null,
  target_amount numeric(14,2),
  target_count integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- estoque / NFC
create table public.inventory_products (
  id uuid primary key default gen_random_uuid(),
  sku text unique,
  name text not null,
  kind text not null default 'nfc' check (kind in ('nfc','produto_fisico','outro')),
  model text,
  min_stock integer not null default 0 check (min_stock >= 0),
  status public.record_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.inventory_units (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.inventory_products (id),
  batch text,
  serial text unique,
  qr_code text,
  uid text unique,
  supplier text,
  unit_cost numeric(14,2),
  location text,
  status text not null default 'em_estoque'
    check (status in ('em_estoque','reservado','vendido','instalado','devolvido','perdido','ajustado')),
  client_id uuid references public.clients (id),
  contract_id uuid references public.contracts (id),
  project_id uuid references public.projects (id),
  installed_at timestamptz,
  warranty_until date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.inventory_products (id),
  unit_id uuid references public.inventory_units (id),
  movement_type text not null check (movement_type in ('entrada','reserva','venda','instalacao','devolucao','perda','ajuste')),
  quantity integer not null default 1 check (quantity > 0),
  actor_profile uuid references public.profiles (id),
  note text,
  idempotency_key text unique,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- sincronização / auditoria / sistema
create table public.sheet_mappings (
  id uuid primary key default gen_random_uuid(),
  sheet_key text not null check (sheet_key in ('crm','financeiro')),
  tab_name text not null,
  entity text not null,
  column_map jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (sheet_key, tab_name, entity)
);
comment on table public.sheet_mappings is 'Somente esquema/mapeamento. IDs e links das planilhas vivem em variáveis de servidor, nunca no repo.';
create table public.sheet_sync_queue (
  id uuid primary key default gen_random_uuid(),
  entity text not null,
  entity_id text not null,
  operation text not null check (operation in ('upsert','update','check')),
  destination text not null check (destination in ('crm','financeiro')),
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','processing','done','error','conflict')),
  attempts integer not null default 0,
  next_retry_at timestamptz,
  last_error text,
  idempotency_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sheet_sync_queue_pending_idx on public.sheet_sync_queue (status, next_retry_at);
create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_profile uuid references public.profiles (id),
  action text not null,
  entity text,
  entity_id text,
  origin text not null default 'app',
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles (id),
  kind text not null,
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  is_secret boolean not null default false check (is_secret = false),
  updated_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.settings is 'Configurações não secretas. Segredos somente em variáveis de ambiente do servidor.';

-- updated_at automático
do $$
declare t text;
begin
  foreach t in array array['profiles','user_invites','people','leads','message_templates',
    'search_batches','search_tasks','scheduled_searches','clients','contracts','projects',
    'domains','project_finance','payments','costs','commissions','goals','inventory_products',
    'inventory_units','sheet_mappings','sheet_sync_queue','settings']
  loop
    execute format('create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------- RLS
-- Conservador: sem login ativo, nada. Financeiro/usuários/settings só papéis certos.
-- A service_role (somente servidor) ignora RLS para filas/sincronização.
do $$
declare t text;
begin
  foreach t in array array['profiles','user_invites','people','leads','lead_events','message_templates',
    'search_batches','search_tasks','scheduled_searches','clients','contracts','projects',
    'project_markdowns','domains','project_finance','payments','costs','commissions','goals',
    'inventory_products','inventory_units','inventory_movements','sheet_mappings','sheet_sync_queue',
    'audit_log','notifications','settings']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- perfil próprio visível; gestão de usuários só ADM Master
create policy profiles_select_self_or_master on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin_master());
create policy profiles_master_write on public.profiles for all to authenticated
  using (public.is_admin_master()) with check (public.is_admin_master());
create policy invites_master_all on public.user_invites for all to authenticated
  using (public.is_admin_master()) with check (public.is_admin_master());
create policy settings_master_all on public.settings for all to authenticated
  using (public.is_admin_master()) with check (public.is_admin_master());
create policy settings_read_active on public.settings for select to authenticated
  using (public.is_active_user());

-- operação geral: usuário ativo lê; escrita por papéis operacionais
do $$
declare t text;
begin
  foreach t in array array['people','leads','lead_events','message_templates','search_batches',
    'search_tasks','scheduled_searches','clients','contracts','projects','project_markdowns','domains']
  loop
    execute format('create policy %I_read_active on public.%I for select to authenticated using (public.is_active_user())', t, t);
    execute format($p$create policy %I_write_ops on public.%I for all to authenticated
      using (public.has_role(array['admin_master','admin','comercial','criador_sites','atendimento']::public.app_role[]))
      with check (public.has_role(array['admin_master','admin','comercial','criador_sites','atendimento']::public.app_role[]))$p$, t, t);
  end loop;
end $$;

-- financeiro: somente ADM Master, admin e financeiro
do $$
declare t text;
begin
  foreach t in array array['project_finance','payments','costs','commissions','goals']
  loop
    execute format($p$create policy %I_finance_all on public.%I for all to authenticated
      using (public.has_role(array['admin_master','admin','financeiro']::public.app_role[]))
      with check (public.has_role(array['admin_master','admin','financeiro']::public.app_role[]))$p$, t, t);
  end loop;
end $$;

-- estoque: leitura ativa, escrita estoque/admin
do $$
declare t text;
begin
  foreach t in array array['inventory_products','inventory_units','inventory_movements']
  loop
    execute format('create policy %I_read_active on public.%I for select to authenticated using (public.is_active_user())', t, t);
    execute format($p$create policy %I_write_stock on public.%I for all to authenticated
      using (public.has_role(array['admin_master','admin','estoque']::public.app_role[]))
      with check (public.has_role(array['admin_master','admin','estoque']::public.app_role[]))$p$, t, t);
  end loop;
end $$;

-- sincronização/auditoria: leitura ADM, escrita somente servidor (service_role)
create policy sheet_mappings_admin_read on public.sheet_mappings for select to authenticated
  using (public.has_role(array['admin_master','admin']::public.app_role[]));
create policy sheet_sync_queue_admin_read on public.sheet_sync_queue for select to authenticated
  using (public.has_role(array['admin_master','admin']::public.app_role[]));
create policy audit_log_master_read on public.audit_log for select to authenticated
  using (public.is_admin_master());
create policy notifications_own on public.notifications for all to authenticated
  using (profile_id = auth.uid() or public.is_admin_master())
  with check (profile_id = auth.uid() or public.is_admin_master());
