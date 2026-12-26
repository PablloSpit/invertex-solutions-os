-- 26/12/2026 — Prospecção internacional (decisão de Pabllo).
-- País/região na Buscar e na Otimização, mensagem e site no idioma do país.
-- Aditiva/idempotente: leads ganham country/country_code (padrão Brasil),
-- search_tasks/scheduled_searches já têm country/state/city. Sem aplicar
-- aqui; código lê país também de other_links (pais/pais_codigo).
begin;
alter table public.leads add column if not exists country text not null default 'Brasil';
alter table public.leads add column if not exists country_code text not null default 'BR';
create index if not exists leads_country_idx on public.leads (country_code, status);
comment on column public.leads.country is 'País do lead (nome pt). Padrão Brasil.';
comment on column public.leads.country_code is 'ISO do país do lead; define idioma da mensagem/site.';
commit;
