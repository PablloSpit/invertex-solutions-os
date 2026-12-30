-- 30/12/2026 — ordem de Pabllo:
-- 1) Roteiros/scripts/configuração de resposta do WhatsApp Auto
--    removidos: ele preenche manualmente depois. Conexões de IA,
--    sessões, áudios reais e demais configurações ficam.
-- 2) Um teste de venda bem realista, interligado, para ele ver o
--    visual e preencher o formulário de assinatura manualmente:
--    lead -> diagnóstico/análise do perfil -> orçamento (QuoteFlow)
--    -> proposta -> contrato gerado aguardando assinatura -> projeto
--    -> financeiro previsto/cobrança -> documento no Cofre -> tarefas.
--    Tudo com UUID 7e570000-* e marca [TESTE] nas notas internas,
--    para remover depois sem tocar em dado real. Nada é enviado a
--    ninguém; nenhum pagamento é marcado como pago; o link de
--    assinatura (15 min) ele gera na aba Contratos quando for testar.

begin;
set local session_replication_role = replica;

-- 1) Scripts/config de resposta vazios (estrutura fica no código).
update public.whatsapp_settings
   set scripts = '{}'::jsonb, tone = '';

do $$
declare
  v_profile uuid;
  v_person uuid;
  lead_id    constant uuid := '7e570000-0000-4000-8000-000000000001';
  client_id  constant uuid := '7e570000-0000-4000-8000-000000000002';
  diag_id    constant uuid := '7e570000-0000-4000-8000-000000000003';
  quote_id   constant uuid := '7e570000-0000-4000-8000-000000000004';
  proposal_id constant uuid := '7e570000-0000-4000-8000-000000000005';
  contract_id constant uuid := '7e570000-0000-4000-8000-000000000006';
  project_id constant uuid := '7e570000-0000-4000-8000-000000000007';
begin
  select id into v_profile from public.profiles
   where lower(email) = 'pabllocosta.001@gmail.com' limit 1;
  select id into v_person from public.people
   where profile_id = v_profile
      or (is_partner and full_name ilike 'pablo%')
   order by (profile_id = v_profile) desc limit 1;

  -- Lead quente em negociação (origem Google Maps, sem site).
  insert into public.leads (id, external_lead_id, company_name, niche,
    source, country, country_code, state, city, address, phone, email,
    instagram_url, score, pain, status, assigned_to, attempts,
    last_contact_at, next_contact_at, prospected_by, contacted_by,
    created_by_person, notes, created_at, updated_at)
  values (lead_id, 'teste-venda-30-12', 'Padaria Pão Dourado', 'Padaria',
    'google_maps', 'Brasil', 'BR', 'SP', 'São José dos Campos',
    'Av. Andrômeda, 1234 - Jardim Satélite', '12900000000',
    'contato@paodourado.example.com',
    'https://instagram.com/paodourado.teste', 86,
    'Sem site; perfil no Google incompleto, poucas fotos e sem cardápio. Cliente procura no Maps e cai no concorrente.',
    'em_negociacao', v_person, 3, now() - interval '1 day',
    now() + interval '1 day', v_person, v_person, v_person,
    '[TESTE] Venda realista para conferir visual e assinatura. Remover depois.',
    now() - interval '6 days', now() - interval '1 day')
  on conflict (id) do nothing;

  insert into public.clients (id, lead_id, company_name, legal_name,
    contact_name, email, phone, address, city, state, country, status,
    notes, last_contact_at, created_at, updated_at)
  values (client_id, lead_id, 'Padaria Pão Dourado',
    'Padaria Pão Dourado LTDA', 'Marcos Almeida',
    'contato@paodourado.example.com', '12900000000',
    'Av. Andrômeda, 1234 - Jardim Satélite', 'São José dos Campos',
    'SP', 'Brasil', 'active',
    '[TESTE] Cliente do teste de venda. Documento/endereço completos são preenchidos no formulário de assinatura.',
    now() - interval '1 day', now() - interval '2 days', now())
  on conflict (id) do nothing;

  -- Análise do perfil (diagnóstico aprovado, pronto p/ gerar PDF).
  insert into public.digital_diagnostics (id, lead_id, client_id,
    company_name, trade_name, segment, city, state, service_area,
    instagram_handle, contact_name, contact_phone, contact_email,
    owner_id, assigned_to, lead_source, known_services, target_audience,
    commercial_goal, internal_notes, scope, status, proposal_id,
    analysis_sources, created_by, analyzed_at, approved_at, approved_by,
    presented_at, presentation_result, created_at, updated_at)
  values (diag_id, lead_id, client_id, 'Padaria Pão Dourado',
    'Pão Dourado', 'Padaria e confeitaria', 'São José dos Campos', 'SP',
    'Jardim Satélite e bairros próximos', '@paodourado.teste',
    'Marcos Almeida', '12900000000', 'contato@paodourado.example.com',
    v_profile, v_profile, 'Google Maps',
    'Pães artesanais, bolos sob encomenda, café da manhã',
    'Moradores do bairro e encomendas de bolo para festas',
    'Ser encontrado no Google, receber encomendas pelo WhatsApp e voltar cliente toda semana',
    '[TESTE] Diagnóstico do teste de venda.',
    'completo', 'apresentado', proposal_id,
    '[{"fonte":"Google Maps (teste)","observado":"perfil incompleto"}, {"fonte":"Instagram (teste)","observado":"sem link de pedidos"}]'::jsonb,
    v_profile, now() - interval '4 days', now() - interval '4 days',
    v_profile, now() - interval '3 days', 'proposta_solicitada',
    now() - interval '5 days', now() - interval '3 days')
  on conflict (id) do nothing;

  insert into public.diagnostic_findings (id, diagnostic_id, channel,
    finding_type, title, description, evidence_reference, source_type,
    priority, confidence, service_key, sort_order, origin, created_by)
  values
    ('7e570000-0000-4000-8000-000000000011', diag_id, 'google',
     'oportunidade', 'Perfil no Google incompleto',
     'Faltam fotos atuais, cardápio, serviços e descrição. Quem busca "padaria perto de mim" vê o concorrente primeiro.',
     'Perfil observado no teste', 'observado', 'alta', 'alta',
     'otimizacao_google', 1, 'manual', v_profile),
    ('7e570000-0000-4000-8000-000000000012', diag_id, 'site',
     'oportunidade', 'Sem site próprio',
     'Sem página com cardápio, encomendas e botão de WhatsApp. O cliente depende só do Instagram.',
     'Busca observada no teste', 'observado', 'alta', 'alta',
     'site', 2, 'manual', v_profile),
    ('7e570000-0000-4000-8000-000000000013', diag_id, 'instagram',
     'ponto_atencao', 'Instagram sem caminho de pedido',
     'Bio sem link de encomenda e destaques sem cardápio/preços. Interessado chama no direct e some.',
     'Perfil observado no teste', 'observado', 'media', 'alta',
     'link_inteligente', 3, 'manual', v_profile),
    ('7e570000-0000-4000-8000-000000000014', diag_id, 'integrado',
     'ponto_forte', 'Produto e bairro fortes',
     'Pão artesanal e bolo sob encomenda têm procura recorrente no bairro; falta ser encontrado e facilitar o pedido.',
     'Conversa de qualificação (teste)', 'fornecido', 'media', 'media',
     null, 4, 'manual', v_profile)
  on conflict (id) do nothing;

  insert into public.diagnostic_recommendations (id, diagnostic_id,
    service_key, finding_id, justification, expected_benefit, priority,
    horizon, origin)
  values
    ('7e570000-0000-4000-8000-000000000021', diag_id, 'site',
     '7e570000-0000-4000-8000-000000000012',
     'Sem site, a padaria não aparece com cardápio e encomendas no Google.',
     'Página profissional com cardápio, encomendas e WhatsApp, responsiva no celular.',
     'alta', 'imediata', 'manual'),
    ('7e570000-0000-4000-8000-000000000022', diag_id, 'otimizacao_google',
     '7e570000-0000-4000-8000-000000000011',
     'Perfil incompleto perde a busca local para o concorrente.',
     'Perfil completo e acompanhado todo mês, sem promessa de posição.',
     'alta', 'imediata', 'manual')
  on conflict (id) do nothing;

  -- Proposta aprovada (valores oficiais: site 997 + entrada 297).
  insert into public.proposals (id, number, client_id, lead_id, title,
    status, valid_until, subtotal_amount, discount_amount, total_amount,
    conditions, notes, sent_at, decided_at, converted_contract_id,
    created_by, created_at, updated_at)
  values (proposal_id, 'PROP-TESTE-30-12', client_id, lead_id,
    'Site profissional + Otimização Google — Padaria Pão Dourado',
    'aprovada', (now() + interval '7 days')::date, 1294, 0, 1294,
    'Site profissional R$ 997 (domínio Registro.br por 1 ano incluso) + Otimização Google entrada R$ 297 e R$ 117/mês a partir de 30 dias. Garantia de 15 dias e 2 alterações gratuitas em até 1 semana após a entrega.',
    '[TESTE] Proposta do teste de venda.',
    now() - interval '3 days', now() - interval '1 day', contract_id,
    v_profile, now() - interval '3 days', now() - interval '1 day')
  on conflict (id) do nothing;

  insert into public.proposal_items (id, proposal_id, name, description,
    quantity, unit_amount, sort_order)
  values
    ('7e570000-0000-4000-8000-000000000031', proposal_id,
     'Site profissional', 'Site responsivo (celular, tablet e computador) com cardápio, encomendas, localização e botão de WhatsApp. Domínio por 1 ano incluso.',
     1, 997, 1),
    ('7e570000-0000-4000-8000-000000000032', proposal_id,
     'Otimização Google — entrada', 'Perfil da Empresa completo: fotos, serviços, horário, descrição e acompanhamento mensal de R$ 117 a partir de 30 dias.',
     1, 297, 2)
  on conflict (id) do nothing;

  -- Contrato gerado, aguardando assinatura pelo link/formulário.
  insert into public.contracts (id, lead_id, client_id, proposal_id,
    services, items, total_amount, subtotal_amount, currency,
    payment_method, installments, domain_years, domain_amount,
    domain_additional_amount, monthly_amount, monthly_starts_on,
    scope_included, scope_excluded, city, deadline, terms, markdown,
    status, created_by, sold_by, created_at, updated_at)
  values (contract_id, lead_id, client_id, proposal_id,
    '[{"name":"Site profissional","amount":997},{"name":"Otimização Google — entrada","amount":297}]'::jsonb,
    '[]'::jsonb, 1294, 1294, 'BRL', 'pix', 1, 1, 0, 0, 117,
    (now() + interval '30 days')::date,
    'Site profissional responsivo com cardápio, encomendas, localização e botão de WhatsApp; domínio Registro.br por 1 ano incluso; otimização completa do Perfil da Empresa no Google e acompanhamento mensal.',
    'Não inclui fotografia profissional, textos de cardápio além do material enviado pelo cliente, nem garantia de posição no Google.',
    'São José dos Campos', 'Até 10 dias úteis após pagamento, assinatura e envio do material',
    'Pagamento de R$ 1.294,00 no Pix no mesmo CPF/CNPJ do assinante. Mensalidade da Otimização Google de R$ 117,00 a partir de 30 dias. Garantia de 15 dias e 2 alterações gratuitas em até 1 semana após a entrega.',
    '# Contrato — Padaria Pão Dourado [TESTE]' || chr(10) || chr(10)
      || 'Site profissional (R$ 997,00) + Otimização Google, entrada (R$ 297,00). Total: R$ 1.294,00. Mensalidade de R$ 117,00 a partir de 30 dias. O texto completo com cláusulas é montado automaticamente na tela de assinatura e no PDF.',
    'gerado', v_profile, v_person,
    now() - interval '1 day', now())
  on conflict (id) do nothing;

  -- Orçamento QuoteFlow aprovado e convertido neste contrato.
  insert into public.quotes (id, client_id, lead_id, contract_id,
    project_id, proposal_id, state, currency, one_time_cents,
    recurring_cents, total_cents, subtotal_cents, valid_until, deadline,
    conditions, issued_at, sent_at, decided_at, decision_name,
    decision_comment, follow_up_on, follow_up_note, created_by,
    created_at, updated_at)
  values (quote_id, client_id, lead_id, contract_id, project_id,
    proposal_id, 'aprovado', 'BRL', 129400, 11700, 129400, 129400,
    (now() + interval '7 days')::date,
    'Até 10 dias úteis após pagamento, assinatura e material',
    'Total de R$ 1.294,00 no Pix. Mensalidade de R$ 117,00 (Otimização Google) a partir de 30 dias, fora deste total. Domínio por 1 ano incluso.',
    now() - interval '3 days', now() - interval '3 days',
    now() - interval '1 day', 'Marcos Almeida',
    'Aprovado. Pode mandar o contrato para assinar.',
    (now() + interval '1 day')::date,
    '[TESTE] Conferir assinatura do contrato.',
    v_profile, now() - interval '3 days', now() - interval '1 day')
  on conflict (id) do nothing;

  insert into public.quote_items (id, quote_id, name, client_description,
    unit, quantity, unit_price_cents, line_total_cents, recurring,
    scope_limits, sort_order)
  values
    ('7e570000-0000-4000-8000-000000000041', quote_id,
     'Site profissional',
     'Site responsivo com cardápio, encomendas, localização e WhatsApp. Domínio por 1 ano incluso.',
     'projeto', 1, 99700, 99700, false,
     '2 alterações gratuitas em até 1 semana após a entrega.', 1),
    ('7e570000-0000-4000-8000-000000000042', quote_id,
     'Otimização Google — entrada',
     'Perfil completo no Google Maps + acompanhamento mensal de R$ 117 a partir de 30 dias.',
     'entrada', 1, 29700, 29700, false,
     'Sem garantia de posição, venda ou avaliação.', 2)
  on conflict (id) do nothing;

  insert into public.quote_events (id, quote_id, event, detail,
    actor_profile, created_at)
  values
    ('7e570000-0000-4000-8000-000000000051', quote_id, 'criado',
     '{"teste":true}'::jsonb, v_profile, now() - interval '3 days'),
    ('7e570000-0000-4000-8000-000000000052', quote_id, 'enviado',
     '{"canal":"whatsapp","teste":true}'::jsonb, v_profile,
     now() - interval '3 days'),
    ('7e570000-0000-4000-8000-000000000053', quote_id, 'visualizado',
     '{"teste":true}'::jsonb, null, now() - interval '2 days'),
    ('7e570000-0000-4000-8000-000000000054', quote_id, 'aprovado',
     '{"nome":"Marcos Almeida","teste":true}'::jsonb, null,
     now() - interval '1 day'),
    ('7e570000-0000-4000-8000-000000000055', quote_id,
     'convertido_contrato', '{"teste":true}'::jsonb, v_profile,
     now() - interval '1 day')
  on conflict (id) do nothing;

  -- Projeto aguardando assinatura/pagamento para começar.
  insert into public.projects (id, client_id, lead_id, contract_id, name,
    product, niche, status, brief, service_type, priority,
    owner_person_id, starts_on, due_on, created_by_person, sold_by,
    served_by, created_at, updated_at)
  values (project_id, client_id, lead_id, contract_id,
    'Padaria Pão Dourado', 'Site profissional, Otimização Google',
    'Padaria', 'aguardando_criacao',
    '{"teste":true,"referencia":"perguntar ao cliente no fechamento","responsivo":["celular","tablet","computador"]}'::jsonb,
    'site', 'alta', v_person, (now() + interval '1 day')::date,
    (now() + interval '14 days')::date, v_person, v_person, v_person,
    now() - interval '1 day', now())
  on conflict (id) do nothing;

  -- Financeiro previsto (nada pago) + cobrança pendente.
  insert into public.payments (id, contract_id, project_id, client_id,
    amount, fee_amount, net_amount, currency, method, installments,
    installment_number, status, due_date, idempotency_key,
    created_at, updated_at)
  values ('7e570000-0000-4000-8000-000000000061', contract_id,
    project_id, client_id, 1294, 0, 1294, 'BRL', 'pix', 1, 1,
    'previsto', (now() + interval '3 days')::date,
    'payment:contract:7e570000-0000-4000-8000-000000000006:1',
    now() - interval '1 day', now())
  on conflict (id) do nothing;

  insert into public.charges (id, client_id, contract_id, project_id,
    quote_id, description, amount_cents, currency, due_on, state,
    created_by, created_at, updated_at)
  values ('7e570000-0000-4000-8000-000000000062', client_id,
    contract_id, project_id, quote_id,
    '[TESTE] Site profissional + Otimização Google (entrada) — Padaria Pão Dourado',
    129400, 'BRL', (now() + interval '3 days')::date, 'pendente',
    v_profile, now() - interval '1 day', now())
  on conflict (id) do nothing;

  -- Contrato arquivado no Cofre/Documentos (PDF baixa da aba).
  insert into public.documents (id, client_id, project_id, contract_id,
    title, category, description, sensitivity, portal_visible,
    created_by, created_at, updated_at)
  values ('7e570000-0000-4000-8000-000000000071', client_id,
    project_id, contract_id, 'Contrato — Padaria Pão Dourado',
    'contrato',
    '[TESTE] Contrato gerado aguardando assinatura. Baixar o PDF na aba Contratos ou Documentos.',
    'restrito', false, v_profile, now() - interval '1 day', now())
  on conflict (id) do nothing;

  -- Tarefas reais do fluxo (aparecem também na AI City).
  insert into public.tasks (id, title, description, status, priority,
    assignee_person_id, client_id, project_id, contract_id, due_at,
    source_key, created_by, created_at, updated_at)
  values
    ('7e570000-0000-4000-8000-000000000081',
     'Enviar link de assinatura — Padaria Pão Dourado',
     '[TESTE] Gerar o link na aba Contratos (vale 15 min), preencher o formulário e conferir a assinatura e o PDF.',
     'pendente', 'alta', v_person, client_id, project_id, contract_id,
     now() + interval '1 day', 'teste-venda-30-12:assinatura',
     v_profile, now() - interval '1 day', now()),
    ('7e570000-0000-4000-8000-000000000082',
     'Coletar material e referência — Padaria Pão Dourado',
     '[TESTE] Logo, cardápio, fotos, horários e referência de site que o cliente gosta.',
     'pendente', 'normal', v_person, client_id, project_id, contract_id,
     now() + interval '3 days', 'teste-venda-30-12:material',
     v_profile, now() - interval '1 day', now())
  on conflict (id) do nothing;

  insert into public.lead_events (id, lead_id, event_type, channel,
    actor_profile, actor_person, detail, created_at)
  values
    ('7e570000-0000-4000-8000-000000000091', lead_id, 'diagnostico',
     'google_maps', v_profile, v_person,
     '{"teste":true,"resumo":"análise do perfil apresentada"}'::jsonb,
     now() - interval '3 days'),
    ('7e570000-0000-4000-8000-000000000092', lead_id, 'orcamento_aprovado',
     'whatsapp', v_profile, v_person,
     '{"teste":true,"total":1294}'::jsonb, now() - interval '1 day')
  on conflict (id) do nothing;

  if v_profile is not null then
    insert into public.notifications (id, profile_id, kind, title, body,
      link, event_key, created_at)
    values ('7e570000-0000-4000-8000-000000000099', v_profile,
      'contrato', 'Contrato aguardando assinatura — Padaria Pão Dourado',
      '[TESTE] Orçamento aprovado de R$ 1.294,00. Gere o link na aba Contratos e preencha o formulário para conferir.',
      '/contratos', 'teste-venda-30-12:contrato', now())
    on conflict (id) do nothing;
  end if;
end $$;

commit;
