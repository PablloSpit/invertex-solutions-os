-- Assinatura de contrato por link único temporário (pedido do Pabllo em
-- 26/12/2026): validade de 15 minutos, expira sem assinar e morre após
-- assinar. Gera evidência das duas caixas de aceite (contrato e
-- privacidade) e permite revogar links anteriores ao gerar um novo.
alter table public.contract_signatures
  add column if not exists accepted_contract_at timestamptz,
  add column if not exists accepted_privacy_at timestamptz,
  add column if not exists privacy_version text,
  add column if not exists revoked_at timestamptz;

alter table public.contract_signatures
  alter column expires_at set default (now() + interval '15 minutes');

comment on column public.contract_signatures.expires_at is
  'Validade do link único de assinatura: 15 minutos a partir da geração.';
comment on column public.contract_signatures.accepted_contract_at is
  'Quando o cliente marcou a caixa de aceite das cláusulas do contrato.';
comment on column public.contract_signatures.accepted_privacy_at is
  'Quando o cliente marcou a caixa da política de privacidade/LGPD.';
comment on column public.contract_signatures.revoked_at is
  'Link substituído por um novo antes de assinar: não abre mais.';

create index if not exists contract_signatures_active_idx
  on public.contract_signatures (contract_id, expires_at)
  where signed_at is null and revoked_at is null;
