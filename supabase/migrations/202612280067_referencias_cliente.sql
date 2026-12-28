create table if not exists public.client_references (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients(id) on delete cascade,
  client_name text not null default '',
  source text not null,
  title text not null,
  url text not null,
  query text not null default '',
  status text not null default 'pendente' check (status in ('pendente','aprovada','reprovada')),
  created_at timestamptz not null default now(),
  unique(client_id, source, url)
);
alter table public.client_references enable row level security;
drop policy if exists client_references_authenticated on public.client_references;
create policy client_references_authenticated on public.client_references
  for all to authenticated using (true) with check (true);
