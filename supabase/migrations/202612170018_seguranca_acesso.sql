-- Segurança de acesso (ordem de Pabllo, 2026-12-17): ninguém cria conta
-- nem entra sem autorização. Cadastro público já fechado no Supabase Auth
-- e login por e-mail com shouldCreateUser=false; conta Google/e-mail sem
-- perfil ativo é recusada no callback/proxy, a tentativa fica registrada
-- aqui e o IP é bloqueado após 3 tentativas não autorizadas em 24h
-- (bloqueio de 24h, vale para tentativa não autorizada; perfil ativo
-- nunca é barrado). ADM Master vê tentativas e desbloqueia em Usuários.
-- Escrita somente pelo servidor (service_role); leitura/gestão só ADM Master.

create table public.auth_attempts (
  id uuid primary key default gen_random_uuid(),
  ip text not null,
  email text,
  method text not null default 'google'
    check (method in ('google', 'email', 'sessao')),
  reason text not null default 'nao_autorizado'
    check (reason in ('nao_autorizado', 'inativo', 'ip_bloqueado', 'sem_convite')),
  user_agent text,
  created_at timestamptz not null default now()
);
create index auth_attempts_ip_idx on public.auth_attempts (ip, created_at desc);
create index auth_attempts_created_idx on public.auth_attempts (created_at desc);
comment on table public.auth_attempts is
  'Tentativas de acesso não autorizado: IP, e-mail tentado, método, motivo e data.';

create table public.blocked_ips (
  ip text primary key,
  reason text not null default 'tentativas_repetidas',
  attempts_count integer not null default 0,
  blocked_until timestamptz not null,
  unblocked_by uuid references public.profiles (id),
  unblocked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger blocked_ips_touch before update on public.blocked_ips
  for each row execute function public.touch_updated_at();
comment on table public.blocked_ips is
  'IPs bloqueados por tentativas repetidas sem autorização. ADM Master desbloqueia em Usuários.';

alter table public.auth_attempts enable row level security;
alter table public.blocked_ips enable row level security;

create policy auth_attempts_master_read on public.auth_attempts
  for select to authenticated using (public.is_admin_master());
create policy blocked_ips_master_read on public.blocked_ips
  for select to authenticated using (public.is_admin_master());
create policy blocked_ips_master_update on public.blocked_ips
  for update to authenticated
  using (public.is_admin_master()) with check (public.is_admin_master());
-- Sem policy de insert/update para authenticated em auth_attempts e sem
-- insert em blocked_ips: só o servidor (service_role) registra/bloqueia.
