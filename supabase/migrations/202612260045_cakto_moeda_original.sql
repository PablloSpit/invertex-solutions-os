-- 26/12/2026 — Cakto comunicador de pagamentos, moeda original (Pabllo).
-- Webhook /api/webhooks/cakto já existia (migration 039: webhook_events,
-- expansion_payments, payment_reversals, reconciliations,
-- cakto_unidentified). Esta migration só acrescenta a moeda original
-- (BRL do produto atual, USD do produto internacional) e a conversão
-- para BRL pela cotação real no momento do evento. Valores originais
-- seguem em gross_cents/fee_cents/net_cents (centavos da moeda
-- original); *_brl_cents guarda o equivalente em real, sem taxa
-- editável e sem inventar câmbio (sem cotação, fica null).
-- ADITIVA, transacional e idempotente, sem apagar dados.
-- BACKUP OBRIGATÓRIO ANTES: exportação manual. Ordem: 045 -> merge ->
-- deploy -> configurar webhook/secret na Cakto e na Vercel (DP-14).
-- Reversão: revert do PR; colunas aditivas ficam.

begin;

alter table public.expansion_payments
  add column if not exists currency text not null default 'BRL'
    check (currency ~ '^[A-Z]{3}$'),
  add column if not exists gross_brl_cents bigint
    check (gross_brl_cents is null or gross_brl_cents >= 0),
  add column if not exists fee_brl_cents bigint
    check (fee_brl_cents is null or fee_brl_cents >= 0),
  add column if not exists net_brl_cents bigint
    check (net_brl_cents is null or net_brl_cents >= 0),
  add column if not exists exchange_rate_brl numeric(20, 10)
    check (exchange_rate_brl is null or exchange_rate_brl > 0),
  add column if not exists exchange_source text,
  add column if not exists exchange_quoted_at timestamptz,
  add column if not exists product_external_id text,
  add column if not exists offer_external_id text;
create index if not exists expansion_payments_currency_idx
  on public.expansion_payments (currency, state, created_at desc);
comment on column public.expansion_payments.currency is
  'Moeda original do pagamento (BRL/USD/...). gross_cents é centavos dela.';
comment on column public.expansion_payments.gross_brl_cents is
  'Equivalente em centavos de BRL pela cotação real do evento; null sem cotação.';

alter table public.payment_reversals
  add column if not exists currency text not null default 'BRL'
    check (currency ~ '^[A-Z]{3}$'),
  add column if not exists amount_brl_cents bigint
    check (amount_brl_cents is null or amount_brl_cents >= 0);

alter table public.reconciliations
  add column if not exists currency text not null default 'BRL'
    check (currency ~ '^[A-Z]{3}$');

alter table public.cakto_unidentified
  add column if not exists currency text not null default 'BRL'
    check (currency ~ '^[A-Z]{3}$');

-- Cobrança internacional: charges aceita qualquer moeda ISO (era só BRL).
alter table public.charges drop constraint if exists charges_currency_check;
alter table public.charges
  add constraint charges_currency_check check (currency ~ '^[A-Z]{3}$');

commit;
