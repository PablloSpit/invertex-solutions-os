-- 28/12/2026 — Reforço de segurança: Referências de cliente só ADM Master.
-- A auditoria de 28/12 apontou policy permissiva em client_references.
-- No repo as policies eram por permissão do Studio; esta migration fecha
-- de vez: derruba qualquer policy anterior da tabela (inclusive uma
-- eventual "using (true)" aplicada fora do repo) e recria só para
-- admin_master ativo. Hoje só Pablo e Matheus são admin_master.
-- NÃO aplicada automaticamente: aplicar no SQL Editor após aprovação.
begin;
alter table public.client_references enable row level security;
drop policy if exists client_references_authenticated on public.client_references;
drop policy if exists client_references_select on public.client_references;
drop policy if exists client_references_insert on public.client_references;
drop policy if exists client_references_update on public.client_references;
drop policy if exists client_references_delete on public.client_references;
create policy client_references_select on public.client_references
  for select to authenticated using (public.is_admin_master());
create policy client_references_insert on public.client_references
  for insert to authenticated
  with check (public.is_admin_master());
create policy client_references_update on public.client_references
  for update to authenticated
  using (public.is_admin_master())
  with check (public.is_admin_master());
create policy client_references_delete on public.client_references
  for delete to authenticated using (public.is_admin_master());
commit;
