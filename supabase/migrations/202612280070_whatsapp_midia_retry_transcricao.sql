-- WhatsApp IA: mídia com retry, erro registrado e transcrição.
-- Antes, falha de download morria em silêncio e a tela mostrava só
-- "ainda não baixado". Agora o worker registra o erro/tentativas,
-- o botão "tentar de novo" pede nova tentativa e a transcrição do
-- áudio (recebido, enviado ou sincronizado) tem estado próprio:
-- pendente, transcrita, pendente_configuracao (sem chave) ou erro.
alter table public.whatsapp_messages
  add column if not exists media_error text;
alter table public.whatsapp_messages
  add column if not exists media_attempts integer not null default 0;
alter table public.whatsapp_messages
  add column if not exists media_retry_at timestamptz;
alter table public.whatsapp_messages
  add column if not exists transcription_status text;
comment on column public.whatsapp_messages.media_error is
  'Erro curto em português da última tentativa de baixar a mídia.';
comment on column public.whatsapp_messages.media_retry_at is
  'Pedido do dono para o worker tentar baixar a mídia de novo.';
comment on column public.whatsapp_messages.transcription_status is
  'pendente, transcrita, pendente_configuracao ou erro.';
