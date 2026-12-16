-- InVertex Solutions OS — Fases 2–5 (núcleo, Prospectador, Studio, Financeiro/Estoque)
-- Complementa a fundação. Sem dados reais. Aplicar primeiro em projeto de teste.

-- ---------------------------------------------------------------- tabelas novas
create table public.project_checklist_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete restrict,
  label text not null,
  status text not null default 'pendente'
    check (status in ('pendente','aprovado','falhou','nao_aplicavel')),
  checked_by uuid references public.profiles (id),
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, label)
);

create table public.github_references (
  id uuid primary key default gen_random_uuid(),
  niche text not null,
  category text,
  repo_url text not null unique,
  license text not null,
  license_verified boolean not null default false,
  demo_url text,
  tech text,
  kind text check (kind in ('especifico','adaptavel','complementar')),
  visual_verified boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.github_references is
  'Biblioteca somente com repositórios públicos de terceiros e licença permissiva verificada; lacuna de nicho é registrada, nunca disfarçada.';

create table public.recurring_costs (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  description text,
  amount numeric(14,2) not null check (amount >= 0),
  currency text not null default 'BRL',
  day_of_month integer check (day_of_month between 1 and 31),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients (id),
  project_id uuid references public.projects (id),
  label text not null,
  amount numeric(14,2) not null check (amount >= 0),
  currency text not null default 'BRL',
  billing_day integer check (billing_day between 1 and 31),
  status text not null default 'ativa' check (status in ('ativa','pausada','cancelada')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.after_sales (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients (id),
  project_id uuid references public.projects (id),
  satisfaction integer check (satisfaction between 1 and 5),
  referral_note text,
  next_action text,
  next_action_at date,
  served_by uuid references public.people (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ajuste de estoque pode ser negativo; demais movimentos positivos (validado na aplicação)
alter table public.inventory_movements drop constraint if exists inventory_movements_quantity_check;
alter table public.inventory_movements add constraint inventory_movements_quantity_check
  check (quantity <> 0 and (movement_type = 'ajuste' or quantity > 0));

-- ---------------------------------------------------------------- funções transacionais
-- Trava de assumir lead: falha se outra pessoa já assumiu.
create or replace function public.claim_lead(p_lead_id uuid, p_person_id uuid)
returns public.leads language plpgsql security definer set search_path = public as $$
declare v_lead public.leads;
begin
  if not public.is_active_user() then raise exception 'Usuário sem acesso ativo.'; end if;
  update public.leads
     set assigned_to = p_person_id, claimed_at = now(), version = version + 1
   where id = p_lead_id
     and status not in ('nunca_abordar','bloqueado')
     and (assigned_to is null or assigned_to = p_person_id)
  returning * into v_lead;
  if v_lead.id is null then
    raise exception 'Lead já assumido por outra pessoa ou bloqueado.';
  end if;
  insert into public.lead_events (lead_id, event_type, actor_profile, actor_person)
  values (p_lead_id, 'claimed', auth.uid(), p_person_id);
  return v_lead;
end; $$;

-- Aprovação do lote inteiro: bloqueada com fonte em execução; inelegível não entra.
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
  update public.leads
     set status = 'frio', version = version + 1
   where search_batch_id = p_batch_id
     and status = 'aguardando_aprovacao'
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

-- Fila Muse: claim único e atômico.
create or replace function public.claim_search_task(p_task_id uuid, p_worker text)
returns public.search_tasks language plpgsql security definer set search_path = public as $$
declare v_task public.search_tasks;
begin
  update public.search_tasks
     set status = 'claimed', claimed_by = p_worker, claimed_at = now()
   where id = p_task_id and status = 'queued'
  returning * into v_task;
  if v_task.id is null then raise exception 'Tarefa já assumida ou fora da fila.'; end if;
  return v_task;
end; $$;

-- Sincronização imediata idempotente: repetir evento não duplica job.
create or replace function public.enqueue_sheet_sync(
  p_entity text, p_entity_id text, p_destination text,
  p_payload jsonb, p_idempotency_key text)
returns public.sheet_sync_queue language plpgsql security definer set search_path = public as $$
declare v_job public.sheet_sync_queue;
begin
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

revoke all on function public.claim_lead(uuid, uuid),
  public.approve_batch(uuid), public.claim_search_task(uuid, text),
  public.enqueue_sheet_sync(text, text, text, jsonb, text) from public;
grant execute on function public.claim_lead(uuid, uuid),
  public.approve_batch(uuid) to authenticated;
-- claim da fila e enqueue são do servidor (service_role) / ponte autorizada.

-- Último ADM Master ativo não pode ser desativado/rebaixado/excluído.
create or replace function public.guard_last_admin_master()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_masters integer;
begin
  if old.role = 'admin_master' and old.status = 'active'
     and (tg_op = 'DELETE' or new.role <> 'admin_master' or new.status <> 'active') then
    select count(*) into v_masters from public.profiles
     where role = 'admin_master' and status = 'active';
    if v_masters <= 1 then
      raise exception 'O último ADM Master ativo não pode ser removido ou desativado.';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end; $$;
drop trigger if exists profiles_guard_last_master on public.profiles;
create trigger profiles_guard_last_master
  before update or delete on public.profiles
  for each row execute function public.guard_last_admin_master();

-- Auditoria automática de mudanças em entidades centrais.
create or replace function public.audit_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_log (actor_profile, action, entity, entity_id, origin)
  values (auth.uid(), lower(tg_op), tg_table_name,
          coalesce((case when tg_op = 'DELETE' then old.id else new.id end)::text, ''), 'app');
  if tg_op = 'DELETE' then return old; end if;
  return new;
end; $$;

do $$
declare t text;
begin
  foreach t in array array['leads','contracts','clients','projects','payments','inventory_movements']
  loop
    execute format('drop trigger if exists %I_audit on public.%I', t, t);
    execute format('create trigger %I_audit after insert or update or delete on public.%I
                    for each row execute function public.audit_change()', t, t);
  end loop;
  foreach t in array array['project_checklist_items','github_references','recurring_costs','subscriptions','after_sales']
  loop
    execute format('create trigger %I_touch before update on public.%I
                    for each row execute function public.touch_updated_at()', t, t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- RLS das tabelas novas
create policy checklist_read_active on public.project_checklist_items for select to authenticated
  using (public.is_active_user());
create policy checklist_write_ops on public.project_checklist_items for all to authenticated
  using (public.has_role(array['admin_master','admin','criador_sites']::public.app_role[]))
  with check (public.has_role(array['admin_master','admin','criador_sites']::public.app_role[]));
create policy github_refs_read_active on public.github_references for select to authenticated
  using (public.is_active_user());
create policy github_refs_write_ops on public.github_references for all to authenticated
  using (public.has_role(array['admin_master','admin','criador_sites']::public.app_role[]))
  with check (public.has_role(array['admin_master','admin','criador_sites']::public.app_role[]));
create policy recurring_costs_finance on public.recurring_costs for all to authenticated
  using (public.has_role(array['admin_master','admin','financeiro']::public.app_role[]))
  with check (public.has_role(array['admin_master','admin','financeiro']::public.app_role[]));
create policy subscriptions_finance on public.subscriptions for all to authenticated
  using (public.has_role(array['admin_master','admin','financeiro']::public.app_role[]))
  with check (public.has_role(array['admin_master','admin','financeiro']::public.app_role[]));
create policy after_sales_ops on public.after_sales for all to authenticated
  using (public.has_role(array['admin_master','admin','comercial','atendimento']::public.app_role[]))
  with check (public.has_role(array['admin_master','admin','comercial','atendimento']::public.app_role[]));

-- Índices de operação
create index if not exists leads_batch_idx on public.leads (search_batch_id, status);
create index if not exists leads_assigned_idx on public.leads (assigned_to) where assigned_to is not null;
create index if not exists audit_log_entity_idx on public.audit_log (entity, entity_id, created_at desc);
create index if not exists notifications_profile_idx on public.notifications (profile_id, read_at, created_at desc);
create index if not exists domains_expires_idx on public.domains (expires_at);
