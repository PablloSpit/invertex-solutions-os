-- Origem da venda Cakto para o mapa (país/cidade do comprador).
alter table public.expansion_payments
  add column if not exists sale_country_code text,
  add column if not exists sale_city text,
  add column if not exists sale_state text;
