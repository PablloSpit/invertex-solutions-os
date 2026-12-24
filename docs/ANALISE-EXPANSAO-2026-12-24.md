# Relatório de análise — Especificação Mestra de Expansão (item 1.1)

Data: 24/12/2026. Especificação analisada integralmente (994 linhas):
`docs/ESPECIFICACAO-MESTRA-EXPANSAO-2026-12-24.txt` (cópia fiel do arquivo
recebido). Ordem do Pabllo: executar tudo sem interrupções, sem aprovação
intermediária por fase (substitui o item 1.1c e as aprovações por fase);
decisões [DP-01..DP-22] e credenciais ficam como pendentes de configuração
com o comportamento padrão do Anexo A, sem simular sucesso.

## Tecnologias e versões em uso

- Next.js 16.5.2 (App Router), React 19.3.1, TypeScript 5.9.3, Node ≥ 20.9.
- Supabase (Postgres + Auth + Storage + RLS), `@supabase/ssr` 0.12.7,
  `@supabase/supabase-js` 2.120.1. Migrations versionadas 001–038 aplicadas.
- ESLint 9.39 / eslint-config-next 16.5.2. Testes: `node --test tests/*.test.mjs`
  (lógica de domínio pura em `src/lib/domain/*.ts`, importada direto).
- Deploy Vercel; PWA; push web. Sem biblioteca de PDF no servidor para
  comprovantes novos: comprovante de aprovação gerado como PDF mínimo
  próprio (texto), sem dependência nova.
- Padrões existentes reutilizados: `requireModule` (permissão no servidor),
  `has_permission` nas policies RLS, `audit_log` imutável, notificações,
  Atlas limpo premium (paleta #0A1628/#0057FF/#5B6B82/branco), ajuda de uma
  linha por tela, pt-BR/BRL/America_Sao_Paulo.

## Entidades existentes reutilizadas (fonte única, sem duplicar)

| Entidade | Tabela | Reuso na expansão |
|---|---|---|
| Usuário/papel | `profiles`, `role_permissions` | permissão granular módulo×ação; sócios `admin_master` |
| Cliente | `clients` (+ `client_contacts`) | vínculo de solicitação/escopo/orçamento/cobrança; ganha `document_normalized` |
| Contrato | `contracts` (+ `contract_templates`, `contract_signatures`) | escopo versionado por contrato; assinatura estende, não duplica |
| Projeto | `projects` | solicitação/orçamento/monitor apontam para o projeto existente |
| Tarefa | `tasks` (+ comentários/anexos) | execução liberada, incidente e automação criam tarefa aqui |
| Proposta | `proposals` + `proposal_items` | orçamento da calculadora pode virar proposta/contrato pelo fluxo existente |
| Financeiro | `payments`, `costs`, `commissions`, `project_finance` | cobrança/pagamento novos ligam ao financeiro; valores novos em centavos |
| Aprovação interna | `deliverables` + `approval_decisions` | continua; aprovação formal do cliente é entidade nova ligada |
| Portal do Cliente | `client_portal_*` | cadastro de solicitação pelo cliente e isolamento já existentes |
| Atendimento | `support_tickets/messages` | suporte/dúvida podem nascer como solicitação ligada |
| Monitor | `monitored_sites` + `site_checks` | expandido (N/M, incidentes), sem tabela paralela de ativo |
| Automações A–I | `automation_rules/runs` | continuam; Automation Engine é camada de regras sobre eventos |
| Google Business | `google_business_*`, `google_reviews` | Reviews OAuth existente; Google Connect amplia produtos |
| Documentos/Cofre | `documents`, `vault_*` | anexos/comprovantes privados no mesmo padrão de bucket |
| Auditoria/notificação | `audit_log`, `notifications` | toda ação sensível nova audita e notifica por aqui |

## O que já existe de cada módulo (total/parcial/ausente)

| Módulo | Estado antes | O que falta (esta entrega) |
|---|---|---|
| 4.1 Change Request | Parcial: atendimento/chamados, tarefas, portal | solicitação formal com estados/itens/comentários/timeline |
| 4.2 Scope Guard | Ausente (contrato tem serviços em JSON) | versões de escopo, consumo/saldo, classificação confirmada |
| 4.3 Client Approval | Parcial: aprovações internas + portal + link de assinatura de contrato | link por aprovador/versão, token hash, evidências, PDF |
| 4.4 Scope Calculator | Parcial: propostas com itens e PDF | catálogo dos sócios, ordem de cálculo, sigilo de margem |
| 4.5 Google Calendar | Ausente (Agenda interna existe) | OAuth, vínculos, fila; pendente sem credencial |
| 4.6 Assinatura eletrônica | Parcial: assinatura interna de contrato (`/assinar`) | adaptador de fornecedor, estados, webhook; DP-11 pendente |
| 4.7 Cakto automática | Parcial: checkout/produto via MCP fora do sistema | webhook validado, idempotência, conciliação; pendente sem secret |
| 4.8 Infinity Pay manual | Parcial: financeiro registra método/gateway | formulário completo, origem fixa, conferência, duplicidade |
| 4.9 InVertex Monitor | Parcial: disponibilidade/SSL/incidente após falhas | N/M configuráveis, incidentes com estados, SSRF já bloqueado |
| 4.10 Google Connect | Parcial: Reviews/Business OAuth preparado | GA4/Search Console/Ads leitura; pendente DP-18 |
| 4.11 Automation Engine | Parcial: automações A–I com simulação/idempotência | regras gatilho→condições→ações sobre eventos internos |

## Alterações de banco necessárias

- Migration `039`: fundação (eventos internos, fila de jobs, feature flags,
  CPF/CNPJ normalizado + relatório de duplicados sem mesclar), Change
  Request, Scope Guard, Client Approval, Scope Calculator (catálogo sem
  preço inventado), cobranças/pagamentos em centavos, Infinity Pay manual,
  Cakto (eventos/idempotência/conciliação), novos módulos de permissão.
- Migration `040`: Google Calendar, assinatura eletrônica (adaptador),
  expansão do Monitor (incidentes), Google Connect, Automation Engine
  (regras/versões/execuções, regras iniciais desativadas), bucket privado
  de comprovantes/anexos da expansão.
- Todas aditivas, transacionais, idempotentes, sem apagar dados; índice em
  tabela preexistente só com guarda de existência. Unicidade de CPF/CNPJ
  NÃO é criada nesta entrega: primeiro listar duplicados para revisão
  (regra da especificação §6); índice único parcial só após a revisão.

## Riscos de regressão e mitigação

1. Menu/permissões: módulos novos entram na matriz sem tirar acesso de
   ninguém; função sensível só sócio até DP-21. Mitigação: seed
   `on conflict do nothing`, testes de permissão.
2. RLS nova pode bloquear tela existente se reutilizar tabela errada.
   Mitigação: tabelas novas com policies próprias; nenhuma policy
   existente é removida.
3. Financeiro: valores novos em centavos inteiros em tabelas novas; o
   financeiro atual (numeric) não é convertido. Mitigação: sem alteração
   de coluna existente, conciliação por referência.
4. Webhook público novo (Cakto/aprovação): superfície de abuso.
   Mitigação: HMAC/secret em tempo constante, limite de tamanho, token só
   hash, rate limit por IP no handler, resposta rápida + fila.
5. Sigilo de margem: vazamento por API/PDF. Mitigação: visão do cliente
   montada no servidor por allowlist; teste T12 varre a saída.
6. Publicar código antes da migration quebra rotas novas. Mitigação:
   ordem obrigatória exportação → migrations 039/040 → merge → deploy;
   feature flag por módulo nasce desligada para o que depende de decisão.

## Plano de fases ajustado (executado nesta entrega, sem pausa)

Fase A fundações (eventos/fila/flags/permissões) → B Change Request +
Scope Guard → C Calculator + Client Approval → D Financeiro (cobranças,
Infinity manual, Cakto) → E Calendar + Assinatura (estrutura, pendente de
credencial/fornecedor) → F Monitor expandido → G Google Connect
(estrutura, pendente DP-18) → H Automation Engine → I correções do
Diagnóstico, testes T01–T35 aplicáveis, docs e PR. Sem merge e sem
aplicar migration: entrega para aprovação dos sócios.
