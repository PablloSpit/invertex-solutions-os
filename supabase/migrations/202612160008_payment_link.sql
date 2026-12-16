-- Link de cobrança (Cakto) registrado no contrato e no pagamento.
alter table public.contracts add column if not exists payment_link text;
alter table public.payments add column if not exists payment_link text;
comment on column public.contracts.payment_link is 'Link Cakto de cobrança, quando houver';
comment on column public.payments.payment_link is 'Link Cakto de cobrança, quando houver';
