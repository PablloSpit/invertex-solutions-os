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

## Fase 3 — Inteligência e produtividade (24/12/2026)

**Backup antes da migration (obrigatório):** exportação manual do banco
(Supabase Dashboard → Database → Backups/Export, ou `pg_dump` com a
connection string do projeto), guardada fora do GitHub, antes de aplicar
a migration 035. Plano Free segue sem backup automático restaurável
verificável; decisão dos sócios (exportação manual × plano pago) continua
pendente. Ordem de publicação: exportação → aplicar migration 035 no SQL
Editor → merge do PR da Fase 3 → deploy Vercel → conferência ao vivo →
simular cada automação antes de ligar (nascem desligadas).

1. **Implementado:** Check-up + Business Score (`/checkup`): verificações
   reais no servidor (disponibilidade, HTTPS/SSL com validade, redirects,
   tempo de resposta, title/description/OG, viewport, acessibilidade
   básica, estrutura, robots/sitemap, presença declarada no HTML com peso
   zero), guarda anti-SSRF (só http/https, IP privado/reservado/metadata
   bloqueado, DNS revalidado a cada redirect), método v1 com pesos
   transparentes somando 100, "não avaliado" fora do denominador, score
   nulo com dados insuficientes, snapshots históricos com comparação,
   exportação CSV/PDF por permissão e aviso de diagnóstico interno sem
   garantia; Radar (`/radar`): classificação de lead explicável e
   configurável (`radar_score_rules`) sobre dados observáveis, com fonte,
   data, critério e confiança, resumo por fonte e ofertas reais do Espião
   Ticket, sem afirmar ausência de site/perfil; Relatórios
   (`/relatorios`): vendas, funil, propostas, contratos, projetos,
   tarefas, atendimento, marketing manual, financeiro e produtos/estoque
   só com dados reais, filtros período/cliente/responsável/status, seção
   só com permissão de ver a fonte, gráfico com tabela equivalente,
   origem/horário e exportação CSV/PDF por permissão; Automações A–I
   (`/automacoes`): liga/desliga (nascem desligadas), condições
   configuráveis, simulação antes de ativar, histórico com
   erros/tentativas, idempotência por `dedupe_key` única + `source_key`/
   `event_key` nas ações, reprocessamento seguro e nenhuma ação externa
   automática; monitoramento de sites cadastrados (disponibilidade,
   HTTP, SSL, histórico em `site_checks`, incidente após falhas
   repetidas) com cron diário `/api/cron/automations` (08h SP);
   Intelligence (`/intelligence`): consulta estruturada fechada sobre
   dados autorizados (leads sem contato, propostas pendentes, contratos a
   vencer, atrasos, chamados críticos, receita, despesas, rentabilidade
   disponível, oportunidades), cálculo no backend, período/filtros/
   fonte/limitações na resposta, "dados insuficientes" sem inventar,
   permissão da fonte exigida, ação externa nunca executada sem
   confirmação e registro da consulta sem dado sensível; Marketing
   (`/marketing`): campanhas e criativos com dados manuais identificados
   como manuais, tags/cliente/campanha/versão/direitos, exclusão lógica;
   Base de conhecimento (`/conhecimento`): busca, categoria, versão e
   responsável, também na busca global; permissões granulares novas
   (checkup, radar, relatorios, automacoes, intelligence, marketing,
   conhecimento) no servidor/RLS e menu completo com grupo Inteligência;
   correções visuais da Fase 1: linha azul decorativa fora dos cards
   vazios, item Comércio Fideliza sem truncar no menu e busca global
   otimizada (cache por termo, cancelamento de digitação, debounce menor,
   índices trigram nas colunas pesquisadas).
2. **Reutilizado:** Buscar/Espião Ticket/Leads (Radar organiza, não coleta
   de novo nem envia mensagem), Dashboard financeiro/vendas (mesma
   definição de venda nos relatórios), tarefas/oportunidades/notificações
   da Fase 2 como destino das automações, matriz de permissões e
   componentes da Fase 1, Fideliza/Wallet em produção intactos (Padaria
   Teste não excluída, nenhuma chave Codex/Claude gerada). Prospecção
   manual intacta; planilha CRM divergente aguardando decisão do Pabllo;
   percentuais/reserva/metas [DEFINIR] intactos.
3. **Alterados:** migration
   `202612240035_inteligencia_produtividade.sql` (aditiva, transacional,
   idempotente, sem apagar dados: checkup_runs, radar_score_rules,
   automation_rules/runs, monitored_sites/site_checks,
   intelligence_queries, marketing_campaigns, creative_assets,
   knowledge_articles; seed das permissões novas e das regras A–I
   desligadas; RLS por permissão; auditoria; índices trigram da busca);
   domínio/servidor/APIs/telas de checkup, radar, relatórios,
   intelligence, automações, marketing e conhecimento; navegação,
   permissões, busca global, cron no `vercel.json`, docs.
4. **Integrações/testes:** 318/318 testes (35 novos: score com método e
   não avaliado fora do denominador, SSRF bloqueado, classificação
   explicável, relatório bate com a origem em centavos, permissão negada
   por fonte, intelligence sem inventar, automação idempotente e
   simulação sem bloquear o real), typecheck, lint, build e
   check-secrets limpos. Check-up exercitado contra site público real
   fora do Next (pipeline, CSV e PDF válidos). **Pendente de
   configuração:** SEO/performance externos (sem credencial), Google/
   Meta Ads (OAuth), Creative AI e parte generativa do Intelligence
   (provedor/chave dos sócios) — nada disso simulado.
5. **Pendências dos sócios:** exportação manual + aplicar migration 035
   e conferir ao vivo; simular e só então ligar as automações desejadas;
   cadastrar sites no monitoramento; decisão de backup; planilha CRM
   divergente; percentuais/reserva/metas [DEFINIR]; chave do Matheus;
   provedor de IA/Ads quando forem contratar.
6. **Riscos:** telas novas dependem da migration 035 — antes dela,
   mostram o erro real do banco (nada simulado), por isso a ordem acima
   é obrigatória. Check-up/monitoramento têm guarda anti-SSRF com risco
   residual de DNS rebinding (TOCTOU) documentado no código. Automação
   ligada cria tarefa/notificação/oportunidade interna de verdade —
   simular antes. Auditoria de exportação depende de service role no
   servidor para gravar em `audit_log`; sem ela, a exportação funciona e
   o registro pode não gravar. Conferência visual logada no aparelho
   continua sendo do Pabllo.
7. **Testar manualmente:** Check-up de um site real (score, método,
   histórico, CSV/PDF) e de domínio inválido; Radar (motivos, mudar
   pontos de uma regra e recalcular); Relatórios 30 dias (conferir um
   número contra a tela de origem, exportar); Automações (simular A–I,
   ligar uma, executar duas vezes e confirmar que não duplica);
   Monitoramento (cadastrar site, verificar agora, histórico);
   Intelligence (cada pergunta, inclusive com papel sem financeiro);
   Marketing (campanha manual + criativo); Conhecimento (criar, buscar
   no topo); menu sem truncar Fideliza, notificações vazias sem linha
   azul, busca global rápida.
8. **Reverter:** fechar o PR sem merge (nada muda). Após merge, revert
   do commit volta o código; a migration 035 é aditiva (tabelas/índices
   novos não quebram o código anterior; regras de automação semeadas
   desligadas não executam nada sozinhas); dado só pela exportação
   manual prévia.

## Fase 4 — Portal e Produtos (24/12/2026)

**Backup antes da migration (obrigatório):** exportação manual do banco
(Supabase Dashboard → Database → Backups/Export, ou `pg_dump` com a
connection string do projeto), guardada fora do GitHub, antes de aplicar
a migration 036. Plano Free segue sem backup automático restaurável
verificável; decisão dos sócios continua pendente. Ordem de publicação:
exportação → aplicar migration 036 no SQL Editor em blocos pequenos
conferidos literalmente → merge do PR da Fase 4 → deploy Vercel Ready →
conferência ao vivo → configurar cofre/Reviews somente quando os sócios
decidirem as credenciais.

1. **Implementado:** Portal do Cliente isolado (`/portal`, login próprio
   em `/portal/login`, administração em `/portal-clientes`): convite por
   e-mail com token de uso único e expiração de 7 dias (hash SHA-256 em
   tabela sem policy para o cliente), revogar/suspender/reativar, usuário
   externo vinculado a um único `client_id`, liberação item a item
   (`portal_visible` nasce fechado) de projetos, entregas, contratos,
   pagamentos, documentos, domínios e sites; decisão comentada de entrega
   ligada à Central de Aprovações, chamados com mensagens, dados de
   contato editáveis nos limites definidos e auditoria de ações; proxy,
   servidor e RPCs negam área interna e dado de outro cliente mesmo com
   URL/ID manipulado; Documentos e Cofre (`/documentos`): biblioteca por
   cliente/projeto/contrato com pastas, categorias, busca, versões
   imutáveis com SHA-256, permissão específica por documento/pasta,
   bucket privado `client-documents` (25 MB, tipo/extensão/assinatura
   conferidos no servidor), download por URL assinada curta com log,
   compartilhamento temporário com expiração/teto/revogação e registro,
   retenção/legal hold e exclusão lógica com confirmação reforçada;
   cofre com metadado separado do segredo cifrado AES-256-GCM no servidor,
   revelação só para sócio ADM Master com auditoria; NFC/QR dinâmico
   (`/nfc-qr`, pública `/r/<code>`): placa/cartão/QR por cliente/comércio,
   destino https editável sem trocar o código físico, ativo/pausado/
   arquivado, histórico de destino/status, acesso agregado por dia sem
   IP/identidade e baixa de unidade do Estoque uma única vez ao vincular;
   Reviews Google (`/reviews`): conexão por OAuth oficial
   (`business.manage`), sincronização e resposta pela Business Profile
   Reviews API somente com autorização, `location_id` verificado,
   rascunho e aprovação humana; Fideliza organizado em Produtos sem
   quebrar o Google Wallet em produção, fictício rotulado teste e
   Excluir comércio preservados, Apple Wallet pendente de configuração;
   Sites e Domínios (`/sites-dominios`): cadastro por
   cliente/projeto/contrato ligado ao monitoramento da Fase 3
   (disponibilidade/HTTP/SSL/histórico/verificar agora), vencimento de
   domínio com alerta configurável e DNS apenas como registro manual
   identificado; correções visuais da Fase 3: filtros de Relatórios com
   respiro em grade responsiva, datas dd/mm/aaaa com máscara em
   Relatórios/documentos/domínios e campos do Check-up alinhados com
   ajuda consistente.
2. **Reutilizado:** permissões/componentes/tokens da Fase 1, clientes/
   propostas/contratos/entregas/aprovações/atendimento da Fase 2,
   monitoramento de sites da Fase 3, Estoque e baixa existente,
   Fideliza/Google Wallet em produção intactos (Padaria Teste não
   excluída, nenhum cartão real emitido em teste, nenhuma chave
   Codex/Claude gerada). Prospecção manual intacta; planilha CRM
   divergente aguardando decisão do Pabllo; [DEFINIR] intactos; nome sem
   "OS", paleta vigente e Atlas limpo preservados.
3. **Alterados:** migration
   `202612240036_portal_produtos.sql` (aditiva, transacional, idempotente,
   sem apagar dados: permissões portal/documentos/produtos, liberação
   `portal_visible`, usuários/convites/logs do portal, documentos/
   pastas/versões/permissões/share/logs, cofre, bucket privado e policies
   de storage, links dinâmicos/histórico/acesso diário, conexões/reviews
   Google com tokens cifrados fora de policy, colunas de
   domínios/sites monitorados, RLS/RPCs/auditoria e índices em tabelas
   preexistentes só com guarda de existência de coluna); proxy/callback
   de autenticação separados por área; APIs e telas de portal,
   documentos, NFC/QR, Reviews e sites/domínios; navegação de Produtos;
   `.env.example` só com nomes de variáveis; docs.
4. **Integrações/testes:** 332/332 testes (11 novos: isolamento entre
   dois clientes, área interna negada ao portal, convite
   expira/revoga/uso único/e-mail, QR troca destino sem trocar código,
   documento tipo/tamanho/assinatura/share, permissão negada e cofre só
   sócio, hashes/segredos sem policy, Reviews/domínio/data pt-BR,
   migration aditiva e cifra do cofre), typecheck, lint, build e
   check-secrets limpos. Prova em Postgres descartável (PGlite com stubs
   mínimos de Auth/Storage e extensões pgcrypto/pg_trgm): migrations
   001–036 executadas em sequência, 036 reaplicada idempotente, convite
   aceito uma vez e expirado recusado, dashboard de A sem projeto de B
   nem item oculto, QR resolveu destino novo com mesmo código e 2 acessos
   agregados, permissão negada recusou criação e bucket nasceu privado.
   **Pendente de configuração:** cofre sem `VAULT_ENCRYPTION_KEY`;
   Reviews sem `GOOGLE_BUSINESS_CLIENT_ID`/
   `GOOGLE_BUSINESS_CLIENT_SECRET`, autorização do dono/gerente e
   `location_id` verificado; Apple Wallet sem conta Apple Developer,
   Pass Type ID e certificado; antivírus de upload não configurado
   (validação real é tipo/tamanho/assinatura, sem varredura simulada);
   Website Builder visual não simulado.
5. **Pendências dos sócios:** exportação manual + aplicar migration 036,
   merge/deploy e conferência ao vivo; decidir/gerar
   `VAULT_ENCRYPTION_KEY` e guardá-la fora do GitHub; criar credencial
   OAuth Google e autorizar o primeiro perfil verificado; decidir Apple
   Developer se quiserem Apple Wallet; decisão de backup; planilha CRM
   divergente; percentuais/reserva/metas [DEFINIR]; chave do Matheus.
6. **Riscos:** telas/APIs novas dependem da migration 036 — publicar
   código antes dela quebra as rotas novas e o proxy consulta o vínculo
   do portal, por isso a ordem acima é obrigatória. Convite/link de
   documento é credencial temporária: quem recebe o link dentro do prazo
   pode usar; revogar em caso de envio errado. NFC passivo já gravado com
   URL final antiga não muda daqui; precisa estar gravado com `/r/<code>`.
   Perder `VAULT_ENCRYPTION_KEY` torna segredos do cofre e tokens Google
   ilegíveis; trocar a chave exige recifrar. Reviews depende de perfil
   verificado e aprovação/API do Google. Conferência visual logada e
   teste com cliente real continuam sendo do Pabllo/Matheus.
7. **Testar manualmente:** convidar cliente de teste, aceitar com mesmo
   e-mail, tentar reusar/expirar/revogar convite, suspender acesso,
   liberar/ocultar projeto/entrega/documento/pagamento, tentar abrir
   `/dashboard` logado no portal, decidir entrega com comentário, abrir
   chamado e responder; enviar documento válido e inválido, nova versão,
   baixar, compartilhar com teto/expiração e revogar, permissão
   específica, retenção/legal hold; cofre sem chave (pendente) e, depois
   de configurar, guardar/revelar/excluir; criar placa/QR com unidade do
   estoque, testar `/r/<code>`, trocar destino, pausar/reativar e conferir
   histórico/acessos; Reviews sem credencial (pendente) e depois OAuth/
   sync/rascunho/aprovação; cadastrar domínio vencendo e site, verificar
   agora e histórico; Fideliza abas/Excluir comércio sem excluir a
   Padaria Teste; Relatórios/Check-up nos tamanhos de celular e desktop.
8. **Reverter:** fechar o PR sem merge (nada muda). Após merge, revert do
   commit volta o código e fecha o portal; a migration 036 é aditiva
   (tabelas/colunas/bucket novos não quebram o código anterior, mas
   convites/documentos/links criados deixam de ser acessíveis pela tela);
   dado e arquivos só pela exportação manual prévia. Nunca apagar o
   bucket com documento real sem exportar os arquivos antes.

## Fase 5 — Homologação final (24/12/2026)

**Backup antes da migration (obrigatório):** exportação manual do
banco conforme `docs/BACKUP-RESTAURACAO.md` (plano Free sem backup
automático restaurável), guardada fora do GitHub, antes de aplicar a
migration 037. Ordem de publicação: exportação → migration 037 no SQL
Editor → merge do PR → deploy Vercel → conferência ao vivo.

1. **Implementado:** homologação completa das Fases 0–4 com correções:
   migration 037 unificando na matriz granular as policies de
   financeiro, estoque, Espião Ticket, Otimização Google, pós-venda,
   auditoria, convites, tentativas de acesso/IP, fila da planilha e
   assinaturas; Fideliza com tenant preservado E permissão do módulo
   para acesso interno (equipe do comércio e página pública intactos,
   ADM Master total); seeds alinhando matriz às permissões que já
   existiam (comercial/criador/atendimento em Otimização e Espião,
   papel estoque excluindo); login/logout interno e do portal gerando
   auditoria própria; recuperação de conta documentada na tela de
   login (sem senha: Google ou link no e-mail convidado); ficha de
   integrações em Configurações com status verdadeiro (ativo,
   divergência conhecida, preparado, manual, pendente de
   configuração); correções visuais da conferência da Fase 4 (filtros
   de Relatórios em grade 3+3, plural pt-BR sem "(s)", ajuda do
   Check-up em uma linha, selos em português); procedimento de
   backup/restauração testável documentado; matriz final atualizada
   na auditoria (§6 e §14).
2. **Reutilizado:** matriz/permissões da Fase 1, fluxo da Fase 2,
   inteligência da Fase 3, portal/produtos da Fase 4, logs e RPCs
   existentes; nenhuma tabela nova, nenhum dado apagado.
3. **Alterados:** migration
   `202612240037_homologacao_permissoes.sql`; `permissions.ts`,
   novo `integrations.ts` e `plural.ts`, `authAudit.ts`, rota
   `/api/auth/logout-audit`, callback de login, AppShell, portal,
   LoginForm, Configurações, Relatórios, Dashboard, Contratos,
   Financeiro, Documentos, Sites/Domínios, Check-up, `globals.css`,
   docs de auditoria/backup/changelog.
4. **Integrações/testes:** 339/339 testes, typecheck,
   lint sem erro, build e check-secrets limpos. Prova em Postgres
   descartável (PGlite com stubs de Auth/Storage): migrations
   001–037 em sequência, 037 reaplicada 2x; 113 tabelas com RLS,
   337 policies, tabelas de segredo/token sem policy; fluxo
   lead→cliente→proposta→contrato→faturamento idempotente sem
   duplicar; RLS negando financeiro para somente_leitura e escrita
   de estoque sem permissão; automações A–I desligadas. Migrations
   017–019/023 conferidas contra o schema acumulado (aplicação em
   produção não provada pelo código, registrado na auditoria §14).
5. **Pendências dos sócios:** exportação manual + aplicar migration
   037, merge/deploy e conferência ao vivo; backup pago × exportação
   manual e primeiro teste de restauração real; planilha CRM
   divergente; percentuais/reserva/metas [DEFINIR]; credenciais das
   integrações pendentes (assinatura, envio de proposta, Calendar,
   WhatsApp Business, Ads, IA, cofre, Reviews, Apple Wallet,
   antivírus); chave/instalação do Matheus; push no aparelho; nicho
   da busca de 28/12.
6. **Riscos:** apertar policy muda quem escreve direto no banco:
   papel admin perde escrita financeira direta (fica leitura, como a
   matriz já dizia; sócio e papel financeiro escrevem); exclusão em
   módulos operacionais só com permissão delete na matriz. Quem a
   tela já bloqueava continua bloqueado; conferir no aparelho com os
   dois sócios (admin_master não muda). Sem exportação prévia, não
   aplicar a 037.
7. **Testar manualmente:** entrar e sair (interno e portal) e ver
   auth.login/auth.logout em Auditoria; Configurações → Integrações
   abrindo cada ficha; Relatórios com filtros equilibrados no
   celular e no desktop; Documentos sem "(s)"; Sites/Domínios com
   selos em português; Fideliza abas/Excluir comércio sem excluir a
   Padaria Teste e página pública abrindo; Usuários matriz e
   Conexões IA sem gerar chave.
8. **Reverter:** fechar o PR sem merge (nada muda). Após merge,
   revert do commit volta código/telas; policies da 037 só voltam
   reaplicando as policies antigas das migrations anteriores
   (financeiro/estoque/Espião/Otimização por papel) — dado não é
   apagado pela 037, então não há perda de registro na reversão.

**Encerramento das fases:** Fases 0–5 entregues na ordem da
Especificação Mestra, cada uma em PR próprio com migration aditiva,
testes e conferência ao vivo após publicação. O que resta não é
código: decisões e credenciais dos sócios listadas no item 5.

## Diagnóstico Digital — InVertex Intelligence (24/12/2026)

**Backup antes da migration (obrigatório):** exportação manual do
banco conforme `docs/BACKUP-RESTAURACAO.md` (plano Free sem backup
automático restaurável), guardada fora do GitHub, antes de aplicar a
migration 038. Ordem de publicação: exportação → migration 038 no SQL
Editor → merge do PR → deploy Vercel → conferência ao vivo.

1. **Implementado:** módulo Diagnóstico Digital no menu Inteligência
   (Novo diagnóstico, Diagnósticos salvos, Modelos de análise,
   Biblioteca de relatórios, Configurações), conforme
   `docs/ESPECIFICACAO-DIAGNOSTICO-DIGITAL.txt`: diagnóstico de
   Google, site, Instagram ou integrado sobre lead/cliente existente,
   com anexos/evidências (prints, imagens, PDFs, observações),
   achados por canal com evidência/confiança/fonte, revisão humana
   antes da saída, score de maturidade opcional, recomendações
   cruzadas com o catálogo real de serviços da InVertex, PDF
   executivo profissional, histórico/comparação por empresa e
   ligação com CRM, follow-up e proposta. Regra da especificação
   preservada: nada inventado — item sem evidência é "Não foi
   possível avaliar com os materiais fornecidos".
2. **Reutilizado:** Check-up/Business Score (análise real de site),
   padrão de evidência/confiança do Radar, Intelligence, Documentos
   e storage privado (anexos e biblioteca de relatórios), propostas
   e tarefas existentes, permissões granulares e auditoria das
   Fases 1/5, Design System v1.0. Lead/cliente **não duplicados**:
   o diagnóstico referencia `leads`/`clients` existentes.
   Auditoria prévia registrada em
   `docs/AUDITORIA-INVERTEX-OS-2026-12-24.md` §15 e na matriz §6.
3. **Alterados:** migration
   `202612240038_diagnostico_digital.sql` (aditiva: diagnóstico,
   anexos, achados, recomendações, relatórios, modelos e
   configurações do módulo, com RLS/permissões); domínio e telas do
   módulo (`/diagnosticos` e subrotas), navegação e matriz de
   permissões (`diagnostico`), docs da especificação, auditoria e
   este changelog.
4. **Integrações/testes:** testes novos do módulo (diagnostico) +
   suíte completa, typecheck e lint. IA generativa e APIs Google
   Business/Instagram **pendentes de configuração** (sem provedor/
   credencial dos sócios): análise de Google e Instagram pelos
   materiais enviados, site pelo Check-up real; nenhuma integração
   simulada.
5. **Pendências dos sócios:** exportação manual + aplicar migration
   038, merge/deploy e conferência ao vivo; decidir provedor de IA
   generativa e credenciais/OAuth de Google Business e Instagram
   quando quiserem análise automática desses canais; demais
   pendências das fases seguem no item 5 da Fase 5.
6. **Riscos:** diagnóstico é material comercial — PDF só sai após
   revisão humana dos achados; anexo de prospect é dado privado
   (storage privado, permissão do módulo, trilha de auditoria);
   sem IA/API, a qualidade de Google/Instagram depende dos
   materiais enviados, dito na tela e no relatório.
7. **Testar manualmente:** Inteligência → Novo diagnóstico escolhendo
   um lead/cliente existente; anexar um print e uma observação;
   gerar os achados e conferir evidência/confiança de cada um;
   revisar, gerar o PDF e abrir na Biblioteca de relatórios; criar
   follow-up/proposta a partir do diagnóstico e conferir que lead/
   cliente não duplicou; repetir com empresa sem materiais e ver
   "Não foi possível avaliar com os materiais fornecidos".
8. **Reverter:** fechar o PR sem merge (nada muda). Após merge,
   revert do commit volta código/telas; a migration 038 é aditiva
   (tabelas novas do módulo) e não altera dado existente — remover
   as tabelas só com decisão dos sócios, pois apaga diagnósticos e
   relatórios já gerados.

## Expansão — Especificação Mestra 24/12/2026 (módulos 4.1–4.11)

1. **Feito:** relatório de análise do item 1.1
   (`docs/ANALISE-EXPANSAO-2026-12-24.md`) e especificação copiada
   (`docs/ESPECIFICACAO-MESTRA-EXPANSAO-2026-12-24.txt`); Change Request
   com estados/itens/comentários/timeline; Scope Guard com versões,
   consumo/saldo/excedente e classificação sugerida + confirmação;
   Client Approval com link por aprovador/versão, token só hash,
   evidências e PDF (envio bloqueado DP-05/06); Scope Calculator com
   catálogo vazio dos sócios, ordem calc-v1 versionada, memória interna
   e sigilo por allowlist; Google Calendar e Google Connect como
   estrutura OAuth somente leitura aguardando credencial (DP-18);
   assinatura eletrônica com adaptador/estados/webhook validado e
   comparação de fornecedores, desativada (DP-11/12); Cakto com webhook
   HMAC/secret conforme docs oficiais de 24/12/2026, idempotência,
   anti-regressão, CPF/CNPJ exato, fila não identificado e conciliação,
   desativada sem secret (DP-14); Infinity Pay manual completo com
   origem fixa, duplicidade, comprovante e conferência (DP-15); Monitor
   expandido com N/M, incidentes e SSRF; Automation Engine com
   gatilho→condições E/OU→ações, simulação sem efeito, versionamento,
   parada geral e regras sugeridas pausadas; eventos internos, fila com
   backoff/falhas/reprocessamento, feature flag por módulo, centavos
   inteiros, CPF/CNPJ normalizado com duplicados para revisão (sem
   mesclar), menu novo, painel de pendências, ficha do cliente por
   timeline na API, RLS/permissão no servidor e auditoria. Correções do
   Diagnóstico: item ativo único no menu, campo Instagram nas
   Configurações do diagnóstico, Radar com faixa ≠ confiança e Motivos
   espaçados, rótulo Comércio Fideliza sem quebra, Detalhes da
   Auditoria em pt-BR amigável.
2. **Testado:** testes novos da expansão (T04–T33 aplicáveis e
   correções) + suíte completa, typecheck, lint, build e
   check-secrets; prova em Postgres descartável das migrations
   001–040 em sequência com reaplicação idempotente de 039/040
   (resultado registrado no PR). Dependente de credencial testado na
   parte independente (webhook inválido, idempotência, token expirado,
   sigilo de margem, SSRF, simulação sem efeito).
3. **Não feito e motivo:** envio de aprovação (DP-05/06), emissão de
   orçamento antes de aprovar ordem (DP-09) e catálogo sem preços
   (DP-07), Calendar/Google Connect sem OAuth (DP-18), assinatura sem
   fornecedor (DP-11/12), Cakto sem secret/produtos (DP-14) e escrita
   na Cakto (DP-14), criação automática de cliente (DP-13), aviso de
   incidente ao cliente (DP-17), diagnóstico Google por regras
   (DP-19). Nada disso foi simulado.
4. **Decisões necessárias:** DP-01 a DP-22, com passo a passo em
   `docs/EXPANSAO-MATRIZ-E-PENDENCIAS.md`; matriz e manual por perfil
   nos docs da expansão.
5. **Riscos:** publicar código antes das migrations 039/040 quebra as
   rotas novas — ordem obrigatória exportação → 039 → 040 → merge →
   deploy. Webhook público exige secret forte na Vercel. Unicidade de
   CPF/CNPJ só após revisar duplicados.
