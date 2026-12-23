-- Comércio Fideliza (teste interno): SaaS multiempresa de fidelidade.
-- Papéis: super_admin = ADM Master InVertex; merchant_owner/merchant_staff
-- vivem em merchant_users (um usuário pode atender mais de um comércio).
-- Ledger imutável: saldo só muda pela RPC loyalty_apply_transaction.
-- Tokens de QR/público guardados só como hash SHA-256 (texto puro aparece
-- uma única vez na emissão/regeneração e nunca é gravado).
create extension if not exists pgcrypto;

create table if not exists public.merchants (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references public.profiles (id) on delete set null,
  legal_name text check (legal_name is null or char_length(trim(legal_name)) between 2 and 160),
  display_name text not null check (char_length(trim(display_name)) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 60),
  active boolean not null default true,
  is_test boolean not null default false,
  logo_url text check (logo_url is null or logo_url ~ '^https://'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.merchants is 'Comércio Fideliza: comércio (tenant). is_test rotula comércio fictício de teste.';

create table if not exists public.merchant_users (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('merchant_owner','merchant_staff')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (merchant_id, profile_id)
);

create table if not exists public.merchant_locations (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 120),
  address_line text,
  city text,
  state text check (state is null or char_length(state) = 2),
  postal_code text,
  latitude numeric(9,6) check (latitude is null or latitude between -90 and 90),
  longitude numeric(9,6) check (longitude is null or longitude between -180 and 180),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.loyalty_programs (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  location_id uuid references public.merchant_locations (id) on delete set null,
  name text not null check (char_length(trim(name)) between 2 and 120),
  description text,
  status text not null default 'draft' check (status in ('draft','active','paused','archived')),
  earning_mode text not null default 'visit' check (earning_mode in ('visit','points')),
  points_per_transaction integer not null default 1 check (points_per_transaction >= 1),
  reward_threshold integer not null default 10 check (reward_threshold >= 1),
  reward_title text check (reward_title is null or char_length(trim(reward_title)) between 2 and 160),
  reward_description text,
  terms_text text,
  google_wallet_class_id text,
  apple_pass_type_identifier text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'active' or (reward_title is not null and char_length(trim(reward_title)) >= 2))
);

create table if not exists public.loyalty_members (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  program_id uuid not null references public.loyalty_programs (id) on delete cascade,
  customer_name text not null check (char_length(trim(customer_name)) between 2 and 120),
  customer_phone text check (customer_phone is null or customer_phone ~ '^[0-9]{10,15}$'),
  customer_email text check (customer_email is null or customer_email = lower(customer_email)),
  consent_accepted_at timestamptz not null,
  consent_version text not null,
  status text not null default 'active' check (status in ('active','blocked','archived')),
  wallet_public_token_hash text not null unique,
  wallet_qr_token_hash text not null unique,
  points_balance integer not null default 0 check (points_balance >= 0),
  google_wallet_object_id text,
  apple_pass_serial_number text,
  enrolled_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (customer_phone is not null or customer_email is not null)
);
create index if not exists loyalty_members_merchant_idx
  on public.loyalty_members (merchant_id, status, enrolled_at desc);
create index if not exists loyalty_members_phone_idx
  on public.loyalty_members (merchant_id, customer_phone) where customer_phone is not null;

create table if not exists public.loyalty_transactions (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete restrict,
  program_id uuid not null references public.loyalty_programs (id) on delete restrict,
  member_id uuid not null references public.loyalty_members (id) on delete restrict,
  location_id uuid references public.merchant_locations (id) on delete set null,
  performed_by_user_id uuid references public.profiles (id) on delete set null,
  type text not null check (type in ('earn','redeem','adjustment','reversal')),
  points_delta integer not null check (points_delta <> 0),
  balance_after integer not null check (balance_after >= 0),
  note text check (note is null or char_length(note) <= 300),
  external_reference text,
  created_at timestamptz not null default now(),
  unique (merchant_id, external_reference)
);
create index if not exists loyalty_transactions_member_idx
  on public.loyalty_transactions (member_id, created_at desc);
create index if not exists loyalty_transactions_merchant_idx
  on public.loyalty_transactions (merchant_id, created_at desc);
comment on table public.loyalty_transactions is 'Ledger imutável: sem UPDATE/DELETE; correção é adjustment/reversal.';

create table if not exists public.wallet_sync_logs (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  member_id uuid references public.loyalty_members (id) on delete cascade,
  provider text not null check (provider in ('google','apple')),
  operation text not null check (operation in ('issue','update','revoke','error')),
  status text not null check (status in ('pending','success','failed')),
  request_reference text,
  error_message text check (error_message is null or char_length(error_message) <= 500),
  retry_count integer not null default 0 check (retry_count >= 0),
  created_at timestamptz not null default now()
);
create index if not exists wallet_sync_logs_merchant_idx
  on public.wallet_sync_logs (merchant_id, created_at desc);

create table if not exists public.loyalty_audit_logs (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid references public.merchants (id) on delete cascade,
  actor_user_id uuid references public.profiles (id) on delete set null,
  action text not null,
  entity text not null,
  entity_id uuid,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists loyalty_audit_merchant_idx
  on public.loyalty_audit_logs (merchant_id, created_at desc);

-- ------------------------------------------------------------ helpers RLS
create or replace function public.loyalty_is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin_master();
$$;

create or replace function public.loyalty_merchant_role(p_merchant_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when public.loyalty_is_super_admin() then 'super_admin'
    else (
      select mu.role from public.merchant_users mu
      where mu.merchant_id = p_merchant_id
        and mu.profile_id = auth.uid() and mu.active
        and public.is_active_user()
      limit 1
    )
  end;
$$;

create or replace function public.loyalty_can_access(p_merchant_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.loyalty_merchant_role(p_merchant_id) is not null;
$$;

create or replace function public.loyalty_can_configure(p_merchant_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.loyalty_merchant_role(p_merchant_id) in ('super_admin','merchant_owner');
$$;

revoke all on function public.loyalty_is_super_admin(),
  public.loyalty_merchant_role(uuid), public.loyalty_can_access(uuid),
  public.loyalty_can_configure(uuid) from public;
grant execute on function public.loyalty_is_super_admin(),
  public.loyalty_merchant_role(uuid), public.loyalty_can_access(uuid),
  public.loyalty_can_configure(uuid) to authenticated;

-- Ledger imutável também contra UPDATE/DELETE diretos.
create or replace function public.loyalty_ledger_immutable()
returns trigger language plpgsql as $$
begin
  raise exception 'Ledger de fidelidade é imutável: registre adjustment ou reversal.';
end; $$;
drop trigger if exists loyalty_transactions_immutable on public.loyalty_transactions;
create trigger loyalty_transactions_immutable
  before update or delete on public.loyalty_transactions
  for each row execute function public.loyalty_ledger_immutable();

-- ------------------------------------------------------------ RPC atômica
create or replace function public.loyalty_apply_transaction(
  p_member_id uuid,
  p_type text,
  p_points integer,
  p_note text default null,
  p_external_reference text default null,
  p_location_id uuid default null
) returns public.loyalty_transactions
language plpgsql security definer set search_path = public as $$
declare
  v_member public.loyalty_members%rowtype;
  v_existing public.loyalty_transactions%rowtype;
  v_delta integer;
  v_balance integer;
  v_tx public.loyalty_transactions%rowtype;
begin
  if p_type not in ('earn','redeem','adjustment','reversal') then
    raise exception 'Tipo de operação inválido.';
  end if;
  if p_points is null or p_points = 0 then
    raise exception 'Informe uma quantidade de pontos diferente de zero.';
  end if;

  select * into v_member from public.loyalty_members
  where id = p_member_id for update;
  if not found then raise exception 'Cliente não encontrado.'; end if;
  if not public.loyalty_can_access(v_member.merchant_id) then
    raise exception 'Sem acesso a este comércio.';
  end if;
  if v_member.status <> 'active' then
    raise exception 'Cliente bloqueado ou arquivado.';
  end if;

  -- Idempotência: mesma referência externa devolve a transação já gravada.
  if p_external_reference is not null then
    select * into v_existing from public.loyalty_transactions
    where merchant_id = v_member.merchant_id
      and external_reference = p_external_reference;
    if found then return v_existing; end if;
  end if;

  if p_type = 'earn' then
    if p_points < 0 then raise exception 'Adicionar pontos exige quantidade positiva.'; end if;
    v_delta := p_points;
  elsif p_type = 'redeem' then
    v_delta := -abs(p_points);
  else
    v_delta := p_points;
  end if;
  v_balance := v_member.points_balance + v_delta;
  if v_balance < 0 then
    raise exception 'Saldo insuficiente: % ponto(s).', v_member.points_balance;
  end if;

  insert into public.loyalty_transactions (
    merchant_id, program_id, member_id, location_id, performed_by_user_id,
    type, points_delta, balance_after, note, external_reference)
  values (
    v_member.merchant_id, v_member.program_id, v_member.id, p_location_id,
    auth.uid(), p_type, v_delta, v_balance,
    nullif(trim(coalesce(p_note,'')), ''), p_external_reference)
  returning * into v_tx;

  update public.loyalty_members
  set points_balance = v_balance, updated_at = now()
  where id = v_member.id;

  insert into public.loyalty_audit_logs (merchant_id, actor_user_id, action, entity, entity_id, detail)
  values (v_member.merchant_id, auth.uid(), 'transaction.' || p_type,
          'loyalty_member', v_member.id,
          jsonb_build_object('delta', v_delta, 'balance_after', v_balance));
  return v_tx;
end; $$;
revoke all on function public.loyalty_apply_transaction(uuid,text,integer,text,text,uuid) from public;
grant execute on function public.loyalty_apply_transaction(uuid,text,integer,text,text,uuid) to authenticated;

-- updated_at
do $$
declare t text;
begin
  foreach t in array array['merchants','merchant_users','merchant_locations',
                           'loyalty_programs','loyalty_members']
  loop
    execute format('drop trigger if exists %I_touch on public.%I', t, t);
    execute format(
      'create trigger %I_touch before update on public.%I '
      'for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;

-- ------------------------------------------------------------------- RLS
alter table public.merchants enable row level security;
alter table public.merchant_users enable row level security;
alter table public.merchant_locations enable row level security;
alter table public.loyalty_programs enable row level security;
alter table public.loyalty_members enable row level security;
alter table public.loyalty_transactions enable row level security;
alter table public.wallet_sync_logs enable row level security;
alter table public.loyalty_audit_logs enable row level security;

drop policy if exists merchants_read on public.merchants;
create policy merchants_read on public.merchants for select to authenticated
  using (public.loyalty_can_access(id));
drop policy if exists merchants_write on public.merchants;
create policy merchants_write on public.merchants for all to authenticated
  using (public.loyalty_can_configure(id))
  with check (public.loyalty_is_super_admin() or public.loyalty_can_configure(id));

drop policy if exists merchant_users_read on public.merchant_users;
create policy merchant_users_read on public.merchant_users for select to authenticated
  using (public.loyalty_can_configure(merchant_id) or profile_id = auth.uid());
drop policy if exists merchant_users_write on public.merchant_users;
create policy merchant_users_write on public.merchant_users for all to authenticated
  using (public.loyalty_can_configure(merchant_id))
  with check (public.loyalty_can_configure(merchant_id));

drop policy if exists merchant_locations_all on public.merchant_locations;
create policy merchant_locations_all on public.merchant_locations for all to authenticated
  using (public.loyalty_can_access(merchant_id))
  with check (public.loyalty_can_configure(merchant_id));

drop policy if exists loyalty_programs_read on public.loyalty_programs;
create policy loyalty_programs_read on public.loyalty_programs for select to authenticated
  using (public.loyalty_can_access(merchant_id));
drop policy if exists loyalty_programs_write on public.loyalty_programs;
create policy loyalty_programs_write on public.loyalty_programs for all to authenticated
  using (public.loyalty_can_configure(merchant_id))
  with check (public.loyalty_can_configure(merchant_id));

-- Membros: leitura da equipe do tenant; escrita direta só dono/super
-- (inscrição pública e regeneração de QR passam pela API do servidor).
drop policy if exists loyalty_members_read on public.loyalty_members;
create policy loyalty_members_read on public.loyalty_members for select to authenticated
  using (public.loyalty_can_access(merchant_id));
drop policy if exists loyalty_members_write on public.loyalty_members;
create policy loyalty_members_write on public.loyalty_members for update to authenticated
  using (public.loyalty_can_configure(merchant_id))
  with check (public.loyalty_can_configure(merchant_id));

-- Ledger: leitura do tenant; inserção só pela RPC (security definer).
drop policy if exists loyalty_transactions_read on public.loyalty_transactions;
create policy loyalty_transactions_read on public.loyalty_transactions for select to authenticated
  using (public.loyalty_can_access(merchant_id));
revoke insert, update, delete on public.loyalty_transactions from authenticated, anon;

drop policy if exists wallet_sync_logs_read on public.wallet_sync_logs;
create policy wallet_sync_logs_read on public.wallet_sync_logs for select to authenticated
  using (public.loyalty_can_configure(merchant_id));

drop policy if exists loyalty_audit_read on public.loyalty_audit_logs;
create policy loyalty_audit_read on public.loyalty_audit_logs for select to authenticated
  using (merchant_id is not null and public.loyalty_can_configure(merchant_id));
