-- Limpeza única (27/12/2026): apagar somente grupos já sincronizados
-- no painel do WhatsApp Auto. Mensagens do grupo saem por cascade
-- (whatsapp_messages.conversation_id on delete cascade, migration 056).
-- Conversa individual não é tocada. Rodar uma vez no SQL Editor.
begin;
delete from public.whatsapp_conversations
 where is_group = true
    or external_jid like '%@g.us'
    or external_jid like '%@lid';
commit;
