-- Google Connect OAuth real (29/12/2026): state de uso único para
-- Agenda, GA4, Search Console, Ads e Perfil da Empresa.
-- Aditivo e reversível: tabela nova sem policy de usuário (só servidor),
-- produto 'calendar' em google_resources e unicidade por conexão
-- (Pablo e Matheus podem conectar o mesmo recurso sem colidir).
begin;

create table if not exists public.google_connect_oauth_states (
  state_hash text primary key,
  connection_id uuid not null
    references public.external_connections (id) on delete cascade,
  profile_id uuid not null references public.profiles (id),
  provider text not null check (provider in (
    'google_calendar','google_ga4','google_search_console',
    'google_ads','google_business')),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.google_connect_oauth_states enable row level security;
comment on table public.google_connect_oauth_states is
  'State OAuth Google Connect (hash, uso único, 15 min). Sem policy: somente servidor.';

-- google_resources: aceitar agenda e unicidade por conexão.
alter table public.google_resources
  drop constraint if exists google_resources_product_check;
alter table public.google_resources
  add constraint google_resources_product_check check (product in (
    'calendar','ga4','search_console','business_profile','google_ads'));

alter table public.google_resources
  drop constraint if exists google_resources_product_external_id_key;
create unique index if not exists google_resources_connection_product_external_idx
  on public.google_resources (connection_id, product, external_id);

commit;
