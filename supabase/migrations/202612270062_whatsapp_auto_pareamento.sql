-- WhatsApp Auto: código de pareamento (alternativa ao QR).
-- Aditiva e idempotente. Conectado mantém 90 dias sem pedir de novo.
alter table public.whatsapp_sessions
  add column if not exists pairing_phone text;
alter table public.whatsapp_sessions
  add column if not exists pairing_code text;
alter table public.whatsapp_sessions
  add column if not exists pairing_code_expires_at timestamptz;
alter table public.whatsapp_sessions
  add column if not exists pairing_requested_at timestamptz;
comment on column public.whatsapp_sessions.pairing_code is
  'Código de pareamento gerado pelo worker; expira em minutos.';
