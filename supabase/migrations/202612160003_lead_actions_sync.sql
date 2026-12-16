-- Ações reais de leads pela tela: liberar o enqueue da fila para usuário
-- autenticado com papel operacional, com trava dentro da função.
-- Sem isto, RLS de sheet_sync_queue (só leitura para admin) bloqueia o insert
-- do cliente e a ação grava o lead mas não enfileira a sincronização.
create or replace function public.enqueue_sheet_sync(
  p_entity text, p_entity_id text, p_destination text,
  p_payload jsonb, p_idempotency_key text)
returns public.sheet_sync_queue language plpgsql security definer set search_path = public as $$
declare v_job public.sheet_sync_queue;
begin
  -- service_role (worker/servidor) não tem auth.uid(); usuário logado precisa de papel operacional.
  if auth.uid() is not null
     and not public.has_role(array['admin_master','admin','comercial','atendimento']::public.app_role[]) then
    raise exception 'Sem permissão para enfileirar sincronização.';
  end if;
  insert into public.sheet_sync_queue
    (entity, entity_id, operation, destination, payload, idempotency_key)
  values (p_entity, p_entity_id, 'upsert', p_destination, p_payload, p_idempotency_key)
  on conflict (idempotency_key) do nothing
  returning * into v_job;
  if v_job.id is null then
    select * into v_job from public.sheet_sync_queue where idempotency_key = p_idempotency_key;
  end if;
  return v_job;
end; $$;

revoke all on function public.enqueue_sheet_sync(text, text, text, jsonb, text) from public;
grant execute on function public.enqueue_sheet_sync(text, text, text, jsonb, text) to authenticated;
