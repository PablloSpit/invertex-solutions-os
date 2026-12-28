-- Proxy/IP diferente por telinha WhatsApp (1-10), isolado por dono.
create table if not exists public.whatsapp_slot_proxies (
  owner_profile_id uuid not null,
  slot int not null check (slot between 1 and 10),
  proxy_type text not null default 'http' check (proxy_type in ('http','https','socks5')),
  host text not null,
  port int not null check (port between 1 and 65535),
  username text,
  password text,
  updated_at timestamptz not null default now(),
  primary key (owner_profile_id, slot)
);
alter table public.whatsapp_slot_proxies enable row level security;
drop policy if exists whatsapp_slot_proxies_owner on public.whatsapp_slot_proxies;
create policy whatsapp_slot_proxies_owner on public.whatsapp_slot_proxies
  for all using (owner_profile_id = auth.uid())
  with check (owner_profile_id = auth.uid());
comment on table public.whatsapp_slot_proxies is
  'Proxy por painel WhatsApp; senha nunca exibida na tela, só worker do dono lê.';
