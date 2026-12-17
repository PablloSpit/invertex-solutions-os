-- Espião Ticket extras: swipe file de criativos/páginas por tipo de gancho.
create table public.low_ticket_swipe (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid references public.low_ticket_offers (id) on delete set null,
  title text not null,
  hook_type text not null default 'outro'
    check (hook_type in ('dor','curiosidade','prova_social','antes_depois',
      'lista_numerica','desafio','autoridade','urgencia','preco','outro')),
  kind text not null default 'criativo' check (kind in ('criativo','pagina')),
  niche text,
  url text,
  screenshot_url text,
  notes text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index low_ticket_swipe_hook_idx on public.low_ticket_swipe (hook_type, created_at desc);
create trigger low_ticket_swipe_touch before update on public.low_ticket_swipe
  for each row execute function public.touch_updated_at();
alter table public.low_ticket_swipe enable row level security;
create policy low_ticket_swipe_read on public.low_ticket_swipe
  for select to authenticated using (public.is_active_user());
create policy low_ticket_swipe_write on public.low_ticket_swipe
  for all to authenticated
  using (public.has_role(array['admin_master','admin','comercial','criador_sites','atendimento']::public.app_role[]))
  with check (public.has_role(array['admin_master','admin','comercial','criador_sites','atendimento']::public.app_role[]));
