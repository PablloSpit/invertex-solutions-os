-- 27/12/2026 — WhatsApp Auto: etiquetas do WhatsApp Business
-- sincronizadas, botão Sincronizar com reanálise por regras locais
-- e agendamento pedido na conversa (adendo de Pabllo).
-- ADITIVA, transacional e idempotente, sem apagar dados.
-- BACKUP OBRIGATÓRIO ANTES: exportação manual.
-- Ordem: aplicar 060 -> merge do PR -> deploy -> reiniciar worker.
-- Reversão: revert do PR; tabelas/colunas aditivas ficam.

begin;

-- Etiquetas oficiais do sistema ganham interessado e comprou.
alter table public.whatsapp_conversations
  drop constraint if exists whatsapp_conversations_tags_check;
alter table public.whatsapp_conversations
  add constraint whatsapp_conversations_tags_check
  check (tags <@ array['quente', 'aguardando_pagamento', 'suporte',
    'fechado', 'interessado', 'comprou']::text[]);

-- Etiquetas: as que existem no WhatsApp Business do dono (capturadas
-- pelo worker via labels.edit) e as do sistema (quente, interessado
-- etc.), que nascem pendentes de escrita até o worker aplicar no
-- WhatsApp (addLabel/addChatLabel) e confirmar.
create table if not exists public.whatsapp_labels (
  id uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null references public.profiles (id),
  -- Id da etiqueta no WhatsApp (label_edit). Para etiqueta criada
  -- pelo sistema, id numérico gerado aqui e reutilizado em retry.
  external_id text not null,
  name text not null,
  color integer check (color is null or color between 0 and 19),
  predefined_id text,
  deleted boolean not null default false,
  origin text not null default 'whatsapp'
    check (origin in ('whatsapp', 'sistema')),
  -- Etiqueta oficial do sistema correspondente, quando houver.
  system_tag text check (system_tag is null or system_tag in
    ('quente', 'aguardando_pagamento', 'suporte', 'fechado',
     'interessado', 'comprou')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_profile_id, external_id)
);
create unique index if not exists whatsapp_labels_system_tag_idx
  on public.whatsapp_labels (owner_profile_id, system_tag)
  where system_tag is not null;
comment on table public.whatsapp_labels is
  'WhatsApp Auto: etiquetas do WhatsApp Business por dono (labels.edit) e etiquetas do sistema aguardando escrita no WhatsApp.';

-- Etiqueta aplicada a uma conversa, com estado de sincronização:
-- sincronizada (confirmada no WhatsApp), pendente_envio (worker
-- ainda vai aplicar), pendente_remocao, falhou. Nada é dado como
-- aplicado no WhatsApp antes da confirmação do worker.
create table if not exists public.whatsapp_conversation_labels (
  id uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null references public.profiles (id),
  conversation_id uuid not null
    references public.whatsapp_conversations (id) on delete cascade,
  label_id uuid not null
    references public.whatsapp_labels (id) on delete cascade,
  origin text not null default 'whatsapp'
    check (origin in ('whatsapp', 'sistema', 'regras', 'dono')),
  sync_state text not null default 'sincronizada'
    check (sync_state in ('sincronizada', 'pendente_envio',
      'pendente_remocao', 'falhou')),
  sync_detail text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (conversation_id, label_id)
);
create index if not exists whatsapp_conversation_labels_owner_idx
  on public.whatsapp_conversation_labels
  (owner_profile_id, sync_state);
comment on table public.whatsapp_conversation_labels is
  'WhatsApp Auto: etiqueta por conversa (labels.association) e fila de escrita de volta ao WhatsApp com confirmação do worker.';

-- Pedido do botão Sincronizar: o worker puxa histórico/conversas
-- (resyncAppState + histórico) e o servidor reanalisa por regras
-- locais rotuladas. Sem worker conectado, o pedido fica pendente
-- e a tela mostra isso — nada é dado como sincronizado.
create table if not exists public.whatsapp_sync_requests (
  id uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null references public.profiles (id),
  status text not null default 'pendente'
    check (status in ('pendente', 'em_execucao', 'concluida',
      'falhou')),
  detail text,
  conversations_analyzed integer not null default 0
    check (conversations_analyzed >= 0),
  requested_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists whatsapp_sync_requests_owner_idx
  on public.whatsapp_sync_requests (owner_profile_id, requested_at desc);
comment on table public.whatsapp_sync_requests is
  'WhatsApp Auto: pedidos do botão Sincronizar (aba e flutuante); worker executa e o servidor reanalisa por regras locais.';

-- Agendamento pedido na conversa ("me chama amanhã às 9h") ou criado
-- pelo dono. No horário: piloto ligado vira mensagem sugerida para
-- aprovação; fora do piloto só dispara com autorização registrada
-- do cliente na conversa; sem autorização, só notifica o dono.
create table if not exists public.whatsapp_schedules (
  id uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null references public.profiles (id),
  conversation_id uuid not null
    references public.whatsapp_conversations (id) on delete cascade,
  scheduled_for timestamptz not null,
  message_body text not null,
  status text not null default 'agendado'
    check (status in ('agendado', 'aguardando_aprovacao', 'aprovado',
      'enviado', 'cancelado', 'falhou', 'notificado')),
  origin text not null default 'regras'
    check (origin in ('regras', 'dono')),
  client_authorized boolean not null default false,
  authorization_excerpt text,
  source_external_id text,
  message_id uuid references public.whatsapp_messages (id)
    on delete set null,
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists whatsapp_schedules_due_idx
  on public.whatsapp_schedules (owner_profile_id, status, scheduled_for);
create unique index if not exists whatsapp_schedules_source_idx
  on public.whatsapp_schedules (owner_profile_id, source_external_id)
  where source_external_id is not null;
comment on table public.whatsapp_schedules is
  'WhatsApp Auto: agendamento por data/horário pedido na conversa; piloto vira sugerida, fora do piloto só com autorização do cliente.';

alter table public.whatsapp_labels enable row level security;
alter table public.whatsapp_conversation_labels
  enable row level security;
alter table public.whatsapp_sync_requests enable row level security;
alter table public.whatsapp_schedules enable row level security;

drop policy if exists whatsapp_labels_owner on public.whatsapp_labels;
create policy whatsapp_labels_owner on public.whatsapp_labels
  for all to authenticated
  using (owner_profile_id = auth.uid())
  with check (owner_profile_id = auth.uid());

drop policy if exists whatsapp_conversation_labels_owner
  on public.whatsapp_conversation_labels;
create policy whatsapp_conversation_labels_owner
  on public.whatsapp_conversation_labels for all to authenticated
  using (owner_profile_id = auth.uid())
  with check (owner_profile_id = auth.uid());

drop policy if exists whatsapp_sync_requests_owner
  on public.whatsapp_sync_requests;
create policy whatsapp_sync_requests_owner
  on public.whatsapp_sync_requests for all to authenticated
  using (owner_profile_id = auth.uid())
  with check (owner_profile_id = auth.uid());

drop policy if exists whatsapp_schedules_owner
  on public.whatsapp_schedules;
create policy whatsapp_schedules_owner on public.whatsapp_schedules
  for all to authenticated
  using (owner_profile_id = auth.uid())
  with check (owner_profile_id = auth.uid());

commit;
