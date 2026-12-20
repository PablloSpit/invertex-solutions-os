-- Próximo Lead: lote próprio da prospecção presencial por localização.
-- Busca somente Google Maps (search_tasks.source = 'google_maps', filtros
-- proximo_lead/latitude/longitude/raio_km no jsonb filters); leads voltam
-- aguardando aprovação manual, marcados origem Próximo Lead em
-- leads.other_links, com coordenadas para montar a rota.
alter table public.search_batches
  drop constraint if exists search_batches_origin_check;
alter table public.search_batches
  add constraint search_batches_origin_check
  check (origin in ('manual', 'programada', 'automatica_07h', 'nfc_buscar',
                    'otimizacao_buscar', 'low_ticket_espiao', 'proximo_lead'));

comment on column public.search_batches.origin is
  'manual | programada | automatica_07h | nfc_buscar | otimizacao_buscar | low_ticket_espiao | proximo_lead (presencial por localização, só Google Maps).';
