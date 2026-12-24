-- InVertex Intelligence — Diagnóstico Digital (especificação própria
-- v1.0, §3–21). Migration ADITIVA, transacional e idempotente: nenhuma
-- tabela/coluna existente é removida e nenhum dado é apagado.
-- BACKUP OBRIGATÓRIO ANTES DE APLICAR: exportação manual do banco
-- (Supabase Dashboard -> Database -> Backups/Export, ou pg_dump com a
-- connection string do projeto), guardada fora do GitHub. Plano Free não
-- tem backup automático restaurável verificável (auditoria Fase 0).
-- Ordem: exportação -> aplicar esta migration 038 no SQL Editor ->
-- merge do PR do módulo -> deploy Vercel -> conferência ao vivo.
-- Reverter: código pelo revert do PR; tabelas/bucket novos são aditivos
-- e não quebram o código anterior. Nunca apagar o bucket 'diagnostico'
-- com evidência/PDF real sem exportar os arquivos antes.
--
-- Regra do módulo: achado automático só com evidência real (Check-up
-- para site, materiais enviados, dados declarados). Sem evidência =
-- 'nao_avaliado'. Google/Instagram nunca são raspados nem acessados
-- contornando login. IA generativa sem provedor = pendente de
-- configuração declarada; nada é simulado.

begin;

-- ------------------------------------------------- permissões novas
-- Módulo 'diagnostico' na matriz granular (033). Lista = 036 + novo.
alter table public.role_permissions
  drop constraint if exists role_permissions_module_check;
alter table public.role_permissions
  add constraint role_permissions_module_check check (module in (
    'dashboard','buscar','leads','clientes','propostas','contratos',
    'projetos','tarefas','atendimento','studio','financeiro','fideliza',
    'estoque','otimizacao_google','espiao_ticket','checkup','radar',
    'relatorios','automacoes','intelligence','marketing','conhecimento',
    'portal','documentos','produtos','diagnostico',
    'usuarios','configuracoes','auditoria','notificacoes'));

-- Seed espelhando o Check-up: admin/comercial view/create/edit/export,
-- criador_sites view, financeiro view, atendimento view/create/edit,
-- somente_leitura view. admin_master é total via has_permission().
-- on conflict do nothing: reaplicar não desfaz ajuste feito na tela.
insert into public.role_permissions (role, module, action, allowed) values
('admin','diagnostico','view',true),
('admin','diagnostico','create',true),
('admin','diagnostico','edit',true),
('admin','diagnostico','export',true),
('comercial','diagnostico','view',true),
('comercial','diagnostico','create',true),
('comercial','diagnostico','edit',true),
('comercial','diagnostico','export',true),
('criador_sites','diagnostico','view',true),
('financeiro','diagnostico','view',true),
('atendimento','diagnostico','view',true),
('somente_leitura','diagnostico','view',true)
on conflict (role, module, action) do nothing;

-- ------------------------------------------------------- diagnóstico
create table if not exists public.digital_diagnostics (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads (id),
  client_id uuid references public.clients (id),
  company_name text not null
    check (char_length(trim(company_name)) between 2 and 200),
  trade_name text,
  segment text,
  city text,
  state text check (state is null or char_length(state) = 2),
  service_area text,
  website_url text check (website_url is null or website_url ~ '^https?://'),
  google_url text check (google_url is null or google_url ~ '^https?://'),
  instagram_handle text,
  instagram_url text check (instagram_url is null or instagram_url ~ '^https?://'),
  other_urls jsonb not null default '[]'::jsonb
    check (jsonb_typeof(other_urls) = 'array'),
  contact_name text,
  contact_phone text,
  contact_email text,
  owner_id uuid references public.profiles (id),
  assigned_to uuid references public.profiles (id),
  lead_source text,
  known_services text,
  target_audience text,
  commercial_goal text,
  internal_notes text,
  scope text not null default 'completo'
    check (scope in ('google','site','instagram','completo')),
  status text not null default 'rascunho'
    check (status in (
      'rascunho','aguardando_materiais','pronto_para_analise','em_analise',
      'revisao_interna','aprovado','pdf_gerado','apresentado',
      'convertido_proposta','convertido_cliente','arquivado','erro')),
  methodology_version text not null default 'diagnostico-v1',
  show_score boolean not null default true,
  checkup_run_id uuid references public.checkup_runs (id),
  proposal_id uuid references public.proposals (id),
  analysis_sources jsonb not null default '[]'::jsonb
    check (jsonb_typeof(analysis_sources) = 'array'),
  analysis_error text,
  created_by uuid references public.profiles (id),
  analyzed_at timestamptz,
  approved_at timestamptz,
  approved_by uuid references public.profiles (id),
  presented_at timestamptz,
  presentation_result text
    check (presentation_result is null or presentation_result in (
      'sem_retorno','interessado','proposta_solicitada','recusou',
      'convertido','outro')),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists digital_diagnostics_status_idx
  on public.digital_diagnostics (status, created_at desc);
create index if not exists digital_diagnostics_assigned_idx
  on public.digital_diagnostics (assigned_to, created_at desc)
  where assigned_to is not null;
create index if not exists digital_diagnostics_lead_idx
  on public.digital_diagnostics (lead_id, created_at desc)
  where lead_id is not null;
create index if not exists digital_diagnostics_client_idx
  on public.digital_diagnostics (client_id, created_at desc)
  where client_id is not null;
create index if not exists digital_diagnostics_company_idx
  on public.digital_diagnostics (lower(company_name));
comment on table public.digital_diagnostics is
  'Diagnóstico Digital (InVertex Intelligence): prospect/cliente, canais, status e vínculos. Nota interna nunca entra no PDF do cliente.';

-- ---------------------------------------------------- anexos/evidência
create table if not exists public.diagnostic_assets (
  id uuid primary key default gen_random_uuid(),
  diagnostic_id uuid not null
    references public.digital_diagnostics (id) on delete cascade,
  channel text not null default 'geral'
    check (channel in ('google','site','instagram','geral')),
  storage_path text not null,
  filename text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 15728640),
  description text,
  uploaded_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (diagnostic_id, storage_path)
);
create index if not exists diagnostic_assets_diagnostic_idx
  on public.diagnostic_assets (diagnostic_id, channel, created_at);
comment on table public.diagnostic_assets is
  'Evidência enviada (print/PDF/texto) em bucket privado diagnostico; acesso só por URL assinada temporária.';

-- ------------------------------------------------------------ achados
create table if not exists public.diagnostic_findings (
  id uuid primary key default gen_random_uuid(),
  diagnostic_id uuid not null
    references public.digital_diagnostics (id) on delete cascade,
  channel text not null
    check (channel in ('google','site','instagram','integrado')),
  finding_type text not null
    check (finding_type in (
      'ponto_forte','ponto_atencao','oportunidade','nao_avaliado')),
  title text not null check (char_length(trim(title)) between 2 and 300),
  description text not null,
  evidence_reference text,
  source_type text not null default 'observado'
    check (source_type in ('medido','observado','fornecido','hipotese')),
  source_url text check (source_url is null or source_url ~ '^https?://'),
  observed_at timestamptz not null default now(),
  priority text not null default 'media'
    check (priority in ('alta','media','baixa')),
  confidence text not null default 'media'
    check (confidence in ('alta','media','baixa')),
  service_key text check (service_key is null or char_length(service_key) <= 60),
  internal_note text,
  client_visible boolean not null default true,
  needs_validation boolean not null default false,
  sort_order integer not null default 0,
  origin text not null default 'manual'
    check (origin in ('automatico','manual')),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists diagnostic_findings_diagnostic_idx
  on public.diagnostic_findings (diagnostic_id, channel, sort_order);
comment on table public.diagnostic_findings is
  'Achado com evidência/fonte/data. Sem evidência = nao_avaliado. internal_note é só inteligência interna, nunca vai ao PDF.';

-- ------------------------------------------------------ recomendações
create table if not exists public.diagnostic_recommendations (
  id uuid primary key default gen_random_uuid(),
  diagnostic_id uuid not null
    references public.digital_diagnostics (id) on delete cascade,
  service_key text not null check (char_length(service_key) <= 60),
  finding_id uuid references public.diagnostic_findings (id) on delete set null,
  justification text not null,
  expected_benefit text not null,
  priority text not null default 'media'
    check (priority in ('alta','media','baixa')),
  horizon text not null default 'proxima'
    check (horizon in ('imediata','proxima','expansao')),
  dependencies text,
  questions text,
  origin text not null default 'automatico'
    check (origin in ('automatico','manual')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists diagnostic_recommendations_diagnostic_idx
  on public.diagnostic_recommendations (diagnostic_id, priority);
comment on table public.diagnostic_recommendations is
  'Serviço InVertex recomendado somente com achado que justifica. Sem preço: valor nasce na proposta.';

-- ------------------------------------------------------- PDFs/versões
create table if not exists public.diagnostic_reports (
  id uuid primary key default gen_random_uuid(),
  diagnostic_id uuid not null
    references public.digital_diagnostics (id) on delete cascade,
  version integer not null check (version >= 1),
  storage_path text not null,
  generated_by uuid references public.profiles (id),
  sections jsonb not null default '{}'::jsonb
    check (jsonb_typeof(sections) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (diagnostic_id, version)
);
create index if not exists diagnostic_reports_diagnostic_idx
  on public.diagnostic_reports (diagnostic_id, version desc);
comment on table public.diagnostic_reports is
  'Versões do PDF executivo no bucket privado. sections guarda o conteúdo externo gerado (sem nota interna).';

-- ------------------------------------------------- modelos de análise
create table if not exists public.diagnostic_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(trim(name)) between 2 and 160),
  scope text not null check (scope in ('google','site','instagram','completo')),
  description text,
  checklist jsonb not null default '[]'::jsonb
    check (jsonb_typeof(checklist) = 'array'),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.diagnostic_templates is
  'Modelos de análise por canal com checklist honesto do que conferir nos materiais fornecidos.';

insert into public.diagnostic_templates (name, scope, description, checklist) values
('Google / Perfil da Empresa', 'google',
 'Conferência do Perfil da Empresa a partir de prints e dados fornecidos. Sem acesso autorizado, item sem material fica não avaliado.',
 '["Nome, categoria e descrição conferem com o negócio","Endereço/área de atendimento, telefone, site e horários visíveis","Fotos atuais e representativas nos materiais","Produtos/serviços apresentados","Publicações visíveis nos materiais","Avaliações e respostas visíveis nos materiais (sem inventar nota)","Consistência com site e Instagram"]'::jsonb),
('Site', 'site',
 'Verificações reais do motor do Check-up (disponibilidade, HTTPS, tempo, title/description, Open Graph, viewport, acessibilidade básica, estrutura, robots/sitemap) mais leitura dos materiais enviados.',
 '["Site responde e URL final registrada","HTTPS e certificado válidos","Title e meta description presentes","Open Graph para compartilhamento","Viewport mobile declarado","Clareza da proposta de valor e chamadas para ação nos materiais","Formas de contato visíveis (WhatsApp, telefone, e-mail)","Coerência com Google e Instagram"]'::jsonb),
('Instagram', 'instagram',
 'Leitura do perfil a partir de prints e dados fornecidos. Sem insights fornecidos, alcance/engajamento não são avaliados.',
 '["Nome, identificador e foto do perfil","Bio clara com proposta de valor","Link da bio presente e coerente","Destaques organizados nos materiais","Identidade visual consistente nos materiais","Apresentação de produtos/serviços","Chamadas para ação nas legendas fornecidas","Coerência com site e Google"]'::jsonb),
('Completo (integrado)', 'completo',
 'Google + site + Instagram e coerência entre canais: nome, telefone, site e posicionamento comparados apenas entre dados declarados.',
 '["Canais avaliados individualmente com evidência","Nome consistente entre canais","Telefone/WhatsApp consistente entre registros","Site e Instagram apontam um para o outro","Caminho descoberta -> contato -> conversão sem beco sem saída observado","Oportunidades priorizadas com achado que justifica"]'::jsonb)
on conflict (name) do nothing;

-- ------------------------------------------------------ configurações
create table if not exists public.diagnostic_settings (
  key text primary key check (char_length(key) between 2 and 80),
  value jsonb not null default 'null'::jsonb,
  description text,
  updated_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.diagnostic_settings is
  'Configurações do Diagnóstico Digital: contatos oficiais do PDF e padrões. Contato vazio não aparece no PDF; nada é inventado.';

insert into public.diagnostic_settings (key, value, description) values
('contato_nome', '""'::jsonb, 'Nome de contato exibido na página final do PDF (vazio = não exibir).'),
('contato_whatsapp', '""'::jsonb, 'WhatsApp oficial exibido na página final do PDF (vazio = não exibir).'),
('contato_email', '""'::jsonb, 'E-mail oficial exibido na página final do PDF (vazio = não exibir).'),
('contato_site', '""'::jsonb, 'Site oficial exibido na página final do PDF (vazio = não exibir).'),
('contato_instagram', '""'::jsonb, 'Instagram oficial exibido na página final do PDF (vazio = não exibir).'),
('mostrar_score_padrao', 'true'::jsonb, 'Padrão de exibição do score no PDF de novos diagnósticos (score só com Check-up e cobertura mínima).')
on conflict (key) do nothing;

-- Índice de apoio em tabela preexistente, com guarda de existência:
-- busca de lead por nome ao vincular diagnóstico sem duplicar cadastro.
do $$
begin
  if to_regclass('public.leads') is not null then
    execute 'create index if not exists leads_company_lower_idx '
      || 'on public.leads (lower(company_name))';
  end if;
  if to_regclass('public.checkup_runs') is not null then
    execute 'create index if not exists checkup_runs_lead_idx '
      || 'on public.checkup_runs (lead_id, created_at desc) '
      || 'where lead_id is not null';
  end if;
end $$;

-- ------------------------------------------- bucket privado de storage
-- Mesmo padrão do bucket de documentos (036), sem sobrescrever ajuste:
-- on conflict do nothing preserva o bucket se ele já existir.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('diagnostico', 'diagnostico', false, 15728640,
  array['image/png','image/jpeg','image/webp','application/pdf',
        'text/plain','text/markdown'])
on conflict (id) do nothing;

-- ------------------------------------------------------------ RLS
do $$
declare
  pair record;
begin
  -- Excluir achado/anexo/recomendação é parte da revisão (edit): a
  -- reanálise substitui achados automáticos e o revisor remove o que
  -- estiver errado. Excluir o diagnóstico em si exige delete.
  for pair in
    select * from (values
      ('digital_diagnostics','diagnostico','delete'),
      ('diagnostic_assets','diagnostico','edit'),
      ('diagnostic_findings','diagnostico','edit'),
      ('diagnostic_recommendations','diagnostico','edit'),
      ('diagnostic_reports','diagnostico','delete'),
      ('diagnostic_templates','diagnostico','delete')
    ) as t(tbl, module, delete_action)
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
      'create policy %I on public.%I for delete to authenticated using (public.has_permission(%L, %L))',
      pair.tbl || '_perm_delete', pair.tbl, pair.module, pair.delete_action);
  end loop;
end $$;

-- Configurações: leitura por permissão do módulo, escrita só administrar
-- (mesmo padrão de contract_templates na 034).
alter table public.diagnostic_settings enable row level security;
drop policy if exists diagnostic_settings_select on public.diagnostic_settings;
create policy diagnostic_settings_select on public.diagnostic_settings
  for select to authenticated using (public.has_permission('diagnostico','view'));
drop policy if exists diagnostic_settings_write on public.diagnostic_settings;
create policy diagnostic_settings_write on public.diagnostic_settings
  for all to authenticated
  using (public.has_permission('diagnostico','admin'))
  with check (public.has_permission('diagnostico','admin'));

-- Storage privado: só autenticado com permissão do módulo. Upload de
-- evidência (create/edit) e de PDF gerado (export); leitura (URL
-- assinada) exige view; remoção de evidência exige edit.
drop policy if exists diagnostico_storage_insert on storage.objects;
create policy diagnostico_storage_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'diagnostico'
    and (public.has_permission('diagnostico','create')
      or public.has_permission('diagnostico','edit')
      or public.has_permission('diagnostico','export')));
drop policy if exists diagnostico_storage_select on storage.objects;
create policy diagnostico_storage_select on storage.objects
  for select to authenticated using (
    bucket_id = 'diagnostico'
    and public.has_permission('diagnostico','view'));
drop policy if exists diagnostico_storage_update on storage.objects;
create policy diagnostico_storage_update on storage.objects
  for update to authenticated
  using (bucket_id = 'diagnostico'
         and public.has_permission('diagnostico','edit'))
  with check (bucket_id = 'diagnostico'
              and public.has_permission('diagnostico','edit'));
drop policy if exists diagnostico_storage_delete on storage.objects;
create policy diagnostico_storage_delete on storage.objects
  for delete to authenticated using (
    bucket_id = 'diagnostico'
    and public.has_permission('diagnostico','edit'));

-- ---------------------------------------------- updated_at e auditoria
do $$
declare t text;
begin
  foreach t in array array[
    'digital_diagnostics','diagnostic_assets','diagnostic_findings',
    'diagnostic_recommendations','diagnostic_reports',
    'diagnostic_templates','diagnostic_settings']
  loop
    execute format('drop trigger if exists %I_touch on public.%I', t, t);
    execute format(
      'create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()',
      t, t);
  end loop;
  foreach t in array array[
    'digital_diagnostics','diagnostic_assets','diagnostic_findings',
    'diagnostic_recommendations','diagnostic_reports']
  loop
    execute format('drop trigger if exists %I_audit on public.%I', t, t);
    execute format(
      'create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.audit_change()',
      t, t);
  end loop;
end $$;

commit;
