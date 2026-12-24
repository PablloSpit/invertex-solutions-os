-- Fase 3 — Inteligência e produtividade (Especificação Mestra §6.1,
-- §6.3–6.5, §6.12, §6.15, §6.20–6.23, §7–8). Migration ADITIVA,
-- transacional e idempotente: nenhuma tabela/coluna existente é
-- removida e nenhum dado é apagado.
-- BACKUP OBRIGATÓRIO ANTES DE APLICAR: exportação manual do banco
-- (Supabase Dashboard -> Database -> Backups/Export, ou pg_dump com a
-- connection string do projeto), guardada fora do GitHub. Plano Free não
-- tem backup automático restaurável verificável (auditoria Fase 0).
-- Ordem de publicação: exportação -> aplicar esta migration 035 no SQL
-- Editor -> merge do PR da Fase 3 -> deploy Vercel -> conferência.
-- Reverter: código pelo revert do PR; tabelas/colunas novas são aditivas
-- e não quebram o código anterior. Dado só volta da exportação manual.

begin;

-- ------------------------------------------------- permissões novas
alter table public.role_permissions
  drop constraint if exists role_permissions_module_check;
alter table public.role_permissions
  add constraint role_permissions_module_check check (module in (
    'dashboard','buscar','leads','clientes','propostas','contratos',
    'projetos','tarefas','atendimento','studio','financeiro','fideliza',
    'estoque','otimizacao_google','espiao_ticket','checkup','radar',
    'relatorios','automacoes','intelligence','marketing','conhecimento',
    'usuarios','configuracoes','auditoria','notificacoes'));

-- Seed do padrão dos módulos novos (espelha src/lib/domain/permissions.ts).
-- on conflict do nothing: reaplicar não desfaz ajuste feito na tela.
insert into public.role_permissions (role, module, action, allowed) values
('admin','checkup','view',true),
('admin','checkup','create',true),
('admin','checkup','edit',true),
('admin','checkup','export',true),
('admin','radar','view',true),
('admin','radar','create',true),
('admin','radar','edit',true),
('admin','radar','export',true),
('admin','relatorios','view',true),
('admin','relatorios','create',true),
('admin','relatorios','edit',true),
('admin','relatorios','export',true),
('admin','automacoes','view',true),
('admin','automacoes','create',true),
('admin','automacoes','edit',true),
('admin','intelligence','view',true),
('admin','marketing','view',true),
('admin','marketing','create',true),
('admin','marketing','edit',true),
('admin','conhecimento','view',true),
('admin','conhecimento','create',true),
('admin','conhecimento','edit',true),
('comercial','checkup','view',true),
('comercial','checkup','create',true),
('comercial','checkup','edit',true),
('comercial','checkup','export',true),
('comercial','radar','view',true),
('comercial','radar','create',true),
('comercial','radar','edit',true),
('comercial','relatorios','view',true),
('comercial','relatorios','export',true),
('comercial','automacoes','view',true),
('comercial','intelligence','view',true),
('comercial','marketing','view',true),
('comercial','marketing','create',true),
('comercial','marketing','edit',true),
('comercial','conhecimento','view',true),
('criador_sites','checkup','view',true),
('criador_sites','radar','view',true),
('criador_sites','relatorios','view',true),
('criador_sites','automacoes','view',true),
('criador_sites','intelligence','view',true),
('criador_sites','marketing','view',true),
('criador_sites','marketing','edit',true),
('criador_sites','conhecimento','view',true),
('criador_sites','conhecimento','edit',true),
('financeiro','checkup','view',true),
('financeiro','relatorios','view',true),
('financeiro','relatorios','create',true),
('financeiro','relatorios','edit',true),
('financeiro','relatorios','export',true),
('financeiro','automacoes','view',true),
('financeiro','intelligence','view',true),
('financeiro','conhecimento','view',true),
('estoque','relatorios','view',true),
('estoque','automacoes','view',true),
('estoque','conhecimento','view',true),
('atendimento','checkup','view',true),
('atendimento','radar','view',true),
('atendimento','relatorios','view',true),
('atendimento','automacoes','view',true),
('atendimento','intelligence','view',true),
('atendimento','marketing','view',true),
('atendimento','conhecimento','view',true),
('atendimento','conhecimento','edit',true),
('somente_leitura','checkup','view',true),
('somente_leitura','radar','view',true),
('somente_leitura','relatorios','view',true),
('somente_leitura','automacoes','view',true),
('somente_leitura','intelligence','view',true),
('somente_leitura','marketing','view',true),
('somente_leitura','conhecimento','view',true)on conflict (role, module, action) do nothing;

-- ------------------------------------------- Check-up / Business Score
-- Snapshot de cada diagnóstico: verificações reais executadas no servidor
-- (checks com método/fonte/data/limitações), score só com método e pesos
-- documentados; "não avaliado" fica fora do cálculo, nunca vira zero.
create table if not exists public.checkup_runs (
  id uuid primary key default gen_random_uuid(),
  url text not null,
  final_url text,
  domain text not null,
  company_name text,
  client_id uuid references public.clients (id),
  lead_id uuid references public.leads (id),
  status text not null default 'concluido'
    check (status in ('concluido','parcial','erro')),
  score numeric(5,2) check (score is null or (score >= 0 and score <= 100)),
  score_method_version text not null default 'v1',
  evaluated_weight integer not null default 0 check (evaluated_weight >= 0),
  total_weight integer not null default 0 check (total_weight >= 0),
  checks jsonb not null default '[]'::jsonb,
  strengths jsonb not null default '[]'::jsonb,
  problems jsonb not null default '[]'::jsonb,
  recommendations jsonb not null default '[]'::jsonb,
  error_message text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists checkup_runs_domain_idx
  on public.checkup_runs (domain, created_at desc);
create index if not exists checkup_runs_client_idx
  on public.checkup_runs (client_id, created_at desc)
  where client_id is not null;
comment on table public.checkup_runs is
  'Diagnóstico interno de site/domínio com verificações reais e método transparente. Não é garantia de resultado.';

-- ------------------------------------------- Radar: classificação explicável
create table if not exists public.radar_score_rules (
  key text primary key,
  label text not null,
  description text not null,
  points integer not null check (points between -100 and 100),
  enabled boolean not null default true,
  sort_order integer not null default 0,
  updated_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.radar_score_rules is
  'Critérios observáveis e configuráveis da classificação de lead do Radar. Sem afirmar ausência de site/perfil sem fonte suficiente.';
insert into public.radar_score_rules (key, label, description, points, sort_order) values
('contato_confirmado','Contato confirmado','Telefone ou e-mail registrado na fonte da coleta.',20,1),
('atividade_recente','Atividade recente','Atividade observada há no máximo 7 dias na fonte.',20,2),
('sem_site_registrado','Sem site registrado','Nenhum site registrado nas fontes verificadas (não prova ausência).',15,3),
('perfil_google_registrado','Perfil no Google registrado','Origem Google Maps ou perfil registrado na coleta.',10,4),
('cidade_prioritaria','Cidade prioritária','São José dos Campos ou Jacareí (oferta completa).',10,5),
('nicho_registrado','Nicho registrado','Segmento identificado na coleta.',10,6),
('instagram_registrado','Instagram registrado','Perfil social registrado na fonte.',5,7),
('ja_contatado','Já contatado','Contato anterior registrado reduz prioridade de nova abordagem.',-15,8)
on conflict (key) do nothing;

-- ------------------------------------------- Automações A–I
create table if not exists public.automation_rules (
  key text primary key check (key in (
    'lead_sem_contato','proposta_pendente','proposta_aprovada',
    'contrato_vencendo','projeto_atrasado','chamado_critico',
    'oportunidade_growth','estoque_baixo','site_indisponivel')),
  name text not null,
  description text not null,
  enabled boolean not null default false,
  config jsonb not null default '{}'::jsonb,
  updated_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.automation_rules is
  'Automações prioritárias A–I do TXT §8. Nascem desligadas: testar/simular antes de ativar. Nenhuma ação externa automática.';
insert into public.automation_rules (key, name, description, config) values
('lead_sem_contato','A · Lead sem contato','Lead aprovado sem interação pelo período configurado gera lembrete interno. Nunca envia mensagem.','{"dias_sem_contato":3}'::jsonb),
('proposta_pendente','B · Proposta pendente','Proposta enviada sem atualização após o prazo gera tarefa de follow-up.','{"dias_sem_atualizacao":3}'::jsonb),
('proposta_aprovada','C · Proposta aprovada','Proposta aprovada sem contrato gera tarefa para oferecer contrato e onboarding com revisão humana.','{}'::jsonb),
('contrato_vencendo','D · Contrato vencendo','Contrato dentro da janela de vencimento notifica e cria tarefa de renovação.','{"dias_antes":30}'::jsonb),
('projeto_atrasado','E · Projeto/tarefa atrasado','Projeto ou tarefa vencido sem conclusão notifica e destaca.','{}'::jsonb),
('chamado_critico','F · Chamado crítico','Chamado crítico aberto notifica responsáveis e sócios.','{}'::jsonb),
('oportunidade_growth','G · Oportunidade Growth','Cliente ativo sem serviço complementar registrado gera oportunidade para revisão humana.','{"dias_sem_contato":60}'::jsonb),
('estoque_baixo','H · Estoque baixo','Produto abaixo do estoque mínimo gera alerta de reposição.','{}'::jsonb),
('site_indisponivel','I · Site indisponível','Falhas repetidas confirmadas no monitoramento criam incidente interno e notificam.','{"falhas_para_incidente":3}'::jsonb)
on conflict (key) do nothing;

create table if not exists public.automation_runs (
  id uuid primary key default gen_random_uuid(),
  rule_key text not null references public.automation_rules (key),
  dedupe_key text not null unique,
  status text not null default 'concluido'
    check (status in ('simulacao','concluido','erro','ignorado_duplicado')),
  entity_type text,
  entity_id text,
  detail jsonb not null default '{}'::jsonb,
  attempts integer not null default 1 check (attempts >= 1),
  error_message text,
  created_by uuid references public.profiles (id),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists automation_runs_rule_idx
  on public.automation_runs (rule_key, created_at desc);
comment on table public.automation_runs is
  'Histórico de execução das automações. dedupe_key única garante idempotência: retry não duplica tarefa/notificação/oportunidade.';

-- ------------------------------------------- Monitoramento de sites
create table if not exists public.monitored_sites (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  url text not null,
  client_id uuid references public.clients (id),
  project_id uuid references public.projects (id),
  active boolean not null default true,
  check_interval_minutes integer not null default 1440
    check (check_interval_minutes between 60 and 10080),
  consecutive_failures integer not null default 0
    check (consecutive_failures >= 0),
  last_status text check (last_status is null or last_status in ('ok','falha')),
  last_http_status integer,
  last_checked_at timestamptz,
  ssl_expires_at timestamptz,
  created_by uuid references public.profiles (id),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists monitored_sites_active_idx
  on public.monitored_sites (active, last_checked_at)
  where deleted_at is null;

create table if not exists public.site_checks (
  id uuid primary key default gen_random_uuid(),
  monitored_site_id uuid not null references public.monitored_sites (id)
    on delete restrict,
  checked_at timestamptz not null default now(),
  ok boolean not null,
  http_status integer,
  final_url text,
  response_ms integer check (response_ms is null or response_ms >= 0),
  ssl_valid boolean,
  ssl_expires_at timestamptz,
  error_message text,
  created_at timestamptz not null default now()
);
create index if not exists site_checks_site_idx
  on public.site_checks (monitored_site_id, checked_at desc);
comment on table public.site_checks is
  'Histórico de verificações reais de disponibilidade/HTTP/SSL dos sites cadastrados. Sem varredura intrusiva.';

-- ------------------------------------------- Intelligence (consultas)
create table if not exists public.intelligence_queries (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id),
  question_key text not null,
  filters jsonb not null default '{}'::jsonb,
  result_count integer check (result_count is null or result_count >= 0),
  insufficient_data boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists intelligence_queries_profile_idx
  on public.intelligence_queries (profile_id, created_at desc);
comment on table public.intelligence_queries is
  'Registro de consultas estruturadas do Intelligence, sem dado sensível desnecessário. Parte generativa pendente de provedor configurado pelos sócios.';

-- ------------------------------------------- Marketing manual + criativos
create table if not exists public.marketing_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  client_id uuid references public.clients (id),
  channel text not null default 'manual',
  objective text,
  status text not null default 'planejada'
    check (status in ('planejada','ativa','pausada','encerrada')),
  starts_on date,
  ends_on date,
  budget_amount numeric(14,2) check (budget_amount is null or budget_amount >= 0),
  source text not null default 'manual' check (source in ('manual','google_ads','meta_ads')),
  manual_metrics jsonb not null default '{}'::jsonb,
  notes text,
  created_by uuid references public.profiles (id),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
create index if not exists marketing_campaigns_status_idx
  on public.marketing_campaigns (status, starts_on)
  where deleted_at is null;
comment on table public.marketing_campaigns is
  'Campanhas com dados manuais identificados como manuais. Google/Meta Ads só com OAuth real (pendente de configuração); métrica nunca simulada.';

create table if not exists public.creative_assets (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  campaign_id uuid references public.marketing_campaigns (id),
  client_id uuid references public.clients (id),
  asset_type text not null default 'arte',
  url text check (url is null or url ~ '^https://'),
  tags text[] not null default '{}',
  version integer not null default 1 check (version >= 1),
  rights_notes text,
  created_by uuid references public.profiles (id),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists creative_assets_campaign_idx
  on public.creative_assets (campaign_id, version desc)
  where deleted_at is null;

-- ------------------------------------------- Base de conhecimento
create table if not exists public.knowledge_articles (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  category text not null default 'procedimento',
  body_markdown text not null default '',
  status text not null default 'publicado'
    check (status in ('rascunho','publicado','arquivado')),
  version integer not null default 1 check (version >= 1),
  owner_profile uuid references public.profiles (id),
  created_by uuid references public.profiles (id),
  updated_by uuid references public.profiles (id),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists knowledge_articles_category_idx
  on public.knowledge_articles (category, status)
  where deleted_at is null;

-- ------------------------------------------- índices da busca global
-- A busca do topo (src/app/api/search/global/route.ts) filtra por ilike
-- nas colunas abaixo; trigram em cada uma evita varredura completa
-- conforme a base cresce. Nomes reais do schema acumulado (001–034):
-- clients NÃO tem coluna "name" — é company_name/contact_name; leads é
-- company_name; projects é name; merchants é display_name; otimização
-- é company_name. Os índices de company_name/name/display_name já
-- nasceram na 033 e são repetidos aqui com o mesmo nome (if not exists)
-- para a 035 ser autossuficiente.
-- Cada índice só é criado se a tabela/coluna de texto existir de fato:
-- índice de performance nunca pode bloquear a migration (em 24/12 a
-- aplicação em produção parou com column "name" does not exist).
create extension if not exists pg_trgm;
do $$
declare
  item record;
begin
  for item in
    select * from (values
      ('leads_company_trgm_idx','leads','company_name'),
      ('leads_city_trgm_idx','leads','city'),
      ('leads_niche_trgm_idx','leads','niche'),
      ('leads_phone_trgm_idx','leads','phone'),
      ('leads_email_trgm_idx','leads','email'),
      ('clients_company_trgm_idx','clients','company_name'),
      ('clients_contact_trgm_idx','clients','contact_name'),
      ('clients_city_trgm_idx','clients','city'),
      ('clients_email_trgm_idx','clients','email'),
      ('clients_phone_trgm_idx','clients','phone'),
      ('contracts_city_trgm_idx','contracts','city'),
      ('projects_name_trgm_idx','projects','name'),
      ('projects_product_trgm_idx','projects','product'),
      ('projects_niche_trgm_idx','projects','niche'),
      ('merchants_display_trgm_idx','merchants','display_name'),
      ('merchants_slug_trgm_idx','merchants','slug'),
      ('otimizacao_company_trgm_idx','otimizacao_google_projects','company_name'),
      ('otimizacao_code_trgm_idx','otimizacao_google_projects','code'),
      ('otimizacao_city_trgm_idx','otimizacao_google_projects','city')
    ) as t(idx, tbl, col)
  loop
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = item.tbl
        and column_name = item.col
        and data_type in ('text','character varying','character')
    ) then
      execute format(
        'create index if not exists %I on public.%I using gin (%I gin_trgm_ops)',
        item.idx, item.tbl, item.col);
    else
      raise notice 'trigram ignorado: %.% não existe neste banco', item.tbl, item.col;
    end if;
  end loop;
end $$;
-- knowledge_articles nasce nesta migration: colunas garantidas.
create index if not exists knowledge_title_trgm_idx
  on public.knowledge_articles using gin (title gin_trgm_ops);
create index if not exists knowledge_category_trgm_idx
  on public.knowledge_articles using gin (category gin_trgm_ops);
create index if not exists knowledge_body_trgm_idx
  on public.knowledge_articles using gin (body_markdown gin_trgm_ops);

-- ------------------------------------------- RLS por permissão
do $$
declare
  pair record;
begin
  for pair in
    select * from (values
      ('checkup_runs','checkup'),
      ('radar_score_rules','radar'),
      ('automation_rules','automacoes'),
      ('automation_runs','automacoes'),
      ('monitored_sites','automacoes'),
      ('site_checks','automacoes'),
      ('marketing_campaigns','marketing'),
      ('creative_assets','marketing'),
      ('knowledge_articles','conhecimento')
    ) as t(tbl, module)
  loop
    execute format('alter table public.%I enable row level security', pair.tbl);
    execute format('drop policy if exists %I on public.%I',
      pair.tbl || '_perm_select', pair.tbl);
    execute format('drop policy if exists %I on public.%I',
      pair.tbl || '_perm_insert', pair.tbl);
    execute format('drop policy if exists %I on public.%I',
      pair.tbl || '_perm_update', pair.tbl);
    execute format('drop policy if exists %I on public.%I',
      pair.tbl || '_perm_delete', pair.tbl);
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.has_permission(%L, ''view''))',
      pair.tbl || '_perm_select', pair.tbl, pair.module);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (public.has_permission(%L, ''create''))',
      pair.tbl || '_perm_insert', pair.tbl, pair.module);
    execute format(
      'create policy %I on public.%I for update to authenticated using (public.has_permission(%L, ''edit'')) with check (public.has_permission(%L, ''edit''))',
      pair.tbl || '_perm_update', pair.tbl, pair.module, pair.module);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (public.has_permission(%L, ''delete''))',
      pair.tbl || '_perm_delete', pair.tbl, pair.module);
  end loop;
end $$;

-- Consultas do Intelligence: cada usuário só vê/registra as próprias.
alter table public.intelligence_queries enable row level security;
drop policy if exists intelligence_queries_own_select
  on public.intelligence_queries;
create policy intelligence_queries_own_select
  on public.intelligence_queries for select to authenticated
  using (profile_id = auth.uid()
    and public.has_permission('intelligence','view'));
drop policy if exists intelligence_queries_own_insert
  on public.intelligence_queries;
create policy intelligence_queries_own_insert
  on public.intelligence_queries for insert to authenticated
  with check (profile_id = auth.uid()
    and public.has_permission('intelligence','view'));

-- ------------------------------------------- updated_at + auditoria
do $$
declare t text;
begin
  foreach t in array array[
    'checkup_runs','radar_score_rules','automation_rules',
    'automation_runs','monitored_sites','marketing_campaigns',
    'creative_assets','knowledge_articles']
  loop
    execute format('drop trigger if exists %I_touch on public.%I', t, t);
    execute format(
      'create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()',
      t, t);
  end loop;
  foreach t in array array[
    'checkup_runs','radar_score_rules','automation_rules',
    'monitored_sites','marketing_campaigns','creative_assets',
    'knowledge_articles']
  loop
    execute format('drop trigger if exists %I_audit on public.%I', t, t);
    execute format(
      'create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.audit_change()',
      t, t);
  end loop;
end $$;

commit;
