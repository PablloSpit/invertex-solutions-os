-- 30/12/2026 — WhatsApp Auto: banco de imagens do dono.
-- Pedido de Pabllo: imagens pré-configuradas/adicionadas manualmente
-- (título, categoria, legenda adaptável), preview, editar/excluir e
-- enviar na conversa real. O banco começa VAZIO: nenhum seed/demo.
-- Reaproveita o bucket privado whatsapp-media (061/067); aqui só a
-- tabela nova, os formatos novos no bucket e apagar/trocar o arquivo
-- da própria pasta. ADITIVA: não apaga usuário, conexão nem dado.
-- Ordem: aplicar 085 -> merge -> deploy. Worker não muda: o envio
-- usa a fila aprovada existente (imagem/legenda pelo Baileys).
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
  'WhatsApp Auto: banco de imagens adicionadas manualmente pelo dono (título, categoria, legenda com variáveis). Nasce vazio, sem seed/demo. Arquivo original no bucket privado whatsapp-media, pasta do dono.';

alter table public.whatsapp_image_bank enable row level security;
drop policy if exists whatsapp_image_bank_owner
  on public.whatsapp_image_bank;
create policy whatsapp_image_bank_owner on public.whatsapp_image_bank
  for all to authenticated
  using (owner_profile_id = auth.uid())
  with check (owner_profile_id = auth.uid());

-- Formatos novos no bucket existente e teto técnico de 50 MB por
-- arquivo (antes 16 MB). SVG continua fora por segurança. Mantém
-- todos os tipos atuais; só acrescenta.
update storage.buckets
set file_size_limit = greatest(coalesce(file_size_limit, 0), 52428800),
    allowed_mime_types = (
      select array_agg(distinct mime)
      from unnest(allowed_mime_types || array[
        'image/avif', 'image/bmp', 'image/x-ms-bmp',
        'image/heic', 'image/heif'
      ]) as mime)
where id = 'whatsapp-media' and allowed_mime_types is not null;

-- Editar (trocar arquivo) e excluir imagem do banco: só a própria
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
