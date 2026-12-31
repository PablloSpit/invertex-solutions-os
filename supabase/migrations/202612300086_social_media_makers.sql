-- 30/12/2026 — Serviço Social Media / Makers com valores aprovados
-- por Pabllo: Captação R$ 157/mês, Conteúdo R$ 257/mês, Completo
-- R$ 357/mês (preço de começo, praticamente quase completo),
-- permanência mínima de 3 meses, anúncio/verba à parte e pagamento
-- mensal pela Cakto. Trava de lançamento: primeiros 5 clientes de
-- cada sócio ou até 31/01/2027, preço mantido nas 3 primeiras
-- mensalidades, quantidades fechadas, 2 revisões/peça, 1 visita
-- mensal até 2h SJC/Jacareí no Completo, extras à parte.
-- A operação vive no Social Media Hub, por sócio.
-- ADITIVA e idempotente: catálogo entra/atualiza descrição; preço em
-- service_prices só entra onde ainda não há preço (nunca sobrescreve
-- preço editado pelos sócios). Também libera os produtos Makers no
-- webhook Cakto (official_product e assinatura). Nada é apagado.
-- BACKUP OBRIGATÓRIO ANTES: exportação manual. Reversão: revert do PR;
-- catálogo/preços/constraints aditivos ficam.
begin;

insert into public.service_catalog
  (code, name, category, client_description, unit, billing_model,
   included_items, limits)
values
  ('social-media-makers-captacao', 'Social Media / Makers — Captação',
   'pacotes',
   'Diagnóstico do perfil, bio e destaques orientados, oferta e palavra-chave de captação, 4 carrosséis/mês, 8 stories/mês, roteiros, calendário mensal e relatório. Sem edição de vídeo e sem captação presencial. Lançamento: primeiros 5 clientes de cada sócio ou contratos até 31/01/2027, preço mantido nas 3 primeiras mensalidades, quantidades fechadas, 2 revisões por peça e extras orçados à parte.',
   'mês', 'recorrente',
   'Diagnóstico, bio/destaques, oferta e palavra-chave, 4 carrosséis/mês, 8 stories/mês, roteiros, calendário e relatório.',
   'R$ 157/mês pela Cakto. Mínimo de 3 meses. Anúncio/verba à parte. Quantidades mensais fechadas, não acumulam. 2 revisões por peça; extras à parte. Lançamento: 5 primeiros clientes/sócio ou até 31/01/2027, preço mantido por 3 mensalidades.'),
  ('social-media-makers-conteudo', 'Social Media / Makers — Conteúdo',
   'pacotes',
   '8 carrosséis/mês, 8 vídeos/mês editados a partir do material do cliente, 12 stories/mês, legendas e hashtags, calendário mensal, publicação somente após aprovação da versão exata e relatório mensal. Lançamento: primeiros 5 clientes de cada sócio ou contratos até 31/01/2027, preço mantido nas 3 primeiras mensalidades, quantidades fechadas, 2 revisões por peça e extras orçados à parte.',
   'mês', 'recorrente',
   '8 carrosséis/mês (Codex), 8 vídeos/mês do material do cliente (Claude), 12 stories/mês, legendas, calendário, publicação aprovada e relatório (Muse).',
   'R$ 257/mês pela Cakto. Mínimo de 3 meses. Anúncio/verba à parte. Sem captação presencial. Quantidades mensais fechadas, não acumulam. 2 revisões por peça; extras à parte. Lançamento: 5 primeiros clientes/sócio ou até 31/01/2027, preço mantido por 3 mensalidades.'),
  ('social-media-makers-completo', 'Social Media / Makers — Completo',
   'pacotes',
   'Tudo do Makers Conteúdo, com captação presencial mensal de até 2h em São José dos Campos/Jacareí gerando 8 Reels/mês e 20 fotos/mês para o banco do cliente, 16 stories/mês, reunião mensal e relatório mensal. 1 visita mensal de captação de até 2h em São José dos Campos/Jacareí. Lançamento: primeiros 5 clientes de cada sócio ou contratos até 31/01/2027, preço mantido nas 3 primeiras mensalidades, quantidades fechadas, 2 revisões por peça e extras orçados à parte.',
   'mês', 'recorrente',
   'Captação presencial mensal até 2h (SJC/Jacareí), 8 carrosséis/mês, 8 Reels/mês, 20 fotos/mês, banco do cliente, 16 stories/mês, legendas, calendário, publicação aprovada, reunião e relatório.',
   'R$ 357/mês pela Cakto. Mínimo de 3 meses. Anúncio/verba à parte. Fora de SJC/Jacareí ou além de 2h/mês é orçado à parte. Quantidades mensais fechadas, não acumulam. 2 revisões por peça; 1 visita mensal até 2h SJC/Jacareí; extras à parte. Lançamento: 5 primeiros clientes/sócio ou até 31/01/2027, preço mantido por 3 mensalidades.')
on conflict (code) do update set
  name = excluded.name,
  category = excluded.category,
  client_description = excluded.client_description,
  unit = excluded.unit,
  billing_model = excluded.billing_model,
  included_items = excluded.included_items,
  limits = excluded.limits,
  updated_at = now();

-- Preço aprovado só onde ainda não existe preço cadastrado.
insert into public.service_prices (service_id, price_cents)
select c.id, p.price_cents
from (values
  ('social-media-makers-captacao', 15700),
  ('social-media-makers-conteudo', 25700),
  ('social-media-makers-completo', 35700)
) as p(code, price_cents)
join public.service_catalog c on c.code = p.code
where not exists (
  select 1 from public.service_prices sp where sp.service_id = c.id
);

-- Webhook Cakto reconhece os 3 produtos Makers como produto oficial e
-- como serviço de assinatura (constraints antigas só tinham os
-- produtos anteriores). Troca só a constraint de check de cada coluna.
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.expansion_payments'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%official_product%'
  loop
    execute format('alter table public.expansion_payments drop constraint %I', r.conname);
  end loop;
  for r in
    select conname from pg_constraint
    where conrelid = 'public.cakto_subscriptions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%otimizacao_google%'
  loop
    execute format('alter table public.cakto_subscriptions drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.expansion_payments
  add constraint expansion_payments_official_product_check
  check (official_product is null or official_product in
    ('site_brl', 'site_usd', 'otimizacao_google', 'fideliza', 'placa_nfc',
     'makers_captacao', 'makers_conteudo', 'makers_completo'));

alter table public.cakto_subscriptions
  add constraint cakto_subscriptions_service_check
  check (service is null or service in
    ('otimizacao_google', 'fideliza',
     'makers_captacao', 'makers_conteudo', 'makers_completo'));

commit;
