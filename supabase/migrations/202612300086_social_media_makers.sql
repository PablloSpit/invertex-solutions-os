-- 30/12/2026 — Serviço Social Media / Makers no catálogo de orçamentos.
-- Pedido de Pabllo: pacotes, captação, Claude no vídeo, Codex no
-- carrossel, Muse no calendário/publicação/relatório e banco de
-- conteúdo do cliente (a operação vive no Social Media Hub, por sócio).
-- Preço e quantidades NÃO foram definidos: os pacotes nascem sem preço
-- ("preço a definir" na calculadora) para o sócio preencher. Nada de
-- valor inventado. ADITIVA e idempotente: só insere o que falta.
begin;

insert into public.service_catalog
  (code, name, category, client_description, unit, billing_model,
   included_items, limits)
values
  ('social-media-makers-captacao', 'Social Media / Makers — Captação',
   'pacotes',
   'Diagnóstico do perfil, oferta e palavra-chave de captação, bio e destaques orientados e direcionamento para o WhatsApp.',
   'mês', 'recorrente',
   'Captação, roteiro de abordagem e relatório.',
   'Preço e quantidades a definir pelos sócios.'),
  ('social-media-makers-conteudo', 'Social Media / Makers — Conteúdo',
   'pacotes',
   'Carrosséis, vídeos, legendas e hashtags com calendário e publicação somente após aprovação da versão exata.',
   'mês', 'recorrente',
   'Carrosséis (Codex), vídeos (Claude), calendário, publicação aprovada e relatório (Muse).',
   'Preço e quantidades a definir pelos sócios.'),
  ('social-media-makers-completo', 'Social Media / Makers — Completo',
   'pacotes',
   'Captação, conteúdo, calendário, publicação aprovada, banco de conteúdo do cliente e relatório mensal com números reais.',
   'mês', 'recorrente',
   'Captação, carrosséis, vídeos, calendário, publicação, banco do cliente e relatório.',
   'Preço e quantidades a definir pelos sócios.')
on conflict (code) do nothing;

commit;
