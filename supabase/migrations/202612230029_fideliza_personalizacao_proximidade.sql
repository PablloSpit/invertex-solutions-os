-- Comércio Fideliza: personalização do cartão por comércio + proximidade.
-- logo_url já existia em merchants. Cor/hero vão para a classe do Google
-- Wallet (hexBackgroundColor/heroImage) e para as páginas públicas.
-- proximity_enabled liga os locais relevantes (merchant_locations com
-- coordenadas) na classe: o Android notifica o CLIENTE perto do comércio.
-- Não avisa o restaurante nem rastreia cliente.
alter table public.merchants
  add column if not exists brand_color text
    check (brand_color is null or brand_color ~ '^#[0-9A-Fa-f]{6}$'),
  add column if not exists hero_image_url text
    check (hero_image_url is null or hero_image_url ~ '^https://'),
  add column if not exists proximity_enabled boolean not null default false;
comment on column public.merchants.brand_color is 'Cor de fundo do cartão Fideliza (#RRGGBB).';
comment on column public.merchants.hero_image_url is 'Faixa de imagem da marca no cartão Fideliza (URL https pública).';
comment on column public.merchants.proximity_enabled is 'Locais relevantes no Google Wallet: notifica o cliente perto do comércio.';
