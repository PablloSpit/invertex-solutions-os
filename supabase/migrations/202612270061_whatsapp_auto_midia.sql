-- 27/12/2026 — WhatsApp Auto: mídia real na conversa.
-- Áudio com player, imagem, vídeo e documento guardados em
-- bucket PRIVADO, URL assinada só para o dono. ADITIVA.
-- Ordem: aplicar 061 -> merge -> deploy -> reiniciar worker.
begin;
alter table public.whatsapp_messages
  add column if not exists media_path text;
alter table public.whatsapp_messages
  add column if not exists media_mime text;
alter table public.whatsapp_messages
  add column if not exists media_size integer;
alter table public.whatsapp_messages
  add column if not exists media_name text;
comment on column public.whatsapp_messages.media_path is
  'Caminho no bucket privado whatsapp-media (pasta do dono).';
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('whatsapp-media', 'whatsapp-media', false, 16777216,
  array['audio/ogg','audio/mpeg','audio/mp4','audio/aac','audio/wav',
        'image/jpeg','image/png','image/webp','image/gif',
        'video/mp4','video/quicktime','video/webm',
        'application/pdf','text/plain',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;
drop policy if exists whatsapp_media_owner_select on storage.objects;
create policy whatsapp_media_owner_select on storage.objects
  for select to authenticated
  using (bucket_id = 'whatsapp-media'
    and (storage.foldername(name))[1] = auth.uid()::text);
commit;
