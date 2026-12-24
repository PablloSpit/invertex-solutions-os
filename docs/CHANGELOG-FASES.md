# Registro de fases — Especificação Mestra (24/12/2026)

Formato do TXT §12 por fase: implementado, reutilizado,
tabelas/rotas/componentes alterados, integrações e testes, pendências
dos sócios, riscos, como testar manualmente e como reverter.

## Fase 0 — Auditoria e proteção (24/12/2026)

1. **Implementado:** auditoria completa em
   `docs/AUDITORIA-INVERTEX-OS-2026-12-24.md`; cópia da especificação em
   `docs/ESPECIFICACAO-MESTRA-INVERTEX-OS.txt`; rodada dos 4 pedidos das
   07:38 no PR #52 (abas Fideliza no topo, excluir comércio lógico e
   visível, cards compactos, Conexões IA preparadas).
2. **Reutilizado:** todo o sistema atual; nada apagado ou migrado.
3. **Alterados (PR #52):** Fideliza, Usuários, Configurações, ponte de
   agentes, `/api/mcp`, manifesto/OpenAPI, migration 032 (aditiva).
4. **Integrações/testes:** 254/254 testes, typecheck, lint, build,
   check-secrets; MCP sem chave = 401. Codex/Claude **não conectados**.
5. **Pendências dos sócios:** aplicar migration 032 no Supabase;
   decisão sobre backup do banco (exportação manual × plano pago);
   decisão da planilha CRM divergente; percentuais/reserva/metas
   [DEFINIR]; chave do Matheus.
6. **Riscos:** CSS em camadas; backup automático inexistente no plano
   Free; conferência visual logada pendente no aparelho.
7. **Testar manualmente:** Fideliza (abas no topo, botão excluir com
   digitar o nome — cancelar), Usuários (linhas compactas, Conexões IA
   "Preparado — não conectado"), Configurações compacta.
8. **Reverter:** fechar o PR #52 sem merge; após merge, revert do
   commit (migration 032 é aditiva e não quebra código anterior).

## Fase 1 — Fundação global (24/12/2026)

**Backup antes da migration (obrigatório):** o plano Free do Supabase
não tem backup automático restaurável verificável. Antes de aplicar a
migration 033, fazer exportação manual do banco (Supabase Dashboard →
Database → Backups/Export, ou `pg_dump` com a connection string do
projeto) e guardar o arquivo fora do GitHub. Código volta pelo GitHub/
Vercel; dado só volta dessa exportação. Decisão dos sócios continua
pendente: aceitar exportação manual por fase ou subir de plano.

1. **Implementado:** Design System v1.0 com tokens centralizados na
   paleta vigente (#0A1628/#0057FF/#5B6B82/branco) e documentação em
   `docs/DESIGN-SYSTEM.md`; biblioteca de componentes globais
   (`src/components/ui/`: botões, campos, busca, filtros, tabela, stat
   card, badge, modal, confirmação, drawer, toast, abas, estados,
   avatar, cabeçalho de página, PermissionGate); menu completo por
   áreas (Visão geral, Prospecção, Comercial, Operação, Produtos,
   Gestão, Administração) com grupo recolhível, sidebar recolhível no
   desktop, página atual destacada e itens filtrados pela permissão;
   busca global agrupada (`/api/search/global`: leads, clientes,
   contratos, projetos, comércios Fideliza, Otimização Google) com
   permissão e RLS; central de notificações (`/notificacoes` + sino)
   materializando fatos reais (lote pronto, lead respondeu, follow-up
   vencido, venda/push) com lida/não lida persistida por usuário;
   registro de atividades unificado (`/auditoria`, `/api/activities`)
   sobre audit_log, loyalty_audit_logs, lead_events, auth_attempts e
   push_notification_log, com filtros por módulo/ação/autor/período e
   metadado sensível removido; permissões granulares por módulo/ação
   (`role_permissions` + `has_permission()` nas policies das tabelas
   centrais + checagem nas rotas de API), editáveis pelo ADM Master em
   Usuários; papel real no topo (antes fixo "ADM Master").
2. **Reutilizado:** os 38 componentes e telas aprovadas (sem redesenho),
   tabela `notifications` existente, logs existentes (nenhum apagado),
   convites com validade/uso único/revogação já existentes, trava do
   último ADM Master, bloqueio de IP, ponte de agentes por dono.
3. **Alterados:** migration `202612240033_fundacao_permissoes_notificacoes.sql`
   (role_permissions + seed da matriz, has_permission, policies por
   permissão em leads/lead_events/clients/contracts/projects/
   project_checklist_items/domains/project_markdowns/github_references/
   search_batches/search_tasks/scheduled_searches/message_templates,
   notifications.event_key + policies próprias, revoke de update/delete
   nos logs para usuário comum, índices trigram da busca);
   rotas novas `/api/search/global`, `/api/notifications`,
   `/api/activities`, páginas `/auditoria` e `/notificacoes`;
   `src/lib/domain/permissions.ts`, `global-search.ts`, `activities.ts`,
   `notification-center.ts`, `src/lib/server/permissions.ts`,
   `src/components/ui/`, `GlobalSearch`, sino reescrito, AppShell,
   navigation, matriz em Usuários, tokens/CSS, docs.
   Financeiro, estoque, Fideliza, Espião e Otimização Google mantêm as
   policies próprias equivalentes (papel/tenant) — divergência
   registrada: unificar essas policies na matriz fica para a Fase 5
   (homologação de segurança), sem mudar comportamento agora.
4. **Integrações/testes:** 273/273 testes (19 novos: permissões/acesso
   negado por papel, busca, atividades, notificações, design system,
   seed da migration igual à matriz), typecheck, lint, build e
   check-secrets limpos. Nenhuma integração nova; Codex/Claude seguem
   não conectados, nenhuma chave gerada, Padaria Teste intacta.
5. **Pendências dos sócios:** aplicar a migration 033 (depois da
   exportação manual acima) e conferir ao vivo; decisão de backup
   (exportação manual × plano pago); planilha CRM divergente;
   percentuais/reserva/metas [DEFINIR]; chave do Matheus.
6. **Riscos:** policies novas apertam leitura/escrita de papéis não
   master (sócios não mudam: admin_master sempre pode); se algum papel
   operacional ficar sem acesso a algo do fluxo dele, ajustar na matriz
   em Usuários sem nova migration. Busca/notificações antes da migration
   respondem sem persistência, sem fingir. Conferência visual logada no
   aparelho continua sendo do Pabllo.
7. **Testar manualmente:** menu (grupos recolhem, item atual destacado,
   celular fecha ao navegar); busca no topo por empresa/cliente/
   contrato/projeto/comércio; sino e /notificações (marcar lida, badge
   some e continua lida ao recarregar); /auditoria com filtros;
   Usuários → Papéis e permissões (desligar exportar de um papel de
   teste e conferir); Dashboard continua financeiro/vendas.
8. **Reverter:** fechar o PR sem merge (nada muda). Após merge, revert
   do commit volta o código; a migration 033 é aditiva (tabela/coluna/
   índices novos não quebram o código anterior) — para desfazer as
   policies, reaplicar as policies `*_read_active`/`*_write_ops` da
   migration 001 e `notifications_own`; dado só pela exportação manual.

## Fase 2 — Fluxo operacional (24/12/2026)

**Backup antes da migration (obrigatório):** exportação manual do banco
(Supabase Dashboard → Database → Backups/Export, ou `pg_dump` com a
connection string do projeto), guardada fora do GitHub, antes de aplicar
a migration 034. Plano Free segue sem backup automático restaurável
verificável; decisão dos sócios (exportação manual × plano pago) continua
pendente. Ordem de publicação: exportação → aplicar migration 034 no SQL
Editor → merge do PR da Fase 2 → deploy Vercel → conferência ao vivo.

1. **Implementado:** fluxo ponta a ponta sem duplicar cadastro —
   Carteira única de Clientes (`/clientes`, sobre `clients` existente:
   busca/filtros, saúde por critérios objetivos com motivo, ficha única
   com contatos, lead de origem, propostas, contratos, projetos,
   chamados, pagamentos, oportunidades, documentos/entregas e linha do
   tempo; conversão lead→cliente com detecção de duplicidade por
   documento/e-mail/telefone/nome+cidade e confirmação humana, nunca
   mescla ambígua automática); Propostas como entidade (`/propostas`:
   cliente/lead, validade, itens/quantidade/preço/desconto autorizado,
   numeração única PROP-00001, status rascunho/enviada/aprovada/
   recusada/expirada/cancelada sem "visualizada" inventada, prévia/PDF
   com identidade InVertex, duplicar como base, converter aprovada em
   contrato preservando itens e valores via RPC idempotente); Contratos
   ligados a proposta/cliente, modelo versionado v1 (garantia 15 dias, 2
   alterações em 1 semana, domínio 1 ano), vigência/alerta de renovação
   e faturamento gerado do contrato sem duplicação (Pix banco, cartão
   Cakto, presencial Infinity Pay, parcelas 1–12, taxa/juros do cliente
   no total cobrado, centavos exatos); Onboarding (`/onboarding`:
   templates por serviço — site, Otimização Google, NFC, mini app,
   Fideliza, geral — checklist de informações/arquivos/acessos/
   aprovações com responsável e prazo, pendências visíveis, concluir
   cria projeto e tarefas vinculados; nunca pede senha); Agenda e
   Tarefas (`/tarefas`: lista/dia/semana/mês, responsável, prioridade,
   prazo, status, subtarefas, comentários, anexos por link, alerta de
   atraso); Aprovações (`/aprovacoes`: entregáveis com versão,
   aprovação/alteração/rejeição comentada e histórico, encerrar projeto
   inicia pós-venda); Atendimento (`/atendimento`: chamados vinculados a
   cliente/projeto/serviço, categoria/prioridade/responsável/status,
   SLA configurável por prioridade, mensagens/anexos, resolução;
   renovações e oportunidades com justificativa/responsável/resultado,
   revisão humana); Financeiro diferenciando faturado/recebido/
   previsto/vencido; permissões granulares novas (propostas, tarefas,
   atendimento) validadas no servidor/RLS; menu completo por áreas sem
   esconder função e sem item para página vazia; ajuda de uma linha.
2. **Reutilizado:** `clients`, `contracts`, `projects`, `payments`,
   `after_sales`, Studio/checklist, Financeiro e Dashboard de vendas,
   matriz de permissões e componentes da Fase 1, ponte de agentes e
   Fideliza/Wallet em produção (intactos; Padaria Teste não excluída,
   nenhuma chave Codex/Claude gerada). Prospecção intacta: aprovação
   manual do lote, anti-repetição, exceção Maps, Facebook 48h; planilha
   CRM divergente continua aguardando decisão do Pabllo.
3. **Alterados:** migration
   `202612240034_fluxo_operacional.sql` (aditiva, transacional,
   idempotente, sem apagar dados: client_contacts, proposals/
   proposal_items, contract_templates, onboarding_templates/items,
   onboardings/items, tasks/comments/attachments, deliverables/
   approval_decisions, support_sla_policies, support_tickets/messages/
   attachments, opportunities; colunas aditivas em clients/contracts/
   projects/payments/after_sales; RLS por permissão; auditoria
   automática; RPCs convert_lead_to_client,
   convert_proposal_to_contract, generate_contract_billing,
   complete_onboarding, close_project_start_after_sales); domínio
   `src/lib/domain/operations.ts`; dados `src/lib/data/operations.ts`;
   telas `/clientes`, `/propostas`, `/onboarding`, `/tarefas`,
   `/aprovacoes`, `/atendimento`; Contratos (faturamento/renovação) e
   Financeiro (faturado/recebido/previsto); navegação e permissões.
4. **Integrações/testes:** 283/283 testes (10 novos da Fase 2:
   lead→cliente sem duplicar, proposta→contrato preservando valores,
   onboarding→projeto, faturamento sem duplicar, permissão negada,
   saúde com motivo, SLA/atraso, migration aditiva), typecheck, lint,
   build e check-secrets. Nenhuma integração nova simulada.
   **Pendente de configuração:** provedor de assinatura eletrônica
   (aceite interno não é assinatura validada), envio de proposta por
   e-mail/WhatsApp e link público (sem integração autorizada; prévia/
   PDF manual), Google Calendar (OAuth), WhatsApp Business API,
   aprovação pelo cliente externo (portal da Fase 4), upload de anexo
   para storage (anexo é link https registrado).
5. **Pendências dos sócios:** exportação manual + aplicar migration
   034 e conferir ao vivo; decisão de backup; planilha CRM divergente;
   percentuais/reserva/metas [DEFINIR] intactos (nenhum lucro
   inventado); chave do Matheus; provedor de assinatura quando forem
   contratar.
6. **Riscos:** telas novas dependem da migration 034 — antes dela,
   mostram o erro real do banco (nada simulado); publicar código antes
   da migration quebra Clientes/Propostas/Contratos (colunas novas na
   leitura), por isso a ordem acima é obrigatória. Conversão de lead
   com duplicidade fraca (nome+cidade) exige olho humano. Conferência
   visual logada no aparelho continua sendo do Pabllo.
7. **Testar manualmente:** Clientes (converter lead, ficha, saúde);
   Propostas (criar com itens/desconto, enviar, aprovar, prévia/PDF,
   duplicar, gerar contrato); Contratos (gerar faturamento 3x e
   repetir — não duplica); Onboarding (iniciar, concluir itens,
   concluir e ver projeto/tarefas); Tarefas (criar, subtarefa,
   comentar, atrasar); Aprovações (enviar v1, pedir alteração, aprovar
   v2, encerrar projeto e ver pós-venda); Atendimento (abrir chamado
   crítico, responder, resolver; oportunidade de renovação); Financeiro
   (faturado/recebido/previsto).
8. **Reverter:** fechar o PR sem merge (nada muda). Após merge, revert
   do commit volta o código; a migration 034 é aditiva (tabelas/colunas
   novas não quebram o código anterior, exceto a leitura de colunas
   novas em Contratos, que some com o revert); dado só pela exportação
   manual prévia.

## Fases 3–5

Plano, escopo, migrations previstas e critérios de aceite na seção 9 da
auditoria. Cada fase entra aqui ao ser entregue, uma por vez.
