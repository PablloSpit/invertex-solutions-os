-- Aprovação de lote: Google Maps sem exigência de data de atividade.
-- A decisão de 19/12/2026 já valia na busca e na devolução dos leads, mas
-- as funções de aprovação ainda pediam last_activity_at a todas as fontes.
-- Resultado: todo lead do Maps ficava de fora e era arquivado em seguida.
-- Só muda essa condição, nas duas funções. As outras fontes seguem com o
-- limite de 7 dias. Não altera nenhum lead existente.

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
          or ((phone is not null or email is not null or instagram_url is not null
               or coalesce(other_links->>'perfil_url', other_links->>'direct_url',
                           other_links->>'contato_rede', other_links->>'facebook_url',
                           other_links->>'threads_url', other_links->>'profile_url') is not null)
              and (source = 'google_maps'
                   or last_activity_at >= now() - interval '7 days')));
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

create or replace function public.approve_batch_source(p_batch_id uuid, p_source text)
returns integer language plpgsql security definer set search_path = public as $$
declare v_count integer; v_pending integer;
begin
  if not public.has_role(array['admin_master','admin','comercial']::public.app_role[]) then
    raise exception 'Sem permissão para aprovar lote.';
  end if;
  if exists (select 1 from public.search_tasks
              where batch_id = p_batch_id and source = p_source
                and status in ('queued','claimed','running')) then
    raise exception 'Aprovação bloqueada: esta fonte ainda está em execução.';
  end if;

  -- Anti-repetição igual à approve_batch, só nos candidatos desta fonte.
  with candidates as (
    select l.*,
      public.lead_identity_keys(l.company_name, l.city, l.phone, l.email,
        l.instagram_url, l.website, l.external_lead_id) as keys
    from public.leads l
    where l.search_batch_id = p_batch_id and l.source = p_source
      and l.status = 'aguardando_aprovacao'
  ), duplicates as (
    select c.id from candidates c
    where exists (
      select 1 from public.leads o
      where o.id <> c.id
        and (o.status <> 'aguardando_aprovacao'
             or o.search_batch_id is distinct from p_batch_id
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
         jsonb_build_object('search_batch_id', p_batch_id, 'source', p_source,
                            'origem', 'approve_batch_source')
    from archived;

  update public.leads
     set status = 'frio', version = version + 1
   where search_batch_id = p_batch_id
     and source = p_source
     and status = 'aguardando_aprovacao'
     and refusal_count < 3
     and (source = 'manual'
          or ((phone is not null or email is not null or instagram_url is not null
               or coalesce(other_links->>'perfil_url', other_links->>'direct_url',
                           other_links->>'contato_rede', other_links->>'facebook_url',
                           other_links->>'threads_url', other_links->>'profile_url') is not null)
              and (source = 'google_maps'
                   or last_activity_at >= now() - interval '7 days')));
  get diagnostics v_count = row_count;

  select count(*) into v_pending from public.leads
   where search_batch_id = p_batch_id and status = 'aguardando_aprovacao';
  if v_pending = 0 and not exists (
       select 1 from public.search_tasks
        where batch_id = p_batch_id and status in ('queued','claimed','running')) then
    update public.search_batches
       set status = 'aprovado', approved_by = auth.uid(), approved_at = now()
     where id = p_batch_id and status in ('em_execucao','aguardando_aprovacao');
  end if;
  insert into public.audit_log (actor_profile, action, entity, entity_id, detail)
  values (auth.uid(), 'batch.source_approved', 'search_batches', p_batch_id::text,
          jsonb_build_object('source', p_source, 'leads_aprovados', v_count));
  return v_count;
end; $$;

revoke all on function public.approve_batch(uuid) from public, anon;
grant execute on function public.approve_batch(uuid) to authenticated;
revoke all on function public.approve_batch_source(uuid, text) from public, anon;
grant execute on function public.approve_batch_source(uuid, text) to authenticated;
