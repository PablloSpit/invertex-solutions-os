-- Seed SOMENTE com dados fictícios de teste. Nunca rodar em produção com dados reais.
-- Nomes, empresas e valores abaixo são inventados para validar telas e RLS em ambiente de teste.
insert into public.inventory_products (sku, name, kind, model, min_stock)
values ('NFC-EXEMPLO-001', 'Placa NFC (exemplo fictício)', 'nfc', 'Modelo de teste', 5)
on conflict (sku) do nothing;

insert into public.message_templates (name, channel, niche, body)
values ('Exemplo fictício — primeiro contato', 'whatsapp', 'exemplo',
        'Olá! Mensagem de exemplo para teste. Assinatura: nome de quem chama.')
on conflict do nothing;

insert into public.settings (key, value)
values ('search_defaults', '{"daily_time":"07:00","timezone":"America/Sao_Paulo","quantity_per_source":30,"approval":"manual"}'::jsonb)
on conflict (key) do nothing;

-- Percentuais/metas começam [DEFINIR] (null): nenhum valor inventado.
insert into public.settings (key, value)
values ('finance_defaults', '{"profit_share_percent":{},"commission_percent":null,"cash_reserve_percent":null,"goals":null}'::jsonb)
on conflict (key) do nothing;
