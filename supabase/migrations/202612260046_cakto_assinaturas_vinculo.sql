-- 26/12/2026 — Cakto: vínculo lead/cliente/contrato + assinaturas (Pabllo).
-- Venda identificada (CPF/CNPJ, e-mail ou nome completo exato e único)
-- liga ao lead/cliente/contrato existente, sem duplicar cadastro.
-- Assinaturas mensais em BRL: Otimização Google e Fideliza/Wallet como
-- produtos de assinatura na Cakto; o webhook liga/pausa/cancela o
-- serviço conforme pagamento, renovação, atraso e cancelamento.
-- ADITIVA, transacional e idempotente, sem apagar dados.
-- BACKUP OBRIGATÓRIO ANTES: exportação manual. Ordem: 045 -> 046 ->
-- merge -> deploy -> webhook/secret (DP-14) -> produtos de assinatura.
-- Reversão: revert do PR; tabelas/colunas aditivas ficam.

begin;

alter table public.expansion_payments
  add column if not exists lead_id uuid references public.leads (id);
create index if not exists expansion_payments_lead_idx
  on public.expansion_payments (lead_id, created_at desc)
  where lead_id is not null;

-- Comércio Fideliza ligado ao cliente do sistema (vínculo da assinatura).
alter table public.merchants
  add column if not exists client_id uuid references public.clients (id),
  add column if not exists subscription_status text
    check (subscription_status is null or subscription_status in
      ('ativa', 'atrasada', 'pausada', 'cancelada'));
create index if not exists merchants_client_idx
  on public.merchants (client_id) where client_id is not null;

create table if not exists public.cakto_subscriptions (
  id uuid primary key default gen_random_uuid(),
  external_id text not null unique,
  service text check (service is null or service in
    ('otimizacao_google', 'fideliza')),
  product_external_id text,
  offer_external_id text,
  client_id uuid references public.clients (id),
  lead_id uuid references public.leads (id),
  contract_id uuid references public.contracts (id),
  merchant_id uuid references public.merchants (id),
  otimizacao_project_id uuid
    references public.otimizacao_google_projects (id),
  currency text not null default 'BRL' check (currency ~ '^[A-Z]{3}$'),
  amount_cents bigint check (amount_cents is null or amount_cents >= 0),
  state text not null default 'aguardando_vinculo' check (state in
    ('ativa', 'atrasada', 'pausada', 'cancelada', 'aguardando_vinculo')),
  last_event text,
  last_event_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists cakto_subscriptions_client_idx
  on public.cakto_subscriptions (client_id, state)
  where client_id is not null;
create index if not exists cakto_subscriptions_service_idx
  on public.cakto_subscriptions (service, state);
comment on table public.cakto_subscriptions is
  'Assinaturas Cakto (Otimização Google mensal, Fideliza/Wallet). Webhook liga/pausa/cancela o serviço; sem vínculo identificado, aguardando_vinculo.';

alter table public.cakto_subscriptions enable row level security;
drop policy if exists cakto_subscriptions_select
  on public.cakto_subscriptions;
create policy cakto_subscriptions_select
  on public.cakto_subscriptions for select to authenticated
  using (public.has_permission('financeiro', 'view'));
-- Sem policy de escrita: só o webhook (service role) grava.

commit;
