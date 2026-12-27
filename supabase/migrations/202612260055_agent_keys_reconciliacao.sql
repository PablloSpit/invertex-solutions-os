-- 26/12/2026 — Reconcilia public.agent_keys com o schema do repo.
--
-- Diagnóstico: em produção, gerar chave Claude Code falhou primeiro com
-- "violates check constraint agent_keys_scopes_check" — constraint que
-- NÃO existe em nenhuma migration do repo anterior à 054. Ou seja, o
-- banco de produção recebeu uma variante da migration 032 (rascunho)
-- com constraints próprias, divergentes do arquivo versionado.
--
-- Primeira tentativa desta 055 também falhou em produção: a linha
-- existente (provider 'muse', scopes {tasks:read}) tem uma coluna
-- legada da variante com {leitura}, e normalizar antes de dropar as
-- constraints divergentes fazia a recriação de agent_keys_scopes_check
-- recusar a linha. Ordem corrigida, obrigatória:
--   1) dropar TODAS as check constraints (e uniques extras) primeiro;
--   2) normalizar provider, scopes E a coluna legada de escopos
--      (leitura -> tasks:read, trabalho/escrita -> tasks:work);
--   3) só então recriar as constraints canônicas.
--
-- Idempotente: colunas garantidas, overloads antigos da RPC apagados e
-- RPC recriada canônica. Auditoria vira best-effort dentro da RPC para
-- divergência em audit_log nunca bloquear a geração.
-- Executar integral no SQL Editor, sem traduzir identificadores.

begin;

-- ---------------------------------------------------------- colunas
alter table public.agent_keys
  add column if not exists provider text not null default 'muse',
  add column if not exists scopes text[] not null
    default array['tasks:read','tasks:work'],
  add column if not exists expires_at timestamptz;

-- -------------------- 1) constraints divergentes: dropar ANTES de tudo
-- Nenhum UPDATE de normalização pode rodar com as constraints da
-- variante ainda ativas: elas conhecem a coluna legada ({leitura}) e
-- recusam a linha existente.
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
     where conrelid = 'public.agent_keys'::regclass
       and contype = 'c'
  loop
    execute format('alter table public.agent_keys drop constraint %I', r.conname);
  end loop;
  -- Unique extra (ex.: uma chave ativa por dono/provedor de rascunho)
  -- não faz parte do schema: restam PK e key_hash.
  for r in
    select c.conname from pg_constraint c
     where c.conrelid = 'public.agent_keys'::regclass
       and c.contype = 'u'
       -- preserva a unique do key_hash, qualquer que seja o nome dela
       and not exists (
         select 1 from pg_attribute a
          where a.attrelid = c.conrelid and a.attname = 'key_hash'
            and c.conkey = array[a.attnum])
  loop
    execute format('alter table public.agent_keys drop constraint %I', r.conname);
  end loop;
  for r in
    select indexname from pg_indexes
     where schemaname = 'public' and tablename = 'agent_keys'
       and indexdef ilike 'create unique index%'
       and indexname <> 'agent_keys_pkey'
       and indexdef not ilike '%(key_hash)%'
  loop
    execute format('drop index if exists public.%I', r.indexname);
  end loop;
end $$;

-- -------------------- 2) normaliza provider, scopes e coluna legada
update public.agent_keys
   set provider = 'claude_code'
 where provider in ('claude', 'claude-code', 'claudecode');
update public.agent_keys
   set provider = 'codex'
 where provider in ('chatgpt', 'openai');
update public.agent_keys
   set provider = 'muse'
 where provider is null
    or provider not in ('muse','codex','claude_code','outra');

-- scopes: traduz valores legados que porventura estejam nele, descarta
-- desconhecidos, deduplica; trabalhar implica ler; vazio vira ler.
update public.agent_keys k
   set scopes = coalesce((
     select array_agg(distinct mapped)
       from (
         select case lower(trim(s))
                  when 'leitura' then 'tasks:read'
                  when 'ler' then 'tasks:read'
                  when 'read' then 'tasks:read'
                  when 'tasks:read' then 'tasks:read'
                  when 'trabalho' then 'tasks:work'
                  when 'escrita' then 'tasks:work'
                  when 'assumir' then 'tasks:work'
                  when 'work' then 'tasks:work'
                  when 'tasks:work' then 'tasks:work'
                  else null
                end as mapped
           from unnest(coalesce(k.scopes, array[]::text[])) as s
       ) m
      where mapped is not null
   ), array['tasks:read']);
update public.agent_keys
   set scopes = array['tasks:read'] || scopes
 where 'tasks:work' = any(scopes)
   and not ('tasks:read' = any(scopes));

-- Coluna legada de escopos da variante (ex.: {leitura}): o schema
-- canônico não tem outra coluna text[] em agent_keys, então qualquer
-- text[] além de scopes é a legada. Espelha o scopes já normalizado
-- nela (some o {leitura}) e ganha default canônico para o insert da
-- RPC nunca falhar por coluna legada not null sem default. Coluna
-- legada de texto único com nome de escopo/permissão idem.
do $$
declare r record;
begin
  for r in
    select column_name from information_schema.columns
     where table_schema = 'public' and table_name = 'agent_keys'
       and data_type = 'ARRAY' and udt_name = '_text'
       and column_name <> 'scopes'
  loop
    execute format(
      'update public.agent_keys set %I = scopes', r.column_name);
    execute format(
      'alter table public.agent_keys alter column %I '
      'set default array[''tasks:read'',''tasks:work'']::text[]',
      r.column_name);
  end loop;
  for r in
    select column_name from information_schema.columns
     where table_schema = 'public' and table_name = 'agent_keys'
       and data_type in ('text', 'character varying')
       and column_name in ('escopo','escopos','permissao','permissoes',
                           'permission','permissions','scope')
  loop
    execute format(
      'update public.agent_keys set %I = case '
      'when ''tasks:work'' = any(scopes) then ''tasks:work'' '
      'else ''tasks:read'' end', r.column_name);
    execute format(
      'alter table public.agent_keys alter column %I '
      'set default ''tasks:read''', r.column_name);
  end loop;
end $$;

-- -------------------- 3) constraints canônicas do repo, por último
alter table public.agent_keys
  add constraint agent_keys_key_hash_check
    check (key_hash ~ '^[0-9a-f]{64}$'),
  add constraint agent_keys_provider_check
    check (provider in ('muse','codex','claude_code','outra')),
  add constraint agent_keys_scopes_check check (
    cardinality(scopes) > 0
    and scopes <@ array['tasks:read','tasks:work']::text[]
    and (not ('tasks:work' = any(scopes)) or 'tasks:read' = any(scopes))
  );

create unique index if not exists agent_keys_key_hash_key
  on public.agent_keys (key_hash);

-- ------------------------------------------------ RPC canônica única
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
  -- Auditoria best-effort: divergência em audit_log não bloqueia a chave.
  begin
    insert into public.audit_log (actor_profile, action, entity, entity_id, detail)
    values (auth.uid(), 'agent_key.created', 'agent_keys', v_id::text,
            jsonb_build_object('profile_id', p_profile_id,
                               'key_prefix', left(p_key_prefix, 16),
                               'provider', v_provider, 'scopes', v_scopes));
  exception when others then
    null;
  end;
  return v_id;
end; $$;

revoke all on function
  public.create_agent_key(uuid, text, text, text, text, text[], timestamptz)
  from public;
grant execute on function
  public.create_agent_key(uuid, text, text, text, text, text[], timestamptz)
  to authenticated;

commit;

-- PostgREST recarrega o schema (RPC recriada fica visível na hora).
notify pgrst, 'reload schema';
