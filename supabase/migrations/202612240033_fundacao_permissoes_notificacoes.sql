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
('admin','dashboard','view'),
('admin','buscar','view'),
('admin','buscar','create'),
('admin','buscar','edit'),
('admin','buscar','export'),
('admin','leads','view'),
('admin','leads','create'),
('admin','leads','edit'),
('admin','leads','export'),
('admin','clientes','view'),
('admin','clientes','create'),
('admin','clientes','edit'),
('admin','contratos','view'),
('admin','contratos','create'),
('admin','contratos','edit'),
('admin','projetos','view'),
('admin','projetos','create'),
('admin','projetos','edit'),
('admin','studio','view'),
('admin','studio','create'),
('admin','studio','edit'),
('admin','financeiro','view'),
('admin','fideliza','view'),
('admin','fideliza','edit'),
('admin','estoque','view'),
('admin','estoque','create'),
('admin','estoque','edit'),
('admin','otimizacao_google','view'),
('admin','otimizacao_google','create'),
('admin','otimizacao_google','edit'),
('admin','espiao_ticket','view'),
('admin','espiao_ticket','edit'),
('admin','usuarios','view'),
('admin','configuracoes','view'),
('admin','auditoria','view'),
('admin','notificacoes','view'),
('admin','notificacoes','edit'),
('comercial','dashboard','view'),
('comercial','buscar','view'),
('comercial','buscar','create'),
('comercial','buscar','edit'),
('comercial','leads','view'),
('comercial','leads','create'),
('comercial','leads','edit'),
('comercial','leads','export'),
('comercial','clientes','view'),
('comercial','clientes','create'),
('comercial','clientes','edit'),
('comercial','contratos','view'),
('comercial','contratos','create'),
('comercial','contratos','edit'),
('comercial','projetos','view'),
('comercial','projetos','create'),
('comercial','projetos','edit'),
('comercial','studio','view'),
('comercial','fideliza','view'),
('comercial','estoque','view'),
('comercial','otimizacao_google','view'),
('comercial','otimizacao_google','edit'),
('comercial','espiao_ticket','view'),
('comercial','espiao_ticket','edit'),
('comercial','notificacoes','view'),
('comercial','notificacoes','edit'),
('criador_sites','dashboard','view'),
('criador_sites','buscar','view'),
('criador_sites','leads','view'),
('criador_sites','clientes','view'),
('criador_sites','contratos','view'),
('criador_sites','projetos','view'),
('criador_sites','projetos','edit'),
('criador_sites','studio','view'),
('criador_sites','studio','create'),
('criador_sites','studio','edit'),
('criador_sites','fideliza','view'),
('criador_sites','estoque','view'),
('criador_sites','otimizacao_google','view'),
('criador_sites','espiao_ticket','view'),
('criador_sites','notificacoes','view'),
('criador_sites','notificacoes','edit'),
('financeiro','dashboard','view'),
('financeiro','leads','view'),
('financeiro','clientes','view'),
('financeiro','contratos','view'),
('financeiro','projetos','view'),
('financeiro','financeiro','view'),
('financeiro','financeiro','create'),
('financeiro','financeiro','edit'),
('financeiro','financeiro','export'),
('financeiro','fideliza','view'),
('financeiro','estoque','view'),
('financeiro','otimizacao_google','view'),
('financeiro','espiao_ticket','view'),
('financeiro','notificacoes','view'),
('financeiro','notificacoes','edit'),
('estoque','dashboard','view'),
('estoque','leads','view'),
('estoque','fideliza','view'),
('estoque','estoque','view'),
('estoque','estoque','create'),
('estoque','estoque','edit'),
('estoque','estoque','export'),
('estoque','espiao_ticket','view'),
('estoque','notificacoes','view'),
('estoque','notificacoes','edit'),
('atendimento','dashboard','view'),
('atendimento','buscar','view'),
('atendimento','leads','view'),
('atendimento','leads','create'),
('atendimento','leads','edit'),
('atendimento','clientes','view'),
('atendimento','clientes','edit'),
('atendimento','contratos','view'),
('atendimento','projetos','view'),
('atendimento','fideliza','view'),
('atendimento','fideliza','edit'),
('atendimento','estoque','view'),
('atendimento','otimizacao_google','view'),
('atendimento','espiao_ticket','view'),
('atendimento','notificacoes','view'),
('atendimento','notificacoes','edit'),
('somente_leitura','dashboard','view'),
('somente_leitura','buscar','view'),
('somente_leitura','leads','view'),
('somente_leitura','clientes','view'),
('somente_leitura','contratos','view'),
('somente_leitura','projetos','view'),
('somente_leitura','studio','view'),
('somente_leitura','fideliza','view'),
('somente_leitura','estoque','view'),
('somente_leitura','otimizacao_google','view'),
('somente_leitura','espiao_ticket','view'),
('somente_leitura','notificacoes','view'),
('somente_leitura','notificacoes','edit')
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
