-- Fase 2 — Fluxo operacional (Especificação Mestra §5, §6.2, §6.6–6.11,
-- §6.15, §6.17). Migration ADITIVA, transacional e idempotente: nenhuma
-- tabela/coluna existente é removida e nenhum dado é apagado.
-- BACKUP OBRIGATÓRIO ANTES DE APLICAR: exportação manual do banco
-- (Supabase Dashboard -> Database -> Backups/Export, ou pg_dump com a
-- connection string do projeto), guardada fora do GitHub. Plano Free não
-- tem backup automático restaurável verificável (auditoria Fase 0).
-- Reverter: código pelo revert do PR; as tabelas/colunas novas são
-- aditivas e não quebram o código anterior. Dado só volta da exportação.

begin;

-- ------------------------------------------------- permissões novas
alter table public.role_permissions
  drop constraint if exists role_permissions_module_check;
alter table public.role_permissions
  add constraint role_permissions_module_check check (module in (
    'dashboard','buscar','leads','clientes','propostas','contratos',
    'projetos','tarefas','atendimento','studio','financeiro','fideliza',
    'estoque','otimizacao_google','espiao_ticket','usuarios',
    'configuracoes','auditoria','notificacoes'));

-- Seed do padrão dos módulos novos (espelha src/lib/domain/permissions.ts).
-- on conflict do nothing: reaplicar não desfaz ajuste feito na tela.
insert into public.role_permissions (role, module, action, allowed) values
('admin','propostas','view',true),('admin','propostas','create',true),
('admin','propostas','edit',true),('admin','tarefas','view',true),
('admin','tarefas','create',true),('admin','tarefas','edit',true),
('admin','atendimento','view',true),('admin','atendimento','create',true),
('admin','atendimento','edit',true),
('comercial','propostas','view',true),('comercial','propostas','create',true),
('comercial','propostas','edit',true),('comercial','propostas','export',true),
('comercial','tarefas','view',true),('comercial','tarefas','create',true),
('comercial','tarefas','edit',true),('comercial','atendimento','view',true),
('comercial','atendimento','edit',true),
('criador_sites','propostas','view',true),('criador_sites','tarefas','view',true),
('criador_sites','tarefas','edit',true),('criador_sites','atendimento','view',true),
('financeiro','propostas','view',true),('financeiro','tarefas','view',true),
('estoque','tarefas','view',true),
('atendimento','propostas','view',true),('atendimento','tarefas','view',true),
('atendimento','tarefas','create',true),('atendimento','tarefas','edit',true),
('atendimento','atendimento','view',true),('atendimento','atendimento','create',true),
('atendimento','atendimento','edit',true),('atendimento','atendimento','export',true),
('somente_leitura','propostas','view',true),('somente_leitura','tarefas','view',true),
('somente_leitura','atendimento','view',true)
on conflict (role, module, action) do nothing;

-- ------------------------------------------- colunas aditivas no existente
alter table public.clients
  add column if not exists notes text,
  add column if not exists last_contact_at timestamptz,
  add column if not exists deleted_at timestamptz;

alter table public.projects
  add column if not exists service_type text,
  add column if not exists priority text not null default 'normal'
    check (priority in ('baixa','normal','alta','critica')),
  add column if not exists owner_person_id uuid references public.people (id),
  add column if not exists starts_on date,
  add column if not exists due_on date;

alter table public.payments
  add column if not exists issued_at timestamptz,
  add column if not exists billing_kind text not null default 'contrato';

alter table public.after_sales
  add column if not exists source_key text;
create unique index if not exists after_sales_source_key_idx
  on public.after_sales (source_key) where source_key is not null;

-- ------------------------------------------------------------- contatos
create table if not exists public.client_contacts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete restrict,
  name text not null,
  role text,
  email text,
  phone text,
  is_primary boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists client_contacts_client_idx
  on public.client_contacts (client_id);

-- ------------------------------------------------------------- propostas
create sequence if not exists public.proposal_number_seq;

create table if not exists public.proposals (
  id uuid primary key default gen_random_uuid(),
  number text not null unique
    default ('PROP-' || lpad(nextval('public.proposal_number_seq')::text, 5, '0')),
  client_id uuid references public.clients (id),
  lead_id uuid references public.leads (id),
  title text not null default 'Proposta comercial',
  status text not null default 'rascunho'
    check (status in ('rascunho','enviada','aprovada','recusada','expirada','cancelada')),
  valid_until date,
  subtotal_amount numeric(14,2) not null default 0 check (subtotal_amount >= 0),
  discount_amount numeric(14,2) not null default 0 check (discount_amount >= 0),
  total_amount numeric(14,2) not null default 0 check (total_amount >= 0),
  conditions text,
  notes text,
  discount_authorized_by uuid references public.profiles (id),
  sent_at timestamptz,
  decided_at timestamptz,
  converted_contract_id uuid references public.contracts (id),
  created_by uuid references public.profiles (id),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (client_id is not null or lead_id is not null),
  check (discount_amount <= subtotal_amount)
);
create index if not exists proposals_client_idx on public.proposals (client_id);
create index if not exists proposals_lead_idx on public.proposals (lead_id);
create index if not exists proposals_status_idx on public.proposals (status, valid_until);

create table if not exists public.proposal_items (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.proposals (id) on delete restrict,
  name text not null,
  description text,
  quantity integer not null default 1 check (quantity >= 1),
  unit_amount numeric(14,2) not null check (unit_amount >= 0),
  discount_amount numeric(14,2) not null default 0 check (discount_amount >= 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (discount_amount <= quantity * unit_amount)
);
create index if not exists proposal_items_proposal_idx
  on public.proposal_items (proposal_id, sort_order);

-- ---------------------------------------------- contratos: vínculo e datas
create table if not exists public.contract_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  version integer not null check (version >= 1),
  body text not null,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (name, version)
);

insert into public.contract_templates (name, version, body) values (
  'Contrato de prestação de serviços', 1,
  'Contrato de prestação de serviços — {{empresa}}. Serviços e valores conforme proposta/contrato registrado no sistema. Garantia de 15 dias após a entrega. 2 alterações gratuitas em até 1 semana após a entrega. Domínio Registro.br: 1º ano incluso; anos adicionais conforme tabela vigente. Alterações fora do escopo são orçadas à parte, com aprovação prévia.'
) on conflict (name, version) do nothing;

alter table public.contracts
  add column if not exists proposal_id uuid references public.proposals (id),
  add column if not exists template_id uuid references public.contract_templates (id),
  add column if not exists template_version integer,
  add column if not exists starts_on date,
  add column if not exists ends_on date,
  add column if not exists renewal_alert_days integer not null default 30
    check (renewal_alert_days between 0 and 365),
  add column if not exists signature_provider_status text not null
    default 'pendente_configuracao'
    check (signature_provider_status in ('pendente_configuracao','configurado'));
create unique index if not exists contracts_proposal_idx
  on public.contracts (proposal_id) where proposal_id is not null;
create index if not exists contracts_ends_on_idx on public.contracts (ends_on)
  where ends_on is not null;
comment on column public.contracts.signature_provider_status is
  'Assinatura eletrônica só com provedor real integrado. Sem provedor: pendente_configuracao; aceite interno nunca é assinatura validada.';

-- ------------------------------------------------------------ onboarding
create table if not exists public.onboarding_templates (
  id uuid primary key default gen_random_uuid(),
  service_type text not null unique
    check (service_type in ('site','otimizacao_google','nfc','mini_app','fideliza','geral')),
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.onboarding_template_items (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.onboarding_templates (id) on delete restrict,
  label text not null,
  kind text not null default 'informacao'
    check (kind in ('informacao','arquivo','acesso','aprovacao','outro')),
  required boolean not null default true,
  default_due_days integer not null default 3 check (default_due_days >= 0),
  sort_order integer not null default 0,
  unique (template_id, label)
);

insert into public.onboarding_templates (service_type, name) values
('site','Onboarding de site'),
('otimizacao_google','Onboarding de Otimização Google'),
('nfc','Onboarding de placa NFC'),
('mini_app','Onboarding de mini app'),
('fideliza','Onboarding Comércio Fideliza'),
('geral','Onboarding geral')
on conflict (service_type) do nothing;

insert into public.onboarding_template_items
  (template_id, label, kind, required, default_due_days, sort_order)
select t.id, item.label, item.kind, item.required, item.due_days, item.sort_order
from public.onboarding_templates t
join (values
  ('site','Logo e identidade visual (arquivo)','arquivo',true,3,1),
  ('site','Textos e informações da empresa','informacao',true,3,2),
  ('site','Fotos reais do negócio','arquivo',false,5,3),
  ('site','Domínio desejado e dados do titular','informacao',true,2,4),
  ('site','WhatsApp oficial de atendimento','informacao',true,2,5),
  ('site','Acesso ao perfil do Google por gerenciador (nunca senha)','acesso',false,5,6),
  ('otimizacao_google','Acesso ao Perfil da Empresa por gerenciador (nunca senha)','acesso',true,2,1),
  ('otimizacao_google','Horários, endereço e telefone conferidos','informacao',true,2,2),
  ('otimizacao_google','Fotos atuais do estabelecimento','arquivo',true,3,3),
  ('otimizacao_google','Serviços e áreas atendidas','informacao',true,3,4),
  ('nfc','Link de avaliação do Google conferido','informacao',true,2,1),
  ('nfc','Endereço de entrega/instalação da placa','informacao',true,2,2),
  ('nfc','Foto do balcão onde a placa fica','arquivo',false,3,3),
  ('mini_app','Lista de produtos/serviços e preços','informacao',true,3,1),
  ('mini_app','Logo e cores da marca','arquivo',true,3,2),
  ('mini_app','WhatsApp oficial de pedidos','informacao',true,2,3),
  ('fideliza','Logo do comércio (660x660)','arquivo',true,3,1),
  ('fideliza','Regra de pontos e recompensa aprovada','aprovacao',true,2,2),
  ('fideliza','Endereço e coordenadas da unidade','informacao',false,3,3),
  ('geral','Dados da empresa e responsável','informacao',true,2,1),
  ('geral','Materiais necessários recebidos','arquivo',true,3,2),
  ('geral','Aprovação do escopo','aprovacao',true,2,3)
) as item(service_type, label, kind, required, due_days, sort_order)
  on item.service_type = t.service_type
on conflict (template_id, label) do nothing;

create table if not exists public.onboardings (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id),
  contract_id uuid references public.contracts (id),
  template_id uuid references public.onboarding_templates (id),
  service_type text not null default 'geral',
  status text not null default 'em_andamento'
    check (status in ('pendente','em_andamento','concluido','cancelado')),
  owner_person_id uuid references public.people (id),
  due_on date,
  project_id uuid references public.projects (id),
  completed_at timestamptz,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists onboardings_client_idx on public.onboardings (client_id);
create index if not exists onboardings_status_idx on public.onboardings (status, due_on);

create table if not exists public.onboarding_items (
  id uuid primary key default gen_random_uuid(),
  onboarding_id uuid not null references public.onboardings (id) on delete restrict,
  label text not null,
  kind text not null default 'informacao'
    check (kind in ('informacao','arquivo','acesso','aprovacao','outro')),
  required boolean not null default true,
  status text not null default 'pendente'
    check (status in ('pendente','aguardando','concluido','nao_aplicavel')),
  owner_person_id uuid references public.people (id),
  due_on date,
  note text,
  attachment_url text check (attachment_url is null or attachment_url ~ '^https://'),
  completed_at timestamptz,
  completed_by uuid references public.profiles (id),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists onboarding_items_onboarding_idx
  on public.onboarding_items (onboarding_id, sort_order);
comment on table public.onboarding_items is
  'Checklist de coleta. Nunca pedir senha em texto aberto: acesso só por gerenciador/convite.';

-- ------------------------------------------------------- tarefas / agenda
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  status text not null default 'pendente'
    check (status in ('pendente','em_andamento','aguardando','concluida','cancelada')),
  priority text not null default 'normal'
    check (priority in ('baixa','normal','alta','critica')),
  assignee_person_id uuid references public.people (id),
  client_id uuid references public.clients (id),
  project_id uuid references public.projects (id),
  contract_id uuid references public.contracts (id),
  parent_task_id uuid references public.tasks (id),
  due_at timestamptz,
  completed_at timestamptz,
  source_key text unique,
  created_by uuid references public.profiles (id),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (parent_task_id is null or parent_task_id <> id)
);
create index if not exists tasks_status_due_idx on public.tasks (status, due_at);
create index if not exists tasks_assignee_idx on public.tasks (assignee_person_id);
create index if not exists tasks_client_idx on public.tasks (client_id);
create index if not exists tasks_project_idx on public.tasks (project_id);
create index if not exists tasks_parent_idx on public.tasks (parent_task_id);

create table if not exists public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete restrict,
  author_profile uuid references public.profiles (id),
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists task_comments_task_idx
  on public.task_comments (task_id, created_at);

create table if not exists public.task_attachments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete restrict,
  name text not null,
  url text not null check (url ~ '^https://'),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index if not exists task_attachments_task_idx
  on public.task_attachments (task_id);

-- ------------------------------------------------ entregas e aprovações
create table if not exists public.deliverables (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id),
  client_id uuid references public.clients (id),
  title text not null,
  description text,
  version integer not null default 1 check (version >= 1),
  status text not null default 'rascunho'
    check (status in ('rascunho','em_revisao','aprovado','alteracao_solicitada','rejeitado')),
  url text check (url is null or url ~ '^https://'),
  owner_person_id uuid references public.people (id),
  due_on date,
  submitted_at timestamptz,
  decided_at timestamptz,
  decided_by uuid references public.profiles (id),
  decision_comment text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, title, version)
);
create index if not exists deliverables_project_idx on public.deliverables (project_id);
create index if not exists deliverables_status_idx on public.deliverables (status, due_on);

create table if not exists public.approval_decisions (
  id uuid primary key default gen_random_uuid(),
  deliverable_id uuid not null references public.deliverables (id) on delete restrict,
  decision text not null
    check (decision in ('aprovado','alteracao_solicitada','rejeitado','em_revisao')),
  comment text,
  actor_profile uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index if not exists approval_decisions_deliverable_idx
  on public.approval_decisions (deliverable_id, created_at);
comment on table public.deliverables is
  'Central de Aprovações interna (Fase 2). Cliente externo só no portal da Fase 4.';

-- ------------------------------------------------- atendimento / pós-venda
create table if not exists public.support_sla_policies (
  priority text primary key check (priority in ('baixa','normal','alta','critica')),
  hours integer not null check (hours > 0),
  updated_at timestamptz not null default now()
);
insert into public.support_sla_policies (priority, hours) values
('critica',4),('alta',24),('normal',72),('baixa',168)
on conflict (priority) do nothing;

create sequence if not exists public.support_ticket_number_seq;

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  number text not null unique
    default ('CH-' || lpad(nextval('public.support_ticket_number_seq')::text, 5, '0')),
  client_id uuid not null references public.clients (id),
  project_id uuid references public.projects (id),
  service_label text,
  category text not null default 'suporte'
    check (category in ('suporte','alteracao','duvida','financeiro','comercial','outro')),
  priority text not null default 'normal'
    check (priority in ('baixa','normal','alta','critica')),
  status text not null default 'aberto'
    check (status in ('aberto','em_atendimento','aguardando_cliente','resolvido','fechado','cancelado')),
  assignee_person_id uuid references public.people (id),
  subject text not null,
  description text,
  sla_due_at timestamptz,
  first_response_at timestamptz,
  resolved_at timestamptz,
  resolution text,
  created_by uuid references public.profiles (id),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists support_tickets_client_idx on public.support_tickets (client_id);
create index if not exists support_tickets_status_idx
  on public.support_tickets (status, priority, sla_due_at);

create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete restrict,
  author_profile uuid references public.profiles (id),
  body text not null,
  is_internal boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists support_messages_ticket_idx
  on public.support_messages (ticket_id, created_at);

create table if not exists public.support_attachments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete restrict,
  name text not null,
  url text not null check (url ~ '^https://'),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index if not exists support_attachments_ticket_idx
  on public.support_attachments (ticket_id);

-- ------------------------------------------- renovações e oportunidades
create table if not exists public.opportunities (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id),
  contract_id uuid references public.contracts (id),
  kind text not null default 'novo_servico'
    check (kind in ('renovacao','novo_servico','expansao','indicacao')),
  title text not null,
  justification text not null,
  estimated_amount numeric(14,2) check (estimated_amount is null or estimated_amount >= 0),
  status text not null default 'aberta'
    check (status in ('aberta','em_contato','ganha','perdida','descartada')),
  owner_person_id uuid references public.people (id),
  due_on date,
  result text,
  source_key text unique,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists opportunities_client_idx on public.opportunities (client_id);
create index if not exists opportunities_status_idx on public.opportunities (status, due_on);
comment on table public.opportunities is
  'Growth básico: sugestão registrada para revisão humana. Nada de venda automática.';

-- ------------------------------------------- updated_at, RLS e auditoria
do $$
declare
  pair record;
begin
  for pair in
    select * from (values
      ('client_contacts','clientes'),
      ('proposals','propostas'), ('proposal_items','propostas'),
      ('onboarding_templates','projetos'),
      ('onboarding_template_items','projetos'),
      ('onboardings','projetos'), ('onboarding_items','projetos'),
      ('tasks','tarefas'), ('task_comments','tarefas'),
      ('task_attachments','tarefas'),
      ('deliverables','projetos'), ('approval_decisions','projetos'),
      ('support_tickets','atendimento'), ('support_messages','atendimento'),
      ('support_attachments','atendimento'),
      ('opportunities','atendimento')
    ) as t(tbl, module)
  loop
    execute format('alter table public.%I enable row level security', pair.tbl);
    execute format('drop policy if exists %I on public.%I',
      pair.tbl || '_perm_select', pair.tbl);
    execute format('drop policy if exists %I on public.%I',
      pair.tbl || '_perm_insert', pair.tbl);
    execute format('drop policy if exists %I on public.%I',
      pair.tbl || '_perm_update', pair.tbl);
    execute format('drop policy if exists %I on public.%I',
      pair.tbl || '_perm_delete', pair.tbl);
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.has_permission(%L, ''view''))',
      pair.tbl || '_perm_select', pair.tbl, pair.module);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (public.has_permission(%L, ''create''))',
      pair.tbl || '_perm_insert', pair.tbl, pair.module);
    execute format(
      'create policy %I on public.%I for update to authenticated using (public.has_permission(%L, ''edit'')) with check (public.has_permission(%L, ''edit''))',
      pair.tbl || '_perm_update', pair.tbl, pair.module, pair.module);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (public.has_permission(%L, ''delete''))',
      pair.tbl || '_perm_delete', pair.tbl, pair.module);
  end loop;
end $$;

-- Modelos de contrato e SLA: leitura por permissão, escrita só administrar.
alter table public.contract_templates enable row level security;
drop policy if exists contract_templates_select on public.contract_templates;
create policy contract_templates_select on public.contract_templates
  for select to authenticated using (public.has_permission('contratos','view'));
drop policy if exists contract_templates_write on public.contract_templates;
create policy contract_templates_write on public.contract_templates
  for all to authenticated
  using (public.has_permission('contratos','admin'))
  with check (public.has_permission('contratos','admin'));

alter table public.support_sla_policies enable row level security;
drop policy if exists support_sla_select on public.support_sla_policies;
create policy support_sla_select on public.support_sla_policies
  for select to authenticated using (public.has_permission('atendimento','view'));
drop policy if exists support_sla_write on public.support_sla_policies;
create policy support_sla_write on public.support_sla_policies
  for all to authenticated
  using (public.has_permission('atendimento','admin'))
  with check (public.has_permission('atendimento','admin'));

do $$
declare t text;
begin
  foreach t in array array[
    'client_contacts','proposals','proposal_items','contract_templates',
    'onboarding_templates','onboardings','onboarding_items','tasks',
    'deliverables','support_tickets','opportunities']
  loop
    execute format('drop trigger if exists %I_touch on public.%I', t, t);
    execute format(
      'create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()',
      t, t);
  end loop;
  foreach t in array array[
    'client_contacts','proposals','onboardings','tasks','deliverables',
    'support_tickets','opportunities']
  loop
    execute format('drop trigger if exists %I_audit on public.%I', t, t);
    execute format(
      'create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.audit_change()',
      t, t);
  end loop;
end $$;

-- ------------------------------------------------- RPCs do fluxo (transacionais)

-- Lead -> cliente sem duplicar. Se houver candidato forte (documento,
-- e-mail ou telefone) e ninguém confirmar, levanta erro listando o
-- candidato: mesclar ambíguo automaticamente é proibido. Com
-- p_client_id + confirmação, vincula o lead ao cliente existente.
create or replace function public.convert_lead_to_client(
  p_lead_id uuid,
  p_client_id uuid default null,
  p_confirm_duplicate boolean default false
) returns public.clients
language plpgsql security definer set search_path = public as $$
declare
  v_lead public.leads;
  v_client public.clients;
  v_candidate public.clients;
begin
  if not (public.has_permission('clientes','create')
          or public.has_permission('clientes','edit')) then
    raise exception 'Sem permissão para converter lead em cliente.';
  end if;
  select * into v_lead from public.leads where id = p_lead_id for update;
  if v_lead.id is null then raise exception 'Lead não encontrado.'; end if;

  select * into v_client from public.clients where lead_id = p_lead_id;
  if v_client.id is not null then return v_client; end if;

  if p_client_id is not null then
    if not p_confirm_duplicate then
      raise exception 'Confirme o vínculo com o cliente existente.';
    end if;
    select * into v_client from public.clients
      where id = p_client_id and deleted_at is null for update;
    if v_client.id is null then raise exception 'Cliente não encontrado.'; end if;
    if v_client.lead_id is not null and v_client.lead_id <> p_lead_id then
      raise exception 'Este cliente já está vinculado a outro lead.';
    end if;
    update public.clients set lead_id = p_lead_id where id = p_client_id
      returning * into v_client;
    insert into public.lead_events (lead_id, event_type, actor_profile, detail)
    values (p_lead_id, 'converted_to_client', auth.uid(),
            jsonb_build_object('client_id', v_client.id, 'linked_existing', true));
    return v_client;
  end if;

  select * into v_candidate from public.clients c
   where c.deleted_at is null
     and ((v_lead.email is not null and lower(c.email) = lower(v_lead.email))
       or (regexp_replace(coalesce(v_lead.phone,''), '\D', '', 'g') <> ''
           and length(regexp_replace(coalesce(v_lead.phone,''), '\D', '', 'g')) >= 10
           and regexp_replace(coalesce(c.phone,''), '\D', '', 'g')
             = regexp_replace(coalesce(v_lead.phone,''), '\D', '', 'g')))
   limit 1;
  if v_candidate.id is not null and not p_confirm_duplicate then
    raise exception 'Possível cliente duplicado: % (%). Confirme o vínculo ou crie mesmo assim.',
      v_candidate.company_name, v_candidate.id;
  end if;

  insert into public.clients (lead_id, company_name, email, phone, city, state, country)
  values (p_lead_id, v_lead.company_name, v_lead.email, v_lead.phone,
          v_lead.city, v_lead.state, v_lead.country)
  returning * into v_client;
  insert into public.lead_events (lead_id, event_type, actor_profile, detail)
  values (p_lead_id, 'converted_to_client', auth.uid(),
          jsonb_build_object('client_id', v_client.id, 'linked_existing', false));
  return v_client;
end; $$;

-- Proposta aprovada -> contrato preservando itens e valores. Idempotente:
-- repetir devolve o contrato já criado. Contrato nasce rascunho; o
-- faturamento é gerado à parte (generate_contract_billing).
create or replace function public.convert_proposal_to_contract(
  p_proposal_id uuid
) returns public.contracts
language plpgsql security definer set search_path = public as $$
declare
  v_proposal public.proposals;
  v_contract public.contracts;
  v_client_id uuid;
  v_services jsonb;
  v_template public.contract_templates;
begin
  if not public.has_permission('contratos','create') then
    raise exception 'Sem permissão para gerar contrato.';
  end if;
  select * into v_proposal from public.proposals
    where id = p_proposal_id and deleted_at is null for update;
  if v_proposal.id is null then raise exception 'Proposta não encontrada.'; end if;

  select * into v_contract from public.contracts where proposal_id = p_proposal_id;
  if v_contract.id is not null then return v_contract; end if;

  if v_proposal.status <> 'aprovada' then
    raise exception 'Só proposta aprovada vira contrato (atual: %).', v_proposal.status;
  end if;

  v_client_id := v_proposal.client_id;
  if v_client_id is null and v_proposal.lead_id is not null then
    select id into v_client_id from public.clients
      where lead_id = v_proposal.lead_id;
    if v_client_id is null then
      raise exception 'Converta o lead em cliente antes (Clientes), para não duplicar cadastro.';
    end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'name', i.name,
           'amount', round(i.quantity * i.unit_amount - i.discount_amount, 2))
         order by i.sort_order), '[]'::jsonb)
    into v_services
    from public.proposal_items i where i.proposal_id = p_proposal_id;

  select * into v_template from public.contract_templates
    where is_active order by version desc limit 1;

  insert into public.contracts (
    lead_id, client_id, proposal_id, services, items, total_amount,
    currency, terms, status, created_by, template_id, template_version,
    starts_on, markdown)
  values (
    v_proposal.lead_id, v_client_id, p_proposal_id, v_services, '[]'::jsonb,
    v_proposal.total_amount, 'BRL', v_proposal.conditions, 'rascunho',
    auth.uid(), v_template.id, v_template.version, current_date,
    '# Contrato — ' || v_proposal.title || E'\n\nProposta ' || v_proposal.number
      || ' aprovada. Total: R$ ' || to_char(v_proposal.total_amount, 'FM999999990.00')
      || E'.\n\n' || coalesce(v_template.body, ''))
  returning * into v_contract;

  update public.proposals
     set converted_contract_id = v_contract.id
   where id = p_proposal_id;
  return v_contract;
end; $$;

-- Contrato -> lançamentos no Financeiro sem duplicação manual.
-- Idempotente por parcela (idempotency_key). Juros/taxa do cliente:
-- p_charge_amount é o total cobrado; a diferença para o total do
-- contrato é a taxa repassada, distribuída nas parcelas.
create or replace function public.generate_contract_billing(
  p_contract_id uuid,
  p_payment_method text,
  p_gateway text default null,
  p_installments integer default 1,
  p_first_due date default current_date,
  p_payment_link text default null,
  p_charge_amount numeric default null
) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_contract public.contracts;
  v_total_cents bigint;
  v_charge_cents bigint;
  v_fee_cents bigint;
  v_base bigint;
  v_fee_base bigint;
  i integer;
  v_amount_cents bigint;
  v_fee_part bigint;
  v_created integer := 0;
begin
  if not (public.has_permission('financeiro','create')
          or public.has_permission('contratos','edit')) then
    raise exception 'Sem permissão para gerar faturamento.';
  end if;
  if p_installments < 1 or p_installments > 12 then
    raise exception 'Parcelas devem ser de 1 a 12.';
  end if;
  select * into v_contract from public.contracts where id = p_contract_id for update;
  if v_contract.id is null then raise exception 'Contrato não encontrado.'; end if;
  if v_contract.status = 'cancelado' then
    raise exception 'Contrato cancelado não gera faturamento.';
  end if;
  if coalesce(v_contract.total_amount, 0) <= 0 then
    raise exception 'Contrato sem valor total.';
  end if;

  v_total_cents := round(v_contract.total_amount * 100)::bigint;
  v_charge_cents := round(coalesce(p_charge_amount, v_contract.total_amount) * 100)::bigint;
  if v_charge_cents < v_total_cents then
    raise exception 'Valor cobrado menor que o total do contrato.';
  end if;
  v_fee_cents := v_charge_cents - v_total_cents;
  v_base := v_charge_cents / p_installments;
  v_fee_base := v_fee_cents / p_installments;

  for i in 1..p_installments loop
    v_amount_cents := case when i = p_installments
      then v_charge_cents - v_base * (p_installments - 1) else v_base end;
    v_fee_part := case when i = p_installments
      then v_fee_cents - v_fee_base * (p_installments - 1) else v_fee_base end;
    insert into public.payments (
      contract_id, client_id, amount, fee_amount, net_amount, currency,
      method, gateway, payment_link, installments, installment_number,
      status, due_date, issued_at, billing_kind, idempotency_key)
    values (
      p_contract_id, v_contract.client_id,
      v_amount_cents::numeric / 100, v_fee_part::numeric / 100,
      (v_amount_cents - v_fee_part)::numeric / 100, 'BRL',
      p_payment_method, p_gateway, p_payment_link, p_installments, i,
      'previsto', (p_first_due + ((i - 1) || ' months')::interval)::date,
      now(), 'contrato', 'payment:contract:' || p_contract_id || ':' || i)
    on conflict (idempotency_key) do nothing;
    if found then v_created := v_created + 1; end if;
  end loop;

  update public.contracts
     set payment_method = coalesce(payment_method, p_payment_method),
         gateway = coalesce(gateway, p_gateway),
         payment_link = coalesce(payment_link, p_payment_link),
         installments = coalesce(installments, p_installments),
         status = case when status = 'rascunho' then 'gerado' else status end
   where id = p_contract_id;
  return v_created;
end; $$;

-- Concluir onboarding cria projeto (se ainda não houver) e tarefas dos
-- itens, tudo vinculado e idempotente por source_key.
create or replace function public.complete_onboarding(
  p_onboarding_id uuid
) returns public.onboardings
language plpgsql security definer set search_path = public as $$
declare
  v_onboarding public.onboardings;
  v_client public.clients;
  v_project_id uuid;
  v_item record;
begin
  if not public.has_permission('projetos','edit') then
    raise exception 'Sem permissão para concluir onboarding.';
  end if;
  select * into v_onboarding from public.onboardings
    where id = p_onboarding_id for update;
  if v_onboarding.id is null then raise exception 'Onboarding não encontrado.'; end if;
  if v_onboarding.status = 'concluido' then return v_onboarding; end if;
  if exists (select 1 from public.onboarding_items
              where onboarding_id = p_onboarding_id and required
                and status not in ('concluido','nao_aplicavel')) then
    raise exception 'Há item obrigatório pendente no onboarding.';
  end if;

  select * into v_client from public.clients where id = v_onboarding.client_id;
  v_project_id := v_onboarding.project_id;
  if v_project_id is null and v_onboarding.contract_id is not null then
    select id into v_project_id from public.projects
      where contract_id = v_onboarding.contract_id limit 1;
  end if;
  if v_project_id is null then
    insert into public.projects (
      client_id, contract_id, name, product, service_type, status,
      owner_person_id)
    values (
      v_onboarding.client_id, v_onboarding.contract_id,
      coalesce(v_client.company_name, 'Cliente'),
      v_onboarding.service_type, v_onboarding.service_type,
      'aguardando_criacao', v_onboarding.owner_person_id)
    returning id into v_project_id;
  end if;

  for v_item in
    select * from public.onboarding_items
     where onboarding_id = p_onboarding_id order by sort_order
  loop
    insert into public.tasks (
      title, status, priority, assignee_person_id, client_id, project_id,
      contract_id, due_at, source_key, created_by)
    values (
      v_item.label,
      case when v_item.status in ('concluido','nao_aplicavel')
        then 'concluida' else 'pendente' end,
      'normal', coalesce(v_item.owner_person_id, v_onboarding.owner_person_id),
      v_onboarding.client_id, v_project_id, v_onboarding.contract_id,
      case when v_item.due_on is null then null
        else (v_item.due_on::timestamp at time zone 'America/Sao_Paulo') end,
      'onboarding-item:' || v_item.id, auth.uid())
    on conflict (source_key) do nothing;
  end loop;

  update public.onboardings
     set status = 'concluido', completed_at = now(), project_id = v_project_id
   where id = p_onboarding_id
   returning * into v_onboarding;
  return v_onboarding;
end; $$;

-- Encerrar projeto inicia pós-venda: registro em after_sales, tarefa de
-- acompanhamento e oportunidade de renovação (revisão humana).
create or replace function public.close_project_start_after_sales(
  p_project_id uuid
) returns public.projects
language plpgsql security definer set search_path = public as $$
declare
  v_project public.projects;
begin
  if not public.has_permission('projetos','edit') then
    raise exception 'Sem permissão para encerrar projeto.';
  end if;
  select * into v_project from public.projects where id = p_project_id for update;
  if v_project.id is null then raise exception 'Projeto não encontrado.'; end if;

  update public.projects
     set status = 'entregue', delivered_at = coalesce(delivered_at, now())
   where id = p_project_id
   returning * into v_project;

  if v_project.client_id is not null then
    insert into public.after_sales (
      client_id, project_id, next_action, next_action_at, source_key)
    values (
      v_project.client_id, p_project_id,
      'Acompanhamento pós-entrega', (current_date + 7),
      'after-sales:project:' || p_project_id)
    on conflict (source_key) do nothing;

    insert into public.tasks (
      title, status, priority, client_id, project_id, contract_id,
      due_at, source_key, created_by)
    values (
      'Pós-venda: acompanhar ' || v_project.name, 'pendente', 'normal',
      v_project.client_id, p_project_id, v_project.contract_id,
      ((current_date + 7)::timestamp at time zone 'America/Sao_Paulo'),
      'after-sales-task:project:' || p_project_id, auth.uid())
    on conflict (source_key) do nothing;

    insert into public.opportunities (
      client_id, contract_id, kind, title, justification, status,
      due_on, source_key, created_by)
    values (
      v_project.client_id, v_project.contract_id, 'renovacao',
      'Renovação / novo serviço — ' || v_project.name,
      'Projeto entregue; revisar renovação e novos serviços com o cliente.',
      'aberta', (current_date + 30),
      'renewal-opportunity:project:' || p_project_id, auth.uid())
    on conflict (source_key) do nothing;
  end if;
  return v_project;
end; $$;

revoke all on function public.convert_lead_to_client(uuid, uuid, boolean),
  public.convert_proposal_to_contract(uuid),
  public.generate_contract_billing(uuid, text, text, integer, date, text, numeric),
  public.complete_onboarding(uuid),
  public.close_project_start_after_sales(uuid) from public;
grant execute on function public.convert_lead_to_client(uuid, uuid, boolean),
  public.convert_proposal_to_contract(uuid),
  public.generate_contract_billing(uuid, text, text, integer, date, text, numeric),
  public.complete_onboarding(uuid),
  public.close_project_start_after_sales(uuid) to authenticated;

commit;
