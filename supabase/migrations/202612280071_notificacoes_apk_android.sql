-- Notificações no APK Android (28/12/2026): o WebView do app não tem
-- Push API, então o aparelho se registra aqui e o app busca os avisos
-- novos da central `notifications` periodicamente (cookie da sessão),
-- exibindo notificação nativa. Sem Firebase e sem segredo novo.
create table if not exists public.apk_notification_devices (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  device_id text not null,
  device_label text not null default 'Celular Android (app)',
  enabled boolean not null default true,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (profile_id, device_id)
);

alter table public.apk_notification_devices enable row level security;

drop policy if exists apk_notification_devices_own on public.apk_notification_devices;
create policy apk_notification_devices_own
  on public.apk_notification_devices
  for all
  using (profile_id = auth.uid())
  with check (profile_id = auth.uid());

create index if not exists apk_notification_devices_profile_idx
  on public.apk_notification_devices (profile_id, enabled);
