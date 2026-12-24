-- Comércio Fideliza: excluir comércio/programa (só ADM Master, via API
-- server-side com service role e confirmação do nome na tela).
-- O ledger continua imutável no uso normal: a exclusão em cascata só
-- apaga transações dentro destas funções, com a trava local ligada.
create or replace function public.loyalty_ledger_immutable()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE'
     and current_setting('app.loyalty_purge', true) = 'on' then
    return old;
  end if;
  raise exception 'Ledger de fidelidade é imutável: registre adjustment ou reversal.';
end;
$$;

create or replace function public.loyalty_delete_merchant(p_merchant_id uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.merchants where id = p_merchant_id) then
    return false;
  end if;
  perform set_config('app.loyalty_purge', 'on', true);
  delete from public.loyalty_transactions where merchant_id = p_merchant_id;
  -- merchants em cascata: merchant_users, merchant_locations,
  -- loyalty_programs, loyalty_members, wallet_sync_logs, audit_logs.
  delete from public.merchants where id = p_merchant_id;
  return true;
end;
$$;

create or replace function public.loyalty_delete_program(p_program_id uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.loyalty_programs where id = p_program_id) then
    return false;
  end if;
  perform set_config('app.loyalty_purge', 'on', true);
  delete from public.loyalty_transactions where program_id = p_program_id;
  -- loyalty_members em cascata pelo programa.
  delete from public.loyalty_programs where id = p_program_id;
  return true;
end;
$$;

revoke all on function public.loyalty_delete_merchant(uuid) from public, anon, authenticated;
revoke all on function public.loyalty_delete_program(uuid) from public, anon, authenticated;
grant execute on function public.loyalty_delete_merchant(uuid) to service_role;
grant execute on function public.loyalty_delete_program(uuid) to service_role;
