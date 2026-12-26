-- 25/12/2026 — Studio: fábrica de mini apps + link inteligente.
-- Decisão de Pabllo: as duas frentes dentro da aba Studio existente,
-- sem aba nova. Mini app por nicho publicável em /app/<slug> com
-- registros salvos e gestão interna. Link inteligente em /link/<slug>
-- com concierge de qualificação por regras (IA generativa só quando
-- conectada: modo fica preparado, desligado), captura virando lead de
-- verdade no CRM (source = 'link_inteligente'), vitrine de ofertas com
-- detalhe, solicitação de agendamento e métricas de clique/conversão.
-- Leitura/escrita pública passa pelas rotas do servidor com service
-- role, filtrando status ativo. Nenhuma policy anon: registro de mini
-- app, lead capturado e métrica nunca são públicos.
-- ADITIVA, transacional e idempotente, sem apagar dados existentes.
-- BACKUP OBRIGATÓRIO ANTES: exportação manual. Ordem: 042 -> merge ->
-- deploy -> conferência. Reversão: revert do PR; tabelas aditivas ficam.

begin;

-- ------------------------------------------------ lead do link no CRM
alter table public.leads
  drop constraint if exists leads_source_check;
alter table public.leads
  add constraint leads_source_check
  check (source in ('google_maps','instagram','threads','facebook','google',
                    'manual','planilha','link_inteligente'));

-- ------------------------------------------------ mini apps
create table if not exists public.studio_mini_apps (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients (id) on delete set null,
  lead_id uuid references public.leads (id) on delete set null,
  template_key text not null,
  name text not null,
  business_name text not null,
  niche text,
  description text,
  slug text not null,
  status text not null default 'ativo' check (status in ('ativo','inativo')),
  config jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists studio_mini_apps_slug_idx
  on public.studio_mini_apps (slug);
create index if not exists studio_mini_apps_status_idx
  on public.studio_mini_apps (status, created_at desc);
create index if not exists studio_mini_apps_client_idx
  on public.studio_mini_apps (client_id) where client_id is not null;
comment on table public.studio_mini_apps is
  'Mini app por nicho gerado no Studio. Público em /app/<slug> quando ativo; gestão e registros só internos.';

create table if not exists public.studio_mini_app_entries (
  id uuid primary key default gen_random_uuid(),
  mini_app_id uuid not null
    references public.studio_mini_apps (id) on delete cascade,
  title text not null,
  data jsonb not null default '{}'::jsonb,
  amount numeric(14,2) check (amount is null or amount >= 0),
  status text not null default 'novo'
    check (status in ('novo','em_atendimento','concluido','arquivado')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists studio_mini_app_entries_app_idx
  on public.studio_mini_app_entries (mini_app_id, created_at desc);
comment on table public.studio_mini_app_entries is
  'Registros enviados pelo público do mini app, validados contra o modelo. Nunca listados publicamente.';

-- ------------------------------------------------ link inteligente
create table if not exists public.studio_smart_links (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients (id) on delete set null,
  lead_id uuid references public.leads (id) on delete set null,
  business_name text not null,
  niche text,
  headline text,
  description text,
  whatsapp text,
  email text,
  brand_color text check (brand_color is null or brand_color ~ '^#[0-9A-Fa-f]{6}$'),
  slug text not null,
  status text not null default 'ativo' check (status in ('ativo','inativo')),
  concierge jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists studio_smart_links_slug_idx
  on public.studio_smart_links (slug);
create index if not exists studio_smart_links_status_idx
  on public.studio_smart_links (status, created_at desc);
create index if not exists studio_smart_links_client_idx
  on public.studio_smart_links (client_id) where client_id is not null;
comment on table public.studio_smart_links is
  'Link na bio que converte: /link/<slug> com concierge por regras, captura p/ CRM, vitrine, agendamento e métricas.';

create table if not exists public.studio_smart_link_offers (
  id uuid primary key default gen_random_uuid(),
  smart_link_id uuid not null
    references public.studio_smart_links (id) on delete cascade,
  title text not null,
  description text,
  price numeric(14,2) check (price is null or price >= 0),
  cta_label text not null default 'Quero saber mais',
  cta_url text,
  tags text[] not null default '{}',
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists studio_smart_link_offers_link_idx
  on public.studio_smart_link_offers (smart_link_id, sort_order, created_at);
comment on table public.studio_smart_link_offers is
  'Vitrine do link inteligente. tags casam com as respostas do concierge p/ recomendação por regras.';

create table if not exists public.studio_smart_link_events (
  id uuid primary key default gen_random_uuid(),
  smart_link_id uuid not null
    references public.studio_smart_links (id) on delete cascade,
  event_type text not null
    check (event_type in ('view','click','lead','agendamento')),
  offer_id uuid references public.studio_smart_link_offers (id) on delete set null,
  button_key text,
  lead_id uuid references public.leads (id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists studio_smart_link_events_link_idx
  on public.studio_smart_link_events (smart_link_id, created_at desc);
create index if not exists studio_smart_link_events_type_idx
  on public.studio_smart_link_events (smart_link_id, event_type);
comment on table public.studio_smart_link_events is
  'Métricas reais do link inteligente: view, clique por oferta/botão, lead capturado e agendamento.';

create table if not exists public.studio_smart_link_appointments (
  id uuid primary key default gen_random_uuid(),
  smart_link_id uuid not null
    references public.studio_smart_links (id) on delete cascade,
  lead_id uuid references public.leads (id) on delete set null,
  name text not null,
  phone text not null,
  email text,
  preferred_date date,
  preferred_time text,
  note text,
  status text not null default 'pendente'
    check (status in ('pendente','confirmado','recusado')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists studio_smart_link_appointments_link_idx
  on public.studio_smart_link_appointments (smart_link_id, created_at desc);
comment on table public.studio_smart_link_appointments is
  'Solicitação de agendamento pelo link inteligente; confirmação é manual no Studio.';

-- ------------------------------------------------ RLS (módulo studio)
alter table public.studio_mini_apps enable row level security;
alter table public.studio_mini_app_entries enable row level security;
alter table public.studio_smart_links enable row level security;
alter table public.studio_smart_link_offers enable row level security;
alter table public.studio_smart_link_events enable row level security;
alter table public.studio_smart_link_appointments enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array[
    'studio_mini_apps', 'studio_mini_app_entries', 'studio_smart_links',
    'studio_smart_link_offers', 'studio_smart_link_events',
    'studio_smart_link_appointments'
  ] loop
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format(
      'create policy %I on public.%I for select to authenticated '
      'using (public.has_permission(''studio'',''view''))', t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated '
      'with check (public.has_permission(''studio'',''create''))', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format(
      'create policy %I on public.%I for update to authenticated '
      'using (public.has_permission(''studio'',''edit'')) '
      'with check (public.has_permission(''studio'',''edit''))', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated '
      'using (public.has_permission(''studio'',''delete''))', t || '_delete', t);
  end loop;
end $$;

-- ------------------------------------------------ updated_at
drop trigger if exists studio_mini_apps_touch on public.studio_mini_apps;
create trigger studio_mini_apps_touch
  before update on public.studio_mini_apps
  for each row execute function public.touch_updated_at();
drop trigger if exists studio_mini_app_entries_touch on public.studio_mini_app_entries;
create trigger studio_mini_app_entries_touch
  before update on public.studio_mini_app_entries
  for each row execute function public.touch_updated_at();
drop trigger if exists studio_smart_links_touch on public.studio_smart_links;
create trigger studio_smart_links_touch
  before update on public.studio_smart_links
  for each row execute function public.touch_updated_at();
drop trigger if exists studio_smart_link_offers_touch on public.studio_smart_link_offers;
create trigger studio_smart_link_offers_touch
  before update on public.studio_smart_link_offers
  for each row execute function public.touch_updated_at();
drop trigger if exists studio_smart_link_appointments_touch
  on public.studio_smart_link_appointments;
create trigger studio_smart_link_appointments_touch
  before update on public.studio_smart_link_appointments
  for each row execute function public.touch_updated_at();

commit;
