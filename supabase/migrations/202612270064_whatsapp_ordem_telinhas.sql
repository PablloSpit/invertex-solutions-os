-- Ordem visual das telinhas WhatsApp 1-10 por dono (arrastar p/ ordenar).
alter table public.whatsapp_settings
  add column if not exists slot_order jsonb not null
  default '[1,2,3,4,5,6,7,8,9,10]'::jsonb;
comment on column public.whatsapp_settings.slot_order is
  'Ordem visual dos painéis WhatsApp 1-10; sessões/conversas não se misturam.';
