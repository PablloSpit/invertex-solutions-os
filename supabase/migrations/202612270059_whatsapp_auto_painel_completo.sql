-- 27/12/2026 — WhatsApp Auto: painel com todas as conversas reais.
-- Pedido de Pabllo: ver na aba todas as conversas do WhatsApp dele
-- em tempo real, como painelzinho de WhatsApp (grupos incluídos na
-- visualização; a IA continua ignorando grupos).
-- ADITIVA e idempotente. Ordem: aplicar 059 -> merge -> deploy ->
-- reiniciar worker ponte. Reversão: revert do PR; colunas ficam.
begin;

alter table public.whatsapp_conversations
  add column if not exists external_jid text;
alter table public.whatsapp_conversations
  add column if not exists is_group boolean not null default false;
alter table public.whatsapp_conversations
  add column if not exists unread_count integer not null default 0
    check (unread_count >= 0);
alter table public.whatsapp_conversations
  add column if not exists last_message_preview text;
alter table public.whatsapp_conversations
  add column if not exists avatar_url text;

comment on column public.whatsapp_conversations.external_jid is
  'JID real do WhatsApp (individual ou grupo). Só do dono, via RLS.';
comment on column public.whatsapp_conversations.is_group is
  'Grupo aparece no painel; a IA nunca atende grupo.';
comment on column public.whatsapp_conversations.unread_count is
  'Não lidas informadas pelo WhatsApp na sincronização.';

create unique index if not exists whatsapp_conversations_jid_idx
  on public.whatsapp_conversations (owner_profile_id, external_jid)
  where external_jid is not null;

alter table public.whatsapp_messages
  add column if not exists sent_at timestamptz;
alter table public.whatsapp_messages
  add column if not exists participant_name text;
alter table public.whatsapp_messages
  add column if not exists participant_phone text;
alter table public.whatsapp_messages
  add column if not exists delivered_at timestamptz;
alter table public.whatsapp_messages
  add column if not exists read_at timestamptz;

comment on column public.whatsapp_messages.sent_at is
  'Hora real da mensagem no WhatsApp (histórico não usa hora da gravação).';
comment on column public.whatsapp_messages.participant_name is
  'Quem mandou dentro do grupo, quando informado.';

create unique index if not exists whatsapp_messages_external_idx
  on public.whatsapp_messages (owner_profile_id, external_id)
  where external_id is not null;
create index if not exists whatsapp_messages_sent_idx
  on public.whatsapp_messages (owner_profile_id, sent_at desc);

commit;
