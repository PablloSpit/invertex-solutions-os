-- 24/12/2026 — Fase 5 (Homologação final): unifica na matriz granular
-- (role_permissions + has_permission, migration 033) as policies que
-- ainda eram próprias por papel/tenant: financeiro, estoque, Espião
-- Ticket, Otimização Google, pós-venda, auditoria, convites, tentativas
-- de acesso, fila da planilha e assinaturas. Fideliza mantém o
-- isolamento por comércio (tenant) E passa a exigir também a permissão
-- do módulo para o acesso interno; equipe do comércio e página pública
-- (service_role no servidor) não mudam. ADM Master continua total
-- (has_permission retorna true para admin_master).
--
-- ANTES DE APLICAR: exportação manual do banco (plano Free sem backup
-- automático verificável) — procedimento em docs/BACKUP-RESTAURACAO.md.
-- Migration transacional e idempotente: nenhuma tabela/dado é apagado;
-- reaplicar recria as mesmas policies. Reversão no changelog da Fase 5.

begin;

-- Semeia permissões que já existiam nas policies antigas e faltavam na
-- matriz (não desfaz ajuste explícito feito na tela: on conflict do
-- nothing preserva linha existente, inclusive allowed=false).
insert into public.role_permissions (role, module, action, allowed) values
('comercial','otimizacao_google','create',true),
('criador_sites','otimizacao_google','create',true),
('criador_sites','otimizacao_google','edit',true),
('atendimento','otimizacao_google','create',true),
('atendimento','otimizacao_google','edit',true),
('admin','espiao_ticket','create',true),
('comercial','espiao_ticket','create',true),
('criador_sites','espiao_ticket','create',true),
('criador_sites','espiao_ticket','edit',true),
('atendimento','espiao_ticket','create',true),
('atendimento','espiao_ticket','edit',true),
('estoque','estoque','delete',true)
on conflict (role, module, action) do nothing;

-- Tabelas operacionais -> módulo da matriz. Remove TODAS as policies
-- atuais da tabela e recria select/insert/update/delete por permissão.
do $$
declare
  pair record;
  pol record;
begin
  for pair in
    select * from (values
      ('payments','financeiro'), ('costs','financeiro'),
      ('recurring_costs','financeiro'), ('commissions','financeiro'),
      ('subscriptions','financeiro'), ('project_finance','financeiro'),
      ('goals','financeiro'),
      ('inventory_products','estoque'), ('inventory_units','estoque'),
      ('inventory_movements','estoque'),
      ('low_ticket_offers','espiao_ticket'),
      ('low_ticket_offer_history','espiao_ticket'),
      ('low_ticket_ideas','espiao_ticket'),
      ('low_ticket_checklist','espiao_ticket'),
      ('low_ticket_swipe','espiao_ticket'),
      ('otimizacao_google_projects','otimizacao_google'),
      ('otimizacao_google_onboarding','otimizacao_google'),
      ('otimizacao_google_access','otimizacao_google'),
      ('otimizacao_google_audits','otimizacao_google'),
      ('otimizacao_google_checklist','otimizacao_google'),
      ('otimizacao_google_files','otimizacao_google'),
      ('otimizacao_google_pendencias','otimizacao_google'),
      ('otimizacao_google_reports','otimizacao_google'),
      ('otimizacao_google_events','otimizacao_google'),
      ('otimizacao_google_monthly_tasks','otimizacao_google'),
      ('otimizacao_google_monthly_charges','otimizacao_google'),
      ('after_sales','atendimento')
    ) as t(tbl, module)
  loop
    if to_regclass('public.' || pair.tbl) is null then
      raise notice 'Fase 5: tabela % ausente, policy ignorada', pair.tbl;
      continue;
    end if;
    execute format('alter table public.%I enable row level security', pair.tbl);
    for pol in
      select policyname from pg_policies
      where schemaname = 'public' and tablename = pair.tbl
    loop
      execute format('drop policy if exists %I on public.%I',
        pol.policyname, pair.tbl);
    end loop;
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

-- Favoritos do Espião são preferência pessoal: dono + permissão
-- de visualizar o módulo (não vira dado compartilhado).
do $$
declare
  tbl text;
  pol record;
begin
  foreach tbl in array array['low_ticket_favorites']
  loop
    if to_regclass('public.' || tbl) is null then
      raise notice 'Fase 5: tabela % ausente, policy ignorada', tbl;
      continue;
    end if;
    execute format('alter table public.%I enable row level security', tbl);
    for pol in
      select policyname from pg_policies
      where schemaname = 'public' and tablename = tbl
    loop
      execute format('drop policy if exists %I on public.%I',
        pol.policyname, tbl);
    end loop;
    execute format(
      'create policy %I on public.%I for all to authenticated '
      || 'using (profile_id = auth.uid() and public.has_permission(''espiao_ticket'', ''view'')) '
      || 'with check (profile_id = auth.uid() and public.has_permission(''espiao_ticket'', ''view''))',
      tbl || '_own_perm', tbl);
  end loop;
end $$;

-- Auditoria: leitura pela permissão do módulo (antes só ADM Master;
-- a matriz já dava view ao papel admin). Escrita continua só servidor.
drop policy if exists audit_log_master_read on public.audit_log;
drop policy if exists audit_log_perm_select on public.audit_log;
create policy audit_log_perm_select on public.audit_log
  for select to authenticated
  using (public.has_permission('auditoria', 'view'));

-- Convites de usuário: administrar exige permissão admin de usuários
-- (na matriz padrão, só ADM Master tem; ajuste na tela passa a valer).
drop policy if exists invites_master_all on public.user_invites;
drop policy if exists user_invites_perm_all on public.user_invites;
create policy user_invites_perm_all on public.user_invites
  for all to authenticated
  using (public.has_permission('usuarios', 'admin'))
  with check (public.has_permission('usuarios', 'admin'));

-- Tentativas de acesso e IPs bloqueados: ver = usuários/view,
-- desbloquear (update) = usuários/admin. Insert continua só servidor.
drop policy if exists auth_attempts_master_read on public.auth_attempts;
drop policy if exists auth_attempts_perm_select on public.auth_attempts;
create policy auth_attempts_perm_select on public.auth_attempts
  for select to authenticated
  using (public.has_permission('usuarios', 'view'));
drop policy if exists blocked_ips_master_read on public.blocked_ips;
drop policy if exists blocked_ips_perm_select on public.blocked_ips;
create policy blocked_ips_perm_select on public.blocked_ips
  for select to authenticated
  using (public.has_permission('usuarios', 'view'));
drop policy if exists blocked_ips_master_update on public.blocked_ips;
drop policy if exists blocked_ips_perm_update on public.blocked_ips;
create policy blocked_ips_perm_update on public.blocked_ips
  for update to authenticated
  using (public.has_permission('usuarios', 'admin'))
  with check (public.has_permission('usuarios', 'admin'));

-- Fila/mapa da planilha: leitura pela permissão de configurações.
drop policy if exists sheet_sync_queue_admin_read on public.sheet_sync_queue;
drop policy if exists sheet_sync_queue_perm_select on public.sheet_sync_queue;
create policy sheet_sync_queue_perm_select on public.sheet_sync_queue
  for select to authenticated
  using (public.has_permission('configuracoes', 'view'));
drop policy if exists sheet_mappings_admin_read on public.sheet_mappings;
drop policy if exists sheet_mappings_perm_select on public.sheet_mappings;
create policy sheet_mappings_perm_select on public.sheet_mappings
  for select to authenticated
  using (public.has_permission('configuracoes', 'view'));

-- Assinaturas de contrato: leitura pela permissão de contratos
-- (antes qualquer usuário ativo lia).
drop policy if exists contract_signatures_active_read on public.contract_signatures;
drop policy if exists contract_signatures_perm_select on public.contract_signatures;
create policy contract_signatures_perm_select on public.contract_signatures
  for select to authenticated
  using (public.has_permission('contratos', 'view'));

-- Fideliza: isolamento por comércio preservado E permissão do módulo
-- para quem acessa como equipe interna. Quem é equipe do comércio
-- (merchant_users ativo) continua operando o próprio comércio mesmo
-- sem papel interno com permissão; sócio (admin_master) sempre pode.
-- Página pública e Wallet usam service_role no servidor: sem mudança.
create or replace function public.loyalty_internal_allowed(p_action text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin_master()
      or public.has_permission('fideliza', p_action)
      or exists (
        select 1 from public.merchant_users mu
        where mu.profile_id = auth.uid() and mu.active
      );
$$;
revoke all on function public.loyalty_internal_allowed(text) from public;
grant execute on function public.loyalty_internal_allowed(text) to authenticated;

drop policy if exists merchants_read on public.merchants;
drop policy if exists merchants_perm_select on public.merchants;
create policy merchants_perm_select on public.merchants
  for select to authenticated
  using (public.loyalty_can_access(id)
     and public.loyalty_internal_allowed('view'));
drop policy if exists merchants_write on public.merchants;
drop policy if exists merchants_perm_write on public.merchants;
create policy merchants_perm_write on public.merchants
  for all to authenticated
  using (public.loyalty_can_configure(id)
     and public.loyalty_internal_allowed('edit'))
  with check ((public.loyalty_is_super_admin()
     or public.loyalty_can_configure(id))
     and public.loyalty_internal_allowed('edit'));

drop policy if exists merchant_users_read on public.merchant_users;
drop policy if exists merchant_users_perm_select on public.merchant_users;
create policy merchant_users_perm_select on public.merchant_users
  for select to authenticated
  using ((public.loyalty_can_configure(merchant_id)
      or profile_id = auth.uid())
     and public.loyalty_internal_allowed('view'));
drop policy if exists merchant_users_write on public.merchant_users;
drop policy if exists merchant_users_perm_write on public.merchant_users;
create policy merchant_users_perm_write on public.merchant_users
  for all to authenticated
  using (public.loyalty_can_configure(merchant_id)
     and public.loyalty_internal_allowed('edit'))
  with check (public.loyalty_can_configure(merchant_id)
     and public.loyalty_internal_allowed('edit'));

drop policy if exists merchant_locations_all on public.merchant_locations;
drop policy if exists merchant_locations_perm_all on public.merchant_locations;
create policy merchant_locations_perm_all on public.merchant_locations
  for all to authenticated
  using (public.loyalty_can_access(merchant_id)
     and public.loyalty_internal_allowed('view'))
  with check (public.loyalty_can_configure(merchant_id)
     and public.loyalty_internal_allowed('edit'));

drop policy if exists loyalty_programs_read on public.loyalty_programs;
drop policy if exists loyalty_programs_perm_select on public.loyalty_programs;
create policy loyalty_programs_perm_select on public.loyalty_programs
  for select to authenticated
  using (public.loyalty_can_access(merchant_id)
     and public.loyalty_internal_allowed('view'));
drop policy if exists loyalty_programs_write on public.loyalty_programs;
drop policy if exists loyalty_programs_perm_write on public.loyalty_programs;
create policy loyalty_programs_perm_write on public.loyalty_programs
  for all to authenticated
  using (public.loyalty_can_configure(merchant_id)
     and public.loyalty_internal_allowed('edit'))
  with check (public.loyalty_can_configure(merchant_id)
     and public.loyalty_internal_allowed('edit'));

drop policy if exists loyalty_members_read on public.loyalty_members;
drop policy if exists loyalty_members_perm_select on public.loyalty_members;
create policy loyalty_members_perm_select on public.loyalty_members
  for select to authenticated
  using (public.loyalty_can_access(merchant_id)
     and public.loyalty_internal_allowed('view'));
drop policy if exists loyalty_members_write on public.loyalty_members;
drop policy if exists loyalty_members_perm_update on public.loyalty_members;
create policy loyalty_members_perm_update on public.loyalty_members
  for update to authenticated
  using (public.loyalty_can_configure(merchant_id)
     and public.loyalty_internal_allowed('edit'))
  with check (public.loyalty_can_configure(merchant_id)
     and public.loyalty_internal_allowed('edit'));

drop policy if exists loyalty_transactions_read on public.loyalty_transactions;
drop policy if exists loyalty_transactions_perm_select on public.loyalty_transactions;
create policy loyalty_transactions_perm_select on public.loyalty_transactions
  for select to authenticated
  using (public.loyalty_can_access(merchant_id)
     and public.loyalty_internal_allowed('view'));

drop policy if exists wallet_sync_logs_read on public.wallet_sync_logs;
drop policy if exists wallet_sync_logs_perm_select on public.wallet_sync_logs;
create policy wallet_sync_logs_perm_select on public.wallet_sync_logs
  for select to authenticated
  using (public.loyalty_can_configure(merchant_id)
     and public.loyalty_internal_allowed('view'));

drop policy if exists loyalty_audit_read on public.loyalty_audit_logs;
drop policy if exists loyalty_audit_perm_select on public.loyalty_audit_logs;
create policy loyalty_audit_perm_select on public.loyalty_audit_logs
  for select to authenticated
  using (merchant_id is not null
     and public.loyalty_can_configure(merchant_id)
     and public.loyalty_internal_allowed('view'));

commit;
