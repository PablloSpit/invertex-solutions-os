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

## Fases 2–5

Plano, escopo, migrations previstas e critérios de aceite na seção 9 da
auditoria. Cada fase entra aqui ao ser entregue, uma por vez.
