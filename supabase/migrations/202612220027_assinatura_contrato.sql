-- Assinatura simples de contrato por link/canvas: registra nome, desenho,
-- data/hora, IP e navegador de quem assinou. É registro de aceite simples;
-- não afirma validade jurídica de assinatura eletrônica qualificada.
create table if not exists public.contract_signatures (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.contracts (id) on delete cascade,
  token_hash text not null unique,
  signer_name text check (signer_name is null or char_length(trim(signer_name)) between 2 and 120),
  signature_png text check (signature_png is null or char_length(signature_png) <= 400000),
  signed_at timestamptz,
  signer_ip text,
  signer_user_agent text check (signer_user_agent is null or char_length(signer_user_agent) <= 500),
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
comment on table public.contract_signatures is
  'Link de assinatura simples de contrato (canvas): token só como hash, aceite com data/IP/navegador. Sem promessa de validade jurídica.';
alter table public.contract_signatures enable row level security;
drop policy if exists contract_signatures_active_read on public.contract_signatures;
create policy contract_signatures_active_read on public.contract_signatures
  for select to authenticated using (public.is_active_user());
create index if not exists contract_signatures_contract_idx
  on public.contract_signatures (contract_id, created_at);
