-- Espião Ticket: checklist de lançamento marcável por ideia/produto.
create table public.low_ticket_checklist (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid references public.low_ticket_ideas (id) on delete cascade,
  offer_id uuid references public.low_ticket_offers (id) on delete cascade,
  item_key text not null check (item_key in
    ('produto','pagina','checkout','criativo','pixel','dominio','email','suporte','campanha')),
  done boolean not null default false,
  done_by uuid references public.profiles (id),
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (idea_id is not null or offer_id is not null)
);
create unique index low_ticket_checklist_idea_idx
  on public.low_ticket_checklist (idea_id, item_key) where idea_id is not null;
create unique index low_ticket_checklist_offer_idx
  on public.low_ticket_checklist (offer_id, item_key) where offer_id is not null;
create trigger low_ticket_checklist_touch before update on public.low_ticket_checklist
  for each row execute function public.touch_updated_at();
alter table public.low_ticket_checklist enable row level security;
create policy low_ticket_checklist_read on public.low_ticket_checklist
  for select to authenticated using (public.is_active_user());
create policy low_ticket_checklist_write on public.low_ticket_checklist
  for all to authenticated
  using (public.has_role(array['admin_master','admin','comercial','criador_sites','atendimento']::public.app_role[]))
  with check (public.has_role(array['admin_master','admin','comercial','criador_sites','atendimento']::public.app_role[]));
