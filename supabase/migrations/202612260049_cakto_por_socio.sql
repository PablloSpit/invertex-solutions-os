-- 26/12/2026 — Cada sócio com a própria Cakto (decisão de Pabllo).
-- A conta do Pabllo e a do Matheus caem no mesmo sistema/dashboard/
-- planilhas, com a venda identificada por dono (seller). Aba Links é
-- por pessoa: settings.payment_links vira { byUser: { profileId: mapa } }
-- e o mapa plano antigo (links do Pabllo) vai para o primeiro
-- admin_master criado. settings.cakto_sellers guarda quem é cada sócio
-- (rótulo/e-mail/profile, sem segredo — secret só na Vercel).
-- ADITIVA, transacional e idempotente, sem apagar dados.
-- BACKUP OBRIGATÓRIO ANTES: exportação manual. Ordem: 049 -> merge ->
-- deploy -> Matheus cria produtos/webhook na Cakto dele e o secret
-- dele entra na Vercel como CAKTO_WEBHOOK_SECRET_MATHEUS (+ redeploy).
-- Reversão: revert do PR; colunas aditivas ficam.

begin;

alter table public.expansion_payments
  add column if not exists seller text
    check (seller is null or seller in ('pabllo', 'matheus')),
  add column if not exists seller_profile_id uuid
    references public.profiles (id);
create index if not exists expansion_payments_seller_idx
  on public.expansion_payments (seller, state, created_at desc)
  where seller is not null;
comment on column public.expansion_payments.seller is
  'Dono da conta Cakto que originou o pagamento (pabllo/matheus).';

alter table public.cakto_subscriptions
  add column if not exists seller text
    check (seller is null or seller in ('pabllo', 'matheus')),
  add column if not exists seller_profile_id uuid
    references public.profiles (id);
create index if not exists cakto_subscriptions_seller_idx
  on public.cakto_subscriptions (seller, state)
  where seller is not null;

alter table public.cakto_unidentified
  add column if not exists seller text
    check (seller is null or seller in ('pabllo', 'matheus')),
  add column if not exists seller_profile_id uuid
    references public.profiles (id);

alter table public.webhook_events
  add column if not exists seller text
    check (seller is null or seller in ('pabllo', 'matheus'));

-- Quem é cada sócio (sem segredo): e-mail/profile preenchidos depois
-- em Configurações ou direto aqui; o webhook também aceita
-- CAKTO_SELLER_PABLLO_EMAIL / CAKTO_SELLER_MATHEUS_EMAIL na Vercel.
insert into public.settings (key, value, is_secret)
values ('cakto_sellers', jsonb_build_object(
  'pabllo', jsonb_build_object('label', 'Pabllo', 'email', null, 'profileId', null),
  'matheus', jsonb_build_object('label', 'Matheus', 'email', null, 'profileId', null)
), false)
on conflict (key) do nothing;

-- Links por pessoa: mapa plano antigo (do Pabllo) vai para o primeiro
-- admin_master; se já estiver em byUser, nada muda.
do $$
declare
  current_value jsonb;
  owner_id uuid;
begin
  select value into current_value from public.settings
    where key = 'payment_links';
  if current_value is not null and not (current_value ? 'byUser') then
    select id into owner_id from public.profiles
      where role = 'admin_master'
      order by created_at asc limit 1;
    if owner_id is not null then
      update public.settings
        set value = jsonb_build_object(
          'byUser', jsonb_build_object(owner_id::text, current_value)),
            updated_at = now()
        where key = 'payment_links';
    end if;
  end if;
end $$;

commit;
