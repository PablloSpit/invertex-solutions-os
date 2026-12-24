-- Fase 4 — Portal do Cliente e Produtos (Especificação Mestra §6.9,
-- §6.11, §6.13, §6.14, §6.16, §6.19, §6.20, §9–§13).
-- Migration ADITIVA, transacional e idempotente: nenhuma tabela/coluna
-- existente é removida e nenhum dado é apagado.
-- BACKUP OBRIGATÓRIO ANTES DE APLICAR: exportação manual do banco
-- (Supabase Dashboard -> Database -> Backups/Export, ou pg_dump com a
-- connection string do projeto), guardada fora do GitHub. Plano Free não
-- tem backup automático restaurável verificável (auditoria Fase 0).
-- Ordem: exportação -> aplicar 036 no SQL Editor -> merge do PR ->
-- deploy Vercel -> conferência ao vivo.
-- Reverter: código pelo revert do PR; tabelas/colunas/bucket novos são
-- aditivos. Acesso do portal some com o revert do código/proxy; dado só
-- volta da exportação manual. Nunca apagar bucket com documento real
-- sem exportar os arquivos antes.

begin;

create extension if not exists pgcrypto;

-- ------------------------------------------------- permissões novas
alter table public.role_permissions
  drop constraint if exists role_permissions_module_check;
alter table public.role_permissions
  add constraint role_permissions_module_check check (module in (
    'dashboard','buscar','leads','clientes','propostas','contratos',
    'projetos','tarefas','atendimento','studio','financeiro','fideliza',
    'estoque','otimizacao_google','espiao_ticket','checkup','radar',
    'relatorios','automacoes','intelligence','marketing','conhecimento',
    'portal','documentos','produtos',
    'usuarios','configuracoes','auditoria','notificacoes'));

insert into public.role_permissions (role, module, action, allowed) values
('admin','portal','view',true),
('admin','portal','create',true),
('admin','portal','edit',true),
('admin','documentos','view',true),
('admin','documentos','create',true),
('admin','documentos','edit',true),
('admin','produtos','view',true),
('admin','produtos','create',true),
('admin','produtos','edit',true),
('comercial','portal','view',true),
('comercial','documentos','view',true),
('comercial','documentos','create',true),
('comercial','documentos','edit',true),
('comercial','produtos','view',true),
('comercial','produtos','create',true),
('comercial','produtos','edit',true),
('criador_sites','documentos','view',true),
('criador_sites','documentos','edit',true),
('criador_sites','produtos','view',true),
('criador_sites','produtos','edit',true),
('financeiro','documentos','view',true),
('financeiro','produtos','view',true),
('estoque','produtos','view',true),
('estoque','produtos','create',true),
('estoque','produtos','edit',true),
('atendimento','portal','view',true),
('atendimento','portal','edit',true),
('atendimento','documentos','view',true),
('atendimento','documentos','edit',true),
('atendimento','produtos','view',true),
('somente_leitura','documentos','view',true),
('somente_leitura','produtos','view',true)
on conflict (role, module, action) do nothing;

-- ------------------------------------------- liberação explícita no portal
-- Nasce fechado: sócio/admin libera item a item. Cliente externo nunca
-- vê registro só porque ele existe no painel interno.
alter table public.projects
  add column if not exists portal_visible boolean not null default false;
alter table public.contracts
  add column if not exists portal_visible boolean not null default false;
alter table public.payments
  add column if not exists portal_visible boolean not null default false;
alter table public.deliverables
  add column if not exists portal_visible boolean not null default false;
alter table public.domains
  add column if not exists portal_visible boolean not null default false;
alter table public.monitored_sites
  add column if not exists portal_visible boolean not null default false;

-- Entrega antiga sem client_id herda o cliente do projeto (sem inventar).
update public.deliverables d
set client_id = p.client_id
from public.projects p
where d.project_id = p.id and d.client_id is null and p.client_id is not null;

-- Novo usuário do Auth (inclusive cliente do portal) nasce inativo no
-- painel interno; só convite interno pendente ativa perfil. Casts
-- explícitos evitam falha de tipo no trigger em banco novo.
create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_invite public.user_invites;
begin
  select * into v_invite
    from public.user_invites
   where lower(email) = lower(new.email)
     and status = 'pending'
     and expires_at > now()
   order by created_at desc
   limit 1;

  insert into public.profiles (id, email, full_name, avatar_url, role, status)
  values (
    new.id, new.email,
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'avatar_url',
    coalesce(v_invite.role, 'somente_leitura'::public.app_role),
    (case when v_invite.id is not null then 'active' else 'inactive' end)
      ::public.record_status
  )
  on conflict (id) do nothing;

  if v_invite.id is not null then
    update public.user_invites
       set status = 'accepted', accepted_at = now()
     where id = v_invite.id;
  end if;

  return new;
end; $$;

-- ------------------------------------------------- portal: usuários/convites
create table if not exists public.client_portal_users (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users (id) on delete restrict,
  client_id uuid not null references public.clients (id) on delete restrict,
  email text not null,
  display_name text,
  status text not null default 'active'
    check (status in ('active','suspended','revoked')),
  invited_by uuid references public.profiles (id),
  invited_at timestamptz not null default now(),
  accepted_at timestamptz,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists client_portal_users_client_idx
  on public.client_portal_users (client_id, status);
create unique index if not exists client_portal_users_email_active_idx
  on public.client_portal_users (lower(email)) where status = 'active';
comment on table public.client_portal_users is
  'Usuário externo do Portal do Cliente, vinculado a UM client_id. Não é perfil interno e nunca vira sócio/admin.';

create table if not exists public.client_portal_invites (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete restrict,
  email text not null,
  display_name text,
  status text not null default 'pending'
    check (status in ('pending','accepted','revoked','expired')),
  expires_at timestamptz not null default (now() + interval '7 days'),
  invited_by uuid references public.profiles (id),
  accepted_by uuid references auth.users (id),
  accepted_at timestamptz,
  revoked_by uuid references public.profiles (id),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists client_portal_invites_client_idx
  on public.client_portal_invites (client_id, status, expires_at);
create unique index if not exists client_portal_invites_pending_email_idx
  on public.client_portal_invites (lower(email)) where status = 'pending';

-- Hash do token fora da tabela legível pela tela: sem policy para
-- authenticated (só service_role/RPC security definer enxerga).
create table if not exists public.client_portal_invite_tokens (
  invite_id uuid primary key
    references public.client_portal_invites (id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.portal_access_logs (
  id uuid primary key default gen_random_uuid(),
  portal_user_id uuid references public.client_portal_users (id),
  client_id uuid references public.clients (id),
  action text not null,
  entity text,
  entity_id text,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists portal_access_logs_client_idx
  on public.portal_access_logs (client_id, created_at desc);
comment on table public.portal_access_logs is
  'Auditoria das ações do cliente externo, sem token/senha/conteúdo sensível.';

create or replace function public.current_portal_user_id()
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.client_portal_users
  where auth_user_id = auth.uid() and status = 'active';
$$;
create or replace function public.current_portal_client_id()
returns uuid language sql stable security definer set search_path = public as $$
  select client_id from public.client_portal_users
  where auth_user_id = auth.uid() and status = 'active';
$$;
create or replace function public.is_portal_user()
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_portal_user_id() is not null;
$$;
revoke all on function public.current_portal_user_id(),
  public.current_portal_client_id(), public.is_portal_user() from public;
grant execute on function public.current_portal_user_id(),
  public.current_portal_client_id(), public.is_portal_user() to authenticated;

create or replace function public.portal_audit(
  p_action text, p_entity text default null, p_entity_id text default null,
  p_detail jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.portal_access_logs
    (portal_user_id, client_id, action, entity, entity_id, detail)
  values (public.current_portal_user_id(), public.current_portal_client_id(),
          p_action, p_entity, p_entity_id, coalesce(p_detail, '{}'::jsonb));
end; $$;
revoke all on function public.portal_audit(text, text, text, jsonb) from public;
grant execute on function public.portal_audit(text, text, text, jsonb)
  to authenticated;

-- Aceite do convite: token bruto só trafega na chamada e é hasheado no
-- banco; uso único atômico, expiração e e-mail da sessão conferidos.
create or replace function public.claim_client_portal_invite(p_token text)
returns public.client_portal_users
language plpgsql security definer set search_path = public as $$
declare
  v_invite public.client_portal_invites;
  v_user public.client_portal_users;
  v_email text;
  v_hash text;
begin
  if auth.uid() is null then raise exception 'Sessão expirada.'; end if;
  if p_token is null or length(p_token) < 32 then
    raise exception 'Convite inválido.';
  end if;
  select lower(email) into v_email from auth.users where id = auth.uid();
  v_hash := encode(digest(p_token, 'sha256'), 'hex');

  select i.* into v_invite
  from public.client_portal_invites i
  join public.client_portal_invite_tokens t on t.invite_id = i.id
  where t.token_hash = v_hash
  for update of i;
  if v_invite.id is null then raise exception 'Convite inválido.'; end if;
  if v_invite.status = 'accepted' then
    raise exception 'Este convite já foi usado.';
  end if;
  if v_invite.status = 'revoked' then
    raise exception 'Este convite foi revogado.';
  end if;
  if v_invite.status <> 'pending' or v_invite.expires_at <= now() then
    update public.client_portal_invites set status = 'expired'
      where id = v_invite.id and status = 'pending';
    raise exception 'Este convite expirou. Peça um novo ao administrador.';
  end if;
  if v_email is null or v_email <> lower(v_invite.email) then
    raise exception 'Entre com o mesmo e-mail que recebeu o convite.';
  end if;
  if exists (
    select 1 from public.client_portal_users
    where auth_user_id = auth.uid() and client_id <> v_invite.client_id
      and status = 'active'
  ) then
    raise exception 'Esta conta já está vinculada a outro cliente.';
  end if;

  update public.client_portal_invites
  set status = 'accepted', accepted_by = auth.uid(), accepted_at = now()
  where id = v_invite.id and status = 'pending';
  if not found then raise exception 'Este convite já foi usado.'; end if;

  insert into public.client_portal_users
    (auth_user_id, client_id, email, display_name, status, invited_by,
     invited_at, accepted_at, last_seen_at)
  values (auth.uid(), v_invite.client_id, v_invite.email,
          v_invite.display_name, 'active', v_invite.invited_by,
          v_invite.created_at, now(), now())
  on conflict (auth_user_id) do update
    set client_id = excluded.client_id, email = excluded.email,
        display_name = coalesce(excluded.display_name,
          public.client_portal_users.display_name),
        status = 'active', accepted_at = now(), last_seen_at = now()
  returning * into v_user;

  insert into public.portal_access_logs
    (portal_user_id, client_id, action, entity, entity_id)
  values (v_user.id, v_user.client_id, 'invite_accepted',
          'client_portal_invites', v_invite.id::text);
  return v_user;
end; $$;
revoke all on function public.claim_client_portal_invite(text) from public;
grant execute on function public.claim_client_portal_invite(text)
  to authenticated;

-- ------------------------------------------------- documentos e cofre
create table if not exists public.document_folders (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients (id) on delete restrict,
  project_id uuid references public.projects (id) on delete restrict,
  contract_id uuid references public.contracts (id) on delete restrict,
  parent_id uuid references public.document_folders (id) on delete restrict,
  name text not null check (char_length(trim(name)) between 2 and 120),
  category text not null default 'geral',
  portal_visible boolean not null default false,
  sensitivity text not null default 'normal'
    check (sensitivity in ('normal','restrito')),
  created_by uuid references public.profiles (id),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (parent_id is null or parent_id <> id)
);
create index if not exists document_folders_client_idx
  on public.document_folders (client_id, parent_id) where deleted_at is null;

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid references public.document_folders (id) on delete restrict,
  client_id uuid references public.clients (id) on delete restrict,
  project_id uuid references public.projects (id) on delete restrict,
  contract_id uuid references public.contracts (id) on delete restrict,
  title text not null check (char_length(trim(title)) between 2 and 180),
  category text not null default 'geral',
  description text,
  sensitivity text not null default 'normal'
    check (sensitivity in ('normal','restrito')),
  portal_visible boolean not null default false,
  current_version integer not null default 0 check (current_version >= 0),
  retention_until date,
  legal_hold boolean not null default false,
  created_by uuid references public.profiles (id),
  uploaded_by_portal_user_id uuid references public.client_portal_users (id),
  deleted_at timestamptz,
  deleted_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists documents_client_idx
  on public.documents (client_id, category) where deleted_at is null;
create index if not exists documents_project_idx
  on public.documents (project_id) where deleted_at is null;
create index if not exists documents_contract_idx
  on public.documents (contract_id) where deleted_at is null;
comment on table public.documents is
  'Biblioteca privada por cliente/projeto/contrato. Arquivo fica no bucket privado client-documents; link público nunca é permanente.';

create table if not exists public.document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete restrict,
  version integer not null check (version >= 1),
  storage_path text not null unique,
  original_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 26214400),
  sha256 text,
  status text not null default 'pendente'
    check (status in ('pendente','pronto','rejeitado')),
  uploaded_by uuid references public.profiles (id),
  uploaded_by_portal_user_id uuid references public.client_portal_users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (document_id, version)
);
create index if not exists document_versions_document_idx
  on public.document_versions (document_id, version desc);

create table if not exists public.document_permissions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid references public.documents (id) on delete cascade,
  folder_id uuid references public.document_folders (id) on delete cascade,
  profile_id uuid references public.profiles (id) on delete cascade,
  role public.app_role,
  portal_client_id uuid references public.clients (id) on delete cascade,
  can_view boolean not null default true,
  can_edit boolean not null default false,
  can_share boolean not null default false,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  check ((document_id is not null)::integer
       + (folder_id is not null)::integer = 1),
  check ((profile_id is not null)::integer
       + (role is not null)::integer
       + (portal_client_id is not null)::integer = 1)
);
create index if not exists document_permissions_document_idx
  on public.document_permissions (document_id);
create index if not exists document_permissions_folder_idx
  on public.document_permissions (folder_id);
comment on table public.document_permissions is
  'Permissão explícita por documento/pasta. Existindo linha, ela restringe o acesso padrão do módulo (sócio mantém acesso total).';

create table if not exists public.document_share_links (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete restrict,
  label text,
  expires_at timestamptz not null,
  max_downloads integer check (max_downloads is null or max_downloads >= 1),
  download_count integer not null default 0 check (download_count >= 0),
  revoked_at timestamptz,
  revoked_by uuid references public.profiles (id),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (expires_at > created_at)
);
create index if not exists document_share_links_document_idx
  on public.document_share_links (document_id, expires_at desc);
create table if not exists public.document_share_link_tokens (
  share_link_id uuid primary key
    references public.document_share_links (id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.document_access_logs (
  id uuid primary key default gen_random_uuid(),
  document_id uuid references public.documents (id) on delete restrict,
  version_id uuid references public.document_versions (id) on delete restrict,
  actor_profile uuid references public.profiles (id),
  portal_user_id uuid references public.client_portal_users (id),
  share_link_id uuid references public.document_share_links (id),
  action text not null
    check (action in ('upload','view','download','share','revoke','delete','restore')),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists document_access_logs_document_idx
  on public.document_access_logs (document_id, created_at desc);

-- Cofre: metadado separado do segredo cifrado. A tabela de segredos não
-- tem policy para authenticated: só a rota de servidor com service_role,
-- após permissão documentos.admin, lê/grava; revelação é auditada.
create table if not exists public.vault_items (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients (id) on delete restrict,
  project_id uuid references public.projects (id) on delete restrict,
  title text not null check (char_length(trim(title)) between 2 and 160),
  category text not null default 'acesso',
  username_hint text,
  url text check (url is null or url ~ '^https://'),
  notes text,
  last_revealed_at timestamptz,
  last_revealed_by uuid references public.profiles (id),
  created_by uuid references public.profiles (id),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists vault_items_client_idx
  on public.vault_items (client_id) where deleted_at is null;
create table if not exists public.vault_secrets (
  vault_item_id uuid primary key
    references public.vault_items (id) on delete cascade,
  ciphertext text not null,
  iv text not null,
  auth_tag text not null,
  key_version integer not null default 1 check (key_version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.vault_secrets is
  'Segredo cifrado AES-256-GCM no servidor (VAULT_ENCRYPTION_KEY fora do banco). Nunca texto aberto, nunca no frontend/log.';

-- Bucket privado de documentos (criptografia em repouso do provedor).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('client-documents', 'client-documents', false, 26214400,
  array['application/pdf','image/png','image/jpeg','image/webp',
        'text/plain','text/csv','text/markdown','application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.ms-powerpoint',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'application/zip'])
on conflict (id) do update
  set public = false, file_size_limit = 26214400,
      allowed_mime_types = excluded.allowed_mime_types;

-- ------------------------------------------------- NFC/QR dinâmico
create table if not exists public.dynamic_links (
  id uuid primary key default gen_random_uuid(),
  code text not null unique
    check (code ~ '^[a-z0-9][a-z0-9-]{2,46}[a-z0-9]$'),
  kind text not null default 'qr' check (kind in ('nfc','qr','ambos')),
  label text not null check (char_length(trim(label)) between 2 and 160),
  client_id uuid references public.clients (id) on delete restrict,
  merchant_id uuid references public.merchants (id) on delete restrict,
  inventory_unit_id uuid references public.inventory_units (id) on delete restrict,
  destination_url text not null check (destination_url ~ '^https://'),
  status text not null default 'active'
    check (status in ('active','paused','archived')),
  delivered_at timestamptz,
  notes text,
  access_count bigint not null default 0 check (access_count >= 0),
  last_access_at timestamptz,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists dynamic_links_unit_active_idx
  on public.dynamic_links (inventory_unit_id)
  where inventory_unit_id is not null and status <> 'archived';
create index if not exists dynamic_links_client_idx
  on public.dynamic_links (client_id, status);
comment on table public.dynamic_links is
  'Placa NFC/QR com destino editável: o código físico aponta para /r/<code> e o destino muda sem trocar a placa. NFC passivo já gravado com URL final não muda.';

create table if not exists public.dynamic_link_history (
  id uuid primary key default gen_random_uuid(),
  dynamic_link_id uuid not null
    references public.dynamic_links (id) on delete restrict,
  action text not null
    check (action in ('created','destination_changed','status_changed','linked_stock','tested')),
  previous_destination text,
  new_destination text,
  previous_status text,
  new_status text,
  actor_profile uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index if not exists dynamic_link_history_link_idx
  on public.dynamic_link_history (dynamic_link_id, created_at desc);

-- Acesso agregado por dia: métrica real sem guardar IP/identidade.
create table if not exists public.dynamic_link_access_daily (
  dynamic_link_id uuid not null
    references public.dynamic_links (id) on delete restrict,
  access_day date not null,
  access_count integer not null default 0 check (access_count >= 0),
  last_access_at timestamptz,
  primary key (dynamic_link_id, access_day)
);

-- ------------------------------------------------- Reviews Google
create table if not exists public.google_business_connections (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients (id) on delete restrict,
  otimizacao_project_id uuid
    references public.otimizacao_google_projects (id) on delete restrict,
  display_name text not null check (char_length(trim(display_name)) between 2 and 160),
  status text not null default 'pendente_configuracao'
    check (status in ('pendente_configuracao','aguardando_autorizacao',
      'conectado','erro','desativado')),
  google_account_id text,
  location_id text,
  location_name text,
  review_link text check (review_link is null or review_link ~ '^https://'),
  scopes text[] not null default array['https://www.googleapis.com/auth/business.manage'],
  last_sync_at timestamptz,
  last_error text,
  average_rating numeric(3,1) check (average_rating is null
    or (average_rating >= 0 and average_rating <= 5)),
  review_count integer check (review_count is null or review_count >= 0),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists google_business_connections_client_idx
  on public.google_business_connections (client_id, status);
comment on table public.google_business_connections is
  'Conexão Business Profile por OAuth oficial do cliente (nunca senha). Sem credencial/aprovação: pendente_configuracao, nenhuma avaliação simulada.';

create table if not exists public.google_business_tokens (
  connection_id uuid primary key
    references public.google_business_connections (id) on delete cascade,
  refresh_ciphertext text,
  refresh_iv text,
  refresh_auth_tag text,
  access_ciphertext text,
  access_iv text,
  access_auth_tag text,
  access_expires_at timestamptz,
  key_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.google_oauth_states (
  state_hash text primary key,
  connection_id uuid not null
    references public.google_business_connections (id) on delete cascade,
  profile_id uuid not null references public.profiles (id),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.google_reviews (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null
    references public.google_business_connections (id) on delete restrict,
  external_name text not null,
  external_review_id text not null,
  reviewer_name text,
  reviewer_photo_url text,
  star_rating integer check (star_rating is null
    or (star_rating between 1 and 5)),
  comment text,
  review_created_at timestamptz,
  review_updated_at timestamptz,
  reply_comment text,
  reply_updated_at timestamptz,
  reply_state text,
  reply_draft text,
  reply_draft_by uuid references public.profiles (id),
  reply_approved_by uuid references public.profiles (id),
  reply_approved_at timestamptz,
  synced_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (connection_id, external_review_id)
);
create index if not exists google_reviews_connection_idx
  on public.google_reviews (connection_id, review_updated_at desc);

-- ------------------------------------------------- sites e domínios
alter table public.domains
  add column if not exists contract_id uuid references public.contracts (id),
  add column if not exists provider text,
  add column if not exists owner_name text,
  add column if not exists responsible_person_id uuid references public.people (id),
  add column if not exists auto_renew boolean not null default false,
  add column if not exists renewal_alert_days integer not null default 30
    check (renewal_alert_days between 0 and 365),
  add column if not exists dns_records jsonb not null default '[]'::jsonb,
  add column if not exists dns_source text not null default 'manual'
    check (dns_source in ('manual','integracao')),
  add column if not exists notes text,
  add column if not exists deleted_at timestamptz;
comment on column public.domains.dns_records is
  'Registro manual identificado de DNS (leitura/anotação). Alterar DNS exige integração real e confirmação — não acontece daqui.';
comment on column public.domains.owner_name is
  'Titular registrado manualmente; propriedade só com comprovação do registrador.';

alter table public.monitored_sites
  add column if not exists domain_id uuid references public.domains (id),
  add column if not exists platform text,
  add column if not exists hosting_provider text,
  add column if not exists builder_template text,
  add column if not exists publication_status text not null default 'publicado'
    check (publication_status in ('rascunho','preview','publicado','pausado')),
  add column if not exists notes text;

-- ------------------------------------------------- portal: leitura segura
-- Uma única leitura agregada com colunas seguras. Manipular ID/URL não
-- muda o client_id: ele vem do vínculo ativo da sessão, nunca do pedido.
create or replace function public.portal_dashboard()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_client_id uuid := public.current_portal_client_id();
  v_user public.client_portal_users;
  v_result jsonb;
begin
  if v_client_id is null then
    raise exception 'Acesso ao portal não autorizado.';
  end if;
  select * into v_user from public.client_portal_users
  where id = public.current_portal_user_id();
  update public.client_portal_users set last_seen_at = now()
  where id = v_user.id;

  select jsonb_build_object(
    'portalUser', jsonb_build_object(
      'id', v_user.id, 'email', v_user.email,
      'displayName', v_user.display_name),
    'client', (
      select jsonb_build_object(
        'id', c.id, 'companyName', c.company_name,
        'contactName', c.contact_name, 'email', c.email, 'phone', c.phone,
        'address', c.address, 'city', c.city, 'state', c.state,
        'country', c.country)
      from public.clients c
      where c.id = v_client_id and c.deleted_at is null),
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'product', p.product,
        'status', p.status, 'priority', p.priority,
        'startsOn', p.starts_on, 'dueOn', p.due_on,
        'productionUrl', p.production_url, 'previewUrl', p.preview_url,
        'deliveredAt', p.delivered_at, 'updatedAt', p.updated_at)
        order by p.updated_at desc)
      from public.projects p
      where p.client_id = v_client_id and p.portal_visible), '[]'::jsonb),
    'deliverables', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'projectId', d.project_id, 'title', d.title,
        'description', d.description, 'version', d.version,
        'status', d.status, 'url', d.url, 'dueOn', d.due_on,
        'decisionComment', d.decision_comment,
        'decidedAt', d.decided_at, 'createdAt', d.created_at)
        order by d.created_at desc)
      from public.deliverables d
      join public.projects p on p.id = d.project_id
      where d.client_id = v_client_id and d.portal_visible
        and p.portal_visible), '[]'::jsonb),
    'contracts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'status', c.status, 'services', c.services,
        'totalAmount', c.total_amount, 'currency', c.currency,
        'paymentMethod', c.payment_method, 'installments', c.installments,
        'startsOn', c.starts_on, 'endsOn', c.ends_on,
        'createdAt', c.created_at)
        order by c.created_at desc)
      from public.contracts c
      where c.client_id = v_client_id and c.portal_visible), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pay.id, 'contractId', pay.contract_id,
        'installmentNumber', pay.installment_number,
        'installments', pay.installments, 'amount', pay.amount,
        'currency', pay.currency, 'method', pay.method,
        'gateway', pay.gateway, 'paymentLink', pay.payment_link,
        'status', pay.status, 'dueDate', pay.due_date,
        'paidAt', pay.paid_at)
        order by pay.due_date nulls last, pay.created_at)
      from public.payments pay
      where pay.client_id = v_client_id and pay.portal_visible), '[]'::jsonb),
    'tickets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'number', t.number, 'projectId', t.project_id,
        'serviceLabel', t.service_label, 'category', t.category,
        'priority', t.priority, 'status', t.status,
        'subject', t.subject, 'description', t.description,
        'slaDueAt', t.sla_due_at, 'resolution', t.resolution,
        'createdAt', t.created_at,
        'messages', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', m.id, 'body', m.body,
            'fromClient', m.author_profile is null,
            'createdAt', m.created_at) order by m.created_at)
          from public.support_messages m
          where m.ticket_id = t.id and m.is_internal = false), '[]'::jsonb))
        order by t.created_at desc)
      from public.support_tickets t
      where t.client_id = v_client_id and t.deleted_at is null), '[]'::jsonb),
    'documents', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', doc.id, 'title', doc.title, 'category', doc.category,
        'description', doc.description,
        'currentVersion', doc.current_version,
        'projectId', doc.project_id, 'contractId', doc.contract_id,
        'createdAt', doc.created_at, 'updatedAt', doc.updated_at)
        order by doc.updated_at desc)
      from public.documents doc
      where doc.client_id = v_client_id and doc.portal_visible
        and doc.sensitivity = 'normal' and doc.deleted_at is null
        and doc.current_version >= 1), '[]'::jsonb),
    'domains', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'domain', d.domain, 'status', d.status,
        'expiresAt', d.expires_at, 'autoRenew', d.auto_renew)
        order by d.expires_at nulls last)
      from public.domains d
      where d.client_id = v_client_id and d.portal_visible
        and d.deleted_at is null), '[]'::jsonb),
    'sites', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'url', s.url,
        'publicationStatus', s.publication_status,
        'lastStatus', s.last_status, 'lastCheckedAt', s.last_checked_at,
        'sslExpiresAt', s.ssl_expires_at)
        order by s.name)
      from public.monitored_sites s
      where s.client_id = v_client_id and s.portal_visible
        and s.deleted_at is null), '[]'::jsonb)
  ) into v_result;
  return v_result;
end; $$;
revoke all on function public.portal_dashboard() from public;
grant execute on function public.portal_dashboard() to authenticated;

create or replace function public.portal_decide_deliverable(
  p_deliverable_id uuid, p_decision text, p_comment text default null
) returns public.deliverables
language plpgsql security definer set search_path = public as $$
declare
  v_client_id uuid := public.current_portal_client_id();
  v_deliverable public.deliverables;
begin
  if v_client_id is null then raise exception 'Acesso ao portal não autorizado.'; end if;
  if p_decision not in ('aprovado','alteracao_solicitada','rejeitado') then
    raise exception 'Decisão inválida.';
  end if;
  if p_decision <> 'aprovado'
     and coalesce(trim(p_comment), '') = '' then
    raise exception 'Comente o motivo da alteração/rejeição.';
  end if;
  select d.* into v_deliverable
  from public.deliverables d
  join public.projects p on p.id = d.project_id
  where d.id = p_deliverable_id and d.client_id = v_client_id
    and d.portal_visible and p.portal_visible
  for update of d;
  if v_deliverable.id is null then raise exception 'Entrega não encontrada.'; end if;
  if v_deliverable.status <> 'em_revisao' then
    raise exception 'Esta entrega não está aguardando decisão.';
  end if;
  update public.deliverables
  set status = p_decision, decision_comment = nullif(trim(p_comment), ''),
      decided_at = now(), decided_by = null
  where id = p_deliverable_id
  returning * into v_deliverable;
  insert into public.approval_decisions
    (deliverable_id, decision, comment, actor_profile)
  values (p_deliverable_id, p_decision, nullif(trim(p_comment), ''), null);
  perform public.portal_audit('deliverable_decided', 'deliverables',
    p_deliverable_id::text, jsonb_build_object('decision', p_decision));
  return v_deliverable;
end; $$;
revoke all on function public.portal_decide_deliverable(uuid, text, text)
  from public;
grant execute on function public.portal_decide_deliverable(uuid, text, text)
  to authenticated;

create or replace function public.portal_create_ticket(
  p_subject text, p_description text, p_category text default 'suporte',
  p_priority text default 'normal', p_project_id uuid default null
) returns public.support_tickets
language plpgsql security definer set search_path = public as $$
declare
  v_client_id uuid := public.current_portal_client_id();
  v_ticket public.support_tickets;
  v_hours integer;
begin
  if v_client_id is null then raise exception 'Acesso ao portal não autorizado.'; end if;
  if coalesce(trim(p_subject), '') = '' then
    raise exception 'Informe o assunto do chamado.';
  end if;
  if p_category not in ('suporte','alteracao','duvida','financeiro','comercial','outro') then
    raise exception 'Categoria inválida.';
  end if;
  if p_priority not in ('baixa','normal','alta','critica') then
    raise exception 'Prioridade inválida.';
  end if;
  if p_project_id is not null and not exists (
    select 1 from public.projects
    where id = p_project_id and client_id = v_client_id and portal_visible
  ) then
    raise exception 'Projeto não encontrado.';
  end if;
  select hours into v_hours from public.support_sla_policies
  where priority = p_priority;
  insert into public.support_tickets
    (client_id, project_id, category, priority, subject, description,
     sla_due_at, created_by)
  values (v_client_id, p_project_id, p_category, p_priority,
          trim(p_subject), nullif(trim(p_description), ''),
          now() + make_interval(hours => coalesce(v_hours, 72)), null)
  returning * into v_ticket;
  perform public.portal_audit('ticket_created', 'support_tickets',
    v_ticket.id::text, jsonb_build_object('number', v_ticket.number));
  return v_ticket;
end; $$;
revoke all on function public.portal_create_ticket(text, text, text, text, uuid)
  from public;
grant execute on function public.portal_create_ticket(text, text, text, text, uuid)
  to authenticated;

create or replace function public.portal_add_ticket_message(
  p_ticket_id uuid, p_body text
) returns public.support_messages
language plpgsql security definer set search_path = public as $$
declare
  v_client_id uuid := public.current_portal_client_id();
  v_message public.support_messages;
begin
  if v_client_id is null then raise exception 'Acesso ao portal não autorizado.'; end if;
  if coalesce(trim(p_body), '') = '' then raise exception 'Escreva a mensagem.'; end if;
  if not exists (
    select 1 from public.support_tickets
    where id = p_ticket_id and client_id = v_client_id and deleted_at is null
      and status not in ('fechado','cancelado')
  ) then
    raise exception 'Chamado não encontrado ou já encerrado.';
  end if;
  insert into public.support_messages
    (ticket_id, author_profile, body, is_internal)
  values (p_ticket_id, null, trim(p_body), false)
  returning * into v_message;
  update public.support_tickets set status = 'aberto'
  where id = p_ticket_id and status = 'aguardando_cliente';
  perform public.portal_audit('ticket_message', 'support_tickets',
    p_ticket_id::text, '{}'::jsonb);
  return v_message;
end; $$;
revoke all on function public.portal_add_ticket_message(uuid, text) from public;
grant execute on function public.portal_add_ticket_message(uuid, text)
  to authenticated;

-- Cadastro editável pelo cliente: só contato/endereço. Empresa, documento,
-- status e notas internas nunca mudam pelo portal.
create or replace function public.portal_update_client_profile(
  p_contact_name text, p_phone text, p_address text,
  p_city text, p_state text
) returns void language plpgsql security definer set search_path = public as $$
declare v_client_id uuid := public.current_portal_client_id();
begin
  if v_client_id is null then raise exception 'Acesso ao portal não autorizado.'; end if;
  update public.clients
  set contact_name = nullif(trim(p_contact_name), ''),
      phone = nullif(trim(p_phone), ''),
      address = nullif(trim(p_address), ''),
      city = nullif(trim(p_city), ''),
      state = nullif(upper(trim(p_state)), '')
  where id = v_client_id and deleted_at is null;
  perform public.portal_audit('client_profile_updated', 'clients',
    v_client_id::text, '{}'::jsonb);
end; $$;
revoke all on function public.portal_update_client_profile(text, text, text, text, text)
  from public;
grant execute on function public.portal_update_client_profile(text, text, text, text, text)
  to authenticated;

-- ------------------------------------------------- documentos: acesso
create or replace function public.document_folder_chain(p_folder_id uuid)
returns table (folder_id uuid) language sql stable
security definer set search_path = public as $$
  with recursive chain as (
    select id, parent_id from public.document_folders where id = p_folder_id
    union all
    select f.id, f.parent_id from public.document_folders f
    join chain c on c.parent_id = f.id
  )
  select id from chain;
$$;

create or replace function public.document_can_access(
  p_document_id uuid, p_action text default 'view'
) returns boolean language plpgsql stable
security definer set search_path = public as $$
declare
  v_doc public.documents;
  v_has_explicit boolean;
  v_allowed boolean;
begin
  select * into v_doc from public.documents where id = p_document_id;
  if v_doc.id is null or v_doc.deleted_at is not null then return false; end if;
  if public.is_admin_master() then return true; end if;

  select exists (
    select 1 from public.document_permissions dp
    where dp.document_id = v_doc.id
       or dp.folder_id in (
         select folder_id from public.document_folder_chain(v_doc.folder_id))
  ) into v_has_explicit;

  if public.is_portal_user() then
    if v_doc.client_id is distinct from public.current_portal_client_id()
       or not v_doc.portal_visible or v_doc.sensitivity <> 'normal' then
      return false;
    end if;
    if p_action <> 'view' then return false; end if;
    if not v_has_explicit then return true; end if;
    select coalesce(bool_or(dp.can_view), false) into v_allowed
    from public.document_permissions dp
    where (dp.document_id = v_doc.id
       or dp.folder_id in (
         select folder_id from public.document_folder_chain(v_doc.folder_id)))
      and dp.portal_client_id = public.current_portal_client_id();
    return coalesce(v_allowed, false);
  end if;

  if not public.has_permission('documentos',
      case p_action when 'view' then 'view'
                    when 'share' then 'edit'
                    else 'edit' end) then
    return false;
  end if;
  if not v_has_explicit then return true; end if;
  select coalesce(bool_or(
    case p_action when 'view' then dp.can_view
                  when 'share' then dp.can_share
                  else dp.can_edit end), false)
  into v_allowed
  from public.document_permissions dp
  where (dp.document_id = v_doc.id
     or dp.folder_id in (
       select folder_id from public.document_folder_chain(v_doc.folder_id)))
    and (dp.profile_id = auth.uid() or dp.role = public.current_role());
  return coalesce(v_allowed, false);
end; $$;
revoke all on function public.document_folder_chain(uuid),
  public.document_can_access(uuid, text) from public;
grant execute on function public.document_folder_chain(uuid),
  public.document_can_access(uuid, text) to authenticated;

create or replace function public.document_storage_can_access(
  p_path text, p_action text default 'view'
) returns boolean language sql stable
security definer set search_path = public as $$
  select exists (
    select 1 from public.document_versions v
    where v.storage_path = p_path and v.status = 'pronto'
      and public.document_can_access(v.document_id, p_action)
  );
$$;
create or replace function public.document_storage_can_upload(p_path text)
returns boolean language plpgsql stable
security definer set search_path = public as $$
declare v_version public.document_versions; v_doc public.documents;
begin
  select * into v_version from public.document_versions
  where storage_path = p_path and status = 'pendente';
  if v_version.id is null then return false; end if;
  select * into v_doc from public.documents where id = v_version.document_id;
  if v_doc.id is null or v_doc.deleted_at is not null then return false; end if;
  if public.is_portal_user() then
    return v_doc.client_id = public.current_portal_client_id()
      and v_version.uploaded_by_portal_user_id
          = public.current_portal_user_id();
  end if;
  return public.has_permission('documentos','create')
    and v_version.uploaded_by = auth.uid();
end; $$;
revoke all on function public.document_storage_can_access(text, text),
  public.document_storage_can_upload(text) from public;
grant execute on function public.document_storage_can_access(text, text),
  public.document_storage_can_upload(text) to authenticated;

-- Compartilhamento temporário: token bruto hasheado no banco, expiração
-- e teto de downloads conferidos e incrementados atomicamente.
create or replace function public.resolve_document_share(p_token text)
returns table (
  document_id uuid, version_id uuid, storage_path text,
  original_name text, mime_type text, title text, expires_at timestamptz
) language plpgsql security definer set search_path = public as $$
declare
  v_link public.document_share_links;
  v_hash text;
begin
  if p_token is null or length(p_token) < 32 then
    raise exception 'Link inválido ou expirado.';
  end if;
  v_hash := encode(digest(p_token, 'sha256'), 'hex');
  select l.* into v_link
  from public.document_share_links l
  join public.document_share_link_tokens t on t.share_link_id = l.id
  where t.token_hash = v_hash
  for update of l;
  if v_link.id is null or v_link.revoked_at is not null
     or v_link.expires_at <= now()
     or (v_link.max_downloads is not null
         and v_link.download_count >= v_link.max_downloads) then
    raise exception 'Link inválido ou expirado.';
  end if;
  update public.document_share_links
  set download_count = download_count + 1 where id = v_link.id;
  insert into public.document_access_logs
    (document_id, share_link_id, action)
  values (v_link.document_id, v_link.id, 'download');
  return query
    select d.id, v.id, v.storage_path, v.original_name, v.mime_type,
           d.title, v_link.expires_at
    from public.documents d
    join public.document_versions v
      on v.document_id = d.id and v.version = d.current_version
     and v.status = 'pronto'
    where d.id = v_link.document_id and d.deleted_at is null;
  if not found then raise exception 'Documento indisponível.'; end if;
end; $$;
revoke all on function public.resolve_document_share(text) from public;
grant execute on function public.resolve_document_share(text)
  to anon, authenticated;

-- ------------------------------------------------- NFC/QR: criar/resolver
create or replace function public.create_dynamic_link(
  p_code text, p_kind text, p_label text, p_destination_url text,
  p_client_id uuid default null, p_merchant_id uuid default null,
  p_inventory_unit_id uuid default null, p_notes text default null,
  p_delivered boolean default false
) returns public.dynamic_links
language plpgsql security definer set search_path = public as $$
declare
  v_link public.dynamic_links;
  v_unit public.inventory_units;
begin
  if not public.has_permission('produtos','create') then
    raise exception 'Sem permissão para criar placa/QR.';
  end if;
  if p_kind not in ('nfc','qr','ambos') then
    raise exception 'Tipo inválido.';
  end if;
  if p_destination_url !~ '^https://' then
    raise exception 'Destino precisa ser https.';
  end if;
  insert into public.dynamic_links
    (code, kind, label, client_id, merchant_id, inventory_unit_id,
     destination_url, notes, delivered_at, created_by)
  values (lower(trim(p_code)), p_kind, trim(p_label), p_client_id,
          p_merchant_id, p_inventory_unit_id, p_destination_url,
          nullif(trim(p_notes), ''),
          case when p_delivered then now() end, auth.uid())
  returning * into v_link;

  if p_inventory_unit_id is not null then
    select * into v_unit from public.inventory_units
    where id = p_inventory_unit_id for update;
    if v_unit.id is null then raise exception 'Unidade de estoque não encontrada.'; end if;
    if v_unit.status not in ('em_estoque','reservado') then
      raise exception 'Esta unidade não está disponível para vincular.';
    end if;
    insert into public.inventory_movements
      (product_id, unit_id, movement_type, quantity, actor_profile, note,
       idempotency_key)
    values (v_unit.product_id, v_unit.id, 'instalacao', 1, auth.uid(),
            'Baixa ao vincular placa/QR dinâmico ' || v_link.code,
            'dynamic-link:' || v_link.id::text)
    on conflict (idempotency_key) do nothing;
    update public.inventory_units
    set status = 'instalado', client_id = coalesce(p_client_id, client_id),
        installed_at = coalesce(installed_at, now())
    where id = v_unit.id;
    insert into public.dynamic_link_history
      (dynamic_link_id, action, actor_profile)
    values (v_link.id, 'linked_stock', auth.uid());
  end if;

  insert into public.dynamic_link_history
    (dynamic_link_id, action, new_destination, new_status, actor_profile)
  values (v_link.id, 'created', v_link.destination_url, v_link.status,
          auth.uid());
  return v_link;
end; $$;
revoke all on function public.create_dynamic_link(
  text, text, text, text, uuid, uuid, uuid, text, boolean) from public;
grant execute on function public.create_dynamic_link(
  text, text, text, text, uuid, uuid, uuid, text, boolean) to authenticated;

create or replace function public.update_dynamic_link(
  p_id uuid, p_destination_url text default null,
  p_status text default null, p_label text default null,
  p_notes text default null
) returns public.dynamic_links
language plpgsql security definer set search_path = public as $$
declare
  v_old public.dynamic_links;
  v_new public.dynamic_links;
begin
  if not public.has_permission('produtos','edit') then
    raise exception 'Sem permissão para editar placa/QR.';
  end if;
  select * into v_old from public.dynamic_links where id = p_id for update;
  if v_old.id is null then raise exception 'Placa/QR não encontrado.'; end if;
  if p_destination_url is not null and p_destination_url !~ '^https://' then
    raise exception 'Destino precisa ser https.';
  end if;
  if p_status is not null
     and p_status not in ('active','paused','archived') then
    raise exception 'Status inválido.';
  end if;
  update public.dynamic_links
  set destination_url = coalesce(p_destination_url, destination_url),
      status = coalesce(p_status, status),
      label = coalesce(nullif(trim(p_label), ''), label),
      notes = case when p_notes is null then notes
                   else nullif(trim(p_notes), '') end
  where id = p_id
  returning * into v_new;
  if v_new.destination_url <> v_old.destination_url then
    insert into public.dynamic_link_history
      (dynamic_link_id, action, previous_destination, new_destination,
       actor_profile)
    values (p_id, 'destination_changed', v_old.destination_url,
            v_new.destination_url, auth.uid());
  end if;
  if v_new.status <> v_old.status then
    insert into public.dynamic_link_history
      (dynamic_link_id, action, previous_status, new_status, actor_profile)
    values (p_id, 'status_changed', v_old.status, v_new.status, auth.uid());
  end if;
  return v_new;
end; $$;
revoke all on function public.update_dynamic_link(uuid, text, text, text, text)
  from public;
grant execute on function public.update_dynamic_link(uuid, text, text, text, text)
  to authenticated;

-- Redirecionamento público: conta acesso agregado, sem identidade/IP.
create or replace function public.resolve_dynamic_link(p_code text)
returns table (destination_url text, status text, label text)
language plpgsql security definer set search_path = public as $$
declare v_link public.dynamic_links;
begin
  select * into v_link from public.dynamic_links
  where code = lower(trim(p_code)) for update;
  if v_link.id is null then return; end if;
  if v_link.status = 'active' then
    update public.dynamic_links
    set access_count = access_count + 1, last_access_at = now()
    where id = v_link.id;
    insert into public.dynamic_link_access_daily
      (dynamic_link_id, access_day, access_count, last_access_at)
    values (v_link.id,
            (now() at time zone 'America/Sao_Paulo')::date, 1, now())
    on conflict (dynamic_link_id, access_day) do update
      set access_count = public.dynamic_link_access_daily.access_count + 1,
          last_access_at = now();
  end if;
  return query select v_link.destination_url, v_link.status, v_link.label;
end; $$;
revoke all on function public.resolve_dynamic_link(text) from public;
grant execute on function public.resolve_dynamic_link(text)
  to anon, authenticated;

create or replace function public.document_folder_can_access(p_folder_id uuid)
returns boolean language plpgsql stable
security definer set search_path = public as $$
declare v_folder public.document_folders; v_has_explicit boolean;
begin
  select * into v_folder from public.document_folders where id = p_folder_id;
  if v_folder.id is null or v_folder.deleted_at is not null then
    return false;
  end if;
  if public.is_admin_master() then return true; end if;
  select exists (
    select 1 from public.document_permissions dp
    where dp.folder_id in (
      select folder_id from public.document_folder_chain(p_folder_id))
  ) into v_has_explicit;
  if public.is_portal_user() then
    if v_folder.client_id is distinct from public.current_portal_client_id()
       or not v_folder.portal_visible or v_folder.sensitivity <> 'normal' then
      return false;
    end if;
    if not v_has_explicit then return true; end if;
    return exists (
      select 1 from public.document_permissions dp
      where dp.folder_id in (
          select folder_id from public.document_folder_chain(p_folder_id))
        and dp.portal_client_id = public.current_portal_client_id()
        and dp.can_view);
  end if;
  if not public.has_permission('documentos','view') then return false; end if;
  if not v_has_explicit then return true; end if;
  return exists (
    select 1 from public.document_permissions dp
    where dp.folder_id in (
        select folder_id from public.document_folder_chain(p_folder_id))
      and (dp.profile_id = auth.uid() or dp.role = public.current_role())
      and dp.can_view);
end; $$;
revoke all on function public.document_folder_can_access(uuid) from public;
grant execute on function public.document_folder_can_access(uuid)
  to authenticated;

-- ------------------------------------------------- RLS
alter table public.client_portal_users enable row level security;
alter table public.client_portal_invites enable row level security;
alter table public.client_portal_invite_tokens enable row level security;
alter table public.portal_access_logs enable row level security;
alter table public.document_folders enable row level security;
alter table public.documents enable row level security;
alter table public.document_versions enable row level security;
alter table public.document_permissions enable row level security;
alter table public.document_share_links enable row level security;
alter table public.document_share_link_tokens enable row level security;
alter table public.document_access_logs enable row level security;
alter table public.vault_items enable row level security;
alter table public.vault_secrets enable row level security;
alter table public.dynamic_links enable row level security;
alter table public.dynamic_link_history enable row level security;
alter table public.dynamic_link_access_daily enable row level security;
alter table public.google_business_connections enable row level security;
alter table public.google_business_tokens enable row level security;
alter table public.google_oauth_states enable row level security;
alter table public.google_reviews enable row level security;

drop policy if exists client_portal_users_select on public.client_portal_users;
create policy client_portal_users_select on public.client_portal_users
  for select to authenticated using (
    public.has_permission('portal','view') or auth_user_id = auth.uid());
drop policy if exists client_portal_users_update on public.client_portal_users;
create policy client_portal_users_update on public.client_portal_users
  for update to authenticated
  using (public.has_permission('portal','edit'))
  with check (public.has_permission('portal','edit'));
-- Sem insert/delete direto: vínculo nasce só do aceite do convite.

drop policy if exists client_portal_invites_select on public.client_portal_invites;
create policy client_portal_invites_select on public.client_portal_invites
  for select to authenticated using (public.has_permission('portal','view'));
drop policy if exists client_portal_invites_insert on public.client_portal_invites;
create policy client_portal_invites_insert on public.client_portal_invites
  for insert to authenticated
  with check (public.has_permission('portal','create'));
drop policy if exists client_portal_invites_update on public.client_portal_invites;
create policy client_portal_invites_update on public.client_portal_invites
  for update to authenticated
  using (public.has_permission('portal','edit'))
  with check (public.has_permission('portal','edit'));
-- client_portal_invite_tokens: nenhuma policy (hash invisível no cliente).

drop policy if exists portal_access_logs_select on public.portal_access_logs;
create policy portal_access_logs_select on public.portal_access_logs
  for select to authenticated using (
    public.has_permission('portal','view')
    or portal_user_id = public.current_portal_user_id());

drop policy if exists document_folders_select on public.document_folders;
create policy document_folders_select on public.document_folders
  for select to authenticated
  using (public.document_folder_can_access(id));
drop policy if exists document_folders_insert on public.document_folders;
create policy document_folders_insert on public.document_folders
  for insert to authenticated
  with check (public.has_permission('documentos','create'));
drop policy if exists document_folders_update on public.document_folders;
create policy document_folders_update on public.document_folders
  for update to authenticated
  using (public.has_permission('documentos','edit')
         and public.document_folder_can_access(id))
  with check (public.has_permission('documentos','edit'));

drop policy if exists documents_select on public.documents;
create policy documents_select on public.documents
  for select to authenticated using (public.document_can_access(id, 'view'));
drop policy if exists documents_insert on public.documents;
create policy documents_insert on public.documents
  for insert to authenticated with check (
    public.has_permission('documentos','create')
    or (public.is_portal_user()
        and client_id = public.current_portal_client_id()
        and portal_visible and sensitivity = 'normal'
        and uploaded_by_portal_user_id = public.current_portal_user_id()));
drop policy if exists documents_update on public.documents;
create policy documents_update on public.documents
  for update to authenticated
  using (public.has_permission('documentos','edit')
         and public.document_can_access(id, 'edit'))
  with check (public.has_permission('documentos','edit'));

drop policy if exists document_versions_select on public.document_versions;
create policy document_versions_select on public.document_versions
  for select to authenticated
  using (public.document_can_access(document_id, 'view'));
drop policy if exists document_versions_insert on public.document_versions;
create policy document_versions_insert on public.document_versions
  for insert to authenticated with check (
    (public.has_permission('documentos','create')
      and uploaded_by = auth.uid())
    or (public.is_portal_user()
      and uploaded_by_portal_user_id = public.current_portal_user_id()
      and exists (select 1 from public.documents d
                  where d.id = document_id
                    and d.client_id = public.current_portal_client_id())));
drop policy if exists document_versions_update on public.document_versions;
create policy document_versions_update on public.document_versions
  for update to authenticated
  using (public.has_permission('documentos','edit')
         and public.document_can_access(document_id, 'edit'))
  with check (public.has_permission('documentos','edit'));

drop policy if exists document_permissions_select on public.document_permissions;
create policy document_permissions_select on public.document_permissions
  for select to authenticated
  using (public.has_permission('documentos','view'));
drop policy if exists document_permissions_write on public.document_permissions;
create policy document_permissions_write on public.document_permissions
  for all to authenticated
  using (public.has_permission('documentos','edit'))
  with check (public.has_permission('documentos','edit'));

drop policy if exists document_share_links_select on public.document_share_links;
create policy document_share_links_select on public.document_share_links
  for select to authenticated
  using (public.has_permission('documentos','view')
         and public.document_can_access(document_id, 'view'));
drop policy if exists document_share_links_insert on public.document_share_links;
create policy document_share_links_insert on public.document_share_links
  for insert to authenticated
  with check (public.has_permission('documentos','edit')
              and public.document_can_access(document_id, 'share'));
drop policy if exists document_share_links_update on public.document_share_links;
create policy document_share_links_update on public.document_share_links
  for update to authenticated
  using (public.has_permission('documentos','edit')
         and public.document_can_access(document_id, 'share'))
  with check (public.has_permission('documentos','edit'));
-- document_share_link_tokens: nenhuma policy (hash invisível no cliente).

drop policy if exists document_access_logs_select on public.document_access_logs;
create policy document_access_logs_select on public.document_access_logs
  for select to authenticated
  using (public.has_permission('documentos','view')
         and (document_id is null
              or public.document_can_access(document_id, 'view')));
drop policy if exists document_access_logs_insert on public.document_access_logs;
create policy document_access_logs_insert on public.document_access_logs
  for insert to authenticated with check (
    actor_profile = auth.uid()
    or portal_user_id = public.current_portal_user_id());

-- Cofre: metadado só para documentos.admin (sócios ADM Master no padrão);
-- vault_secrets sem nenhuma policy para authenticated.
drop policy if exists vault_items_all on public.vault_items;
create policy vault_items_all on public.vault_items
  for all to authenticated
  using (public.has_permission('documentos','admin'))
  with check (public.has_permission('documentos','admin'));

drop policy if exists dynamic_links_select on public.dynamic_links;
create policy dynamic_links_select on public.dynamic_links
  for select to authenticated using (public.has_permission('produtos','view'));
-- Escrita só pelas RPCs (histórico e baixa de estoque sempre juntos).
drop policy if exists dynamic_link_history_select on public.dynamic_link_history;
create policy dynamic_link_history_select on public.dynamic_link_history
  for select to authenticated using (public.has_permission('produtos','view'));
drop policy if exists dynamic_link_access_daily_select
  on public.dynamic_link_access_daily;
create policy dynamic_link_access_daily_select
  on public.dynamic_link_access_daily
  for select to authenticated using (public.has_permission('produtos','view'));

drop policy if exists google_business_connections_select
  on public.google_business_connections;
create policy google_business_connections_select
  on public.google_business_connections
  for select to authenticated using (public.has_permission('produtos','view'));
drop policy if exists google_business_connections_insert
  on public.google_business_connections;
create policy google_business_connections_insert
  on public.google_business_connections
  for insert to authenticated
  with check (public.has_permission('produtos','create'));
drop policy if exists google_business_connections_update
  on public.google_business_connections;
create policy google_business_connections_update
  on public.google_business_connections
  for update to authenticated
  using (public.has_permission('produtos','edit'))
  with check (public.has_permission('produtos','edit'));
-- google_business_tokens/google_oauth_states: nenhuma policy no cliente.

drop policy if exists google_reviews_select on public.google_reviews;
create policy google_reviews_select on public.google_reviews
  for select to authenticated using (public.has_permission('produtos','view'));
drop policy if exists google_reviews_update on public.google_reviews;
create policy google_reviews_update on public.google_reviews
  for update to authenticated
  using (public.has_permission('produtos','edit'))
  with check (public.has_permission('produtos','edit'));

-- Sites/domínios também pela permissão de Produtos (sem remover as
-- policies existentes de Projetos/Automações).
drop policy if exists domains_produtos_select on public.domains;
create policy domains_produtos_select on public.domains
  for select to authenticated using (public.has_permission('produtos','view'));
drop policy if exists domains_produtos_insert on public.domains;
create policy domains_produtos_insert on public.domains
  for insert to authenticated
  with check (public.has_permission('produtos','create'));
drop policy if exists domains_produtos_update on public.domains;
create policy domains_produtos_update on public.domains
  for update to authenticated
  using (public.has_permission('produtos','edit'))
  with check (public.has_permission('produtos','edit'));
drop policy if exists monitored_sites_produtos_select on public.monitored_sites;
create policy monitored_sites_produtos_select on public.monitored_sites
  for select to authenticated using (public.has_permission('produtos','view'));
drop policy if exists monitored_sites_produtos_insert on public.monitored_sites;
create policy monitored_sites_produtos_insert on public.monitored_sites
  for insert to authenticated
  with check (public.has_permission('produtos','create'));
drop policy if exists monitored_sites_produtos_update on public.monitored_sites;
create policy monitored_sites_produtos_update on public.monitored_sites
  for update to authenticated
  using (public.has_permission('produtos','edit'))
  with check (public.has_permission('produtos','edit'));

-- Storage privado: upload só na versão pendente do próprio usuário;
-- leitura só de versão pronta com acesso ao documento.
drop policy if exists client_documents_insert on storage.objects;
create policy client_documents_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'client-documents'
    and public.document_storage_can_upload(name));
drop policy if exists client_documents_select on storage.objects;
create policy client_documents_select on storage.objects
  for select to authenticated using (
    bucket_id = 'client-documents'
    and public.document_storage_can_access(name, 'view'));
drop policy if exists client_documents_update on storage.objects;
create policy client_documents_update on storage.objects
  for update to authenticated
  using (bucket_id = 'client-documents'
         and public.has_permission('documentos','edit')
         and public.document_storage_can_access(name, 'edit'))
  with check (bucket_id = 'client-documents'
              and public.has_permission('documentos','edit'));
drop policy if exists client_documents_delete on storage.objects;
create policy client_documents_delete on storage.objects
  for delete to authenticated using (
    bucket_id = 'client-documents'
    and public.has_permission('documentos','admin')
    and public.document_storage_can_access(name, 'edit'));

-- ------------------------------------------------- updated_at/auditoria
do $$
declare t text;
begin
  foreach t in array array[
    'client_portal_users','client_portal_invites','document_folders',
    'documents','document_versions','document_share_links','vault_items',
    'vault_secrets','google_business_connections','google_business_tokens',
    'google_reviews']
  loop
    if not exists (
      select 1 from pg_trigger
      where tgname = t || '_touch' and tgrelid = ('public.' || t)::regclass
    ) then
      execute format(
        'create trigger %I before update on public.%I
         for each row execute function public.touch_updated_at()',
        t || '_touch', t);
    end if;
  end loop;

  foreach t in array array[
    'client_portal_invites','document_folders','documents',
    'document_versions','document_permissions','document_share_links',
    'vault_items','google_business_connections','google_reviews']
  loop
    if not exists (
      select 1 from pg_trigger
      where tgname = t || '_audit' and tgrelid = ('public.' || t)::regclass
    ) then
      execute format(
        'create trigger %I after insert or update or delete on public.%I
         for each row execute function public.audit_change()',
        t || '_audit', t);
    end if;
  end loop;
end $$;

-- Índices em tabelas preexistentes só com tabela/coluna confirmadas
-- (lição da migration 035: nunca presumir nome de coluna).
do $$
begin
  if to_regclass('public.projects') is not null and exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'projects'
      and column_name = 'portal_visible') then
    execute 'create index if not exists projects_portal_client_idx
      on public.projects (client_id) where portal_visible';
  end if;
  if to_regclass('public.contracts') is not null and exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'contracts'
      and column_name = 'portal_visible') then
    execute 'create index if not exists contracts_portal_client_idx
      on public.contracts (client_id) where portal_visible';
  end if;
  if to_regclass('public.payments') is not null and exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'payments'
      and column_name = 'portal_visible') then
    execute 'create index if not exists payments_portal_client_idx
      on public.payments (client_id, due_date) where portal_visible';
  end if;
  if to_regclass('public.deliverables') is not null and exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'deliverables'
      and column_name = 'portal_visible') then
    execute 'create index if not exists deliverables_portal_client_idx
      on public.deliverables (client_id, status) where portal_visible';
  end if;
  if to_regclass('public.domains') is not null and exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'domains'
      and column_name = 'expires_at') then
    execute 'create index if not exists domains_expiry_idx
      on public.domains (expires_at) where deleted_at is null';
  end if;
  if to_regclass('public.monitored_sites') is not null and exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'monitored_sites'
      and column_name = 'domain_id') then
    execute 'create index if not exists monitored_sites_domain_idx
      on public.monitored_sites (domain_id) where domain_id is not null';
  end if;
end $$;

comment on table public.dynamic_link_access_daily is
  'Acessos agregados por dia (America/Sao_Paulo), sem IP nem identificação do visitante.';
comment on table public.google_reviews is
  'Avaliações reais sincronizadas da API oficial; rascunho local não é resposta publicada.';

commit;
