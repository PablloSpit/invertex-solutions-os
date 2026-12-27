-- 27/12/2026 — WhatsApp Auto: QR Code e status dentro da aba.
-- Pedido de Pabllo em 27/12/2026: testar pela própria aba do sistema.
-- O worker posta o QR atual e o status na API autenticada pela chave
-- de agente; a aba lê daqui e mostra o QR para escanear.
-- ADITIVA, transacional e idempotente, sem apagar dados.
-- BACKUP OBRIGATÓRIO ANTES: exportação manual. Ordem: aplicar 057
-- -> merge do PR -> deploy -> reiniciar worker em modo ponte.
-- Reversão: revert do PR; colunas aditivas ficam sem uso.

begin;

alter table public.whatsapp_sessions
  add column if not exists qr_code text;
alter table public.whatsapp_sessions
  add column if not exists qr_expires_at timestamptz;

comment on column public.whatsapp_sessions.qr_code is
  'QR atual gerado pelo worker para conectar o número na aba. Limpo ao conectar; nunca é a sessão nem a chave.';
comment on column public.whatsapp_sessions.qr_expires_at is
  'Quando o QR atual expira (segundos). A aba atualiza sozinha e mostra o próximo QR que o worker postar.';

commit;
