-- 28/12/2026 — Aba Referências de cliente (PR 127). ADITIVA: só cria.
-- Acesso pela permissão do Studio; cliente do portal não lê nem grava.
begin;
create table if not exists public.client_references (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients(id) on delete cascade,
  client_name text not null default '',
  source text not null,
  title text not null,
  url text not null,
  query text not null default '',
  status text not null default 'pendente'
    check (status in ('pendente','aprovada','reprovada')),
  created_at timestamptz not null default now(),
  unique (client_id, source, url)
);
alter table public.client_references enable row level security;
drop policy if exists client_references_authenticated on public.client_references;
drop policy if exists client_references_select on public.client_references;
create policy client_references_select on public.client_references
  for select to authenticated using (public.has_permission('studio','view'));
drop policy if exists client_references_insert on public.client_references;
create policy client_references_insert on public.client_references
  for insert to authenticated
  with check (public.has_permission('studio','create'));
drop policy if exists client_references_update on public.client_references;
create policy client_references_update on public.client_references
  for update to authenticated
  using (public.has_permission('studio','edit'))
  with check (public.has_permission('studio','edit'));
commit;
