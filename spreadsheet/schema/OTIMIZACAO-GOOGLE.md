# Planilha mestre — Otimização do Perfil da Empresa no Google (saneado)

Planilha: **CRM — OTIMIZACAO PERFIL DA EMPRESA NO GOOGLE**, criada na pasta
Drive da operação `OTIMIZACAO GOOGLE — OPERACAO`. **ID e link nunca entram
neste repositório** — ficam em variáveis de ambiente do servidor, como as
demais planilhas cérebro.

O sistema (aba Otimização Google) grava nela via jobs em `sheet_sync_queue`
(entidade `otimizacao_google`), no mesmo padrão do restante do sistema:
cada mudança relevante enfileira um job idempotente com `planilha`,
`aba_planilha`, `cabecalhos_aba`, `chave_linha` (código CL-0001) e os dados
da linha. O worker de planilha consome a fila e grava a ficha inteira do
estado atual do banco (todas as abas abaixo) por upsert de chave estável:
edita a linha do CL-0001 se existe, acrescenta se não existe, cria aba e
cabeçalho que faltarem — nunca apaga nem duplica. Cobrança mensal também
entra na aba Pagamentos da planilha financeira.

## Abas e cabeçalhos

### DASHBOARD
Indicadores calculados: leads novos no mês, diagnósticos pendentes,
propostas enviadas, vendas fechadas no mês, clientes em onboarding,
aguardando acesso Google, otimizações em execução, entregas atrasadas,
concluídas no mês, valor vendido/recebido/pendente no mês, ticket médio,
taxa de conversão lead→venda, tempo médio de entrega, planos mensais
ativos e receita recorrente mensal.

### LEADS
ID do lead · Data de entrada · Nome da empresa · Nome do responsavel ·
WhatsApp · E-mail · Cidade · Nicho · Link do Perfil Google Maps ·
Site/Instagram · Origem do lead · Interesse declarado · Diagnostico
enviado · Status do lead · Proximo contato · Responsavel interno ·
Observacoes.
Status: Novo / Em contato / Diagnostico em preparo / Diagnostico enviado /
Proposta enviada / Negociacao / Fechado / Perdido / Sem resposta.

### PROPOSTAS E VENDAS
ID da proposta · ID do lead · ID do cliente · Empresa · Servico · Valor
proposto · Desconto concedido · Valor final · Forma de pagamento · Status
do pagamento · Data de proposta · Validade · Data de fechamento · Prazo de
entrega prometido · Link da proposta · Motivo de perda.
Status de pagamento: Pendente / Parcial / Pago / Vencido / Reembolsado.

### CLIENTES
ID do cliente · Empresa · Nome comercial oficial · Razao social · CNPJ ·
Responsavel · WhatsApp · E-mail · Cidade/UF · Nicho · Data de inicio ·
Prazo de entrega · Status do projeto · Valor contratado · Status do
pagamento · Link da pasta Drive · Link do Perfil Google Maps · Link do
formulario de onboarding · Link do relatorio final · Proximo contato ·
Observacoes internas.
Status do projeto: Aguardando pagamento / Onboarding pendente / Aguardando
dados / Aguardando acesso Google / Auditoria em andamento / Otimizacao em
andamento / Aguardando aprovacao / Relatorio em preparo / Entregue /
Concluido / Pausado / Cancelado.

### ONBOARDING
ID do cliente · Empresa · Data de envio · Completude (%) · todas as
perguntas das seções A–F do formulário (dados da empresa, funcionamento,
serviços e posicionamento, concorrência e objetivo, fotos e conteúdo,
acesso e autorização), uma coluna por pergunta, na ordem do formulário do
sistema. O job leva `linha_planilha` já montada nessa ordem.

### ACESSO GOOGLE
ID cliente · Link Maps · Perfil verificado · Status de propriedade ·
Convite de gerente enviado · Acesso de gerente confirmado · Data de
acesso · Perfil duplicado identificado · Perfil suspenso · Pendencia
atual · Instrucao enviada ao cliente · Ultima atualizacao.
Senha do cliente nunca é pedida nem registrada.

### AUDITORIA
ID cliente · Data da auditoria · um critério por coluna (perfil encontrado,
verificado, nome correto, categoria principal/secundárias, endereço/área,
horário, telefone, links, descrição, serviços, produtos/cardápio,
atributos, foto de capa, logo, fotos recentes, respostas a avaliações,
posts recentes, sem duplicidade) · Quantidade de fotos · Nota media ·
Quantidade de avaliacoes · Concorrentes analisados · Nota interna de
auditoria (0 a 100) · Prioridades encontradas · Observacoes.

### CHECKLIST DE OTIMIZACAO
ID cliente · Etapa · Tarefa · Responsavel · Status · Data de criacao ·
Prazo · Data de conclusao · Evidencia/link · Observacao.
Status: Nao iniciada / Aguardando cliente / Em andamento / Em revisao /
Concluida / Nao aplicavel / Bloqueada. Etapas 1–6 da especificação.

### METRICAS INICIAIS
ID cliente · Data de coleta · Nota media · Numero de avaliacoes · Numero
de fotos · Visualizacoes do perfil · Ligacoes · Cliques no site · Pedidos
de rota · Cliques em WhatsApp/agendamento · Termos de busca disponiveis ·
Capturas de tela/links de evidencia.

### FINANCEIRO
ID lancamento · ID cliente · Empresa · Servico · Valor contratado · Valor
recebido · Data de vencimento · Data de pagamento · Forma de pagamento ·
Status · Comprovante/link · Observacoes.
O fechamento nasce do contrato do sistema (Pix direto, link Cakto ou
Infinity Pay presencial); esta aba espelha o contrato/pagamentos.

### MENSAL RECORRENTE
ID cliente · Empresa · Periodo · Plano mensal · Valor mensal · Dia da
cobranca · Status da cobranca · Data de pagamento · Tarefas do mes
concluidas · Tarefas do mes total · Observacoes.
Uma linha por cliente/mês (cobrança e tarefas do plano mensal).

## Pasta Drive de cada cliente

Raiz `OTIMIZACAO GOOGLE — OPERACAO` com `01 - CLIENTES ATIVOS`,
`02 - CLIENTES CONCLUIDOS`, `03 - MODELOS`, `04 - RELATORIOS GERAIS` e
`05 - BACKUP E EXPORTACOES`. Cada cliente: `CL-0001 | Empresa | Cidade`
com `01 - FORMULARIO E DADOS`, `02 - AUDITORIA INICIAL`,
`03 - FOTOS ORIGINAIS`, `04 - FOTOS TRATADAS`, `05 - OTIMIZACAO E TEXTOS`,
`06 - RELATORIO FINAL` e `07 - FINANCEIRO`. Ao concluir, a pasta move para
`02 - CLIENTES CONCLUIDOS`. O sistema guarda o link da pasta e das
subpastas na ficha; o job de criação leva nome e subpastas esperadas.
