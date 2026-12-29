# Auditoria aba por aba — botões/cards/carregamento/download/upload (29/12)

Sem publicar. Correções globais no pacote staged: shared.tsx (reload silencioso, download/share seguros, confirmação 2 cliques), commercial.css (cards/botões/loading/upload), documentPdf.ts (PDF real sem aba/blob).

- ActivitiesModule: loading padronizado CSS
- AutomationsModule: sem ação crítica; cards/botões pelo CSS global
- BillingRemindersModule: botões 7, reload silencioso via shared
- CheckupModule: loading padronizado CSS
- ClientReferencesModule: botões 5
- ClientsProposalsModule: botões 16, confirm nativo corrigido, window.open corrigido, blob/download conferido, reload silencioso via shared
- ComercioFidelizaModule: botões 33, window.open corrigido, upload conferido, blob/download conferido, reload silencioso via shared
- ContractSignaturesModule: botões 2, reload silencioso via shared
- ContractsModule: botões 10, confirm nativo corrigido, reload silencioso via shared, loading padronizado CSS
- CreateLeadList: botões 3
- DashboardModule: botões 1, loading padronizado CSS
- DiagnosticoDetalheModule: window.open corrigido, upload conferido, loading padronizado CSS
- DiagnosticoExtrasModule: window.open corrigido, loading padronizado CSS
- DiagnosticoModule: loading padronizado CSS
- DiagnosticoNovoModule: upload conferido, blob/download conferido
- DiagnosticoShared: sem ação crítica; cards/botões pelo CSS global
- DocumentsModule: window.open corrigido, upload conferido, reload silencioso via shared, loading padronizado CSS
- ExpansionModule: confirm nativo corrigido, window.open corrigido, loading padronizado CSS
- FidelizaCardPage: botões 4, loading padronizado CSS
- FidelizaPublicPage: botões 1, loading padronizado CSS
- FinanceModule: botões 2, reload silencioso via shared, loading padronizado CSS
- IntelligenceModule: loading padronizado CSS
- InventoryModule: botões 7, reload silencioso via shared
- KnowledgeModule: sem ação crítica; cards/botões pelo CSS global
- LeadProfileCard: botões 1, window.open corrigido
- LeadsModule: botões 37, confirm nativo corrigido, loading padronizado CSS
- LowTicketModule: botões 20, loading padronizado CSS
- MarketingModule: reload silencioso via shared
- MessageLibrary: botões 5
- MiniAppPublicPage: botões 2, loading padronizado CSS
- NfcQrModule: confirm nativo corrigido, reload silencioso via shared, loading padronizado CSS
- NfcSearchModule: botões 6, loading padronizado CSS
- NotificationsModule: loading padronizado CSS
- OperationsModules: botões 23, confirm nativo corrigido, reload silencioso via shared
- OtimizacaoGoogleModule: botões 16, reload silencioso via shared
- OtimizacaoSearchModule: botões 6, loading padronizado CSS
- PaymentLinksModule: botões 3
- PermissionsMatrix: sem ação crítica; cards/botões pelo CSS global
- PortalAdminModule: confirm nativo corrigido, reload silencioso via shared, loading padronizado CSS
- PortalClientModule: window.open corrigido, loading padronizado CSS
- ProjectsModule: botões 2, reload silencioso via shared
- ProximoLeadModule: botões 19, loading padronizado CSS
- RadarModule: loading padronizado CSS
- ReportsModule: blob/download conferido, loading padronizado CSS
- ReviewsModule: confirm nativo corrigido, reload silencioso via shared, loading padronizado CSS
- SalesOverview: botões 1
- SearchModule: botões 15, loading padronizado CSS
- SettingsModule: botões 3, reload silencioso via shared
- SitesDomainsModule: confirm nativo corrigido, reload silencioso via shared, loading padronizado CSS
- SmartLinkPublicPage: botões 4, loading padronizado CSS
- StudioGeneration: botões 13, loading padronizado CSS
- StudioMiniApps: botões 11, loading padronizado CSS
- StudioModule: botões 3, loading padronizado CSS
- StudioProjectModule: botões 6, loading padronizado CSS
- StudioReferences: botões 3
- StudioSmartLinks: botões 14, loading padronizado CSS
- TodayModule: botões 2, loading padronizado CSS
- UsersModule: botões 12, confirm nativo corrigido
- WhatsappAutoModule: botões 2, reload silencioso via shared
- productsShared: sem ação crítica; cards/botões pelo CSS global
- shared: botões 6, blob/download conferido, loading padronizado CSS

## Comercial
- Contratos: ver/baixar PDF/compartilhar/baixar texto, contrato completo com logo/dados/cláusulas/LGPD, exemplo fictício rotulado.
- Cobranças: cards redesenhados, confirmar/cancelar em 2 cliques, atualização local sem recarregar.
- Propostas/lead: PDF real e compartilhar, sem window.open/blob/print.
- Financeiro/Configurações: quem vendeu 60%, outro 40%, vice-versa.
- Links Cakto validados; inválido não navega.

## Publicação agrupada
Anexar world-map.css + commercial.css ao globals.css; copiar arquivos staged; migrations 078/079; não publicar sem confirmação do Pabllo.

## Contrato: desconto, aumento, domínio e Cofre
- Campos desconto % + R$ extra e aumento % + R$ extra; cálculo automático subtotal + aumento − desconto + adicional de domínio (anos 1/2/3/4/5/10, 1º ano incluso).
- Total único alimenta contrato/PDF, Financeiro/pagamentos e divisão 60/40.
- Migration 081 guarda subtotal/desconto/aumento.
- Criar contrato (manual ou WhatsApp IA) arquiva automaticamente em Documentos/Cofre vinculado a cliente/projeto/contrato, restrito e sem duplicar; assinar atualiza o mesmo arquivo com identificação.
- Lista de contratos: quantidade filtrada/total, contadores por status, busca por cliente/cidade/serviço/vendedor/código e filtros status/vendedor, além de período/moeda.

## Correção 29/12 tarde — recentes, abrir, mensagens, abertura
- Android 2.15/17 preparado (sem publicar): PanelActivity é o launcher direto, excludeFromRecents=false, ícone/recents sem destino volta onde parou (sem recarregar Dashboard), restoreState após processo recriado. Causa: MainActivity launcher com noHistory+excludeFromRecents escondia a tarefa.
- Abertura sem pausa branca: abertura entra na tela antes do WebView (WebView nasce no quadro seguinte atrás dela), sem hop MainActivity. Montagem do IN mais lenta (1250ms + 130ms/peça), nome InVertex Solutions na velocidade padrão (650ms + 60ms, começa 1500ms), saída 2950ms. Web idem, sem espera de imagem; opening.css anexar ao globals.css.
- Onboarding: botão explícito Abrir/Fechar checklist no card. Aprovações: Abrir sempre expande a ficha do entregável (link externo só se https válido). Studio: Abrir preview rola até o detalhe e avisa com nome/status; sem href="#".
- Mensagens pós-ação com nome do cliente/entregável/projeto/tarefa; nada genérico nas ações tocadas.
- shared.tsx mesclado com a base nova (AddBox/CreateBox preservados) + downloadBlob/downloadUrl/shareFile/useTwoStepConfirm e reload silencioso. Overlay sobre a base nova: tsc --noEmit limpo.
- Publicação agrupada: copiar src staged + android staged, anexar world-map.css + commercial.css + opening.css ao globals.css, migrations 078-081, gerar APK 2.15 com a mesma chave do 2.14 e anunciar/servir juntos (anti-loop). Não publicar sem confirmação do Pabllo.
