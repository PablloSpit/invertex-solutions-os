# Expansão 24/12/2026 — matriz, decisões pendentes e configuração

## Matriz módulo × status × dependências × testes

| Módulo | Status | Dependência | Testes |
|---|---|---|---|
| 4.1 Change Request | Implementado (equipe + estrutura portal) | DP-01 formulário público | T04, estados/timeline |
| 4.2 Scope Guard | Implementado | DP-03 alertas, DP-04 garantia por contrato | T05–T07 |
| 4.3 Client Approval | Estrutura completa, envio bloqueado | DP-05 validade/código, DP-06 textos | T08–T10 (link/evidência/PDF) |
| 4.4 Scope Calculator | Implementado, catálogo vazio | DP-07 preços, DP-08 regras, DP-09 ordem | T11–T14 |
| 4.5 Google Calendar | Estrutura, aguardando configuração | DP-10 direção, DP-18 OAuth | estados/conexão pendente |
| 4.6 Assinatura | Adaptador/estados/webhook, desativado | DP-11 fornecedor, DP-12 tipo/modelos | T17 (todos assinam, webhook inválido) |
| 4.7 Cakto | Webhook/conciliação prontos, desativado | DP-13 criação auto, DP-14 secret/produtos | T18–T22 |
| 4.8 Infinity Pay manual | Implementado | DP-15 padrão aplicado (comprovante+conferência) | T23/T24 |
| 4.9 Monitor | Expandido (N/M, incidentes, SSRF) | DP-16 parâmetros, DP-17 aviso cliente | T25–T28 |
| 4.10 Google Connect | Estrutura somente leitura, desativado | DP-18 Google Cloud, DP-19 diagnóstico | T29/T30 (presença de métrica) |
| 4.11 Automation Engine | Implementado, regras sugeridas pausadas | autorização de sócio p/ ação externa | T31–T33 |
| §5/§6/§7/§8 | Eventos, fila, flags, centavos, CPF/CNPJ, menu, pendências, RLS, auditoria | DP-20 liberação, DP-21 matriz, DP-22 LGPD | T01–T03 suíte + permissões |

T34/T35 ponta a ponta dependem de credencial (Cakto/assinatura) e das
decisões DP-05/06/09/20: fluxo interno testado por partes; não declarar
concluído o que depende de fornecedor.

## Decisões pendentes [DP-01..DP-22] — comportamento atual e passo a passo

- DP-01 Área/formulário do cliente: cadastro pela equipe; Portal do
  Cliente existente pode abrir solicitação. Para liberar formulário por
  link: sócios definem campos e prazo, depois ativar flag.
- DP-02 Emergência: não permitida. Para permitir: nomear autorizados.
- DP-03 Alertas de consumo: sem alerta automático; percentual por item
  de escopo já pode ser cadastrado.
- DP-04 Garantia: análise manual; cadastrar `warranty_days` por item.
- DP-05 Validade/código de aprovação: envio bloqueado. Definir validade
  padrão e quando exigir código por e-mail; depois ligar a flag
  `client_approval` em Configurações (sócio) e informar validade no envio.
- DP-06 Textos de aceite/privacidade: envio bloqueado até aprovar os
  textos e gravá-los na aprovação.
- DP-07 Catálogo/preços/custos: sócios cadastram em Orçamentos; sem
  preço = "Preço não configurado".
- DP-08 Regras comerciais: regra não configurada não é aplicada;
  cadastrar em `price_rules` pela ação de aprovar ordem/regras.
- DP-09 Ordem de cálculo calc-v1: orçamento não emite até sócio aprovar
  a ordem (ação `aprovar_ordem_calculo`).
- DP-10 Calendar: somente envio. Definir se bidirecional.
- DP-11 Fornecedor de assinatura: ver comparação em
  `docs/ASSINATURA-COMPARACAO-FORNECEDORES.md`. Escolher, criar conta,
  gerar chave, cadastrar webhook `/api/webhooks/assinatura`, guardar
  `ASSINATURA_PROVIDER`, `ASSINATURA_API_KEY`,
  `ASSINATURA_WEBHOOK_SECRET` na Vercel (nunca no repo/chat).
- DP-12 Tipo de assinatura/modelos: confirmar com orientação jurídica
  (MP 2.200-2/2001, Lei 14.063/2020) antes de enviar.
- DP-13 Criação automática de cliente Cakto: desativada; fila não
  identificado + vínculo manual.
- DP-14 Cakto: criar webhook no painel/API Cakto apontando para
  `/api/webhooks/cakto`, selecionar produtos/eventos, guardar o secret
  em `CAKTO_WEBHOOK_SECRET` na Vercel, ligar flag `cakto`. Escrita na
  Cakto continua desativada.
- DP-15 Infinity: comprovante + conferência obrigatórios para liberar
  (padrão aplicado). Relaxar só com decisão registrada.
- DP-16 Monitor: N/M, timeout e alertas por ativo; verificação só com
  autorização de monitoramento marcada.
- DP-17 Aviso ao cliente: somente interno.
- DP-18 Google: criar projeto no Google Cloud, tela de consentimento,
  ativar APIs (Calendar, Analytics Data, Search Console, Business
  Profile, Ads), solicitar acesso Business Profile e token de
  desenvolvedor Ads; guardar client id/secret na Vercel; conectar por
  OAuth com escopos mínimos. Prazos dependem do Google.
- DP-19 Diagnóstico Google: só métricas e comparações, sem causa
  afirmada.
- DP-20 Liberação: manual por sócio com motivo até definir política
  (integral/entrada/faturado por tipo de serviço).
- DP-21 Permissões: função sensível só sócio; matriz final a aprovar na
  tela Usuários.
- DP-22 LGPD: bases legais e retenção a definir antes da produção da
  expansão; sem descarte automático até lá. CPF/CNPJ mascarado na tela.

## Variáveis de ambiente (nomes, sem valores)

`CAKTO_WEBHOOK_SECRET`, `CAKTO_API_TOKEN`,
`GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET`,
`GOOGLE_CONNECT_CLIENT_ID`, `GOOGLE_CONNECT_CLIENT_SECRET`,
`GOOGLE_ADS_DEVELOPER_TOKEN`, `ASSINATURA_PROVIDER`,
`ASSINATURA_API_KEY`, `ASSINATURA_WEBHOOK_SECRET` (ver `.env.example`).

## Implantação e reversão

1. Exportação manual do banco (backup) fora do GitHub.
2. Aplicar migration 039 e depois 040 no SQL Editor do Supabase
   (cópia literal verificada, nunca redigitar).
3. Merge do PR e deploy na Vercel.
4. Conferência ao vivo: menu novo, pendências, solicitação de teste,
   orçamento sem preço, lançamento Infinity, incidente simulado por
   ativo de teste autorizado.
5. Reversão: revert do PR; tabelas/bucket aditivos não quebram o código
   anterior. Não apagar evidência, pagamento ou bucket com arquivo real.
