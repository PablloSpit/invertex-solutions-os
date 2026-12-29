-- 29/12/2026 — QuoteFlow (migration 082, aditiva)
--
-- Reaproveita quotes/quote_items/service_catalog/service_prices/proposals/
-- clients/leads/contracts/projects/notifications existentes. Nada é
-- recriado nem apagado: só colunas novas, uma tabela de eventos
-- (append-only) e índices. Orçamento passa a aceitar cliente OU lead e
-- moeda BRL ou USD — valores nunca são convertidos entre moedas.
begin;

-- ---------------------------------------------------------- quotes
alter table public.quotes
  alter column client_id drop not null,
  add column if not exists lead_id uuid references public.leads (id),
  add column if not exists currency text not null default 'BRL'
    check (currency in ('BRL', 'USD')),
  add column if not exists subtotal_cents bigint
    check (subtotal_cents is null or subtotal_cents >= 0),
  add column if not exists discount_percent numeric(7,2) not null default 0
    check (discount_percent >= 0 and discount_percent <= 100),
  add column if not exists discount_cents bigint not null default 0
    check (discount_cents >= 0),
  add column if not exists increase_percent numeric(7,2) not null default 0
    check (increase_percent >= 0),
  add column if not exists increase_cents bigint not null default 0
    check (increase_cents >= 0),
  add column if not exists follow_up_on date,
  add column if not exists follow_up_note text,
  add column if not exists sent_at timestamptz,
  add column if not exists decided_at timestamptz,
  add column if not exists decision_name text,
  add column if not exists decision_comment text,
  add column if not exists public_token_hash text,
  add column if not exists public_token_expires_at timestamptz,
  add column if not exists public_first_viewed_at timestamptz,
  add column if not exists public_view_count integer not null default 0
    check (public_view_count >= 0);

-- Cliente ou lead: pelo menos um dos dois (linhas antigas já têm cliente).
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'quotes_client_or_lead_check'
      and conrelid = 'public.quotes'::regclass
  ) then
    alter table public.quotes
      add constraint quotes_client_or_lead_check
      check (client_id is not null or lead_id is not null);
  end if;
end $$;

create unique index if not exists quotes_public_token_hash_idx
  on public.quotes (public_token_hash)
  where public_token_hash is not null;
create index if not exists quotes_lead_idx
  on public.quotes (lead_id, created_at desc) where lead_id is not null;
create index if not exists quotes_follow_up_idx
  on public.quotes (follow_up_on, state) where follow_up_on is not null;
create index if not exists quotes_currency_state_idx
  on public.quotes (currency, state, created_at desc);
create index if not exists quotes_seller_idx
  on public.quotes (created_by, created_at desc);

comment on column public.quotes.lead_id is
  'QuoteFlow: orçamento pode nascer de lead ainda não convertido (cliente OU lead).';
comment on column public.quotes.currency is
  'Moeda do orçamento (BRL ou USD). Valores ficam na moeda original: nunca converter.';
comment on column public.quotes.public_token_hash is
  'Hash SHA-256 do token do link público /orcamento/[token]. O token em claro nunca é gravado.';
comment on column public.quotes.follow_up_on is
  'Data do próximo follow-up comercial (America/Sao_Paulo).';

-- ----------------------------------------------------- quote_items
alter table public.quote_items
  add column if not exists discount_percent numeric(7,2) not null default 0
    check (discount_percent >= 0 and discount_percent <= 100),
  add column if not exists increase_percent numeric(7,2) not null default 0
    check (increase_percent >= 0),
  add column if not exists line_total_cents bigint
    check (line_total_cents is null or line_total_cents >= 0),
  add column if not exists sort_order integer not null default 0;

comment on column public.quote_items.line_total_cents is
  'Total da linha já com desconto/aumento do item, calculado no servidor na moeda do orçamento.';

-- ---------------------------------------------------- quote_events
create table if not exists public.quote_events (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes (id) on delete restrict,
  event text not null check (event in (
    'criado', 'link_gerado', 'link_revogado', 'enviado', 'visualizado',
    'aprovado', 'recusado', 'cancelado', 'followup_marcado',
    'followup_concluido', 'convertido_contrato', 'pdf_gerado')),
  detail jsonb not null default '{}'::jsonb
    check (jsonb_typeof(detail) = 'object'),
  actor_profile uuid references public.profiles (id),
  ip text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists quote_events_quote_idx
  on public.quote_events (quote_id, created_at);
comment on table public.quote_events is
  'QuoteFlow: histórico append-only do orçamento (criação, link, envio, visualização, decisão, follow-up, conversão).';

alter table public.quote_events enable row level security;
drop policy if exists quote_events_select on public.quote_events;
drop policy if exists quote_events_insert on public.quote_events;
create policy quote_events_select on public.quote_events
  for select to authenticated
  using (public.has_permission('orcamentos', 'view'));
create policy quote_events_insert on public.quote_events
  for insert to authenticated
  with check (public.is_active_user());
-- Sem policy de update/delete: evento é evidência, não se edita.

-- ------------------------------------- notificação push de orçamento
do $$
begin
  if to_regclass('public.push_notification_log') is not null then
    alter table public.push_notification_log
      drop constraint if exists push_notification_log_event_type_check;
    alter table public.push_notification_log
      add constraint push_notification_log_event_type_check
      check (event_type in (
        'busca_pronta', 'venda', 'lead_respondeu', 'lead_interessado',
        'lead_followup', 'oferta_escalando', 'oferta_parou',
        'oferta_preco', 'pagamento_cakto', 'cobranca_mensalidade',
        'whatsapp_ia', 'whatsapp_autorizacao', 'contrato', 'tarefa',
        'aviso', 'orcamento'
      ));
  end if;
end $$;

commit;
