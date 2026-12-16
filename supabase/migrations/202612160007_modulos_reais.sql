-- InVertex Solutions OS — módulos restantes com dados reais
-- 1. contracts.sold_by (quem vendeu, pessoa) ao lado de created_by (perfil).
-- 2. Convite pendente é aplicado na entrada: papel + ativo, convite aceito.
--    Sem convite, novo usuário continua inativo (cadastro só por convite).

alter table public.contracts
  add column if not exists sold_by uuid references public.people (id);

create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_invite public.user_invites;
begin
  select * into v_invite
    from public.user_invites
   where lower(email) = lower(new.email)
     and status = 'pending'
     and expires_at > now()
   order by created_at desc
   limit 1;

  insert into public.profiles (id, email, full_name, avatar_url, role, status)
  values (
    new.id, new.email,
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'avatar_url',
    coalesce(v_invite.role, 'somente_leitura'),
    case when v_invite.id is not null then 'active' else 'inactive' end
  )
  on conflict (id) do nothing;

  if v_invite.id is not null then
    update public.user_invites
       set status = 'accepted', accepted_at = now()
     where id = v_invite.id;
  end if;

  return new;
end; $$;
-- trigger on_auth_user_created já existe (migration 001) e passa a usar
-- esta versão da função.
