-- 28/12/2026 — WhatsApp Auto: enviar arquivo e áudio pela conversa e
-- esconder mensagem apagada no WhatsApp. ADITIVA: não apaga nada.
-- Ordem: aplicar 067 -> publicar -> reiniciar o worker.
begin;
alter table public.whatsapp_messages
  add column if not exists deleted_at timestamptz;
comment on column public.whatsapp_messages.deleted_at is
  'Quando a mensagem foi apagada no WhatsApp; a tela esconde, a linha fica.';
create index if not exists whatsapp_messages_deleted_idx
  on public.whatsapp_messages (owner_profile_id, deleted_at)
  where deleted_at is not null;

-- O dono envia só para a própria pasta do bucket privado.
drop policy if exists whatsapp_media_owner_insert on storage.objects;
create policy whatsapp_media_owner_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'whatsapp-media'
    and (storage.foldername(name))[1] = auth.uid()::text);

-- Mais tipos de arquivo aceitos, mantendo todos os atuais.
update storage.buckets
set allowed_mime_types = (
  select array_agg(distinct mime)
  from unnest(allowed_mime_types || array[
    'audio/x-m4a', 'text/csv', 'application/zip',
    'application/x-zip-compressed', 'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]) as mime)
where id = 'whatsapp-media' and allowed_mime_types is not null;
commit;
