-- 26/12/2026 — Aba Links de pagamento (Pabllo): fechar sem abrir a Cakto.
-- Os links de checkout de cada oferta vivem em settings.payment_links
-- (editáveis em Configurações, leitura de usuário ativo e escrita só
-- ADM Master pelas policies de settings já existentes). Esta migration
-- só semeia o link real já conhecido da assinatura da Otimização Google
-- se a chave ainda não existir; nenhuma URL é inventada e nada é
-- sobrescrito. ADITIVA e idempotente.
-- Ordem: 048 -> merge -> deploy -> colar os demais links em
-- Configurações. Reversão: revert do PR; a linha aditiva fica.

begin;

insert into public.settings (key, value, is_secret)
values ('payment_links', jsonb_build_object(
  'otimizacao-assinatura', 'https://pay.cakto.com.br/arhixa5_1556037'
), false)
on conflict (key) do nothing;

commit;
