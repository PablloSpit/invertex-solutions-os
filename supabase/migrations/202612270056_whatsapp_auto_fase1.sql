-- 27/12/2026 — Aba WhatsApp Auto, Fase 1 (fundação).
-- Especificação aprovada por Pabllo em 27/12/2026 (100 ideias,
-- 4 reprovadas fora): funcionário 24h no número do próprio sócio,
-- sessão separada por dono com reconexão a cada 90 dias, piloto
-- aprovando cada resposta antes de liberar automático.
-- Esta migration cria só as tabelas e o RLS por dono. O QR real e o
-- envio dependem do worker (fora da Vercel serverless) — fase
-- posterior; nada aqui simula WhatsApp conectado.
-- ADITIVA, transacional e idempotente, sem apagar dados.
-- BACKUP OBRIGATÓRIO ANTES: exportação manual. Ordem: 056 -> merge
-- -> deploy. Reversão: revert do PR; tabelas aditivas ficam.

begin;

-- Sessão do número de cada sócio (uma ativa por dono).
create table if not exists public.whatsapp_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null references public.profiles (id),
  status text not null default 'aguardando_conexao'
    check (status in ('aguardando_conexao', 'conectado',
      'desconectado', 'expirado')),
  phone text,
  connected_at timestamptz,
  -- Reconexão a cada 90 dias (regra da especificação).
  expires_at timestamptz,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists whatsapp_sessions_owner_idx
  on public.whatsapp_sessions (owner_profile_id);
comment on table public.whatsapp_sessions is
  'WhatsApp Auto: sessão do número de cada sócio, separada por dono, reconexão a cada 90 dias. QR real depende do worker.';

-- Conversa individual de cliente (grupo nunca entra).
create table if not exists public.whatsapp_conversations (
  id uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null references public.profiles (id),
  session_id uuid references public.whatsapp_sessions (id),
  contact_name text,
  contact_phone text not null,
  company_name text,
  city text,
  stage text not null default 'novo'
    check (stage in ('novo', 'qualificando', 'interessado',
      'aguardando_pagamento', 'fechado', 'suporte', 'recusado',
      'bloqueado')),
  temperature integer not null default 0
    check (temperature between 0 and 10),
  tags text[] not null default '{}'
    check (tags <@ array['quente', 'aguardando_pagamento',
      'suporte', 'fechado']::text[]),
  human_takeover boolean not null default false,
  resolved boolean not null default false,
  waiting_owner boolean not null default false,
  waiting_client boolean not null default false,
  -- Resumo da ficha: dor, orçamento, objeção e próximo passo.
  summary_pain text,
  summary_budget text,
  summary_objection text,
  summary_next_step text,
  lead_id uuid references public.leads (id),
  client_id uuid references public.clients (id),
  last_message_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_profile_id, contact_phone)
);
create index if not exists whatsapp_conversations_owner_idx
  on public.whatsapp_conversations (owner_profile_id, resolved,
    last_message_at desc);
comment on table public.whatsapp_conversations is
  'WhatsApp Auto: conversa individual por dono, com etapa, temperatura 0-10, etiquetas e resumo (dor/orçamento/objeção/próximo passo).';

-- Mensagens; no piloto a resposta da IA nasce 'sugerida' e só sai
-- após aprovação do dono.
create table if not exists public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null references public.profiles (id),
  conversation_id uuid not null
    references public.whatsapp_conversations (id) on delete cascade,
  direction text not null check (direction in ('recebida', 'enviada')),
  kind text not null default 'texto'
    check (kind in ('texto', 'audio', 'imagem', 'documento')),
  body text,
  transcription text,
  media_url text,
  sender text not null check (sender in ('ia', 'humano', 'cliente')),
  status text not null default 'recebida'
    check (status in ('sugerida', 'aprovada', 'recusada', 'enviada',
      'recebida', 'falhou')),
  approved_by uuid references public.profiles (id),
  approved_at timestamptz,
  external_id text,
  created_at timestamptz not null default now()
);
create index if not exists whatsapp_messages_conversation_idx
  on public.whatsapp_messages (conversation_id, created_at);
create index if not exists whatsapp_messages_pending_idx
  on public.whatsapp_messages (owner_profile_id, status)
  where status = 'sugerida';
comment on table public.whatsapp_messages is
  'WhatsApp Auto: mensagens da conversa; resposta da IA no piloto nasce sugerida e aguarda aprovação do dono.';

-- Configuração por dono: piloto ligado por padrão.
create table if not exists public.whatsapp_settings (
  owner_profile_id uuid primary key references public.profiles (id),
  pilot_approval boolean not null default true,
  emergency_paused boolean not null default false,
  delay_seconds integer not null default 60
    check (delay_seconds between 0 and 3600),
  hourly_limit integer not null default 30
    check (hourly_limit between 1 and 1000),
  monthly_ai_cap_cents bigint
    check (monthly_ai_cap_cents is null or monthly_ai_cap_cents >= 0),
  tone text not null default '',
  updated_at timestamptz not null default now()
);
comment on table public.whatsapp_settings is
  'WhatsApp Auto: configuração por dono (piloto com aprovação prévia, emergência, atraso humano, limite por hora, teto mensal da IA, tom).';

-- Banco de áudios gravados pelo dono, enviados só quando encaixa.
create table if not exists public.whatsapp_audio_bank (
  id uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null references public.profiles (id),
  title text not null,
  context text not null default '',
  file_url text,
  duration_seconds integer
    check (duration_seconds is null or duration_seconds >= 0),
  created_at timestamptz not null default now()
);
create index if not exists whatsapp_audio_bank_owner_idx
  on public.whatsapp_audio_bank (owner_profile_id, created_at desc);
comment on table public.whatsapp_audio_bank is
  'WhatsApp Auto: áudios gravados pelo dono (preço, prazo, garantia), enviados como voz só quando o contexto bate.';

-- Auditoria: tudo que a IA respondeu e o que o dono decidiu.
create table if not exists public.whatsapp_audit (
  id uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null references public.profiles (id),
  conversation_id uuid
    references public.whatsapp_conversations (id) on delete set null,
  action text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists whatsapp_audit_owner_idx
  on public.whatsapp_audit (owner_profile_id, created_at desc);
comment on table public.whatsapp_audit is
  'WhatsApp Auto: registro auditável das respostas e decisões, para corrigir o tom quando errar.';

-- RLS: cada sócio só vê e mexe no que é dele. Evento de venda
-- compartilhado entre sócios fica para fase posterior.
alter table public.whatsapp_sessions enable row level security;
alter table public.whatsapp_conversations enable row level security;
alter table public.whatsapp_messages enable row level security;
alter table public.whatsapp_settings enable row level security;
alter table public.whatsapp_audio_bank enable row level security;
alter table public.whatsapp_audit enable row level security;

drop policy if exists whatsapp_sessions_owner on public.whatsapp_sessions;
create policy whatsapp_sessions_owner on public.whatsapp_sessions
  for all to authenticated
  using (owner_profile_id = auth.uid())
  with check (owner_profile_id = auth.uid());

drop policy if exists whatsapp_conversations_owner
  on public.whatsapp_conversations;
create policy whatsapp_conversations_owner
  on public.whatsapp_conversations for all to authenticated
  using (owner_profile_id = auth.uid())
  with check (owner_profile_id = auth.uid());

drop policy if exists whatsapp_messages_owner on public.whatsapp_messages;
create policy whatsapp_messages_owner on public.whatsapp_messages
  for all to authenticated
  using (owner_profile_id = auth.uid())
  with check (owner_profile_id = auth.uid());

drop policy if exists whatsapp_settings_owner on public.whatsapp_settings;
create policy whatsapp_settings_owner on public.whatsapp_settings
  for all to authenticated
  using (owner_profile_id = auth.uid())
  with check (owner_profile_id = auth.uid());

drop policy if exists whatsapp_audio_bank_owner
  on public.whatsapp_audio_bank;
create policy whatsapp_audio_bank_owner on public.whatsapp_audio_bank
  for all to authenticated
  using (owner_profile_id = auth.uid())
  with check (owner_profile_id = auth.uid());

drop policy if exists whatsapp_audit_owner on public.whatsapp_audit;
create policy whatsapp_audit_owner on public.whatsapp_audit
  for all to authenticated
  using (owner_profile_id = auth.uid())
  with check (owner_profile_id = auth.uid());

commit;
