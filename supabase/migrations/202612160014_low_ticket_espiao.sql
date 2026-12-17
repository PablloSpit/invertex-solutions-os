-- Low Ticket Espião: ofertas validadas da Biblioteca de Anúncios da Meta.
-- Busca pela fila da Muse (lote origin=low_ticket_espiao, tarefa
-- source=meta_ads_library); ofertas voltam para low_ticket_offers com
-- anti-duplicação por dedupe_key (link da página ou anunciante+nome),
-- histórico de atualizações, favoritos e ideias de produto.
alter table public.search_batches
  drop constraint if exists search_batches_origin_check;
alter table public.search_batches
  add constraint search_batches_origin_check
  check (origin in ('manual', 'programada', 'automatica_07h', 'nfc_buscar',
                    'otimizacao_buscar', 'low_ticket_espiao'));

alter table public.search_tasks
  drop constraint if exists search_tasks_source_check;
alter table public.search_tasks
  add constraint search_tasks_source_check
  check (source in ('google_maps', 'instagram', 'threads', 'facebook', 'google',
                    'meta_ads_library'));

comment on column public.search_batches.origin is
  'manual | programada | automatica_07h | nfc_buscar | otimizacao_buscar | low_ticket_espiao (Biblioteca de Anúncios da Meta).';

create table public.low_ticket_offers (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique,
  name text not null,
  niche text,
  subniche text,
  audience text,
  product_format text,
  funnel_format text,
  price numeric(10,2) check (price is null or price >= 0),
  promise text,
  days_active integer check (days_active is null or days_active >= 0),
  active_ads integer check (active_ads is null or active_ads >= 0),
  same_creative_count integer check (same_creative_count is null or same_creative_count >= 0),
  same_offer_advertisers integer check (same_offer_advertisers is null or same_offer_advertisers >= 0),
  score integer not null default 0 check (score between 0 and 10),
  advertiser text,
  page_url text,
  library_url text,
  screenshot_url text,
  full_screenshot_url text,
  batch_id uuid references public.search_batches (id),
  found_by uuid references public.profiles (id),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index low_ticket_offers_score_idx on public.low_ticket_offers (score desc, last_seen_at desc);
create index low_ticket_offers_niche_idx on public.low_ticket_offers (niche);

create table public.low_ticket_offer_history (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.low_ticket_offers (id) on delete cascade,
  days_active integer,
  active_ads integer,
  price numeric(10,2),
  score integer,
  recorded_at timestamptz not null default now()
);
create index low_ticket_history_offer_idx
  on public.low_ticket_offer_history (offer_id, recorded_at desc);

create table public.low_ticket_favorites (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.low_ticket_offers (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (offer_id, profile_id)
);

create table public.low_ticket_ideas (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid references public.low_ticket_offers (id) on delete set null,
  kind text check (kind in ('trocar_publico', 'trocar_angulo', 'trocar_formato', 'manual')),
  title text not null,
  audience text,
  promise text,
  suggested_price numeric(10,2) check (suggested_price is null or suggested_price >= 0),
  is_favorite boolean not null default false,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index low_ticket_ideas_fav_idx on public.low_ticket_ideas (is_favorite, created_at desc);

-- updated_at automático (mesma função das demais tabelas)
create trigger low_ticket_offers_touch before update on public.low_ticket_offers
  for each row execute function public.touch_updated_at();
create trigger low_ticket_ideas_touch before update on public.low_ticket_ideas
  for each row execute function public.touch_updated_at();

-- RLS: leitura usuário ativo; escrita papéis operacionais.
-- Favorito é pessoal: cada um só mexe no seu.
alter table public.low_ticket_offers enable row level security;
alter table public.low_ticket_offer_history enable row level security;
alter table public.low_ticket_favorites enable row level security;
alter table public.low_ticket_ideas enable row level security;

create policy low_ticket_offers_read on public.low_ticket_offers
  for select to authenticated using (public.is_active_user());
create policy low_ticket_offers_write on public.low_ticket_offers
  for all to authenticated
  using (public.has_role(array['admin_master','admin','comercial','criador_sites','atendimento']::public.app_role[]))
  with check (public.has_role(array['admin_master','admin','comercial','criador_sites','atendimento']::public.app_role[]));

create policy low_ticket_history_read on public.low_ticket_offer_history
  for select to authenticated using (public.is_active_user());
create policy low_ticket_history_write on public.low_ticket_offer_history
  for all to authenticated
  using (public.has_role(array['admin_master','admin','comercial','criador_sites','atendimento']::public.app_role[]))
  with check (public.has_role(array['admin_master','admin','comercial','criador_sites','atendimento']::public.app_role[]));

create policy low_ticket_favorites_own on public.low_ticket_favorites
  for all to authenticated
  using (profile_id = auth.uid() and public.is_active_user())
  with check (profile_id = auth.uid() and public.is_active_user());

create policy low_ticket_ideas_read on public.low_ticket_ideas
  for select to authenticated using (public.is_active_user());
create policy low_ticket_ideas_write on public.low_ticket_ideas
  for all to authenticated
  using (public.has_role(array['admin_master','admin','comercial','criador_sites','atendimento']::public.app_role[]))
  with check (public.has_role(array['admin_master','admin','comercial','criador_sites','atendimento']::public.app_role[]));
