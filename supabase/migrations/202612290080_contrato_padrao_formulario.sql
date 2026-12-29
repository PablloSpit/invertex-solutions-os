-- Contrato padrão por link: identificação completa do assinante.
alter table public.contract_signatures
  add column if not exists signer_document text,
  add column if not exists signer_email text,
  add column if not exists signer_phone text,
  add column if not exists signer_address text,
  add column if not exists signer_city text,
  add column if not exists signer_state text,
  add column if not exists signer_postal_code text;
comment on column public.contract_signatures.signer_document is
  'CPF/CNPJ informado no formulário; pagamento deve ser no mesmo documento.';
