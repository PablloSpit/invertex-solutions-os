-- Otimização Buscar: lote próprio da estratégia de otimização do perfil do
-- Google. Busca somente Google Maps (search_tasks.source = 'google_maps',
-- filtros otimizacao_google/fotos/perfil_incompleto no jsonb filters);
-- leads voltam aguardando aprovação manual, marcados origem Otimização
-- em leads.other_links.
alter table public.search_batches
  drop constraint if exists search_batches_origin_check;
alter table public.search_batches
  add constraint search_batches_origin_check
  check (origin in ('manual', 'programada', 'automatica_07h', 'nfc_buscar', 'otimizacao_buscar'));

comment on column public.search_batches.origin is
  'manual | programada | automatica_07h | nfc_buscar | otimizacao_buscar (perfil do Google mal cuidado, só Google Maps).';
