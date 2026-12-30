-- 30/12/2026 — Remover TODOS os dados fictícios/de demonstração
-- (ordem de Pabllo: ele vai criar manualmente como compra real).
--
-- Critérios (só sai fictício/teste):
--   1) UUID do seed de demonstração: de000000-0000-4000-8000-* em
--      qualquer coluna uuid (id ou referência a registro demo);
--   2) texto rotulado demonstração/fictício/[DEMO] em tabela operacional;
--   3) comércio Fideliza marcado is_test (e filhos dele);
--   4) chave demo_modo_apresentacao e os 2 testes de R$ 397 de
--      29/12/2026 sem cliente/contrato (Cakto/Infinity, "são teste").
--
-- PRESERVA o real: perfis/sócios, settings (scripts WhatsApp, Social
-- Media Hub, AI Hub), chaves de agente e do Cofre, conexões/tokens
-- Google e externas, sessões/proxy WhatsApp, aparelhos de notificação,
-- catálogos/preços/modelos, áudios e scripts reais, configurações.
-- Automação NÃO é religada: regra real que o seed renomeou p/ [DEMO]
-- volta ao nome/descrição oficiais e continua desligada.
-- Busca/prospecção continua desligada. Nada é enviado a ninguém.

begin;

-- Evita triggers de sincronização recriarem fila durante a limpeza
-- (mesmo caminho do seed e da limpeza total de 28/12/2026).
set local session_replication_role = replica;

do $$
declare
  -- Nunca tocadas: configuração, credencial, catálogo ou modelo real.
  preserve text[] := array[
    'profiles','people','agent_keys','role_permissions','settings',
    'sheet_mappings','external_connection_secrets','google_business_tokens',
    'google_oauth_states','google_connect_oauth_states','calendar_links',
    'feature_flags','fcm_devices','apk_notification_devices',
    'push_subscriptions','whatsapp_sessions','whatsapp_settings',
    'whatsapp_slot_proxies','whatsapp_conversations','whatsapp_messages',
    'whatsapp_schedules','whatsapp_sync_requests','whatsapp_audit',
    'service_catalog','service_prices','price_rules',
    'contract_templates','onboarding_templates','onboarding_template_items',
    'diagnostic_templates','support_sla_policies','radar_score_rules',
    'message_templates','vault_secrets','automation_rules',
    'diagnostic_settings','exchange_rate_closings','blocked_ips',
    'auth_attempts','schema_migrations'
  ];
  -- Só pelo UUID demo (texto pode ser real): catálogo, cofre e conexões.
  uuid_only text[] := array[
    'inventory_products','vault_items','external_connections',
    'google_business_connections'
  ];
  r record;
  n bigint;
  total bigint := 0;
begin
  -- 1) Filhos de comércio de teste (Fideliza fictício), qualquer id.
  for r in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema
      and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'merchant_id'
      and c.data_type = 'uuid' and c.table_name <> 'merchants'
      and not (c.table_name = any(preserve))
  loop
    execute format(
      'delete from public.%I where merchant_id in '
      || '(select id from public.merchants where is_test)', r.table_name);
    get diagnostics n = row_count;
    total := total + n;
  end loop;
  delete from public.merchants where is_test;
  get diagnostics n = row_count;
  total := total + n;

  -- 2) UUID do seed demo em qualquer coluna uuid (id ou referência).
  for r in
    select c.table_name,
           string_agg(format('%I::text like ''de000000-0000-4000-8000-%%''',
                             c.column_name), ' or ') as cond
    from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema
      and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.data_type = 'uuid'
      and not (c.table_name = any(preserve))
    group by c.table_name
  loop
    execute format('delete from public.%I where %s', r.table_name, r.cond);
    get diagnostics n = row_count;
    total := total + n;
  end loop;

  -- 3) Rótulo textual de demonstração/fictício em tabela operacional.
  for r in
    select c.table_name,
           string_agg(format(
             '%I ilike ''%%demonstra%%'' or %I ilike ''%%fict%%'' '
             || 'or %I ilike ''[DEMO]%%'' or %I ilike ''demo-%%''',
             c.column_name, c.column_name, c.column_name, c.column_name),
             ' or ') as cond
    from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema
      and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
    where c.table_schema = 'public'
      and c.data_type in ('text', 'character varying')
      and not (c.table_name = any(preserve))
      and not (c.table_name = any(uuid_only))
    group by c.table_name
  loop
    execute format('delete from public.%I where %s', r.table_name, r.cond);
    get diagnostics n = row_count;
    total := total + n;
  end loop;

  -- 4) Testes de R$ 397 de 29/12/2026 sem cliente/contrato.
  delete from public.expansion_payments
  where gross_cents = 39700 and client_id is null and contract_id is null
    and created_at::date = date '2026-12-29';
  get diagnostics n = row_count;
  total := total + n;

  raise notice 'Fictícios removidos: %', total;
end $$;

-- Modo apresentação fictício sai; demais configurações ficam.
delete from public.diagnostic_settings where key = 'demo_modo_apresentacao';

-- Regra real renomeada pelo seed volta ao oficial, continua DESLIGADA.
update public.automation_rules as a
set name = v.name, description = v.description, enabled = false
from (values
  ('lead_sem_contato', 'Lead sem contato',
   'Lead sem interação pelo período configurado gera lembrete interno. Nunca envia mensagem.'),
  ('proposta_pendente', 'Proposta pendente',
   'Proposta enviada sem atualização após o prazo gera tarefa de follow-up.'),
  ('proposta_aprovada', 'Proposta aprovada',
   'Proposta aprovada sem contrato gera tarefa para oferecer contrato e onboarding, com revisão humana. Não cria contrato.'),
  ('contrato_vencendo', 'Contrato vencendo',
   'Contrato dentro da janela de vencimento notifica os sócios e cria tarefa de renovação.'),
  ('projeto_atrasado', 'Projeto/tarefa atrasado',
   'Projeto ou tarefa vencido sem conclusão notifica responsável e sócios (uma vez por dia).'),
  ('chamado_critico', 'Chamado crítico',
   'Chamado crítico aberto notifica responsáveis e sócios.'),
  ('oportunidade_growth', 'Oportunidade Growth',
   'Cliente ativo sem contato recente e sem oportunidade aberta gera oportunidade para revisão humana.'),
  ('estoque_baixo', 'Estoque baixo',
   'Produto abaixo do estoque mínimo gera alerta interno de reposição.'),
  ('site_indisponivel', 'Site indisponível',
   'Falhas repetidas confirmadas no monitoramento criam incidente interno e notificam.')
) as v(key, name, description)
where a.key = v.key and a.name like '[DEMO]%';

commit;
