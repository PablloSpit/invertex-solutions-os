-- Anti-repetição na busca + recusas (regras de Pabllo).
--
-- 1) ANTI-REPETIÇÃO: lead que já existe no sistema NUNCA volta em busca
--    nova (mesma cidade/nicho, uma semana depois, tanto faz), em qualquer
--    status — inclusive bloqueado, nunca abordar e arquivado. Comparação
--    por chaves normalizadas: telefone, e-mail, Instagram, domínio do
--    site, empresa+cidade e external_lead_id. A ponte das Muses consulta
--    POST /api/agent/check-leads antes de devolver; a aprovação do lote
--    (approve_batch) barra de novo aqui no banco.
-- 2) RECUSAS: "cliente não quis" conta recusa (refusal_count). 1ª e 2ª
--    vão para reativação em 60 dias (status sem_interesse, next_contact_at
--    +60d, gravado pela aplicação); na 3ª o lead vira bloqueado permanente:
--    some do Puxar leads para qualquer pessoa e nunca mais aparece em
--    busca (claim_lead recusa e a anti-repetição barra o retorno).

alter table public.leads
  add column if not exists refusal_count integer not null default 0
    check (refusal_count >= 0),
  add column if not exists last_refusal_at timestamptz;

comment on column public.leads.refusal_count is
  'Recusas "cliente não quis": 1ª/2ª reativam em 60 dias; 3ª = bloqueado permanente.';

-- ---------------------------------------------------- normalização (espelho do domínio)
create or replace function public.normalize_phone(p_phone text)
returns text language plpgsql immutable as $$
declare v text;
begin
  if p_phone is null then return null; end if;
  v := regexp_replace(p_phone, '\D', '', 'g');
  if v like '55%' and length(v) >= 12 then v := substring(v from 3); end if;
  if v like '0%' and length(v) >= 11 then v := substring(v from 2); end if;
  return case when length(v) between 10 and 11 then v end;
end; $$;

create or replace function public.normalize_email(p_email text)
returns text language sql immutable as $$
  select case
    when lower(trim(p_email)) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    then lower(trim(p_email))
  end;
$$;

create or replace function public.normalize_instagram(p_value text)
returns text language plpgsql immutable as $$
declare v text;
begin
  if p_value is null then return null; end if;
  v := lower(trim(p_value));
  v := regexp_replace(v, '^https?://', '');
  v := regexp_replace(v, '^www\.', '');
  if v like 'instagram.com/%' then v := substring(v from 15); end if;
  v := split_part(split_part(split_part(v, '/', 1), '?', 1), '#', 1);
  v := regexp_replace(v, '^@', '');
  if v !~ '^[a-z0-9._]{2,30}$'
     or v in ('p','reel','reels','explore','stories','accounts','direct','tv','about')
  then return null; end if;
  return v;
end; $$;

create or replace function public.normalize_domain(p_website text)
returns text language plpgsql immutable as $$
declare v text;
begin
  if p_website is null then return null; end if;
  v := lower(trim(p_website));
  v := regexp_replace(v, '^https?://', '');
  v := split_part(split_part(split_part(v, '/', 1), '?', 1), '#', 1);
  v := regexp_replace(v, '^www\.', '');
  if v !~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$'
     or v in ('instagram.com','facebook.com','fb.com','linktr.ee','wa.me',
              'whatsapp.com','api.whatsapp.com','google.com','maps.google.com',
              'goo.gl','bit.ly','youtube.com','tiktok.com','threads.net')
  then return null; end if;
  return v;
end; $$;

create or replace function public.normalize_lead_text(p_value text)
returns text language plpgsql immutable as $$
declare v text;
begin
  if p_value is null then return null; end if;
  v := translate(lower(p_value),
    'áàâãäéèêëíìîïóòôõöúùûüçñ',
    'aaaaaeeeeiiiiooooouuuucn');
  v := regexp_replace(v, '[^a-z0-9]+', ' ', 'g');
  v := regexp_replace(v, '\ms a\M', ' ', 'g');
  v := regexp_replace(v, '\m(ltda|me|epp|eireli|sa|mei)\M', ' ', 'g');
  v := trim(regexp_replace(v, '\s+', ' ', 'g'));
  return nullif(v, '');
end; $$;

create or replace function public.lead_identity_keys(
  p_company_name text, p_city text, p_phone text, p_email text,
  p_instagram_url text, p_website text, p_external_lead_id text)
returns text[] language sql immutable as $$
  select array_remove(array[
    case when public.normalize_phone(p_phone) is not null
      then 'phone:' || public.normalize_phone(p_phone) end,
    case when public.normalize_email(p_email) is not null
      then 'email:' || public.normalize_email(p_email) end,
    case when public.normalize_instagram(p_instagram_url) is not null
      then 'ig:' || public.normalize_instagram(p_instagram_url) end,
    case when public.normalize_domain(p_website) is not null
      then 'domain:' || public.normalize_domain(p_website) end,
    case when public.normalize_lead_text(p_company_name) is not null
          and public.normalize_lead_text(p_city) is not null
      then 'company:' || public.normalize_lead_text(p_company_name)
           || '|' || public.normalize_lead_text(p_city) end,
    case when nullif(trim(p_external_lead_id), '') is not null
      then 'external:' || lower(trim(p_external_lead_id)) end
  ], null);
$$;

create index if not exists leads_norm_phone_idx
  on public.leads (public.normalize_phone(phone))
  where public.normalize_phone(phone) is not null;
create index if not exists leads_norm_email_idx
  on public.leads (public.normalize_email(email))
  where public.normalize_email(email) is not null;
create index if not exists leads_norm_instagram_idx
  on public.leads (public.normalize_instagram(instagram_url))
  where public.normalize_instagram(instagram_url) is not null;
create index if not exists leads_norm_domain_idx
  on public.leads (public.normalize_domain(website))
  where public.normalize_domain(website) is not null;

-- ---------------------------------------------------- aprovação sem repetição
create or replace function public.approve_batch(p_batch_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
  if not public.has_role(array['admin_master','admin','comercial']::public.app_role[]) then
    raise exception 'Sem permissão para aprovar lote.';
  end if;
  if exists (select 1 from public.search_tasks
              where batch_id = p_batch_id and status in ('queued','claimed','running')) then
    raise exception 'Aprovação bloqueada: fonte ainda em execução.';
  end if;

  -- Anti-repetição: candidato que bate com lead já existente (qualquer
  -- status, inclusive bloqueado/arquivado) ou com candidato anterior do
  -- mesmo lote é arquivado como duplicado e nunca entra no CRM.
  with candidates as (
    select l.*,
      public.lead_identity_keys(l.company_name, l.city, l.phone, l.email,
        l.instagram_url, l.website, l.external_lead_id) as keys
    from public.leads l
    where l.search_batch_id = p_batch_id and l.status = 'aguardando_aprovacao'
  ), duplicates as (
    select c.id from candidates c
    where exists (
      select 1 from public.leads o
      where o.id <> c.id
        and (o.search_batch_id is distinct from p_batch_id
             or (o.created_at, o.id) < (c.created_at, c.id))
        and public.lead_identity_keys(o.company_name, o.city, o.phone, o.email,
              o.instagram_url, o.website, o.external_lead_id) && c.keys
    )
  ), archived as (
    update public.leads l
       set status = 'arquivado', version = version + 1
      from duplicates d
     where l.id = d.id and l.status = 'aguardando_aprovacao'
    returning l.id
  )
  insert into public.lead_events (lead_id, event_type, actor_profile, detail)
  select id, 'duplicate_discarded', auth.uid(),
         jsonb_build_object('search_batch_id', p_batch_id, 'origem', 'approve_batch')
    from archived;

  update public.leads
     set status = 'frio', version = version + 1
   where search_batch_id = p_batch_id
     and status = 'aguardando_aprovacao'
     and refusal_count < 3
     and (source = 'manual'
          or ((phone is not null or email is not null or instagram_url is not null)
              and last_activity_at is not null
              and last_activity_at >= now() - interval '7 days'));
  get diagnostics v_count = row_count;
  update public.search_batches
     set status = 'aprovado', approved_by = auth.uid(), approved_at = now()
   where id = p_batch_id and status = 'aguardando_aprovacao';
  if not found then raise exception 'Lote não está aguardando aprovação.'; end if;
  insert into public.audit_log (actor_profile, action, entity, entity_id, detail)
  values (auth.uid(), 'batch.approved', 'search_batches', p_batch_id::text,
          jsonb_build_object('leads_aprovados', v_count));
  return v_count;
end; $$;

comment on function public.approve_batch(uuid) is
  'Aprova lote com anti-repetição: candidato já existente no sistema (qualquer status) é arquivado como duplicado e nunca volta ao CRM.';

-- ---------------------------------------------------- claim respeita bloqueio/recusas
create or replace function public.claim_lead(p_lead_id uuid, p_person_id uuid)
returns public.leads language plpgsql security definer set search_path = public as $$
declare
  v_lead public.leads;
  v_previous uuid;
begin
  if not public.is_active_user() then raise exception 'Usuário sem acesso ativo.'; end if;

  select assigned_to into v_previous from public.leads where id = p_lead_id;

  update public.leads
     set assigned_to = p_person_id, claimed_at = now(), version = version + 1
   where id = p_lead_id
     and status not in ('nunca_abordar','bloqueado')
     and refusal_count < 3
     and (
       assigned_to is null
       or assigned_to = p_person_id
       or (
         status = 'frio'
         and attempts = 0
         and last_contact_at is null
         and (
           claimed_at is null
           or (claimed_at at time zone 'America/Sao_Paulo')::date
              < (now() at time zone 'America/Sao_Paulo')::date
         )
       )
     )
  returning * into v_lead;

  if v_lead.id is null then
    raise exception 'Lead já assumido por outra pessoa ou bloqueado.';
  end if;

  insert into public.lead_events (lead_id, event_type, actor_profile, actor_person, detail)
  values (
    p_lead_id,
    case
      when v_previous is not null and v_previous <> p_person_id
        then 'reservation_transferred'
      else 'claimed'
    end,
    auth.uid(),
    p_person_id,
    jsonb_build_object(
      'previous_assigned_to', v_previous,
      'reservation_expires_at',
        (((v_lead.claimed_at at time zone 'America/Sao_Paulo')::date + 1)::timestamp
          at time zone 'America/Sao_Paulo')
    )
  );
  return v_lead;
end; $$;

comment on function public.claim_lead(uuid, uuid) is
  'Assume lead com trava (reserva até meia-noite America/Sao_Paulo). Bloqueado ou com 3 recusas nunca pode ser assumido/puxado.';
