-- 28/12/2026 — Limpar notificações do sino: marca cleared_at nas do
-- próprio usuário (não apaga as do sócio e o aviso derivado não volta).
alter table public.notifications
  add column if not exists cleared_at timestamptz;
