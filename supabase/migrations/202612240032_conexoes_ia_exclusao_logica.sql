-- 24/12/2026 — Conexões IA (Codex/Claude Code preparados) + exclusão
-- LÓGICA de comércio/programa do Fideliza (ledger preservado).
--
-- 1) agent_keys ganha provedor, escopos e validade. Chave antiga vira
--    provider='muse', escopos padrão (ler + trabalhar), sem validade.
--    Nenhuma chave nova é criada aqui: conexão futura é decisão do dono.
-- 2) loyalty_delete_merchant/program deixam de apagar em cascata:
--    marcam deleted_at/active=false (comércio), arquivam programa,
--    clientes e equipe, registram auditoria e PRESERVAM o ledger.
--
-- ATENÇÃO ao aplicar no SQL Editor: executar este arquivo INTEGRAL,
-- sem traduzir identificadores. Os nomes reais das tabelas são os das
-- migrations anteriores (chaves de agente = public.agent_keys, criada
-- na 202612160006 e usada pela ponte /api/agent). A transação abaixo
-- garante tudo-ou-nada e os drops das assinaturas novas tornam a
-- reexecução segura.

begin;

-- ---------------------------------------------------------- chaves de agente
alter table public.agent_keys
  add column if not exists provider text not null default 'muse'
    check (provider in ('muse','codex','claude_code','outra')),
  add column if not exists scopes text[] not null
    default array['tasks:read','tasks:work'],
  add column if not exists expires_at timestamptz;

comment on column public.agent_keys.provider is
  'IA dona da chave: muse, codex, claude_code ou outra. O dono continua sendo a pessoa.';
comment on column public.agent_keys.scopes is
  'Escopos da chave: tasks:read (ler fila) e/ou tasks:work (assumir/devolver).';

drop function if exists public.list_agent_keys();
create function public.list_agent_keys()
returns table (
  id uuid, profile_id uuid, owner_name text, owner_email text,
  name text, key_prefix text, created_at timestamptz,
  revoked_at timestamptz, last_used_at timestamptz,
  provider text, scopes text[], expires_at timestamptz
) language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin_master() then
    raise exception 'Somente ADM Master gerencia chaves de agente.';
  end if;
  return query
    select k.id, k.profile_id, p.full_name, p.email,
           k.name, k.key_prefix, k.created_at, k.revoked_at, k.last_used_at,
           k.provider, k.scopes, k.expires_at
      from public.agent_keys k
      join public.profiles p on p.id = k.profile_id
     order by k.created_at desc;
end; $$;

drop function if exists public.create_agent_key(uuid, text, text, text);
drop function if exists
  public.create_agent_key(uuid, text, text, text, text, text[], timestamptz);
create function public.create_agent_key(
  p_profile_id uuid, p_name text, p_key_hash text, p_key_prefix text,
  p_provider text default 'muse',
  p_scopes text[] default array['tasks:read','tasks:work'],
  p_expires_at timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_provider text := coalesce(nullif(trim(p_provider), ''), 'muse');
  v_scopes text[];
begin
  if not public.is_admin_master() then
    raise exception 'Somente ADM Master gera chave de agente.';
  end if;
  if p_key_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Hash de chave inválido.';
  end if;
  if v_provider not in ('muse','codex','claude_code','outra') then
    raise exception 'Provedor de IA inválido.';
  end if;
  select array_agg(s) into v_scopes
    from unnest(coalesce(p_scopes, array['tasks:read','tasks:work'])) as s
   where s in ('tasks:read','tasks:work');
  if v_scopes is null or cardinality(v_scopes) = 0 then
    v_scopes := array['tasks:read'];
  end if;
  if 'tasks:work' = any(v_scopes) and not ('tasks:read' = any(v_scopes)) then
    v_scopes := array['tasks:read'] || v_scopes;
  end if;
  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'Validade da chave precisa ser no futuro.';
  end if;
  if not exists (select 1 from public.profiles
                  where id = p_profile_id and status = 'active') then
    raise exception 'Dono da chave precisa ser usuário ativo.';
  end if;
  insert into public.agent_keys
    (profile_id, name, key_prefix, key_hash, created_by,
     provider, scopes, expires_at)
  values (p_profile_id,
          coalesce(nullif(trim(p_name), ''), 'Muse'),
          left(p_key_prefix, 16), p_key_hash, auth.uid(),
          v_provider, v_scopes, p_expires_at)
  returning id into v_id;
  insert into public.audit_log (actor_profile, action, entity, entity_id, detail)
  values (auth.uid(), 'agent_key.created', 'agent_keys', v_id::text,
          jsonb_build_object('profile_id', p_profile_id,
                             'key_prefix', left(p_key_prefix, 16),
                             'provider', v_provider, 'scopes', v_scopes));
  return v_id;
end; $$;

revoke all on function public.list_agent_keys(),
  public.create_agent_key(uuid, text, text, text, text, text[], timestamptz)
  from public;
grant execute on function public.list_agent_keys(),
  public.create_agent_key(uuid, text, text, text, text, text[], timestamptz)
  to authenticated;

-- ------------------------------------------------- exclusão lógica Fideliza
alter table public.merchants
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by uuid references public.profiles (id)
    on delete set null;
create index if not exists merchants_deleted_idx
  on public.merchants (deleted_at) where deleted_at is not null;

comment on column public.merchants.deleted_at is
  'Exclusão lógica: some da lista, página pública e cartões param; ledger preservado.';

-- Ledger volta a ser imutável sem exceção de purge.
create or replace function public.loyalty_ledger_immutable()
returns trigger language plpgsql as $$
begin
  raise exception 'Ledger de fidelidade é imutável: registre adjustment ou reversal.';
end;
$$;

drop function if exists public.loyalty_delete_merchant(uuid);
drop function if exists public.loyalty_delete_merchant(uuid, uuid);
create function public.loyalty_delete_merchant(
  p_merchant_id uuid, p_actor uuid default null)
returns boolean
language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  select display_name into v_name from public.merchants
   where id = p_merchant_id and deleted_at is null;
  if v_name is null then return false; end if;
  update public.merchants
     set active = false, deleted_at = now(), deleted_by = p_actor
   where id = p_merchant_id;
  update public.loyalty_programs set status = 'archived'
   where merchant_id = p_merchant_id and status <> 'archived';
  update public.loyalty_members set status = 'archived'
   where merchant_id = p_merchant_id and status <> 'archived';
  update public.merchant_users set active = false
   where merchant_id = p_merchant_id and active;
  update public.merchant_locations set active = false
   where merchant_id = p_merchant_id and active;
  insert into public.loyalty_audit_logs
    (merchant_id, actor_user_id, action, entity, entity_id, detail)
  values (p_merchant_id, p_actor, 'merchant.deleted', 'merchant',
          p_merchant_id,
          jsonb_build_object('display_name', v_name, 'logical', true));
  return true;
end;
$$;

drop function if exists public.loyalty_delete_program(uuid);
drop function if exists public.loyalty_delete_program(uuid, uuid);
create function public.loyalty_delete_program(
  p_program_id uuid, p_actor uuid default null)
returns boolean
language plpgsql security definer set search_path = public as $$
declare v_merchant uuid; v_name text;
begin
  select merchant_id, name into v_merchant, v_name
    from public.loyalty_programs
   where id = p_program_id and status <> 'archived';
  if v_merchant is null then return false; end if;
  update public.loyalty_programs set status = 'archived'
   where id = p_program_id;
  update public.loyalty_members set status = 'archived'
   where program_id = p_program_id and status <> 'archived';
  insert into public.loyalty_audit_logs
    (merchant_id, actor_user_id, action, entity, entity_id, detail)
  values (v_merchant, p_actor, 'program.deleted', 'loyalty_program',
          p_program_id,
          jsonb_build_object('name', v_name, 'logical', true));
  return true;
end;
$$;

revoke all on function public.loyalty_delete_merchant(uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.loyalty_delete_program(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.loyalty_delete_merchant(uuid, uuid)
  to service_role;
grant execute on function public.loyalty_delete_program(uuid, uuid)
  to service_role;

commit;
