-- NFC Buscar: lote próprio da estratégia de plaquinhas NFC de avaliação.
-- Busca somente Google Maps (search_tasks.source = 'google_maps', filtros
-- nfc_placa/max_avaliacoes no jsonb filters); leads voltam aguardando
-- aprovação manual e marcados origem NFC em leads.other_links.
alter table public.search_batches
  drop constraint if exists search_batches_origin_check;
alter table public.search_batches
  add constraint search_batches_origin_check
  check (origin in ('manual', 'programada', 'automatica_07h', 'nfc_buscar'));

comment on column public.search_batches.origin is
  'manual | programada | automatica_07h | nfc_buscar (plaquinha NFC, só Google Maps, poucas avaliações).';
