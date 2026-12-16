-- Reserva até a meia-noite do "Puxar leads não chamados" (regra de Pabllo).
-- claimed_at é o início da reserva de quem vai chamar e ela expira à
-- meia-noite do mesmo dia em America/Sao_Paulo (NÃO são 24h corridas).
-- Virou o dia e não chamou (attempts = 0, last_contact_at nulo, lead frio),
-- o lead volta para a piscina de não chamados e qualquer pessoa pode
-- assumir de novo — inclusive lead que outra pessoa prospectou.
-- Atribuições separadas e permanentes: prospected_by (quem prospectou,
-- nunca muda aqui), contacted_by (quem chamou) e sold_by (quem fechou).
-- Sem claimed_at não há reserva válida registrada: também pode assumir,
-- para nenhum lead ficar preso para sempre.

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
     and (
       assigned_to is null
       or assigned_to = p_person_id
       or (
         -- Reserva vencida: virou o dia em São Paulo sem chamar.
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
  'Assume lead com trava. Reserva até a meia-noite (America/Sao_Paulo) do dia do claimed_at: virou o dia sem contato, outro pode assumir; prospected_by não muda.';
