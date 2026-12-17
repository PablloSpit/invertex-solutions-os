-- Otimização Google: central operacional do Perfil da Empresa no Google,
-- interligada a leads (Otimização Buscar), clientes, contratos, financeiro
-- (via contrato/pagamentos existentes), Dashboard e planilhas cérebro
-- (jobs em sheet_sync_queue). Inclui plano mensal recorrente e a pasta
-- própria de cada cliente no Drive (só links; IDs da raiz fora do repo).
-- Regra da especificação: nunca guardar senha do cliente — acesso ao
-- perfil somente por convite de gerenciador.

create sequence if not exists public.otimizacao_client_code_seq;

create table public.otimizacao_google_projects (
  id uuid primary key default gen_random_uuid(),
  code text not null unique
    default ('CL-' || lpad(nextval('public.otimizacao_client_code_seq')::text, 4, '0')),
  lead_id uuid unique references public.leads (id),
  client_id uuid references public.clients (id),
  contract_id uuid references public.contracts (id),
  company_name text not null,
  official_name text,
  legal_name text,
  document text,
  contact_name text,
  whatsapp text,
  email text,
  city text,
  state text,
  niche text,
  maps_url text,
  website text,
  instagram text,
  origin text not null default 'manual'
    check (origin in ('otimizacao_buscar', 'buscar', 'manual', 'contrato')),
  status text not null default 'interessado'
    check (status in ('interessado', 'aguardando_pagamento', 'onboarding_pendente',
      'aguardando_dados', 'aguardando_acesso_google', 'auditoria_em_andamento',
      'otimizacao_em_andamento', 'aguardando_aprovacao', 'relatorio_em_preparo',
      'entregue', 'concluido', 'pausado', 'cancelado')),
  payment_status text not null default 'pendente'
    check (payment_status in ('pendente', 'parcial', 'pago', 'vencido', 'reembolsado')),
  proposed_amount numeric(14,2) check (proposed_amount >= 0),
  discount_amount numeric(14,2) check (discount_amount >= 0),
  contracted_amount numeric(14,2) check (contracted_amount >= 0),
  payment_method text,
  started_at date,
  deadline date,
  delivered_at timestamptz,
  next_contact_at timestamptz,
  drive_folder_url text,
  drive_subfolders jsonb not null default '{}'::jsonb,
  report_url text,
  profile_snapshot jsonb not null default '{}'::jsonb,
  responsible_person uuid references public.people (id),
  sold_by uuid references public.people (id),
  notes text,
  -- Otimização mensal recorrente (pedido de Pabllo, além da V1).
  monthly_plan_status text not null default 'inativo'
    check (monthly_plan_status in ('inativo', 'ativo', 'pausado', 'cancelado')),
  monthly_amount numeric(14,2) check (monthly_amount >= 0),
  monthly_day integer check (monthly_day between 1 and 28),
  monthly_started_at date,
  monthly_notes text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index otimizacao_projects_status_idx
  on public.otimizacao_google_projects (status);
create index otimizacao_projects_deadline_idx
  on public.otimizacao_google_projects (deadline);
comment on table public.otimizacao_google_projects is
  'Ficha do cliente de otimização do Perfil da Empresa no Google. Pasta Drive: CL-0001 | Empresa | Cidade, 7 subpastas (links em drive_subfolders).';

create table public.otimizacao_google_onboarding (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique
    references public.otimizacao_google_projects (id) on delete cascade,
  answers jsonb not null default '{}'::jsonb,
  completeness integer not null default 0 check (completeness between 0 and 100),
  submitted_at timestamptz,
  updated_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.otimizacao_google_access (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique
    references public.otimizacao_google_projects (id) on delete cascade,
  status text not null default 'pendente'
    check (status in ('pendente', 'solicitado', 'confirmado', 'problema_propriedade')),
  maps_url text,
  profile_verified text check (profile_verified in ('sim', 'nao', 'nao_sei')),
  owner_known text check (owner_known in ('sim', 'nao', 'nao_sei')),
  invite_sent boolean not null default false,
  invite_accepted boolean not null default false,
  manager_confirmed boolean not null default false,
  confirmed_at timestamptz,
  duplicated boolean not null default false,
  suspended boolean not null default false,
  pending_note text,
  instruction_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.otimizacao_google_access is
  'Acesso ao perfil somente por convite de gerenciador. Senha do cliente nunca é pedida nem guardada.';

create table public.otimizacao_google_audits (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique
    references public.otimizacao_google_projects (id) on delete cascade,
  criteria jsonb not null default '{}'::jsonb,
  score integer not null default 0 check (score between 0 and 100),
  priorities text,
  competitors text,
  metrics jsonb not null default '{}'::jsonb,
  notes text,
  audited_by uuid references public.profiles (id),
  audited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.otimizacao_google_checklist (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null
    references public.otimizacao_google_projects (id) on delete cascade,
  stage text not null,
  item_key text not null,
  label text not null,
  status text not null default 'nao_iniciada'
    check (status in ('nao_iniciada', 'aguardando_cliente', 'em_andamento',
      'em_revisao', 'concluida', 'nao_aplicavel', 'bloqueada')),
  evidence_url text,
  note text,
  responsible_person uuid references public.people (id),
  due_date date,
  completed_by uuid references public.profiles (id),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, item_key)
);
create index otimizacao_checklist_project_idx
  on public.otimizacao_google_checklist (project_id, stage);

create table public.otimizacao_google_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null
    references public.otimizacao_google_projects (id) on delete cascade,
  kind text not null default 'foto'
    check (kind in ('foto', 'video', 'logo', 'documento', 'print_antes', 'print_depois', 'outro')),
  folder_key text,
  title text not null,
  url text not null,
  note text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.otimizacao_google_files is
  'Fotos/vídeos reais enviados pelo cliente (links do Drive). Nada de imagem de IA fingindo ser o estabelecimento.';

create table public.otimizacao_google_pendencias (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null
    references public.otimizacao_google_projects (id) on delete cascade,
  kind text not null default 'outro'
    check (kind in ('dados', 'horario', 'servico', 'foto', 'acesso', 'duvida', 'outro')),
  description text not null,
  file_url text,
  urgency text not null default 'normal'
    check (urgency in ('baixa', 'normal', 'alta')),
  status text not null default 'aberta' check (status in ('aberta', 'resolvida')),
  created_by uuid references public.profiles (id),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.otimizacao_google_reports (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null
    references public.otimizacao_google_projects (id) on delete cascade,
  kind text not null check (kind in ('diagnostico', 'textos_base', 'relatorio_final', 'relatorio_mensal')),
  title text not null,
  content text not null,
  version integer not null default 1,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (project_id, kind, version)
);

create table public.otimizacao_google_events (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null
    references public.otimizacao_google_projects (id) on delete cascade,
  event_type text not null,
  detail jsonb not null default '{}'::jsonb,
  actor_profile uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index otimizacao_events_project_idx
  on public.otimizacao_google_events (project_id, created_at desc);

-- Mensal recorrente: tarefas do mês e cobrança do mês, com histórico.
create table public.otimizacao_google_monthly_tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null
    references public.otimizacao_google_projects (id) on delete cascade,
  period text not null check (period ~ '^\d{4}-\d{2}$'),
  item_key text not null,
  label text not null,
  status text not null default 'nao_iniciada'
    check (status in ('nao_iniciada', 'aguardando_cliente', 'em_andamento',
      'em_revisao', 'concluida', 'nao_aplicavel', 'bloqueada')),
  evidence_url text,
  note text,
  due_date date,
  completed_by uuid references public.profiles (id),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, period, item_key)
);

create table public.otimizacao_google_monthly_charges (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null
    references public.otimizacao_google_projects (id) on delete cascade,
  period text not null check (period ~ '^\d{4}-\d{2}$'),
  amount numeric(14,2) not null check (amount >= 0),
  due_date date,
  paid_at timestamptz,
  method text,
  payment_link text,
  status text not null default 'pendente'
    check (status in ('pendente', 'pago', 'vencido', 'cancelado')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, period)
);

-- updated_at automático + RLS no padrão da operação.
do $$
declare t text;
begin
  foreach t in array array[
    'otimizacao_google_projects', 'otimizacao_google_onboarding',
    'otimizacao_google_access', 'otimizacao_google_audits',
    'otimizacao_google_checklist', 'otimizacao_google_files',
    'otimizacao_google_pendencias', 'otimizacao_google_monthly_tasks',
    'otimizacao_google_monthly_charges']
  loop
    execute format(
      'create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()',
      t, t);
  end loop;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'otimizacao_google_projects', 'otimizacao_google_onboarding',
    'otimizacao_google_access', 'otimizacao_google_audits',
    'otimizacao_google_checklist', 'otimizacao_google_files',
    'otimizacao_google_pendencias', 'otimizacao_google_reports',
    'otimizacao_google_events', 'otimizacao_google_monthly_tasks',
    'otimizacao_google_monthly_charges']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I_read_active on public.%I for select to authenticated using (public.is_active_user())',
      t, t);
    execute format($p$create policy %I_write_ops on public.%I for all to authenticated
      using (public.has_role(array['admin_master','admin','comercial','criador_sites','atendimento']::public.app_role[]))
      with check (public.has_role(array['admin_master','admin','comercial','criador_sites','atendimento']::public.app_role[]))$p$,
      t, t);
  end loop;
end $$;
