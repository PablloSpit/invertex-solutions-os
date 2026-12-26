-- 26/12/2026 — Lembrete de cobrança de mensalidade (Pabllo).
-- A Cakto ainda não confirmou mensalidade cobrada só após 30 dias
-- (entrada na hora + assinatura). Venda de entrada/assinatura pelo
-- webhook, ou cadastro manual, cria lembrete para 30 dias depois,
-- recorrente a cada 30 dias, ligado ao cliente/lead/contrato/
-- assinatura e ao dono da venda (seller). O botão da tela abre o
-- WhatsApp com mensagem pronta + link da mensalidade do dono (aba
-- Links por pessoa). Se a Cakto liberar a cobrança automática após
-- 30 dias, settings.billing_reminders.cakto_charges_after_30_days=true
-- e o lembrete vira só conferência.
-- ADITIVA, transacional e idempotente, sem apagar dados.
-- BACKUP OBRIGATÓRIO ANTES: exportação manual. Ordem: 050 -> merge ->
-- deploy. Reversão: revert do PR; tabela aditiva fica.

begin;

create table if not exists public.billing_reminders (
  id uuid primary key default gen_random_uuid(),
  service text not null check (service in ('otimizacao_google', 'fideliza')),
  status text not null default 'pendente'
    check (status in ('pendente', 'cobrado', 'pago', 'cancelado')),
  origin text not null default 'manual'
    check (origin in ('cakto', 'manual')),
  -- entrada/instalação ou assinatura: os dois geram a mensalidade.
  origin_kind text check (origin_kind is null
    or origin_kind in ('entrada', 'assinatura', 'renovacao', 'manual')),
  client_id uuid references public.clients (id),
  lead_id uuid references public.leads (id),
  contract_id uuid references public.contracts (id),
  subscription_external_id text,
  seller text check (seller is null or seller in ('pabllo', 'matheus')),
  seller_profile_id uuid references public.profiles (id),
  owner_profile_id uuid references public.profiles (id),
  customer_name text,
  customer_phone text,
  customer_email text,
  monthly_cents bigint check (monthly_cents is null or monthly_cents >= 0),
  currency text not null default 'BRL' check (currency ~ '^[A-Z]{3}$'),
  -- Chave da oferta na aba Links (otimizacao-assinatura etc.).
  payment_link_key text not null,
  sold_on date,
  due_on date not null,
  cycle integer not null default 1 check (cycle >= 1),
  charged_at timestamptz,
  paid_at timestamptz,
  cancelled_at timestamptz,
  source_key text not null unique,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists billing_reminders_due_idx
  on public.billing_reminders (status, due_on);
create index if not exists billing_reminders_client_idx
  on public.billing_reminders (client_id, service, due_on)
  where client_id is not null;
create index if not exists billing_reminders_seller_idx
  on public.billing_reminders (seller, status, due_on)
  where seller is not null;
comment on table public.billing_reminders is
  'Lembrete de cobrança de mensalidade (Otimização Google/Fideliza): 30 dias após a venda e recorrente; mensagem pronta com o link do dono. Vira conferência se a Cakto cobrar sozinha após 30 dias.';

alter table public.billing_reminders enable row level security;
drop policy if exists billing_reminders_select on public.billing_reminders;
create policy billing_reminders_select
  on public.billing_reminders for select to authenticated
  using (public.has_permission('financeiro', 'view'));
drop policy if exists billing_reminders_insert on public.billing_reminders;
create policy billing_reminders_insert
  on public.billing_reminders for insert to authenticated
  with check (public.has_permission('financeiro', 'create'));
drop policy if exists billing_reminders_update on public.billing_reminders;
create policy billing_reminders_update
  on public.billing_reminders for update to authenticated
  using (public.has_permission('financeiro', 'edit'))
  with check (public.has_permission('financeiro', 'edit'));
-- Webhook grava via service role (sem policy). Sem delete: cancela.

insert into public.settings (key, value, is_secret)
values ('billing_reminders',
  jsonb_build_object('cakto_charges_after_30_days', false), false)
on conflict (key) do nothing;

commit;
