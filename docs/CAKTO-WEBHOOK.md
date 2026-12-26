# Cakto — comunicador de pagamentos (26/12/2026)

A Cakto avisa o sistema de cada pagamento; o sistema registra sozinho no
Financeiro, sem lançamento manual e sem apagar histórico.

## O que já funciona no código

- Endpoint: `POST /api/webhooks/cakto`
  (`https://invertex-solutions-os.vercel.app/api/webhooks/cakto`).
- Validação de origem: HMAC-SHA256 de `{timestamp}.{corpo cru}` nos
  headers `X-Cakto-Timestamp` / `X-Cakto-Signature: v1=<hex>` (tolerância
  de 5 minutos) ou campo `secret` do corpo, comparados em tempo
  constante. Secret só na variável de ambiente `CAKTO_WEBHOOK_SECRET`
  da Vercel — nunca no código, no GitHub ou no chat. Sem secret, o
  endpoint rejeita (401), nada é gravado como pagamento.
- Eventos tratados: aprovado (`purchase_approved`/`paid`), recusado
  (`purchase_refused`/`refused`), pendente, cancelado, reembolso
  solicitado, reembolsado (`refund`) e chargeback. Evento desconhecido
  fica gravado em `webhook_events` (payload sem secret) para conferência,
  sem virar pagamento inventado.
- Idempotência: chave única `cakto:{evento}:{id do pedido}`; reenvio do
  mesmo evento não duplica. Estado nunca regride (evento antigo não
  desfaz reembolso/chargeback). Estorno grava `payment_reversals` e
  preserva o original.
- Moeda original: produto em real grava BRL; produto internacional em
  dólar grava USD (moeda lida do pedido/oferta/produto quando o payload
  informar). Junto vai o equivalente em BRL pela cotação real do
  momento do evento (`gross_brl_cents` etc., migration 045) — sem
  cotação disponível, o equivalente fica vazio, nunca inventado.
- Cliente: vínculo automático só por CPF/CNPJ exato e único. Sem isso,
  cai na fila "Cakto — não identificados" do Financeiro para conciliação
  manual (criação automática de cliente segue desativada, DP-13).
- Alertas: cartão recusado, chargeback, reembolso e reembolso
  solicitado notificam os sócios (central de notificações + push), uma
  vez por evento. Aprovado emite evento interno `pagamento.confirmado`.

## O que falta configurar (Pabllo, no painel — DP-14)

1. Aplicar a migration 045 no Supabase e publicar (merge + deploy).
2. Na Cakto: criar o webhook apontando para
   `https://invertex-solutions-os.vercel.app/api/webhooks/cakto`,
   selecionando os dois produtos (real e dólar) e todos os eventos de
   pagamento (aprovado, recusado, reembolso, chargeback, abandono).
3. Copiar o secret que a Cakto gerar e colar na Vercel como
   `CAKTO_WEBHOOK_SECRET` (Production), depois redeploy. O secret não
   passa pelo chat.
4. Ligar a flag `cakto` na tela de integrações do sistema.
5. Fazer uma compra de teste (ou reenviar um evento pelo painel) e
   conferir no Financeiro: valor, moeda, equivalente em BRL e, se
   recusado/chargeback, o alerta.

## Limites honestos

- O campo exato da moeda no payload do produto em USD só se confirma no
  primeiro evento real; o parser aceita `currency`/`currencyCode` no
  pedido, na oferta, no produto e no checkout. Se a Cakto usar outro
  nome, o pagamento entra como BRL e o payload gravado em
  `webhook_events` mostra o campo certo para ajustar — conferir o
  primeiro pagamento em dólar antes de confiar no relatório.
- Taxas internacionais da Cakto não foram confirmadas (consulta exige
  permissão de Pagamentos); o sistema grava a taxa que vier no evento
  (`fees`), sem presumir percentual.
- Contrato não é baixado automaticamente por pagamento Cakto sem vínculo
  de cliente/contrato confirmado; a conciliação manual faz esse elo.

## Atualização 26/12 (tarde): todos os eventos, vínculo e assinaturas

- Todos os tipos de webhook são aceitos e classificados por padrão
  (aprovado, recusado, Pix gerado/expirado, boleto, chargeback,
  reembolso, disputa, abandono, assinatura, parcelado, métodos LatAm).
  Evento fora do padrão fica gravado em `webhook_events`, sem efeito.
- Vínculo automático sem duplicar: CPF/CNPJ exato, depois e-mail exato,
  depois nome completo exato — sempre único. Venda ligada grava
  cliente + lead + contrato no pagamento; aprovado marca o lead como
  fechado. Ambíguo/sem match: fila de não identificados.
- Produto internacional USD criado na Cakto:
  `3354c7c5-1c53-493b-86af-f41da6c37c1c` (ofertas US$ 197–1.997).
  A criação do webhook na Cakto aguarda o escopo `webhooks`
  (reconexão do Pabllo autorizando a permissão); o endpoint acima já
  está pronto para receber.
- Assinaturas mensais em BRL (internacional sem assinatura por ora):
  Otimização Google e Fideliza/Wallet como produtos de assinatura.
  O sistema reconhece o serviço pelo ID do produto nas variáveis
  `CAKTO_PRODUCT_OTIMIZACAO_ID` / `CAKTO_PRODUCT_FIDELIZA_ID` (Vercel)
  ou pelo nome do produto no evento. Pagamento/renovação ativa
  (`monthly_plan_status=ativo`, Fideliza `active`), atraso pausa e
  alerta, cancelamento cancela. Registro em `cakto_subscriptions`
  (migration 046); sem vínculo identificado, `aguardando_vinculo` e
  nenhum serviço é mexido. Criar os produtos de assinatura na Cakto
  depende da permissão da conta; o sistema já está pronto.

## Produtos e preços oficiais interligados (26/12/2026, tarde)

Fonte única no código: `src/lib/domain/pricing.ts`. Tabela decidida por
Pabllo: Otimização Google entrada R$ 297 + R$ 117/mês; Fideliza
entrada/instalação com plaquinha NFC R$ 297 + R$ 97/mês; placa NFC
avulsa R$ 85, duas por R$ 150; site BRL (ofertas R$ 97–997) e site USD
(US$ 197–1.997) já existentes. Link inteligente e placas em quantidade:
preço variável, fora da tabela fixa.

Como cada ponta lê a mesma tabela:

- **Cakto**: produtos no padrão "INVERTEX SOLUTIONS | <produto>" com a
  logo oficial. Webhook reconhece o produto por ID (conhecido dos sites;
  novos nas variáveis `CAKTO_PRODUCT_OTIMIZACAO_ID`,
  `CAKTO_PRODUCT_FIDELIZA_ID`, `CAKTO_PRODUCT_PLACA_NFC_ID`,
  `CAKTO_PRODUCT_SITE_BRL_ID`, `CAKTO_PRODUCT_SITE_USD_ID` da Vercel) ou
  pelo nome do produto no evento; os dois sites têm o mesmo nome e a
  moeda do evento desempata. Sem match, `official_product` fica vazio.
- **Supabase** (migration 047): `expansion_payments.official_product` +
  `product_name`; `cakto_subscriptions.setup_cents/monthly_cents`;
  calculadora semeada (`service_catalog`/`service_prices`: entrada e
  mensalidade de Otimização/Fideliza, placa NFC) só inserindo o que
  falta; `settings.pricing` nasce com o padrão oficial.
- **Configurações**: card "Produtos e preços oficiais" lista a tabela e
  edita entrada/mensalidade/placa (ADM Master). Scripts em português
  citam os valores oficiais.
- **Financeiro**: aba "Cakto e Infinity" lista os pagamentos Cakto por
  produto oficial reconhecido, na moeda original; alerta de
  recusado/chargeback nomeia o produto.
- **Planilhas**: Contratos Fechados ganha Produto oficial / Entrada
  (assinatura) / Mensalidade; Pagamentos ganha Produto oficial / Tipo
  (entrada/mensalidade) / Moeda; aba nova Assinaturas (financeiro) com
  entrada, mensalidade, moeda e estado, alimentada pelo webhook via
  fila de sincronização. Cabeçalho novo entra no fim da aba existente,
  sem apagar nem sobrescrever nada.

Ordem para ligar de vez: aplicar migration 047 → merge/deploy → criar
os três produtos novos na Cakto (logo + nome padrão) e incluí-los no
webhook "InVertex Solutions" → guardar os IDs nas variáveis da Vercel e
redeploy → compra de teste conferindo produto reconhecido no Financeiro
e a linha na aba Assinaturas.

## Cada sócio com a própria Cakto (26/12/2026, noite)

Decisão de Pabllo: a Cakto dele e a do Matheus são contas separadas,
tudo caindo no mesmo sistema, dashboard, financeiro e planilhas, com
a venda identificada por dono. A aba Links é por pessoa: cada um vê e
grava só os próprios links (`settings.payment_links.byUser`, migration
049 move o mapa antigo para o Pabllo).

Como o sistema sabe de quem é a venda:

- O webhook tenta os dois secrets: `CAKTO_WEBHOOK_SECRET` (Pabllo) e
  `CAKTO_WEBHOOK_SECRET_MATHEUS` (Matheus). Quem validou é o dono.
- Reforço: IDs de produto por conta. Variáveis sem sufixo são do
  Pabllo (`CAKTO_PRODUCT_SITE_BRL_ID` etc.); com sufixo `_MATHEUS`
  são do Matheus (`CAKTO_PRODUCT_SITE_BRL_MATHEUS_ID`,
  `CAKTO_PRODUCT_SITE_USD_MATHEUS_ID`,
  `CAKTO_PRODUCT_OTIMIZACAO_MATHEUS_ID`,
  `CAKTO_PRODUCT_FIDELIZA_MATHEUS_ID`,
  `CAKTO_PRODUCT_PLACA_NFC_MATHEUS_ID`).
- O dono grava em `expansion_payments.seller`,
  `cakto_subscriptions.seller`, `cakto_unidentified.seller` e
  `webhook_events.seller` (`pabllo`/`matheus`), mais
  `seller_profile_id` quando `CAKTO_SELLER_PABLLO_EMAIL` /
  `CAKTO_SELLER_MATHEUS_EMAIL` (Vercel) apontam o perfil. Sem secret
  nem produto conhecido, `seller` fica vazio — nunca presumido.
- IDs externos podem repetir entre contas: chaves únicas do Matheus
  ganham prefixo `matheus:`; as do Pabllo mantêm o formato antigo.
- Financeiro (aba "Cakto e Infinity") mostra total confirmado dos
  dois e separado por sócio, e a coluna Sócio em cada pagamento. A
  aba Assinaturas da planilha financeira ganha a coluna "Sócio
  (Cakto)" no fim, sem apagar nada.

### Passo a passo — segundo sócio (Matheus) conectar a Cakto dele

1. Aplicar a migration 049 no Supabase e publicar (merge + deploy).
2. Na Cakto do Matheus, criar os mesmos produtos no padrão
   "INVERTEX SOLUTIONS | <produto>" com a logo oficial e os preços
   oficiais: site BRL (R$ 97–997), site USD (US$ 197–1.997),
   Otimização Google (entrada R$ 297 + R$ 117/mês, mensalidade após
   30 dias), Fideliza (instalação R$ 297 + R$ 97/mês, após 30 dias) e
   placa NFC (R$ 85 / duas por R$ 150), checkout personalizado no
   mesmo padrão dos sites.
3. Na Cakto do Matheus, criar o webhook "InVertex Solutions"
   apontando para
   `https://invertex-solutions-os.vercel.app/api/webhooks/cakto`,
   todos os eventos, todos os produtos dele.
4. Copiar o secret que a Cakto dele gerar e colar na Vercel como
   `CAKTO_WEBHOOK_SECRET_MATHEUS` (Production) — nunca no chat, no
   código ou no GitHub. Junto, `CAKTO_SELLER_MATHEUS_EMAIL` com o
   e-mail do perfil dele no sistema e os IDs dos produtos dele nas
   variáveis `CAKTO_PRODUCT_*_MATHEUS_ID`. Redeploy.
5. No sistema, logado como Matheus: Configurações → "Meus links de
   pagamento" e colar os checkouts dele. A aba Links dele passa a
   mostrar só os links dele; a do Pabllo não muda.
6. Compra de teste (ou reenvio de evento pelo painel dele) e conferir
   no Financeiro: pagamento com Sócio = Matheus, total por sócio
   somando, e a linha na aba Assinaturas da planilha com o sócio.

## Lembrete de cobrança da mensalidade (26/12/2026, migration 050)

Enquanto a Cakto não confirmar mensalidade cobrada só após 30 dias,
venda de entrada/instalação ou assinatura confirmada no webhook cria
lembrete em `billing_reminders` para 30 dias depois, recorrente a
cada 30 dias, ligado a cliente/lead/contrato/assinatura e ao dono da
venda. Renovação confirmada baixa o lembrete vencido e agenda o
próximo; cancelamento cancela os futuros. Cadastro manual na tela
**Cobranças** (`/cobrancas`) faz o mesmo. O botão abre o WhatsApp do
cliente com a mensagem pronta já com o link da mensalidade do dono
(aba Links por pessoa); marcar cobrado/pago agenda o próximo ciclo.

Push (celular PWA e desktop/notebook, mesma assinatura existente):
cron diário das 07h (SP) e abertura da tela Cobranças avisam o dono
quando a mensalidade vence amanhã, hoje ou está vencida — no máximo
1x por dia por lembrete, tocando abre `/cobrancas`. Ativar em
Configurações → Notificações em cada aparelho, inclusive no
computador ("Ativar notificações neste computador").

Se a Cakto liberar a cobrança automática após 30 dias, ligar o
interruptor na tela Cobranças (`settings.billing_reminders.
cakto_charges_after_30_days`): o lembrete e o push viram só
conferência, sem cobrar de novo.
