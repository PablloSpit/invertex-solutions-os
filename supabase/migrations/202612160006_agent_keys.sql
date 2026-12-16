-- Ponte das Muses: chave de agente por pessoa.
--
-- Cada pessoa (Pabllo, Matheus) tem a própria chave para a SUA Muse
-- executar as buscas da fila dela via /api/agent/*. A chave em texto puro
-- nunca é gravada: só o hash SHA-256 (hex) e um prefixo curto para
-- identificação na tela. A chave só enxerga tarefas do dono
-- (search_tasks.requested_by = profile_id da chave).
--
-- Gestão somente por ADM Master, via RPCs security definer abaixo.
-- A tabela não tem policy para authenticated/anon: leitura do hash só
-- pelo servidor (service_role) ao autenticar o Bearer.

create table public.agent_keys (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete restrict,
  name text not null default 'Muse',
  key_prefix text not null,
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_used_at timestamptz
);
create index agent_keys_profile_idx on public.agent_keys (profile_id, created_at desc);

comment on table public.agent_keys is
  'Chaves de agente da ponte das Muses: só hash SHA-256, nunca texto puro. Escopo = tarefas do dono.';

alter table public.agent_keys enable row level security;
-- Sem policies: authenticated/anon não leem nem escrevem direto.
-- Gestão via RPCs (ADM Master); autenticação via service_role no servidor.

-- ------------------------------------------------------------ gestão (ADM Master)
create or replace function public.list_agent_keys()
returns table (
  id uuid, profile_id uuid, owner_name text, owner_email text,
  name text, key_prefix text, created_at timestamptz,
  revoked_at timestamptz, last_used_at timestamptz
) language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin_master() then
    raise exception 'Somente ADM Master gerencia chaves de agente.';
  end if;
  return query
    select k.id, k.profile_id, p.full_name, p.email,
           k.name, k.key_prefix, k.created_at, k.revoked_at, k.last_used_at
      from public.agent_keys k
      join public.profiles p on p.id = k.profile_id
     order by k.created_at desc;
end; $$;

create or replace function public.create_agent_key(
  p_profile_id uuid, p_name text, p_key_hash text, p_key_prefix text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_admin_master() then
    raise exception 'Somente ADM Master gera chave de agente.';
  end if;
  if p_key_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Hash de chave inválido.';
  end if;
  if not exists (select 1 from public.profiles
                  where id = p_profile_id and status = 'active') then
    raise exception 'Dono da chave precisa ser usuário ativo.';
  end if;
  insert into public.agent_keys (profile_id, name, key_prefix, key_hash, created_by)
  values (p_profile_id,
          coalesce(nullif(trim(p_name), ''), 'Muse'),
          left(p_key_prefix, 16), p_key_hash, auth.uid())
  returning id into v_id;
  insert into public.audit_log (actor_profile, action, entity, entity_id, detail)
  values (auth.uid(), 'agent_key.created', 'agent_keys', v_id::text,
          jsonb_build_object('profile_id', p_profile_id, 'key_prefix', left(p_key_prefix, 16)));
  return v_id;
end; $$;

create or replace function public.revoke_agent_key(p_key_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin_master() then
    raise exception 'Somente ADM Master revoga chave de agente.';
  end if;
  update public.agent_keys set revoked_at = now()
   where id = p_key_id and revoked_at is null;
  if not found then return false; end if;
  insert into public.audit_log (actor_profile, action, entity, entity_id, detail)
  values (auth.uid(), 'agent_key.revoked', 'agent_keys', p_key_id::text, '{}'::jsonb);
  return true;
end; $$;

revoke all on function public.list_agent_keys(),
  public.create_agent_key(uuid, text, text, text),
  public.revoke_agent_key(uuid) from public;
grant execute on function public.list_agent_keys(),
  public.create_agent_key(uuid, text, text, text),
  public.revoke_agent_key(uuid) to authenticated;
