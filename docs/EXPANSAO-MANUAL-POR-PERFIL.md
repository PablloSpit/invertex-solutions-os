# Manual resumido da expansão, por perfil

## Sócio (ADM Master)
- Vê tudo; cadastra preço/custo do catálogo, aprova ordem de cálculo,
  concede cortesia, libera execução manualmente com motivo, estorna,
  autoriza ação externa de automação, liga/desliga módulo e parada
  geral, conecta integração. Comece por Solicitações → Pendências.

## Gestor de projetos / Operação
- Cria e acompanha solicitações, classifica escopo (sugestão do sistema
  + confirmação), acompanha aprovações, tarefas e incidentes do
  Monitor. Orçamento sem ver custo/margem, salvo permissão.

## Comercial
- Monta orçamento a partir do catálogo, dentro do limite de desconto;
  desconto acima ou margem abaixo da mínima pede aprovação de sócio.
  Serviço sem preço não orça: peça cadastro ao sócio.

## Financeiro
- Cobranças, lançamento Infinity manual (origem fixa visível),
  conferência por segunda pessoa, fila Cakto não identificado e
  conciliação. Estorno preserva o pagamento original.

## Técnico
- Tarefas, Monitor e incidentes; sem financeiro. Incidente abre após N
  falhas e recupera após M sucessos; reconhecer/encerrar com causa.

## Cliente
- Portal do Cliente (próprios itens) e link de aprovação formal:
  abrir não aprova; responder exige nome e confirmação; comprovante em
  PDF após a resposta. Envio do link aguarda textos/validade (DP-05/06).

## Regras que valem para todos
- Correção de falha da entrega nunca cobra automaticamente.
- Classificação indefinida bloqueia cobrança e execução.
- Custo/margem nunca aparece para o cliente (PDF, link, e-mail, API).
- Pagamento Cakto só vincula por CPF/CNPJ exato; nome parecido não.
- Automação em simulação não produz efeito; regra nova nasce pausada.
- "Aguardando configuração" significa dependência real pendente, não erro.
