-- Próximo Lead: destinos finais salvos como destaques clicáveis
-- (Casa, Trabalho, Casa da avó…). Cada pessoa vê e gerencia só os seus;
-- endereço é dado pessoal, então nada é compartilhado nem vai ao GitHub.
create table if not exists public.saved_destinations (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  label text not null check (char_length(trim(label)) between 1 and 60),
  icon text not null default 'outro'
    check (icon in ('casa','trabalho','familia','academia','mercado','escola','igreja','outro')),
  address text not null default '' check (char_length(address) <= 300),
  latitude double precision check (latitude is null or latitude between -90 and 90),
  longitude double precision check (longitude is null or longitude between -180 and 180),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (char_length(trim(address)) > 0 or (latitude is not null and longitude is not null)),
  unique (profile_id, label)
);
comment on table public.saved_destinations is
  'Destinos finais salvos do Próximo Lead (destaques Casa/Trabalho/etc.), um conjunto por pessoa, RLS só do dono.';

alter table public.saved_destinations enable row level security;

drop policy if exists saved_destinations_own on public.saved_destinations;
create policy saved_destinations_own on public.saved_destinations
  for all to authenticated
  using (profile_id = auth.uid() and public.is_active_user())
  with check (profile_id = auth.uid() and public.is_active_user());

create index if not exists saved_destinations_profile_idx
  on public.saved_destinations (profile_id, created_at);
