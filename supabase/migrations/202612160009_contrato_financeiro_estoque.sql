-- InVertex Solutions OS — contrato + financeiro + estoque interligados
-- Fechar o contrato gera: pagamento(s) no financeiro (1 por parcela),
-- custo do domínio Registro.br e baixa de estoque dos produtos adicionais
-- (placas NFC), podendo deixar o saldo negativo com faltante visível.
-- Tudo idempotente pelas chaves já existentes + as novas abaixo.

-- Domínio e produtos adicionais gravados no contrato (não só no Markdown).
alter table public.contracts
  add column if not exists domain_years integer
    check (domain_years in (1, 2, 3, 4, 5, 10)),
  add column if not exists domain_amount numeric(14,2)
    check (domain_amount >= 0),
  add column if not exists domain_additional_amount numeric(14,2)
    check (domain_additional_amount >= 0),
  add column if not exists items jsonb not null default '[]'::jsonb;

comment on column public.contracts.domain_years is
  'Período do domínio Registro.br: 1, 2, 3, 4, 5 ou 10 anos';
comment on column public.contracts.domain_amount is
  'Preço total do período no Registro.br (1 ano 40, 2 anos 76, 3 anos 112, 4 anos 148, 5 anos 184, 10 anos 364)';
comment on column public.contracts.domain_additional_amount is
  'Diferença além do 1º ano incluso (R$ 40) paga pelo cliente: domain_amount - 40';
comment on column public.contracts.items is
  'Produtos adicionais do estoque vendidos no contrato: [{product_id, sku, name, quantity, unit_amount}]';

-- Pagamento nasce do contrato: vínculo + número da parcela (1..N).
alter table public.payments
  add column if not exists contract_id uuid references public.contracts (id),
  add column if not exists installment_number integer
    check (installment_number between 1 and 12);

comment on column public.payments.contract_id is
  'Contrato que gerou a cobrança (financeiro derivado, sem cadastro manual)';
comment on column public.payments.installment_number is
  'Número desta parcela; payments.installments guarda o total de parcelas';

create index if not exists payments_contract_idx
  on public.payments (contract_id);

-- Custo derivado do contrato (domínio) sem duplicar em retry.
alter table public.costs
  add column if not exists idempotency_key text unique;

comment on column public.costs.idempotency_key is
  'Chave idempotente do custo derivado (ex.: cost:contract:<id>:domain)';

-- Baixa de estoque vinculada ao contrato que vendeu o produto.
alter table public.inventory_movements
  add column if not exists contract_id uuid references public.contracts (id);

comment on column public.inventory_movements.contract_id is
  'Contrato que gerou a venda; só esta venda pode deixar o saldo negativo';

create index if not exists inventory_movements_contract_idx
  on public.inventory_movements (contract_id);
