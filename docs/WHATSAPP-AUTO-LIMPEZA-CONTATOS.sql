-- Limpeza: contato sem conversa fora do painel (27/12/2026).
-- Só conversa individual sem nenhuma mensagem gravada, sem
-- prévia e sem hora de última mensagem. Conversa real fica.
begin;
delete from public.whatsapp_conversations c
 where c.is_group = false
   and c.last_message_at is null
   and (c.last_message_preview is null or c.last_message_preview = '')
   and not exists (
     select 1 from public.whatsapp_messages m
      where m.conversation_id = c.id);
commit;
