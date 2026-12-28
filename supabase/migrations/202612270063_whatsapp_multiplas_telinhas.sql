-- Múltiplas telinhas WhatsApp numeradas 1 a 10 por dono.
alter table public.whatsapp_sessions add column if not exists slot int not null default 1;
alter table public.whatsapp_conversations add column if not exists slot int not null default 1;
alter table public.whatsapp_sessions drop constraint if exists whatsapp_sessions_slot_check;
alter table public.whatsapp_sessions add constraint whatsapp_sessions_slot_check check (slot between 1 and 10);
alter table public.whatsapp_conversations drop constraint if exists whatsapp_conversations_slot_check;
alter table public.whatsapp_conversations add constraint whatsapp_conversations_slot_check check (slot between 1 and 10);
drop index if exists public.whatsapp_sessions_owner_idx;
create unique index if not exists whatsapp_sessions_owner_slot_idx on public.whatsapp_sessions (owner_profile_id, slot);
create index if not exists whatsapp_conversations_owner_slot_idx on public.whatsapp_conversations (owner_profile_id, slot, last_message_at desc);
do $$
declare c record;
begin
  for c in select conname from pg_constraint
    where conrelid='public.whatsapp_conversations'::regclass and contype='u'
  loop execute format('alter table public.whatsapp_conversations drop constraint %I', c.conname); end loop;
end $$;
create unique index if not exists whatsapp_conversations_owner_slot_phone_idx
  on public.whatsapp_conversations (owner_profile_id, slot, contact_phone);
drop index if exists public.whatsapp_conversations_jid_idx;
create unique index if not exists whatsapp_conversations_owner_slot_jid_idx
  on public.whatsapp_conversations (owner_profile_id, slot, external_jid) where external_jid is not null;
