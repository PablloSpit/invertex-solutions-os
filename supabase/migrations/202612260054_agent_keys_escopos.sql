-- 26/12/2026 — Corrige agent_keys_scopes_check: chave com
-- "Assumir e devolver resultados" (tasks:work) sem "Ler tarefas"
-- (tasks:read) violava a constraint e o erro técnico vazava na tela.
-- Trabalhar implica ler: normaliza linhas existentes, recria a
-- constraint coerente e a RPC passa a normalizar antes de inserir.
-- Executar integral no SQL Editor, sem traduzir identificadores.

begin;

update public.agent_keys
   set scopes = array['tasks:read'] || scopes
 where 'tasks:work' = any(scopes)
   and not ('tasks:read' = any(scopes));

update public.agent_keys
   set scopes = array['tasks:read']
 where scopes is null or cardinality(scopes) = 0;

alter table public.agent_keys
  drop constraint if exists agent_keys_scopes_check;
alter table public.agent_keys
  add constraint agent_keys_scopes_check check (
    cardinality(scopes) > 0
    and scopes <@ array['tasks:read','tasks:work']::text[]
    and (not ('tasks:work' = any(scopes)) or 'tasks:read' = any(scopes))
  );

create or replace function public.create_agent_key(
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
  select array_agg(distinct s) into v_scopes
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

revoke all on function
  public.create_agent_key(uuid, text, text, text, text, text[], timestamptz)
  from public;
grant execute on function
  public.create_agent_key(uuid, text, text, text, text, text[], timestamptz)
  to authenticated;

commit;
