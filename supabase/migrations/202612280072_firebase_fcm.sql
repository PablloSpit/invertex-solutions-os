-- Firebase Cloud Messaging (28/12/2026): tokens FCM por usuário e
-- histórico da Central de Notificações. Credencial do Firebase fica só
-- no servidor (variáveis da Vercel), nunca no banco nem no APK.
create table if not exists public.fcm_devices (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  token text not null unique,
  device_id text,
  device_label text not null default 'Celular Android (app)',
  enabled boolean not null default true,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.fcm_devices enable row level security;

drop policy if exists fcm_devices_own on public.fcm_devices;
create policy fcm_devices_own
  on public.fcm_devices
  for all
  using (profile_id = auth.uid())
  with check (profile_id = auth.uid());

create index if not exists fcm_devices_profile_idx
  on public.fcm_devices (profile_id, enabled);

create table if not exists public.notification_broadcasts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  link text not null default '/dashboard',
  audience text not null,
  sent_by uuid references public.profiles(id) on delete set null,
  recipients integer not null default 0,
  web_sent integer not null default 0,
  fcm_sent integer not null default 0,
  fcm_failed integer not null default 0,
  error text,
  created_at timestamptz not null default now()
);

-- Histórico só pela API do servidor (ADM Master conferido na rota).
alter table public.notification_broadcasts enable row level security;
