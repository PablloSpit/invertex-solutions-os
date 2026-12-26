-- 26/12/2026 — Portal do Cliente: acesso automático pós-venda
-- (pedido do Pabllo). Venda finalizada/contrato gerado/pagamento Cakto
-- identificado gera o acesso com o e-mail da compra: link único de
-- convite, senha provisória no Supabase Auth e troca obrigatória no
-- primeiro acesso. A senha provisória nunca é gravada no banco nem
-- enviada por e-mail (sem provedor próprio; o e-mail que sai é o
-- convite/link do Supabase Auth). ADITIVA, transacional e idempotente,
-- sem apagar dados. BACKUP OBRIGATÓRIO ANTES: exportação manual.
-- Ordem: 051 -> merge -> deploy. Reversão: revert do PR; colunas
-- aditivas ficam e o claim volta à versão da 036 pelo revert.

begin;

alter table public.client_portal_invites
  add column if not exists origin text not null default 'manual'
    check (origin in ('manual', 'cakto', 'contrato')),
  add column if not exists contract_id uuid
    references public.contracts (id) on delete set null,
  add column if not exists provisional_password_issued_at timestamptz,
  add column if not exists email_sent_at timestamptz,
  add column if not exists email_status text
    check (email_status is null or email_status in ('enviado', 'falhou'));
comment on column public.client_portal_invites.origin is
  'manual = aba Enviar acesso; cakto = pagamento identificado; contrato = contrato gerado.';
comment on column public.client_portal_invites.provisional_password_issued_at is
  'Quando a senha provisória foi definida no Supabase Auth. A senha em si nunca fica no banco.';

alter table public.client_portal_users
  add column if not exists must_change_password boolean not null default false,
  add column if not exists password_changed_at timestamptz;
comment on column public.client_portal_users.must_change_password is
  'Primeiro acesso com senha provisória: portal só abre após criar a senha definitiva.';

-- Aceite do convite (mesma trava da 036) + herda a troca obrigatória
-- de senha quando o convite nasceu com senha provisória.
create or replace function public.claim_client_portal_invite(p_token text)
returns public.client_portal_users
language plpgsql security definer set search_path = public as $$
declare
  v_invite public.client_portal_invites;
  v_user public.client_portal_users;
  v_email text;
  v_hash text;
begin
  if auth.uid() is null then raise exception 'Sessão expirada.'; end if;
  if p_token is null or length(p_token) < 32 then
    raise exception 'Convite inválido.';
  end if;
  select lower(email) into v_email from auth.users where id = auth.uid();
  v_hash := encode(digest(p_token, 'sha256'), 'hex');

  select i.* into v_invite
  from public.client_portal_invites i
  join public.client_portal_invite_tokens t on t.invite_id = i.id
  where t.token_hash = v_hash
  for update of i;
  if v_invite.id is null then raise exception 'Convite inválido.'; end if;
  if v_invite.status = 'accepted' then
    raise exception 'Este convite já foi usado.';
  end if;
  if v_invite.status = 'revoked' then
    raise exception 'Este convite foi revogado.';
  end if;
  if v_invite.status <> 'pending' or v_invite.expires_at <= now() then
    update public.client_portal_invites set status = 'expired'
      where id = v_invite.id and status = 'pending';
    raise exception 'Este convite expirou. Peça um novo ao administrador.';
  end if;
  if v_email is null or v_email <> lower(v_invite.email) then
    raise exception 'Entre com o mesmo e-mail que recebeu o convite.';
  end if;
  if exists (
    select 1 from public.client_portal_users
    where auth_user_id = auth.uid() and client_id <> v_invite.client_id
      and status = 'active'
  ) then
    raise exception 'Esta conta já está vinculada a outro cliente.';
  end if;

  update public.client_portal_invites
  set status = 'accepted', accepted_by = auth.uid(), accepted_at = now()
  where id = v_invite.id and status = 'pending';
  if not found then raise exception 'Este convite já foi usado.'; end if;

  insert into public.client_portal_users
    (auth_user_id, client_id, email, display_name, status, invited_by,
     invited_at, accepted_at, last_seen_at, must_change_password)
  values (auth.uid(), v_invite.client_id, v_invite.email,
          v_invite.display_name, 'active', v_invite.invited_by,
          v_invite.created_at, now(), now(),
          v_invite.provisional_password_issued_at is not null)
  on conflict (auth_user_id) do update
    set client_id = excluded.client_id, email = excluded.email,
        display_name = coalesce(excluded.display_name,
          public.client_portal_users.display_name),
        status = 'active', accepted_at = now(), last_seen_at = now(),
        must_change_password = excluded.must_change_password
  returning * into v_user;

  insert into public.portal_access_logs
    (portal_user_id, client_id, action, entity, entity_id)
  values (v_user.id, v_user.client_id, 'invite_accepted',
          'client_portal_invites', v_invite.id::text);
  return v_user;
end; $$;
revoke all on function public.claim_client_portal_invite(text) from public;
grant execute on function public.claim_client_portal_invite(text)
  to authenticated;

-- Baixa da troca obrigatória: só o próprio usuário do portal, após a
-- rota de servidor gravar a senha definitiva no Supabase Auth.
create or replace function public.portal_mark_password_changed()
returns public.client_portal_users
language plpgsql security definer set search_path = public as $$
declare
  v_user public.client_portal_users;
begin
  if auth.uid() is null then raise exception 'Sessão expirada.'; end if;
  update public.client_portal_users
  set must_change_password = false,
      password_changed_at = now(),
      last_seen_at = now(),
      updated_at = now()
  where auth_user_id = auth.uid() and status = 'active'
  returning * into v_user;
  if v_user.id is null then
    raise exception 'Acesso ao portal não autorizado.';
  end if;
  insert into public.portal_access_logs
    (portal_user_id, client_id, action, entity, entity_id)
  values (v_user.id, v_user.client_id, 'password_changed',
          'client_portal_users', v_user.id::text);
  return v_user;
end; $$;
revoke all on function public.portal_mark_password_changed() from public;
grant execute on function public.portal_mark_password_changed()
  to authenticated;

commit;
