-- 26/12/2026 — Preços oficiais e produtos Cakto interligados (Pabllo).
-- Tabela decidida por ele: Otimização Google entrada R$ 297 + R$ 117/mês;
-- Fideliza entrada/instalação (com plaquinha NFC) R$ 297 + R$ 97/mês;
-- placa NFC avulsa R$ 85, duas por R$ 150; site BRL e USD já existem na
-- Cakto. Esta migration: (1) pagamento Cakto guarda o produto oficial
-- reconhecido (official_product) e o nome vindo do evento; (2) semeia a
-- calculadora (service_catalog/service_prices) com os preços oficiais,
-- editáveis pelos sócios — só insere o que ainda não existe, nunca
-- sobrescreve preço já cadastrado; (3) settings.pricing nasce com o
-- padrão oficial se ainda não existir.
-- ADITIVA, transacional e idempotente, sem apagar dados.
-- BACKUP OBRIGATÓRIO ANTES: exportação manual. Ordem: 047 -> merge ->
-- deploy -> criar produtos novos na Cakto e guardar IDs nas variáveis
-- CAKTO_PRODUCT_OTIMIZACAO_ID / CAKTO_PRODUCT_FIDELIZA_ID /
-- CAKTO_PRODUCT_PLACA_NFC_ID (Vercel). Reversão: revert do PR; colunas e
-- catálogo aditivos ficam.

begin;

alter table public.expansion_payments
  add column if not exists official_product text
    check (official_product is null or official_product in
      ('site_brl', 'site_usd', 'otimizacao_google', 'fideliza', 'placa_nfc')),
  add column if not exists product_name text;
create index if not exists expansion_payments_product_idx
  on public.expansion_payments (official_product, state, created_at desc)
  where official_product is not null;
comment on column public.expansion_payments.official_product is
  'Produto oficial reconhecido no webhook Cakto (ID configurado ou nome).';

alter table public.cakto_subscriptions
  add column if not exists setup_cents bigint
    check (setup_cents is null or setup_cents >= 0),
  add column if not exists monthly_cents bigint
    check (monthly_cents is null or monthly_cents >= 0);
comment on column public.cakto_subscriptions.setup_cents is
  'Entrada/instalação da assinatura em centavos (padrão oficial na criação).';

-- Calculadora: catálogo oficial editável (só insere o que falta).
insert into public.service_catalog
  (code, name, category, client_description, unit, billing_model, limits)
values
  ('otimizacao-google-entrada', 'Otimização Google — entrada',
   'servicos_avulsos',
   'Arrumação completa do perfil da empresa no Google (fotos, horários, serviços, descrição).',
   'unidade', 'fixo', null),
  ('otimizacao-google-mensal', 'Otimização Google — mensalidade',
   'mensalidades',
   'Manutenção mensal do perfil no Google: avaliações, postagens e atualização.',
   'mês', 'recorrente', null),
  ('fideliza-instalacao', 'Fideliza — instalação com plaquinha NFC',
   'servicos_avulsos',
   'Instalação do cartão de fidelidade na carteira do Google, com plaquinha NFC no balcão.',
   'unidade', 'fixo', 'Inclui 1 plaquinha NFC.'),
  ('fideliza-mensal', 'Fideliza — mensalidade',
   'mensalidades',
   'Cartão de fidelidade digital ativo, pontos e resgates dos clientes.',
   'mês', 'recorrente', null),
  ('placa-nfc', 'Placa NFC avulsa',
   'adicionais',
   'Plaquinha NFC para avaliação/fidelidade; duas unidades com preço fechado.',
   'unidade', 'por_unidade', '1 por R$ 85; 2 por R$ 150.')
on conflict (code) do nothing;

insert into public.service_prices (service_id, price_cents)
select c.id, p.price_cents
from (values
  ('otimizacao-google-entrada', 29700),
  ('otimizacao-google-mensal', 11700),
  ('fideliza-instalacao', 29700),
  ('fideliza-mensal', 9700),
  ('placa-nfc', 8500)
) as p(code, price_cents)
join public.service_catalog c on c.code = p.code
where not exists (
  select 1 from public.service_prices sp where sp.service_id = c.id
);

-- Padrão editável em Configurações (só se ainda não existir).
insert into public.settings (key, value, is_secret)
values ('pricing', jsonb_build_object(
  'otimizacaoSetupCents', 29700,
  'otimizacaoMonthlyCents', 11700,
  'fidelizaSetupCents', 29700,
  'fidelizaMonthlyCents', 9700,
  'placaNfcCents', 8500,
  'placaNfcPairCents', 15000
), false)
on conflict (key) do nothing;

commit;
