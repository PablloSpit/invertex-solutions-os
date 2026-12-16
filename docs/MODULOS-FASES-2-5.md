# Módulos — Fases 2 a 5 (local)

Estado: lógica e interface locais funcionais, sem Supabase/repositório/preview.
Nada aqui é paridade com os aplicativos atuais; isso exige banco real,
migração conferida, preview e aprovação.

## Núcleo (Fase 2)

- `src/lib/domain/`: regras puras e testadas (leads, busca/fila Muse,
  contratos, Studio, financeiro, estoque, papéis, sincronização, dashboard).
- `src/lib/data/repositories.ts`: repositórios Supabase preparados; sem cliente
  configurado, leitura vazia honesta e escrita com erro claro.
- Auditoria/notificações: tabelas + trigger de auditoria nas entidades centrais
  e tela de Configurações com estados da sincronização.
- Filas: `search_tasks` (ponte Muse, claim único atômico) e
  `sheet_sync_queue` (evento imediato, idempotente, backoff, conflito manual).

## Prospectador / CRM / Contratos (Fase 3)

- Buscar: fontes com regras próprias, 1–30/fonte, 07h, tarefas na fila,
  lote aguardando aprovação (aprovação bloqueada com fonte rodando).
- Elegibilidade: atividade ≤7 dias (Facebook: post do dono ≤48h), contato
  confirmado, deduplicação, nunca abordar permanente.
- Leads: trava de assumir, mensagem com assinatura só do nome de quem chama,
  envio manual registrado, follow-up em 2 dias, reativação em 60 dias.
- Contratos: total com domínio (1º ano incluso, extras R$ 40/ano), garantia
  15 dias, 2 alterações em 1 semana, Markdown copiar/baixar.

## Studio / Projetos (Fase 4)

- Wizard de projeto, checklist de qualidade, biblioteca licenciada, domínios
  com alerta de vencimento (60 dias).
- Somente **“Gerar texto Markdown”**: visualizar, copiar, baixar e versionar.
  Sem geração automática de projeto/site, clone ou deploy pelo botão.

## Financeiro / Estoque / Usuários / Configurações (Fase 5)

- Gross-up de taxas, comissão, margem, ROI/CAC/ROAS, divisão de lucro com
  reserva — percentuais/metas `[DEFINIR]` (null) nunca inventados.
- Estoque NFC: entrada/reserva/venda/instalação/devolução/perda/ajuste,
  saldo/disponível, alerta de mínimo, unidade sem baixa dupla.
- Usuários: convite somente por ADM Master, papéis/permissões, último ADM
  Master protegido (regra na aplicação e trigger no banco).
- Configurações: estado honesto das integrações e padrões de busca.

## Banco

- `202612160001_foundation.sql`: 27 tabelas + RLS.
- `202612160002_modules.sql`: checklist, biblioteca GitHub, custos recorrentes,
  assinaturas, pós-venda; funções `claim_lead`, `approve_batch`,
  `claim_search_task`, `enqueue_sheet_sync`; guard do último ADM Master;
  auditoria automática; índices de operação.
- Seed somente fictício; financeiro nasce `[DEFINIR]`.

## Bloqueios externos (fora do código local)

1. Repositório GitHub ainda inexistente (criar/selecionar para publicar).
2. Usuário do Matheus no GitHub pendente para convite Write.
3. Supabase sem login/projeto: criar teste (São Paulo se disponível),
   Google provider, redirect URLs e aplicar migrations.
4. Preview Vercel e migração/paridade somente depois disso, com aprovação.
