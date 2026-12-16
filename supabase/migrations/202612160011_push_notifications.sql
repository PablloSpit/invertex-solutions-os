-- Notificações push (Web Push/VAPID) no celular e no computador.
--
-- push_subscriptions: um registro por aparelho/navegador de cada pessoa
-- (Pabllo no celular + computador, Matheus nos dele). Endpoint é único:
-- reativar no mesmo aparelho atualiza a linha, nunca duplica. Cada pessoa
-- só enxerga/gerencia as próprias assinaturas (RLS); o envio é feito pelo
-- servidor com service_role, usando as chaves VAPID das envs da Vercel
-- (NEXT_PUBLIC_VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT).
--
-- push_notification_log: um registro por fato notificado (event_key único)
-- para retry/clique duplo nunca repetir a mesma notificação. Sem policy
-- para cliente: só o servidor escreve/lê.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  device_label text,
  failure_count integer not null default 0,
  last_success_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_profile_idx
  on public.push_subscriptions (profile_id, created_at desc);

comment on table public.push_subscriptions is
  'Assinaturas Web Push por usuário/aparelho. Endpoint único; envio só pelo servidor (VAPID nas envs).';

alter table public.push_subscriptions enable row level security;

drop policy if exists push_subscriptions_own on public.push_subscriptions;
create policy push_subscriptions_own on public.push_subscriptions
  for all to authenticated
  using (profile_id = auth.uid() and public.is_active_user())
  with check (profile_id = auth.uid() and public.is_active_user());

create table if not exists public.push_notification_log (
  id uuid primary key default gen_random_uuid(),
  event_key text not null unique,
  event_type text not null check (event_type in
    ('busca_pronta', 'venda', 'lead_respondeu', 'lead_interessado')),
  title text not null,
  body text not null,
  url text not null default '/',
  sent_count integer not null default 0,
  created_at timestamptz not null default now()
);

comment on table public.push_notification_log is
  'Deduplicação das notificações push: um fato, uma notificação. Só servidor (service_role).';

alter table public.push_notification_log enable row level security;
-- Sem policies: authenticated/anon não leem nem escrevem direto.
