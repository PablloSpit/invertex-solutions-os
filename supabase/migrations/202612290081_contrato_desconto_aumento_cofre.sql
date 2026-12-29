alter table public.contracts
  add column if not exists subtotal_amount numeric(14,2),
  add column if not exists discount_percent numeric(7,2) not null default 0 check (discount_percent >= 0 and discount_percent <= 100),
  add column if not exists discount_amount numeric(14,2) not null default 0 check (discount_amount >= 0),
  add column if not exists increase_percent numeric(7,2) not null default 0 check (increase_percent >= 0),
  add column if not exists increase_amount numeric(14,2) not null default 0 check (increase_amount >= 0);
create unique index if not exists documents_contract_auto_idx
  on public.documents (contract_id)
  where contract_id is not null and category = 'contrato' and deleted_at is null;
comment on column public.contracts.discount_amount is 'Desconto total calculado automaticamente (percentual + valor extra).';
comment on column public.contracts.increase_amount is 'Aumento total calculado automaticamente (percentual + valor extra).';
