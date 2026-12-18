-- Aprovação de lote redesenhada (Pabllo 2026-12-18):
-- 1) approve_batch_source aprova só uma fonte do lote (aba da fonte); as
--    outras seguem aguardando. O card do topo aprova tudo de uma vez pela
--    approve_batch existente. Aprovado vira frio -> Leads/Puxar leads.
-- 2) claim_lead: follow-up vencido há mais de 24h sem novo contato pode ser
--    puxado por qualquer um (transfere a reserva), igual ao frio vencido.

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
          or ((phone is not null or email is not null or instagram_url is not null)
              and last_activity_at is not null
              and last_activity_at >= now() - interval '7 days'));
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

comment on function public.approve_batch_source(uuid, text) is
  'Aprova só uma fonte do lote com anti-repetição; outras fontes seguem aguardando aprovação.';
revoke all on function public.approve_batch_source(uuid, text) from public, anon;
grant execute on function public.approve_batch_source(uuid, text) to authenticated;

-- claim: follow-up vencido há +24h entra no Puxar leads para qualquer um.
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
       or (
         status = 'enviado'
         and next_contact_at is not null
         and next_contact_at <= now() - interval '24 hours'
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
  'Assume lead com trava (reserva até meia-noite America/Sao_Paulo). Frio de reserva vencida e follow-up vencido há +24h podem ser puxados por qualquer um. Bloqueado ou com 3 recusas nunca pode ser assumido/puxado.';
