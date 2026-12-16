-- InVertex Solutions OS — Studio interligado
-- 1. projects.brief: briefing de criação da página inteira do projeto
--    (objetivo, páginas, funcionalidades, segurança, paleta, identidade,
--    referências escolhidas e pendências), editado no Studio.
-- 2. github_references (já existe desde a 002, com RLS de leitura ativa e
--    escrita admin_master/admin/criador_sites): o mesmo repositório pode
--    ser referência de mais de um nicho, então a unicidade passa a ser
--    (nicho, repo). Registro é manual, só com licença permissiva
--    verificada — nicho sem registro é lacuna honesta, nunca preenchida
--    com repo inventado.

alter table public.projects
  add column if not exists brief jsonb not null default '{}'::jsonb;
comment on column public.projects.brief is
  'Briefing de criação do Studio: objetivo, páginas, funcionalidades, segurança, paleta, identidade, referências e pendências.';

alter table public.github_references
  add column if not exists verified_at timestamptz,
  add column if not exists created_by uuid references public.profiles (id);

alter table public.github_references
  drop constraint if exists github_references_repo_url_key;
create unique index if not exists github_references_niche_repo_uidx
  on public.github_references (lower(niche), lower(repo_url));
create index if not exists github_references_niche_idx
  on public.github_references (niche);
