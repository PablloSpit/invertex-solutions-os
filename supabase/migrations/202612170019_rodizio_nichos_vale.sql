-- Busca programada das 07h (ordem de Pabllo, 2026-12-17): todas as fontes,
-- 30 leads de cada, São José dos Campos e Vale do Paraíba inteiro, com um
-- nicho diferente a cada dia. Rodízio de nichos em lista ordenada a partir
-- de rotation_start_date, voltando ao início; região Vale com cobertura das
-- 39 cidades na tarefa e cidade prioritária diária em rodízio.
-- RLS: as policies existentes de scheduled_searches (migration 001) já
-- cobrem a tabela inteira, inclusive as colunas novas — nenhuma policy nova.

alter table public.scheduled_searches
  add column if not exists niche_rotation text[] not null default '{}',
  add column if not exists region text not null default 'cidade',
  add column if not exists region_cities text[] not null default '{}',
  add column if not exists rotation_start_date date;

alter table public.scheduled_searches
  drop constraint if exists scheduled_searches_region_check;
alter table public.scheduled_searches
  add constraint scheduled_searches_region_check
  check (region in ('cidade', 'vale_do_paraiba'));

alter table public.scheduled_searches
  drop constraint if exists scheduled_searches_niche_rotation_check;
alter table public.scheduled_searches
  add constraint scheduled_searches_niche_rotation_check
  check (cardinality(niche_rotation) <= 60);

alter table public.scheduled_searches
  drop constraint if exists scheduled_searches_region_cities_check;
alter table public.scheduled_searches
  add constraint scheduled_searches_region_cities_check
  check (cardinality(region_cities) <= 100);

comment on column public.scheduled_searches.niche_rotation is
  'Nichos em rodízio diário (um por dia, na ordem, voltando ao início). Vazio = só niche.';
comment on column public.scheduled_searches.region is
  'cidade = só city; vale_do_paraiba = São José dos Campos e Vale inteiro (region_cities).';
comment on column public.scheduled_searches.region_cities is
  'Cidades da cobertura regional (Vale do Paraíba: 39 municípios).';
comment on column public.scheduled_searches.rotation_start_date is
  'Data-âncora do rodízio de nichos e da cidade prioritária (America/Sao_Paulo).';
