-- 052: aprovações formais e regras de orçamento destravadas com
-- padrão seguro (decisão do Pabllo em 26/12/2026: "pode também já
-- fazer essa parte"). Idempotente e reversível pelos sócios na tela.
-- DP-05: validade padrão 7 dias (máx. 30) — aplicada no servidor.
-- DP-06: textos padrão de aceite/privacidade — aplicados no servidor.
-- DP-09: ordem de cálculo calc-v1 aprovada; desconto acima de 10%
-- ou margem abaixo de 20% exige aprovação de sócio (só gatilho de
-- aprovação, nenhum preço é alterado por esta migration).

update public.feature_flags
set enabled = true,
    pending_reason = null,
    updated_at = now()
where module = 'client_approval';

insert into public.price_rules (version, calc_version, rules, state)
select
  coalesce((select max(version) from public.price_rules), 0) + 1,
  'calc-v1',
  jsonb_build_object(
    'ordem_aprovada', true,
    'max_discount_percent', 10,
    'min_margin_percent', 20,
    'origem', 'padrao_seguro_2026_12_26'
  ),
  'vigente'
where not exists (
  select 1 from public.price_rules
  where state = 'vigente'
    and coalesce((rules ->> 'ordem_aprovada')::boolean, false)
);

-- Se já havia regra vigente aprovada, nada muda. Se havia vigente sem
-- aprovação, ela é substituída pela nova acima.
update public.price_rules
set state = 'substituida'
where state = 'vigente'
  and not coalesce((rules ->> 'ordem_aprovada')::boolean, false);
