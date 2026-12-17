# Otimização Google — central operacional interligada

Aba **Operação → Otimização Google** (`/otimizacao-google`), conforme a
especificação V1 de Pabllo (2026-12-17) + otimização mensal recorrente e
pasta própria por cliente, pedidos por ele na mesma data.

## Interligações (tudo vinculado)

- **Otimização Buscar → Otimização Google**: lead de otimização marcado
  como *interessado* cria a ficha automaticamente (nome, estabelecimento,
  cidade, avaliações, nota, fotos e problemas do perfil vindos da busca).
  Idempotente por lead: repetir não duplica.
- **Contratos/Financeiro**: fechamento com serviço de otimização (ou ficha
  já existente do lead) liga cliente/contrato/valor na ficha e muda para
  onboarding pendente. Pagamentos e custos nascem do contrato, como no
  restante do sistema (Pix direto, link Cakto, Infinity Pay presencial).
- **Dashboard**: cartão da operação com clientes, onboarding, aguardando
  acesso, execução, atrasados, concluídos/vendido no mês, ticket médio e
  plano mensal recorrente.
- **Planilhas cérebro**: cada mudança enfileira job em `sheet_sync_queue`
  (entidade `otimizacao_google`) para a planilha mestre
  **CRM — OTIMIZACAO PERFIL DA EMPRESA NO GOOGLE** (pasta Drive da
  operação; ID fora do repo), com aba, cabeçalhos, chave CL-0001 e dados
  da linha — onboarding leva `linha_planilha` montada na ordem das
  perguntas. Esquema saneado: `spreadsheet/schema/OTIMIZACAO-GOOGLE.md`.
  Cobrança mensal também gera job financeiro. O worker de sincronização
  grava a ficha inteira na mestre (todas as abas, upsert por CL-0001,
  aba/cabeçalho criados se faltarem) e a cobrança mensal em Pagamentos
  da planilha financeira — ver `docs/FILA-SINCRONIZACAO-PLANILHA.md`,
  incluindo o passo de reimplantar o Apps Script com as três
  propriedades de planilha.
- **Buscar/mensagens**: ficha tem mensagens prontas (boas-vindas,
  instrução de gerenciador, perguntas pendentes) para copiar ou abrir no
  WhatsApp já com texto; envio sempre manual, assinatura só com o nome de
  quem chama.

## Ficha do cliente

Status do projeto e pagamento da especificação, valores
proposto/desconto/contratado, prazo, próximo contato, link do Maps,
**próximas ações e perguntas pendentes ao cliente geradas do estado real**
(onboarding incompleto, acesso, fotos, prazo, checklist, mensal) — a base
para a Muse saber o que fazer, o que falta e o que perguntar.

- **Onboarding A–F completo** dentro do sistema, adaptado ao
  estabelecimento; salvar atualiza a ficha, calcula completude e move o
  status (aguardando dados → aguardando acesso → auditoria).
- **Acesso Google**: só convite de gerenciador; senha do cliente nunca é
  pedida nem guardada. Confirmar gerenciador libera a auditoria.
- **Auditoria estruturada**: 19 critérios, nota 0–100 ponderada,
  prioridades automáticas, concorrentes e métricas iniciais.
- **Checklist real das 6 etapas** (54 tarefas), status da especificação,
  evidência por item.
- **Fotos/vídeos do cliente**: links do Drive por tipo e subpasta; foto
  real do estabelecimento, nunca imagem de IA fingindo ser a loja.
- **Textos-base e relatório final** em Markdown versionado, gerados só de
  dados reais (campo sem dado vira `[preencher]`), com o aviso de que
  posição no Google não é garantida.
- **Pendências** do cliente registradas sem se perder no WhatsApp.
- **Histórico** completo da ficha (eventos com data).

## Pasta Drive de cada cliente

Raiz `OTIMIZACAO GOOGLE — OPERACAO` (01 CLIENTES ATIVOS, 02 CONCLUIDOS,
03 MODELOS, 04 RELATORIOS GERAIS, 05 BACKUP). Cada cliente tem pasta
própria `CL-0001 | Empresa | Cidade` com as 7 subpastas da especificação;
a ficha guarda o link da pasta e de cada subpasta e o job de sincronização
leva nome/subpastas esperadas para criação/atualização. Ao concluir, mover
para `02 - CLIENTES CONCLUIDOS`.

## Otimização mensal recorrente

Plano mensal por cliente (status, valor, dia da cobrança 1–28), tarefas do
mês geradas por período (post, avaliações, conferência de informações,
fotos, serviços, concorrentes, métricas, resumo ao cliente, cobrança),
cobrança mensal com histórico e job financeiro, e recorrência somada no
Dashboard.

## Banco

Migration `202612170017_otimizacao_google.sql`: projetos (código CL-0001
por sequência), onboarding, acesso, auditoria, checklist, arquivos,
pendências, relatórios, eventos, tarefas e cobranças mensais — todas com
RLS no padrão da operação (leitura usuário ativo; escrita papéis
operacionais). Sem dados reais nem IDs de Drive/planilha no repositório.
