-- 26/12/2026 — Câmbio: cotação real + fechamento diário (decisão de Pabllo).
-- A taxa editável/registrada saiu: Dashboard/Financeiro convertem pela
-- cotação real de fonte pública gratuita (ExchangeRate-API aberta, reserva
-- Frankfurter/BCE) via /api/cotacao, com data/hora exibidas. No fim da
-- noite (23h30 America/Sao_Paulo, cron /api/cron/cambio-fechamento) o
-- fechamento do dia de cada moeda é gravado aqui para consulta/histórico.
-- Escrita só pelo servidor (service role); leitura de quem vê Dashboard ou
-- Financeiro. ADITIVA, transacional e idempotente, sem apagar dados.
-- BACKUP OBRIGATÓRIO ANTES: exportação manual. Ordem: 044 -> merge ->
-- deploy -> conferir o primeiro fechamento. Reversão: revert do PR;
-- tabela aditiva fica.

begin;

create table if not exists public.exchange_rate_closings (
  id uuid primary key default gen_random_uuid(),
  closing_date date not null,
  currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
  -- Quantos BRL vale 1 unidade da moeda no fechamento (ex.: USD 5,6482).
  rate_brl numeric(20, 10) not null check (rate_brl > 0),
  source text not null,
  quoted_at timestamptz not null,
  recorded_at timestamptz not null default now(),
  unique (closing_date, currency_code)
);
create index if not exists exchange_rate_closings_currency_idx
  on public.exchange_rate_closings (currency_code, closing_date desc);
comment on table public.exchange_rate_closings is
  'Fechamento diário do câmbio contra o real (fonte pública, cron 23h30 SP). Histórico consultável; escrita só service role.';

alter table public.exchange_rate_closings enable row level security;

drop policy if exists exchange_rate_closings_select
  on public.exchange_rate_closings;
create policy exchange_rate_closings_select
  on public.exchange_rate_closings for select to authenticated
  using (
    public.has_permission('dashboard', 'view')
    or public.has_permission('financeiro', 'view')
  );
-- Sem policy de insert/update/delete: só o cron (service role) grava.

commit;
