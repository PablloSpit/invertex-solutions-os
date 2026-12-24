-- 24/12/2026 — Studio: geração de sites em massa (decisões de Pabllo).
-- Dois modos (demonstrativo p/ prospecção, final p/ cliente fechado),
-- dentro da aba Studio existente, até 10 comércios por vez. Fila pela
-- ponte de agentes (search_tasks.task_type = 'site_generation', chave por
-- pessoa). Preview aprovado servido pelo próprio sistema em
-- /preview/<nome-do-comercio> (um endereço só, sem projeto por comércio e
-- sem credencial nova). "Não quis" segue o ciclo de 3 tentativas; ao
-- bloquear o lead, trigger apaga o preview demonstrativo automaticamente.
-- ADITIVA, transacional e idempotente, sem apagar dados existentes.
-- BACKUP OBRIGATÓRIO ANTES: exportação manual. Ordem: 041 -> merge ->
-- deploy -> conferência. Reversão: revert do PR; tabelas aditivas ficam.

begin;

-- ------------------------------------------------ fila da ponte: novo tipo
alter table public.search_tasks
  drop constraint if exists search_tasks_task_type_check;
alter table public.search_tasks
  add constraint search_tasks_task_type_check
  check (task_type in ('search','sheet_check','sheet_sync','site_generation'));

-- Busca nova nicho+cidade dentro do Studio: lote próprio, leads voltam
-- aguardando aprovação manual (regra vigente intacta).
alter table public.search_batches
  drop constraint if exists search_batches_origin_check;
alter table public.search_batches
  add constraint search_batches_origin_check
  check (origin in ('manual', 'programada', 'automatica_07h', 'nfc_buscar',
                    'otimizacao_buscar', 'low_ticket_espiao', 'proximo_lead',
                    'studio_sites'));

-- ------------------------------------------------ gerações
create table if not exists public.studio_site_generations (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads (id) on delete restrict,
  client_id uuid references public.clients (id) on delete restrict,
  project_id uuid references public.projects (id) on delete set null,
  requested_by uuid references public.profiles (id),
  mode text not null check (mode in ('demonstrativo','final')),
  origin text not null default 'frios'
    check (origin in ('lote_aprovado','frios','busca_studio','cliente_fechado')),
  status text not null default 'na_fila'
    check (status in ('na_fila','gerando','aguardando_aprovacao',
      'aprovado_publicado','rejeitado','bloqueado_apagado','falhou','cancelado')),
  business_name text not null,
  niche text, city text, state text,
  slug text not null,
  current_version integer not null default 0,
  agent_task_id uuid references public.search_tasks (id) on delete set null,
  feedback text,
  error_message text,
  approved_by uuid references public.profiles (id),
  approved_at timestamptz,
  published_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (lead_id is not null or client_id is not null),
  check (mode <> 'demonstrativo' or lead_id is not null)
);
create unique index if not exists studio_site_generations_slug_idx
  on public.studio_site_generations (slug);
-- Um demonstrativo ativo por lead; regenerar reaproveita a mesma geração.
create unique index if not exists studio_site_generations_lead_ativo_idx
  on public.studio_site_generations (lead_id, mode)
  where lead_id is not null
    and status not in ('bloqueado_apagado','cancelado');
create index if not exists studio_site_generations_status_idx
  on public.studio_site_generations (status, created_at desc);
create index if not exists studio_site_generations_lead_idx
  on public.studio_site_generations (lead_id) where lead_id is not null;
comment on table public.studio_site_generations is
  'Geração de sites no Studio: demonstrativo (prospecção) e final (cliente fechado). Preview aprovado em /preview/<slug>, um endereço só.';

-- ------------------------------------------------ versões do site
create table if not exists public.studio_site_versions (
  id uuid primary key default gen_random_uuid(),
  generation_id uuid not null
    references public.studio_site_generations (id) on delete cascade,
  version integer not null check (version >= 1),
  html text not null default '',
  summary text,
  checks jsonb not null default '{}'::jsonb,
  provider text,
  agent_key_id uuid,
  status text not null default 'aguardando_aprovacao'
    check (status in ('aguardando_aprovacao','aprovado','rejeitado','apagado')),
  feedback text,
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (generation_id, version)
);
create index if not exists studio_site_versions_generation_idx
  on public.studio_site_versions (generation_id, version desc);
comment on table public.studio_site_versions is
  'HTML autocontido de cada versão gerada pela IA conectada. Bloqueio do lead apaga o HTML (html vazio + deleted_at).';

-- ------------------------------------------------ RLS (módulo studio)
alter table public.studio_site_generations enable row level security;
alter table public.studio_site_versions enable row level security;

drop policy if exists studio_site_generations_select on public.studio_site_generations;
create policy studio_site_generations_select on public.studio_site_generations
  for select to authenticated
  using (public.has_permission('studio','view'));
drop policy if exists studio_site_generations_insert on public.studio_site_generations;
create policy studio_site_generations_insert on public.studio_site_generations
  for insert to authenticated
  with check (public.has_permission('studio','create'));
drop policy if exists studio_site_generations_update on public.studio_site_generations;
create policy studio_site_generations_update on public.studio_site_generations
  for update to authenticated
  using (public.has_permission('studio','edit'))
  with check (public.has_permission('studio','edit'));
drop policy if exists studio_site_generations_delete on public.studio_site_generations;
create policy studio_site_generations_delete on public.studio_site_generations
  for delete to authenticated
  using (public.has_permission('studio','delete'));

drop policy if exists studio_site_versions_select on public.studio_site_versions;
create policy studio_site_versions_select on public.studio_site_versions
  for select to authenticated
  using (public.has_permission('studio','view'));
drop policy if exists studio_site_versions_insert on public.studio_site_versions;
create policy studio_site_versions_insert on public.studio_site_versions
  for insert to authenticated
  with check (public.has_permission('studio','create'));
drop policy if exists studio_site_versions_update on public.studio_site_versions;
create policy studio_site_versions_update on public.studio_site_versions
  for update to authenticated
  using (public.has_permission('studio','edit'))
  with check (public.has_permission('studio','edit'));
drop policy if exists studio_site_versions_delete on public.studio_site_versions;
create policy studio_site_versions_delete on public.studio_site_versions
  for delete to authenticated
  using (public.has_permission('studio','delete'));

-- Leitura pública do preview aprovado é feita pela rota /preview/<slug>
-- com service role no servidor, filtrando status aprovado_publicado e
-- versão aprovada não apagada. Nenhuma policy anon: HTML em revisão,
-- rejeitado ou apagado nunca é público.

-- ------------------------------------------------ updated_at
drop trigger if exists studio_site_generations_touch on public.studio_site_generations;
create trigger studio_site_generations_touch
  before update on public.studio_site_generations
  for each row execute function public.touch_updated_at();

-- ------------------------------------------------ bloqueio apaga preview
-- "Não quis" na 3ª tentativa bloqueia o lead (status bloqueado) e o
-- preview demonstrativo daquele comércio é apagado automaticamente:
-- HTML zerado, versão marcada apagada, geração bloqueado_apagado e
-- tarefa da ponte ainda na fila/executando cancelada. Modo final de
-- cliente fechado não é tocado por recusa de prospecção.
create or replace function public.studio_apagar_preview_ao_bloquear()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status in ('bloqueado','nunca_abordar')
     and old.status is distinct from new.status then
    update public.studio_site_versions v
       set html = '', status = 'apagado', deleted_at = now()
      from public.studio_site_generations g
     where v.generation_id = g.id
       and g.lead_id = new.id
       and g.mode = 'demonstrativo'
       and v.deleted_at is null;
    update public.search_tasks t
       set status = 'cancelled', finished_at = now(),
           error_message = 'Lead bloqueado: preview demonstrativo apagado.'
      from public.studio_site_generations g
     where t.id = g.agent_task_id
       and g.lead_id = new.id
       and g.mode = 'demonstrativo'
       and t.status in ('queued','claimed','running');
    update public.studio_site_generations g
       set status = 'bloqueado_apagado', deleted_at = now(),
           published_at = null
     where g.lead_id = new.id
       and g.mode = 'demonstrativo'
       and g.status <> 'bloqueado_apagado';
  end if;
  return new;
end;
$$;
revoke all on function public.studio_apagar_preview_ao_bloquear() from public;

drop trigger if exists leads_bloqueio_apaga_preview on public.leads;
create trigger leads_bloqueio_apaga_preview
  after update of status on public.leads
  for each row execute function public.studio_apagar_preview_ao_bloquear();

commit;
