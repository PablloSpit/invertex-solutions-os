-- 27/12/2026 — WhatsApp Auto: scripts guiados por produto.
-- Pedido de Pabllo: configuração completa de como o atendimento age
-- (sites, otimização, NFC/Fideliza, link inteligente).
-- ADITIVA e idempotente. Ordem: aplicar 058 -> merge -> deploy.
begin;
alter table public.whatsapp_settings
  add column if not exists scripts jsonb not null default '{}'::jsonb;
comment on column public.whatsapp_settings.scripts is
  'Scripts guiados por produto editados pelo dono na aba WhatsApp Auto.';
commit;
