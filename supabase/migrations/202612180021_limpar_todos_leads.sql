-- Limpar TODOS os leads (sistema e planilha zerados), só ADM Master.
-- Pabllo autorizou em 2026-12-18: inclusive enviados de teste, planilha
-- 100% limpa sem informação de nenhum cliente. Lead que já virou
-- cliente/contrato/projeto/otimização não é apagado (protege o vínculo).
create or replace function public.delete_all_leads()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_ids uuid[];
  v_count integer;
begin
  if not public.is_admin_master() then
    raise exception 'Só ADM Master pode limpar todos os leads.';
  end if;

  select array_agg(l.id) into v_ids
  from public.leads l
  where not exists (select 1 from public.clients c where c.lead_id = l.id)
    and not exists (select 1 from public.contracts c where c.lead_id = l.id)
    and not exists (select 1 from public.projects p where p.lead_id = l.id)
    and not exists (select 1 from public.otimizacao_google_projects o where o.lead_id = l.id);

  if v_ids is null then
    return 0;
  end if;

  insert into public.sheet_sync_queue
    (entity, entity_id, operation, destination, payload, idempotency_key)
  select 'lead', coalesce(l.external_lead_id, l.id::text), 'delete', 'crm',
    jsonb_build_object(
      'external_lead_id', l.external_lead_id,
      'lead_id', l.id,
      'company_name', l.company_name,
      'status', l.status,
      'event_type', 'deleted_all'
    ),
    'lead:' || l.id::text || ':deleted_all'
  from public.leads l
  where l.id = any(v_ids)
  on conflict (idempotency_key) do nothing;

  delete from public.lead_events where lead_id = any(v_ids);
  delete from public.leads where id = any(v_ids);
  get diagnostics v_count = row_count;
  return v_count;
end; $$;

revoke all on function public.delete_all_leads() from public;
grant execute on function public.delete_all_leads() to authenticated;
