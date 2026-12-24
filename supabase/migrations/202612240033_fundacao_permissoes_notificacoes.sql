-- 24/12/2026 — Fase 1 (Fundação global): permissões granulares por
-- módulo/ação validadas no banco, central de notificações persistida,
-- índices de busca global e logs protegidos contra alteração.
--
-- ANTES DE APLICAR: exportação manual do banco (plano Free sem backup
-- automático verificável) — procedimento em docs/CHANGELOG-FASES.md,
-- Fase 1, item de backup. Migration aditiva e transacional: nenhuma
-- tabela ou dado é apagado. Reversão documentada no changelog.
--
-- Papéis do TXT no enum existente: admin_master = Sócio/Administrador
-- total (Pablo e Matheus, sempre acesso total), admin/criador_sites/
-- estoque/atendimento = Operação, comercial = Comercial,
-- financeiro = Financeiro, somente_leitura = Leitura.

begin;

-- ------------------------------------------------- permissões granulares
create table if not exists public.role_permissions (
  role public.app_role not null,
  module text not null check (module in (
    'dashboard','buscar','leads','clientes','contratos','projetos',
    'studio','financeiro','fideliza','estoque','otimizacao_google',
    'espiao_ticket','usuarios','configuracoes','auditoria','notificacoes')),
  action text not null check (action in (
    'view','create','edit','delete','export','admin')),
  allowed boolean not null default false,
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  primary key (role, module, action)
);
comment on table public.role_permissions is
  'Permissão granular por papel/módulo/ação (Fase 1). Linha explícita vence o padrão do código; admin_master sempre pode.';

alter table public.role_permissions enable row level security;
drop policy if exists role_permissions_read_active on public.role_permissions;
create policy role_permissions_read_active on public.role_permissions
  for select to authenticated using (public.is_active_user());
drop policy if exists role_permissions_master_write on public.role_permissions;
create policy role_permissions_master_write on public.role_permissions
  for all to authenticated
  using (public.is_admin_master()) with check (public.is_admin_master());

-- Seed do padrão (espelha src/lib/domain/permissions.ts). Só linhas
-- permitidas; ausência de linha = negado para papéis não-master.
-- on conflict do nothing: reaplicar não desfaz ajuste feito na tela.
insert into public.role_permissions (role, module, action, allowed) values
('admin','dashboard','view',true),
('admin','buscar','view',true),
('admin','buscar','create',true),
('admin','buscar','edit',true),
('admin','buscar','export',true),
('admin','leads','view',true),
('admin','leads','create',true),
('admin','leads','edit',true),
('admin','leads','export',true),
('admin','clientes','view',true),
('admin','clientes','create',true),
('admin','clientes','edit',true),
('admin','contratos','view',true),
('admin','contratos','create',true),
('admin','contratos','edit',true),
('admin','projetos','view',true),
('admin','projetos','create',true),
('admin','projetos','edit',true),
('admin','studio','view',true),
('admin','studio','create',true),
('admin','studio','edit',true),
('admin','financeiro','view',true),
('admin','fideliza','view',true),
('admin','fideliza','edit',true),
('admin','estoque','view',true),
('admin','estoque','create',true),
('admin','estoque','edit',true),
('admin','otimizacao_google','view',true),
('admin','otimizacao_google','create',true),
('admin','otimizacao_google','edit',true),
('admin','espiao_ticket','view',true),
('admin','espiao_ticket','edit',true),
('admin','usuarios','view',true),
('admin','configuracoes','view',true),
('admin','auditoria','view',true),
('admin','notificacoes','view',true),
('admin','notificacoes','edit',true),
('comercial','dashboard','view',true),
('comercial','buscar','view',true),
('comercial','buscar','create',true),
('comercial','buscar','edit',true),
('comercial','leads','view',true),
('comercial','leads','create',true),
('comercial','leads','edit',true),
('comercial','leads','export',true),
('comercial','clientes','view',true),
('comercial','clientes','create',true),
('comercial','clientes','edit',true),
('comercial','contratos','view',true),
('comercial','contratos','create',true),
('comercial','contratos','edit',true),
('comercial','projetos','view',true),
('comercial','projetos','create',true),
('comercial','projetos','edit',true),
('comercial','studio','view',true),
('comercial','fideliza','view',true),
('comercial','estoque','view',true),
('comercial','otimizacao_google','view',true),
('comercial','otimizacao_google','edit',true),
('comercial','espiao_ticket','view',true),
('comercial','espiao_ticket','edit',true),
('comercial','notificacoes','view',true),
('comercial','notificacoes','edit',true),
('criador_sites','dashboard','view',true),
('criador_sites','buscar','view',true),
('criador_sites','leads','view',true),
('criador_sites','clientes','view',true),
('criador_sites','contratos','view',true),
('criador_sites','projetos','view',true),
('criador_sites','projetos','edit',true),
('criador_sites','studio','view',true),
('criador_sites','studio','create',true),
('criador_sites','studio','edit',true),
('criador_sites','fideliza','view',true),
('criador_sites','estoque','view',true),
('criador_sites','otimizacao_google','view',true),
('criador_sites','espiao_ticket','view',true),
('criador_sites','notificacoes','view',true),
('criador_sites','notificacoes','edit',true),
('financeiro','dashboard','view',true),
('financeiro','leads','view',true),
('financeiro','clientes','view',true),
('financeiro','contratos','view',true),
('financeiro','projetos','view',true),
('financeiro','financeiro','view',true),
('financeiro','financeiro','create',true),
('financeiro','financeiro','edit',true),
('financeiro','financeiro','export',true),
('financeiro','fideliza','view',true),
('financeiro','estoque','view',true),
('financeiro','otimizacao_google','view',true),
('financeiro','espiao_ticket','view',true),
('financeiro','notificacoes','view',true),
('financeiro','notificacoes','edit',true),
('estoque','dashboard','view',true),
('estoque','leads','view',true),
('estoque','fideliza','view',true),
('estoque','estoque','view',true),
('estoque','estoque','create',true),
('estoque','estoque','edit',true),
('estoque','estoque','export',true),
('estoque','espiao_ticket','view',true),
('estoque','notificacoes','view',true),
('estoque','notificacoes','edit',true),
('atendimento','dashboard','view',true),
('atendimento','buscar','view',true),
('atendimento','leads','view',true),
('atendimento','leads','create',true),
('atendimento','leads','edit',true),
('atendimento','clientes','view',true),
('atendimento','clientes','edit',true),
('atendimento','contratos','view',true),
('atendimento','projetos','view',true),
('atendimento','fideliza','view',true),
('atendimento','fideliza','edit',true),
('atendimento','estoque','view',true),
('atendimento','otimizacao_google','view',true),
('atendimento','espiao_ticket','view',true),
('atendimento','notificacoes','view',true),
('atendimento','notificacoes','edit',true),
('somente_leitura','dashboard','view',true),
('somente_leitura','buscar','view',true),
('somente_leitura','leads','view',true),
('somente_leitura','clientes','view',true),
('somente_leitura','contratos','view',true),
('somente_leitura','projetos','view',true),
('somente_leitura','studio','view',true),
('somente_leitura','fideliza','view',true),
('somente_leitura','estoque','view',true),
('somente_leitura','otimizacao_google','view',true),
('somente_leitura','espiao_ticket','view',true),
('somente_leitura','notificacoes','view',true),
('somente_leitura','notificacoes','edit',true)
on conflict (role, module, action) do nothing;

-- Checagem usada pelas policies: sócio sempre pode; demais papéis só
-- com linha permitida. Perfil inativo/inexistente: negado.
create or replace function public.has_permission(p_module text, p_action text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when public.current_role() is null then false
    when public.current_role() = 'admin_master' then true
    else exists (
      select 1 from public.role_permissions rp
      where rp.role = public.current_role()
        and rp.module = p_module and rp.action = p_action and rp.allowed
    )
  end;
$$;
revoke all on function public.has_permission(text, text) from public;
grant execute on function public.has_permission(text, text) to authenticated;

-- Policies por permissão nas tabelas operacionais centrais, substituindo
-- a leitura ampla do usuário ativo. Financeiro, estoque, Fideliza,
-- Espião e Otimização Google mantêm as policies próprias equivalentes
-- já existentes (papel/tenant), registradas na auditoria.
do $$
declare
  pair record;
begin
  for pair in
    select * from (values
      ('leads','leads'), ('lead_events','leads'),
      ('clients','clientes'), ('contracts','contratos'),
      ('projects','projetos'), ('project_checklist_items','projetos'),
      ('domains','projetos'), ('project_markdowns','studio'),
      ('github_references','studio'),
      ('search_batches','buscar'), ('search_tasks','buscar'),
      ('scheduled_searches','buscar'), ('message_templates','leads')
    ) as t(tbl, module)
  loop
    execute format('drop policy if exists %I on public.%I',
      pair.tbl || '_read_active', pair.tbl);
    execute format('drop policy if exists %I on public.%I',
      pair.tbl || '_write_ops', pair.tbl);
    execute format('drop policy if exists %I on public.%I',
      'checklist_read_active', pair.tbl);
    execute format('drop policy if exists %I on public.%I',
      'checklist_write_ops', pair.tbl);
    execute format('drop policy if exists %I on public.%I',
      'github_refs_read_active', pair.tbl);
    execute format('drop policy if exists %I on public.%I',
      'github_refs_write_ops', pair.tbl);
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

-- ------------------------------------------- central de notificações
alter table public.notifications
  add column if not exists event_key text;
comment on column public.notifications.event_key is
  'Chave única do fato por usuário (lote/resposta/follow-up/venda): materializa uma vez, lida/não lida persiste.';
create unique index if not exists notifications_profile_event_key
  on public.notifications (profile_id, event_key)
  where event_key is not null;
create index if not exists notifications_profile_unread_idx
  on public.notifications (profile_id, read_at, created_at desc);

drop policy if exists notifications_own on public.notifications;
drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications
  for select to authenticated
  using (profile_id = auth.uid() or public.is_admin_master());
drop policy if exists notifications_insert_own on public.notifications;
create policy notifications_insert_own on public.notifications
  for insert to authenticated
  with check (profile_id = auth.uid());
drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());
-- Sem policy de delete: aviso não some pela tela; histórico preservado.

-- ------------------------------------------------ logs imutáveis p/ usuário
-- audit_log e loyalty_audit_logs: leitura conforme policies existentes,
-- escrita só por RPC/servidor (service_role). Usuário comum não altera
-- nem apaga registro de auditoria.
revoke update, delete on public.audit_log from authenticated;
revoke update, delete on public.loyalty_audit_logs from authenticated;
revoke update, delete on public.lead_events from authenticated;
revoke update, delete on public.auth_attempts from authenticated;

-- ------------------------------------------------- índices da busca global
create extension if not exists pg_trgm;
create index if not exists leads_company_trgm_idx
  on public.leads using gin (company_name gin_trgm_ops);
create index if not exists clients_company_trgm_idx
  on public.clients using gin (company_name gin_trgm_ops);
create index if not exists projects_name_trgm_idx
  on public.projects using gin (name gin_trgm_ops);
create index if not exists merchants_display_trgm_idx
  on public.merchants using gin (display_name gin_trgm_ops);
create index if not exists otimizacao_company_trgm_idx
  on public.otimizacao_google_projects using gin (company_name gin_trgm_ops);
create index if not exists audit_log_created_idx
  on public.audit_log (created_at desc);
create index if not exists loyalty_audit_created_idx
  on public.loyalty_audit_logs (created_at desc);
create index if not exists lead_events_created_idx
  on public.lead_events (created_at desc);

commit;
