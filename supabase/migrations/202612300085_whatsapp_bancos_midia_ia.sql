-- 30/12/2026 — WhatsApp Auto: bancos de imagens e de vídeos do
-- dono, registro de uso de mídia e configuração de qual IA comanda
-- e quando mandar imagem/áudio/vídeo. Pedidos de Pabllo.
-- Tudo salvo no banco, POR SÓCIO (RLS do dono): imagens, vídeos,
-- áudios (tabela existente) e config de cada um são só dele; o
-- outro sócio cria o arsenal dele, vazio. Bancos nascem VAZIOS,
-- comandante nasce MANUAL e regras nascem desligadas/vazias:
-- nenhum seed/demo/script pronto, nenhuma automação religada.
-- Reaproveita o bucket privado whatsapp-media (061/067).
-- ADITIVA: não apaga usuário, conexão nem dado.
-- Ordem: aplicar 085 -> merge -> deploy -> reiniciar o worker
-- (vídeo MOV/3GP como vídeo e documento grande pela fila atual).
begin;

create table if not exists public.whatsapp_image_bank (
  id uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null references public.profiles (id),
  title text not null check (char_length(trim(title)) between 1 and 200),
  category text not null default ''
    check (char_length(category) <= 80),
  caption_template text not null default ''
    check (char_length(caption_template) <= 4000),
  file_path text not null,
  mime text not null check (mime in (
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'image/avif', 'image/bmp', 'image/x-ms-bmp',
    'image/heic', 'image/heif')),
  size_bytes bigint not null
    check (size_bytes > 0 and size_bytes <= 52428800),
  original_name text,
  width integer check (width is null or width > 0),
  height integer check (height is null or height > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists whatsapp_image_bank_owner_idx
  on public.whatsapp_image_bank (owner_profile_id, category, created_at desc);
comment on table public.whatsapp_image_bank is
  'WhatsApp Auto: banco de imagens adicionadas manualmente pelo dono (título, categoria, legenda com variáveis). Nasce vazio, sem seed/demo. Arquivo original no bucket privado whatsapp-media, pasta do dono. Só o dono vê (RLS).';

alter table public.whatsapp_image_bank enable row level security;
drop policy if exists whatsapp_image_bank_owner
  on public.whatsapp_image_bank;
create policy whatsapp_image_bank_owner on public.whatsapp_image_bank
  for all to authenticated
  using (owner_profile_id = auth.uid())
  with check (owner_profile_id = auth.uid());

-- Banco de vídeos: todos os formatos de vídeo, sem limite de
-- dimensões/duração; teto técnico de 200 MB por arquivo.
create table if not exists public.whatsapp_video_bank (
  id uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null references public.profiles (id),
  title text not null check (char_length(trim(title)) between 1 and 200),
  category text not null default ''
    check (char_length(category) <= 80),
  caption_template text not null default ''
    check (char_length(caption_template) <= 4000),
  file_path text not null,
  mime text not null check (mime in (
    'video/mp4', 'video/quicktime', 'video/webm',
    'video/x-matroska', 'video/x-msvideo', 'video/x-m4v',
    'video/3gpp', 'video/mpeg', 'video/x-ms-wmv',
    'video/x-flv', 'video/ogg', 'video/mp2t')),
  size_bytes bigint not null
    check (size_bytes > 0 and size_bytes <= 209715200),
  original_name text,
  width integer check (width is null or width > 0),
  height integer check (height is null or height > 0),
  duration_seconds integer
    check (duration_seconds is null or duration_seconds >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists whatsapp_video_bank_owner_idx
  on public.whatsapp_video_bank (owner_profile_id, category, created_at desc);
comment on table public.whatsapp_video_bank is
  'WhatsApp Auto: banco de vídeos adicionados manualmente pelo dono (título, categoria Sites/NFC ou livre, legenda com variáveis). Nasce vazio, sem seed/demo. Original no bucket privado whatsapp-media, pasta do dono. Só o dono vê (RLS).';

alter table public.whatsapp_video_bank enable row level security;
drop policy if exists whatsapp_video_bank_owner
  on public.whatsapp_video_bank;
create policy whatsapp_video_bank_owner on public.whatsapp_video_bank
  for all to authenticated
  using (owner_profile_id = auth.uid())
  with check (owner_profile_id = auth.uid());

-- Registro de uso de mídia por conversa: a IA não dispara várias
-- imagens/vídeos seguidos, não repete a mesma mídia e respeita o
-- cooldown configurado; o uso fica auditável por dono.
create table if not exists public.whatsapp_media_usage (
  id uuid primary key default gen_random_uuid(),
  owner_profile_id uuid not null references public.profiles (id),
  conversation_id uuid
    references public.whatsapp_conversations (id) on delete set null,
  media_kind text not null
    check (media_kind in ('imagem', 'audio', 'video')),
  media_id uuid,
  media_title text not null default '',
  sent_by text not null default 'manual'
    check (sent_by in ('manual', 'ia')),
  created_at timestamptz not null default now()
);
create index if not exists whatsapp_media_usage_owner_idx
  on public.whatsapp_media_usage
    (owner_profile_id, conversation_id, created_at desc);
comment on table public.whatsapp_media_usage is
  'WhatsApp Auto: uso de mídia do banco por conversa (anti-rajada, cooldown, não repetir). Só o dono vê (RLS).';

alter table public.whatsapp_media_usage enable row level security;
drop policy if exists whatsapp_media_usage_owner
  on public.whatsapp_media_usage;
create policy whatsapp_media_usage_owner on public.whatsapp_media_usage
  for all to authenticated
  using (owner_profile_id = auth.uid())
  with check (owner_profile_id = auth.uid());

-- Qual IA comanda e quando mandar imagem/áudio/vídeo, por sócio.
-- JSON validado/saneado no domínio; padrão seguro: comandante
-- manual, regras desligadas e vazias, aprovação obrigatória.
-- Escolher IA aqui não conecta nada (AI Hub/agentes existentes).
alter table public.whatsapp_settings
  add column if not exists ai_command jsonb not null
    default '{"commander":"manual","mediaRules":{}}'::jsonb;
comment on column public.whatsapp_settings.ai_command is
  'WhatsApp Auto: IA comandante (manual/Muse/Claude Code/Codex/AI Hub/provedor do Hub) e regras de mídia por tipo (etapa, gatilho, categoria, instrução, aprovação, teto por momento, cooldown, esperar resposta, não repetir). Nasce manual/desligado; salvo no banco por dono (RLS de whatsapp_settings).';

-- Formatos novos no bucket existente e teto técnico de 200 MB por
-- arquivo (vídeo; antes 16 MB, imagens seguem até 50 MB na tabela).
-- SVG continua fora por segurança. Mantém todos os tipos atuais.
update storage.buckets
set file_size_limit = greatest(coalesce(file_size_limit, 0), 209715200),
    allowed_mime_types = (
      select array_agg(distinct mime)
      from unnest(allowed_mime_types || array[
        'image/avif', 'image/bmp', 'image/x-ms-bmp',
        'image/heic', 'image/heif',
        'video/x-matroska', 'video/x-msvideo', 'video/x-m4v',
        'video/3gpp', 'video/mpeg', 'video/x-ms-wmv',
        'video/x-flv', 'video/ogg', 'video/mp2t'
      ]) as mime)
where id = 'whatsapp-media' and allowed_mime_types is not null;

-- Editar (trocar arquivo) e excluir mídia do banco: só a própria
-- pasta do bucket privado, igual leitura/envio (061/067).
drop policy if exists whatsapp_media_owner_update on storage.objects;
create policy whatsapp_media_owner_update on storage.objects
  for update to authenticated
  using (bucket_id = 'whatsapp-media'
    and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'whatsapp-media'
    and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists whatsapp_media_owner_delete on storage.objects;
create policy whatsapp_media_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'whatsapp-media'
    and (storage.foldername(name))[1] = auth.uid()::text);

commit;
