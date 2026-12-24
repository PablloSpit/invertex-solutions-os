# Auditoria Fase 0 — InVertex Solutions (24/12/2026)

Referência: `docs/ESPECIFICACAO-MESTRA-INVERTEX-OS.txt` (842 linhas,
enviada pelo Pabllo em 24/12/2026). Auditoria feita sobre o código local
(igual à `main` + PR #52), produção
https://invertex-solutions-os.vercel.app e histórico registrado.
Nenhum dado foi apagado ou migrado nesta fase. Segredos: só nomes de
variáveis, nunca valores. GitHub só com código/documentação (LGPD).

## 1. Stack e hospedagem (real)

- **Framework:** Next.js 16.5 (App Router) + React 19 + TypeScript,
  PWA (manifest, service worker, push Web). Sem biblioteca de UI externa;
  CSS próprio em `src/app/globals.css` (~1.345 linhas, com camadas
  históricas — risco de regra duplicada/conflitante, ver §6).
- **Banco/Auth:** Supabase (PostgreSQL + Auth + Storage), região
  sa-east-1, projeto `invertex-solutions-os`, plano Free da organização.
  Login Google (principal) e e-mail; cadastro só por convite; sessão sem
  perfil ativo é recusada no proxy (`src/proxy.ts`) e registrada.
- **Hospedagem:** Vercel (Hobby), deploy a partir do GitHub
  `PablloSpit/invertex-solutions-os` (público, sem licença). Crons Vercel:
  `/api/sync/process` e `/api/cron/scheduled-searches` (diários, UTC).
- **Código:** 23 rotas de página, 29 rotas de API, 38 componentes,
  ~20 mil linhas TS + ~13,6 mil TSX. **Testes:** 37 arquivos,
  254 testes (`node --test`), typecheck/lint/build limpos em 24/12.
- **Banco versionado:** 32 migrations, 64 tabelas, 56 policies RLS,
  32 funções/RPC. Migrations 017–019 e 023: aplicação direta no banco
  ainda não conferida uma a uma (pendência antiga registrada);
  027–032 aplicadas nas rodadas de 22–24/12 (PR #52 mergeado em
  5693cf6, deploy Ready e conferido ao vivo em 24/12); **033 (Fase 1)
  aguardando aplicação** (ver §7 e changelog).

## 2. Rotas e telas (incl. fora do menu)

Menu (17 itens, 4 grupos — Dashboard 1º, Buscar 2º): Dashboard, Buscar,
NFC Buscar, Otimização Buscar, Próximo Lead, Espião Ticket, Hoje
(`/leads?aba=hoje`), Leads e CRM, Contratos, Otimização Google, Studio,
Projetos, Financeiro, Comércio Fideliza, Estoque, Usuários, Configurações.

Fora do menu: `/login`, `/acesso-negado`, `/studio/[id]`,
`/assinar/[token]` (assinatura por link), `/fideliza/[slug]` (inscrição
pública do comércio), `/fideliza/cartao/[token]` (página do cartão/QR).

APIs: ponte de agentes (`/api/agent/*` + `/api/mcp` no PR #52), Fideliza
(operações, wallet, excluir cliente/comércio/programa, regenerar QR),
públicas do Fideliza, assinatura de contrato, notificações push, sync
com planilha, cron de buscas, convite de usuário, registro de tentativa
de acesso.

## 3. Autenticação, permissões e segurança (real)

- Papéis: `admin_master` (Pablo e Matheus), comercial e somente leitura
  (enum em `profiles`), com trava do último ADM Master (tela + banco).
- RLS ativa nas tabelas de negócio; `agent_keys` sem policy para cliente
  (só RPC de gestão ADM Master + service role no servidor).
- Bloqueio de IP: 3 tentativas não autorizadas em 24h → 24h de bloqueio;
  perfil ativo nunca é barrado. Tentativas e IPs visíveis em Usuários.
- Chave de agente por pessoa (hash SHA-256, revogação imediata); PR #52
  adiciona provedor (Muse/Codex/Claude Code/Outra), escopos
  `tasks:read`/`tasks:work` e validade — **nenhuma chave Codex/Claude
  gerada, nenhuma conexão feita**.
- Lacunas vs. TXT §4: permissões granulares por módulo/ação entraram
  na Fase 1 (migration 033, `role_permissions` + `has_permission()`);
  registro unificado de atividades idem (`/auditoria` sobre os logs
  existentes). Restam: logout/exportações nem sempre geram log próprio;
  recuperação de conta é a do Supabase/Google, sem processo próprio
  documentado na tela.

## 4. Variáveis de ambiente (só nomes)

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
`NEXT_PUBLIC_SUPABASE_ANON_KEY` (legado), `NEXT_PUBLIC_APP_URL`,
`SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `AGENT_BRIDGE_SECRET`,
`APP_BASE_URL`, `GOOGLE_WALLET_ISSUER_ID`,
`GOOGLE_WALLET_SERVICE_ACCOUNT_JSON_BASE64`. Valores vivem só na Vercel;
`.env.example` documenta apenas parte — completar na Fase 1.

## 5. Entidades e duplicidades

Núcleo já existe e é reaproveitável: `profiles`, `user_invites`,
`people`, `leads` + `lead_events`, `search_batches/tasks`,
`scheduled_searches`, `clients` (com `lead_id` único — conversão sem
duplicar), `contracts` + `contract_signatures`, `projects` +
`project_checklist_items` + `project_markdowns`, `payments`, `costs`,
`recurring_costs`, `commissions`, `subscriptions`, `domains`,
`inventory_*`, `notifications` + push, `audit_log`, `settings`,
`sheet_sync_queue/mappings`, `agent_keys`, módulo Otimização Google
(10 tabelas próprias), Fideliza (`merchants`, `merchant_users`,
`merchant_locations`, `loyalty_programs/members/transactions`,
`wallet_sync_logs`, `loyalty_audit_logs`), Espião/Low Ticket
(`low_ticket_*`), `github_references`, `saved_destinations`,
`after_sales`, `goals`.

Duplicidades/riscos de duplicação a tratar nas fases:
- **Planilha CRM × sistema:** planilha é "cérebro vinculado" via Apps
  Script; divergência conhecida (176 leads legados na planilha, decisão
  do Pabllo pendente). Não limpar sem OK dele.
- **Clientes:** `clients` existe, mas não há tela de carteira única;
  contratos/projetos/financeiro ligam por `client_id`/`lead_id` sem
  histórico consolidado visível.
- **Auditoria fragmentada:** `audit_log` + `loyalty_audit_logs` +
  `lead_events` + logs de push/sync — sem tela única (TXT 6.24).
- **Tarefas:** checklist de projeto e "Hoje" (follow-ups) existem;
  agenda/tarefas gerais (6.2) não têm entidade própria.
- **Dinheiro:** valores em `numeric(14,2)` nos contratos (correto);
  conferir demais tabelas financeiras na Fase 2 (nunca float/texto).

## 6. Matriz módulo × status × dependências × testes (TXT §6 e 13.20)

Status: **Ativo** = real, persistente, testado · **Parcial** = funciona
com lacuna · **Planejado** = não existe · **Pendente de configuração** =
depende de credencial/decisão.

| Módulo TXT | Status real | Dependências / lacuna principal | Testes |
| --- | --- | --- | --- |
| 6.1 Dashboard e Hoje | Parcial | Dashboard é financeiro/vendas (decisão do Pabllo); Hoje é aba do Leads; faltam tarefas/chamados/compromissos | dashboard, sales-dashboard |
| 6.2 Agenda e Tarefas | Ativo (Fase 2) | Tarefas/subtarefas/comentários/anexos, lista/dia/semana/mês; Google Calendar pendente de configuração (OAuth) | operations |
| 6.3 Prospecção/CRM/Radar | Ativo (Fase 3) | Busca 5 fontes + ponte de agentes + aprovação manual; Radar com classificação explicável/configurável, fonte/data/critério/confiança | agent-bridge, leads, search, checkup-radar |
| 6.4 Espião Ticket | Ativo (Fase 3) | Ofertas validadas 15+ dias, preço conferido, também no Radar com fonte/data/confiança; sem histórico de preço automático | low-ticket, checkup-radar |
| 6.5 Check-up/Business Score | Ativo (Fase 3) | Verificações reais no servidor, método/pesos transparentes, snapshots, CSV/PDF; SEO/performance externos pendentes de configuração | checkup-radar |
| 6.6 Propostas/Orçamentos | Ativo (Fase 2) | Entidade com itens/status/validade/numeração, prévia/PDF, duplicar, converter em contrato; envio e link público pendentes de configuração | operations |
| 6.7 Contratos/Assinatura | Parcial (Fase 2) | Ligado a proposta/cliente, modelo versionado v1, vigência/renovação, faturamento sem duplicar; provedor de assinatura pendente de configuração (aceite interno ≠ assinatura validada) | operations, contrato-financeiro |
| 6.8 Onboarding | Ativo (Fase 2) | Templates por serviço, checklist com responsável/prazo, concluir cria projeto/tarefas; cliente acompanha pelo portal da Fase 4 | operations, products-portal |
| 6.9 Projetos/Studio/Entregas | Ativo (Fase 4) | Projetos/entregáveis liberados item a item aparecem no portal; cliente aprova/pede alteração/rejeita com comentário ligado à Central de Aprovações | operations, studio, products-portal |
| 6.10 Atendimento | Ativo (Fase 2) | Chamados com SLA configurável, mensagens/anexos, pós-venda ao encerrar projeto; WhatsApp API pendente de configuração | operations |
| 6.11 Aprovações | Ativo (Fase 4) | Central interna + decisão comentada do cliente externo no portal, mesma trilha de decisões | operations, products-portal |
| 6.12 Marketing/Creative AI | Parcial (Fase 3) | Campanhas/criativos manuais identificados; Meta/Google Ads e Creative AI pendentes de OAuth/provedor | automations |
| 6.13 Website Builder/Domínios | Parcial (Fase 4) | Sites/domínios por cliente/projeto/contrato ligados ao monitoramento (disponibilidade/SSL/histórico), vencimento com alerta, DNS só registro manual identificado; builder visual não simulado | automations, products-portal |
| 6.14 NFC/QR/Reviews/Wallet | Parcial/Ativo (Fase 4) | Fideliza + Google Wallet **em produção** (23/12); NFC/QR dinâmico com destino editável, histórico, acesso agregado e baixa de estoque; Reviews por OAuth/API oficial pendente de credencial/autorização; Apple Wallet pendente de conta/certificado | comercio-fideliza, products-portal |
| 6.15 Clientes/Saúde/Growth | Ativo (Fase 2) | Carteira única com ficha/timeline, saúde com motivo, renovações/oportunidades para revisão humana | operations |
| 6.16 Portal do Cliente | Ativo (Fase 4) | Login separado por convite de uso único/expiração, um `client_id`, liberação item a item, projetos/entregas/documentos/contratos/pagamentos/chamados/dados de contato, auditoria; área interna negada no proxy/servidor/banco | products-portal |
| 6.17 Financeiro/Rentabilidade | Parcial (Fase 2) | Faturamento do contrato sem duplicar, faturado/recebido/previsto/vencido; percentuais/reserva/metas [DEFINIR]; rentabilidade por projeto completa segue parcial | operations, finance |
| 6.18 Estoque/Fornecedores | Parcial (Fase 5) | Estoque NFC com baixa e policies na matriz granular; fornecedores planejado | inventory (domínio), homologacao-fase5 |
| 6.19 Documentos/Cofre | Ativo/Pendente de configuração (Fase 4) | Biblioteca privada por cliente/projeto/contrato, pastas/categorias/versões/permissão/busca/share temporário com expiração/teto/log, retenção/legal hold; cofre AES-256-GCM só sócios e só com `VAULT_ENCRYPTION_KEY`; antivírus não configurado, sem varredura simulada | products-portal |
| 6.20 Automações/Integrações | Ativo (Fase 3) | A–I com liga/desliga, condições, simulação, histórico e idempotência; integrações externas seguem pendentes de credencial | automations, sync |
| 6.21 Intelligence (IA) | Parcial (Fase 3) | Consulta estruturada sobre dados autorizados com fonte/limitações; parte generativa pendente de provedor dos sócios; Codex/Claude seguem não conectados | reports-intelligence, agent-bridge, conexoes-ia |
| 6.22 Relatórios | Ativo (Fase 3) | Central com filtros, seções por permissão da fonte, gráfico+tabela, CSV/PDF | reports-intelligence, sales-dashboard |
| 6.23 Base de Conhecimento | Ativo (Fase 3) | Tela com busca/categoria/versão/responsável e busca global | automations, global-search |
| 6.24 Auditoria | Ativo (Fase 5) | Tela única `/auditoria` sobre os logs existentes, filtros, metadado sensível removido, logs sem update/delete para usuário comum; login/logout (interno e portal) e exportações geram registro próprio desde a Fase 5 | access-guard, activities-notifications, permissions, homologacao-fase5 |
| Diagnóstico Digital (InVertex Intelligence) | Ativo/Pendente de configuração | Diagnóstico de Google/site/Instagram/integrado sobre lead/cliente existente, achados com evidência, revisão humana, PDF executivo e proposta/tarefa; IA generativa e APIs Google Business/Instagram pendentes de configuração — análise Google/Instagram pelos materiais enviados (prints/PDFs/observações), site pelo Check-up real | diagnostico (testes novos do módulo) + suíte completa |

Integrações reais hoje: Supabase, Vercel, GitHub, Google Sheets (Apps
Script), Google Wallet (produção), Web Push, ponte de agentes/Muse.
Pendentes de configuração (não simular): Google Calendar, Google Ads,
Meta Ads, WhatsApp Business API, provedor de assinatura, pagamentos
(Cakto existe fora do sistema), Apple Wallet, monitoramento de sites.

## 7. Riscos e pendências imediatas

1. **PR #52 + migration 032:** código pronto e testado (254/254);
   merge/deploy só depois de aplicar a migration 032 no Supabase
   (provedor/escopos/validade das chaves + exclusão lógica do
   comércio). Sem ela, gerar chave Codex/Claude e excluir comércio
   respondem erro honesto; o resto continua funcionando (fallback).
   Aplicação é pelo SQL Editor do Supabase (conta do Pabllo) — caminho
   usado nas migrations 029–031.
2. **Backup do banco:** plano Free do Supabase não oferece backup
   automático restaurável nem PITR verificável por aqui; não foi
   possível gerar backup verificável do banco nesta auditoria.
   Alternativa registrada: exportação manual periódica (pg_dump via
   conexão do projeto, guardada fora do GitHub) antes de cada fase com
   migration, + migrations versionadas e reversíveis. Arquivos: GitHub
   (código) e Vercel (deploys anteriores) permitem voltar o código.
   **Decisão dos sócios:** aceitar exportação manual ou subir de plano.
3. **Planilha CRM divergente:** decisão do Pabllo pendente desde 22/12.
4. **CSS em camadas:** `globals.css` acumulou correções; Fase 1 deve
   consolidar tokens sem quebrar telas (risco visual alto, fazer com
   conferência tela a tela).
5. **Push e vigias:** confirmação no aparelho e chave do Matheus ainda
   pendentes; não declarar "ativo" além do verificado.
6. **Conferência visual logada:** nesta rodada, sem navegador logado
   disponível para o subagente; telas alteradas conferidas por código,
   testes e harness de CSS — falta o olho no aparelho (ele confere).

## 8. Conflitos TXT × decisões do Pabllo (preservar as dele)

- Nome na tela: só **InVertex Solutions**, sem "OS".
- Paleta vigente **#0A1628 / #0057FF / #5B6B82 / branco** (não migrar
  para #0B5EF1/#0B141F sem aprovação dele).
- Visual **Atlas limpo premium**, menu completo reorganizado, mapas
  estilo Atlas, ajuda de uma linha por tela, modo escuro opcional já
  publicado (manter consistente).
- Fideliza: Google Wallet em **produção**; selo "Teste" do menu e
  rótulo de comércio fictício continuam, comércio real sem rótulo.
  (TXT pede "Comércio Fideliza (Teste)" experimental — conflito
  registrado; vale a decisão dele de 23/12.)
- Prospecção: aprovação manual do lote, nada automático/em massa,
  anti-repetição, exceção Maps sem data, Facebook 48h.
- Dashboard = financeiro/vendas. Percentuais/reserva/metas [DEFINIR].
- Sócios só Pablo e Matheus; convite apenas; cada IA só na fila do dono.

## 9. Plano de fases (ordem do TXT, entregas pequenas)

**Fase 1 — Fundação. Entregue em PR próprio (24/12), aguardando
aplicação da migration 033 e conferência ao vivo.** Tokens do Design
System com a paleta vigente + `docs/DESIGN-SYSTEM.md`; componentes
globais consolidados em `src/components/ui/`; menu por áreas com
grupos/sidebar recolhíveis; busca global agrupada com permissão;
central de notificações persistida por usuário; atividades unificadas
sobre os logs atuais; permissões granulares por módulo/ação no
servidor/banco (migration 033 aditiva); `.env.example` conferido.
Detalhe, backup pré-migration e reversão no `docs/CHANGELOG-FASES.md`.

**Fase 2 — Fluxo operacional.** Carteira única de clientes (tela sobre
`clients` + histórico consolidado); propostas como entidade
(itens/status/validade → contrato preservando valores); onboarding com
templates/checklist; tarefas de projeto + entregas/aprovações internas;
atendimento (chamados) ligado ao cliente; financeiro a partir do
contrato sem duplicar; renovações/oportunidades com alerta.
Migrations previstas: proposals/proposal_items, onboarding_*, tasks,
support_tickets, approvals (todas aditivas).

**Fase 3 — Inteligência. Entregue em PR próprio (24/12), aguardando
aplicação da migration 035 e conferência ao vivo.** Check-up com
verificações reais e Business Score com método/pesos/fonte/data; Radar
explicável; relatórios centrais com exportação por permissão; automações
A–I com liga/desliga, simulação, histórico e idempotência; monitoramento
de sites; assistente de consultas só sobre dados estruturados e
permissão do usuário; marketing manual e base de conhecimento. IA
externa/Ads: pendente de configuração (provedor/chave dos sócios).

**Fase 4 — Portal e produtos. Entregue em PR próprio (24/12),
aguardando aplicação da migration 036, merge/deploy e conferência ao
vivo.** Portal isolado por `client_id` com convite seguro e liberação
item a item; documentos/cofre com bucket privado e criptografia do
segredo no servidor; NFC/QR dinâmico com redirecionamento próprio e
baixa de estoque; Reviews por OAuth/API oficial (pendente de
credencial/autorização); sites/domínios ligados ao monitoramento;
Apple Wallet pendente de conta/certificado. Detalhe e ordem de
publicação em `docs/CHANGELOG-FASES.md`.

**Fase 5 — Homologação.** Testes de segurança (ID de outro cliente,
escalonamento, upload inválido, sessão expirada, usuário suspenso,
exportação sem permissão), responsividade, integração, migração e
recuperação (restaurar exportação em ambiente separado). Corrigir antes
de declarar concluído; matriz final módulo × status × dependências ×
testes atualizada.

Cada fase: PR próprio, migration aditiva/reversível quando houver,
deploy, conferência ao vivo e registro no formato do TXT §12 em
`docs/CHANGELOG-FASES.md`.

## 10. Rodada atual registrada (24/12, pedidos das 07:38)

Implementado no PR #52 (`feat/conexoes-ia-fideliza-topo`): abas do
Fideliza no topo; excluir comércio visível (junto ao selecionado + área
na Visão geral, digitar o nome, exclusão lógica com auditoria e ledger
preservado); Usuários/Configurações com linhas compactas; Conexões IA
preparadas (Muse/Codex/Claude Code, MCP `/api/mcp`, manifesto/OpenAPI,
docs/CONEXOES-IA.md) sem conectar nem gerar chave para Codex/Claude.
Testes: 254/254, typecheck, lint, build e check-secrets limpos; MCP sem
chave = 401 (local). Pendente: aplicar migration 032, merge, deploy e
conferência visual logada no aparelho. Reverter: fechar o PR sem merge
(nada muda em produção); após merge, revert do commit + migration 032 é
aditiva (colunas novas não quebram o código anterior).

## 11. Rodada Fase 1 registrada (24/12)

Fundação global entregue em PR próprio, sem merge nem migration
aplicada pelo agente: Design System v1.0 (tokens + biblioteca),
navegação por áreas, busca global, central de notificações, atividades
unificadas e permissões granulares (migration 033). Testes 273/273,
typecheck/lint/build/check-secrets limpos. Pendente: exportação manual
do banco, aplicar migration 033, merge/deploy e conferência visual
logada. Registro completo no formato do TXT §12 em
`docs/CHANGELOG-FASES.md` (Fase 1).

## 12. Rodada Fase 2 registrada (24/12)

Fluxo operacional entregue em PR próprio, sem merge nem migration
aplicada pelo agente: carteira única de clientes, propostas como
entidade, contratos ligados com faturamento sem duplicar, onboarding
com templates, agenda/tarefas, aprovações internas, atendimento com
SLA e renovações/oportunidades (migration 034 aditiva). Testes
283/283, typecheck/lint/build/check-secrets limpos. Pendente:
exportação manual do banco, aplicar migration 034, merge/deploy e
conferência visual logada. Registro completo no formato do TXT §12 em
`docs/CHANGELOG-FASES.md` (Fase 2).

## 13. Rodada Fase 3 registrada (24/12)

Inteligência e produtividade entregue em PR próprio, sem merge nem
migration aplicada pelo agente: Check-up/Business Score, Radar,
relatórios, automações A–I + monitoramento, Intelligence estruturado,
marketing manual, base de conhecimento e correções visuais da Fase 1
(migration 035 aditiva). Testes 318/318, typecheck/lint/build/
check-secrets limpos. Pendente: exportação manual do banco, aplicar
migration 035, merge/deploy, simular automações antes de ligar e
conferência visual logada. Registro completo no formato do TXT §12 em
`docs/CHANGELOG-FASES.md` (Fase 3).

## 14. Homologação final registrada (Fase 5, 24/12)

Verificação completa sobre Fases 0–4 publicadas (PR #56, merge
5ceb801, migration 036 aplicada e conferida ao vivo):

- **Banco descartável (PGlite, stubs de Auth/Storage):** migrations
  001–037 executadas em sequência; 037 reaplicada 2x idempotente.
  113 tabelas, todas com RLS; 337 policies. Sem policy (negado para
  usuário autenticado, só servidor): `agent_keys`,
  `client_portal_invite_tokens`, `document_share_link_tokens`,
  `google_business_tokens`, `google_oauth_states`,
  `push_notification_log`, `vault_secrets` — segredo/token por desenho.
- **Fluxo ponta a ponta no descartável:** lead → cliente (repetir não
  duplica), proposta aprovada → contrato (repetir não duplica),
  faturamento em 2 parcelas (repetir gera 0 novo, total preservado),
  automações A–I semeadas desligadas, auditoria gravando.
- **Permissões:** somente_leitura não lê `payments` (RLS), papel
  financeiro lê, somente_leitura não escreve estoque,
  `has_permission` total para admin_master e negado sem linha.
  Migration 037 unifica financeiro, estoque, Espião, Otimização
  Google, pós-venda, auditoria, convites, tentativas/IP, fila da
  planilha e assinaturas na matriz; Fideliza mantém tenant E exige
  permissão do módulo para acesso interno (equipe do comércio e
  página pública intactos).
- **Migrations 017–019 e 023:** dependências só em 001/002/005 e
  objetos pressupostos por 020/021/026/033/035/036 — o schema
  acumulado só fecha com elas na ordem, e a prova 001–037 confirma.
  O que NÃO dá para provar pelo código: se foram aplicadas em
  produção, quando e se inteiras (aplicação manual via SQL Editor);
  017/018 não são idempotentes, não reaplicar sem conferir objeto.
- **Integrações:** ficha por integração em Configurações
  (`src/lib/domain/integrations.ts`): Supabase, Vercel, GitHub,
  Google Wallet e push ativos; Sheets ativo com divergência
  conhecida; ponte Muse ativa e Codex/Claude preparados sem conexão;
  Cakto manual sem API; pendentes de configuração: assinatura com
  provedor, envio de proposta, Google Calendar, WhatsApp Business,
  Ads, IA generativa/Creative AI, cofre, Reviews OAuth, Apple Wallet
  e antivírus de upload.
- **Backup:** procedimento testável em `docs/BACKUP-RESTAURACAO.md`
  (dump + buckets + variáveis + chave do cofre separada, restauração
  em projeto de teste). Limite do plano Free registrado; primeiro
  teste de restauração com dado real depende dos sócios.
- **Achados da homologação corrigidos nesta fase:** link de
  assinatura exigia só sessão (agora `contratos.edit`); finalizar
  upload devolvia versão pronta antes da permissão (ordem invertida);
  auditoria de check-up/exportação/radar falhava silenciosa por
  insert de sessão (agora via servidor); link compartilhado de
  documento era barrado pelo proxy para visitante externo (liberado
  por token); status da Wallet e materialização de busca exigem
  permissão do módulo; menu mobile fecha tocando fora; alvos de
  toque mínimos no celular; ajudas de tela encurtadas para uma linha.
  Sem rate-limit distribuído em assinatura/claim/share (token com
  hash, expiração e uso único mitigam; registrado como risco).
- **Não homologado sem aparelho/credencial:** push no celular,
  conferência visual logada final, Wallet com conta Google comum,
  proximidade em aparelho real, chave do Matheus, integrações
  pendentes acima e restauração de dump real.
- **Pendências dos sócios ao encerrar as fases:** backup pago ×
  exportação manual; planilha CRM divergente (decisão desde 22/12);
  percentuais/reserva/metas [DEFINIR]; credenciais futuras da ficha
  de integrações; chave/instalação do Matheus; push no aparelho;
  nicho da busca de 28/12 ainda não informado.

## 15. Auditoria aplicada — módulo Diagnóstico Digital (24/12)

Especificação própria em `docs/ESPECIFICACAO-DIAGNOSTICO-DIGITAL.txt`
(cópia fiel do arquivo entregue pelo Pabllo). Auditoria prévia sobre o
sistema das Fases 0–5, antes de implementar:

**O que já existia e foi reutilizado (sem duplicar):**

- **Check-up/Business Score (6.5):** verificações reais de site no
  servidor com método/pesos transparentes, snapshots e exportação —
  base da análise de site do diagnóstico; achado de site nasce da
  evidência do Check-up, não de texto inventado.
- **Radar (6.3):** classificação explicável com fonte/data/critério/
  confiança — mesmo padrão de evidência e confiança dos achados.
- **Intelligence (6.21):** consulta estruturada sobre dados
  autorizados com fonte/limitações; a parte generativa continua
  pendente de provedor dos sócios (não simulada).
- **Documentos/storage privado (6.19):** biblioteca privada, bucket
  privado, versões, permissão e log — padrão de anexos/evidências e
  da biblioteca de relatórios (PDF gerado guardado, não público).
- **Propostas e tarefas (6.6/6.2):** proposta com itens/status/
  validade e agenda/tarefas com responsável/prazo — destino comercial
  do diagnóstico (follow-up e proposta) sem entidade paralela.
- **Permissões e auditoria (Fase 1/5):** matriz granular por
  módulo/ação, RLS e `audit_log` — módulo novo entra na matriz
  (`diagnostico`) e gera trilha como os demais.
- **Design System v1.0:** tokens, componentes globais e paleta
  vigente; nenhuma identidade visual paralela.

**Decisão de não duplicar lead/cliente:** o diagnóstico referencia
`leads`/`clients` existentes (conversão lead→cliente já é única por
`lead_id`); empresa nova só entra pelo cadastro existente, com
confirmação. Nenhum cadastro paralelo de prospect.

**O que faltava (criado pelo módulo, migration 038):** entidade do
diagnóstico com escopo (Google/site/Instagram/completo), status e
histórico/comparação por empresa; anexos/evidências vinculados;
achados por canal com tipo, evidência, confiança e fonte;
recomendações cruzadas com o catálogo real de serviços da InVertex;
relatórios/PDF executivo versionado com revisão humana antes da
saída final; modelos de análise e configurações do módulo.

**Pendente de configuração (não simular):** IA generativa (provedor
dos sócios não conectado — Codex/Claude seguem preparados sem
conexão) e APIs Google Business/Instagram (sem credencial/OAuth).
Enquanto isso, a análise de Google e Instagram é feita **pelos
materiais enviados** (prints, imagens, PDFs e observações dos
sócios) e a de site pelo Check-up real; item sem evidência aparece
como "Não foi possível avaliar com os materiais fornecidos", nunca
como falha inventada nem auditoria completa.
