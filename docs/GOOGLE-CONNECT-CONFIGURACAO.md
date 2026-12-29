# Google Connect — parte do Pabllo (só chaves/autorizações)

O código já faz OAuth, guarda token cifrado, lista recursos reais,
sincroniza e desconecta. Não mande senha nem segredo pelo chat.

## 1. Google Cloud (uma vez, conta dona dos acessos)
1. Abra https://console.cloud.google.com e crie/selecione o projeto
   **InVertex Solutions** (anote o número do projeto).
2. APIs e serviços → Biblioteca: ative
   - Google Calendar API
   - Google Analytics Admin API
   - Google Analytics Data API
   - Google Search Console API
   - Google Ads API
   - Google My Business API
   - My Business Account Management API
   - My Business Business Information API
   - My Business Verifications API
   - My Business Notifications API
   - My Business Place Actions API
3. Google Auth Platform / Tela de consentimento OAuth:
   - Tipo: Externo. Nome: **InVertex Solutions**.
   - E-mail de suporte e contato: seu e-mail.
   - Escopos: openid, email, profile,
     calendar.readonly, calendar.calendarlist.readonly,
     analytics.readonly, webmasters.readonly, adwords, business.manage.
   - Em **Usuários de teste**, adicione seu e-mail e o do Matheus.
   - Observação: em modo Teste o Google expira a autorização em ~7 dias;
     publicar/verificar o app depois para conexão duradoura.
4. Credenciais → Criar credenciais → ID do cliente OAuth →
   **Aplicativo da Web**, nome **InVertex Solutions**.
   URI de redirecionamento autorizado (exato, sem barra no fim):
   `https://invertex-solutions-os.vercel.app/api/google-connect/callback`
   Se Reviews também for usado neste cliente, adicione também:
   `https://invertex-solutions-os.vercel.app/api/reviews/oauth/callback`
5. Copie **Client ID** e **Client Secret** só para a etapa segura abaixo.

## 2. Vercel (Production) — colar sem mostrar no chat
Projeto invertex-solutions-os → Settings → Environment Variables:
- `GOOGLE_CONNECT_CLIENT_ID` = Client ID
- `GOOGLE_CONNECT_CLIENT_SECRET` = Client Secret
- `VAULT_ENCRYPTION_KEY` = chave base64 de 32 bytes do Cofre
  (se ainda não existir, gerar uma vez e guardar; trocar depois invalida
  os tokens cifrados e exige reconectar)
- Opcional p/ Reviews usar o mesmo cliente:
  `GOOGLE_BUSINESS_CLIENT_ID` e `GOOGLE_BUSINESS_CLIENT_SECRET`
  com os mesmos valores.
Depois: novo deploy agrupado (só quando Pabllo confirmar que terminou
as alterações) + aplicar a migration 078 no Supabase.

## 3. Aprovações do Google (não são senha, são liberação do projeto)
- **Google Ads**: developer token foi aposentado em 09/2026. No Cloud
  Console, página Google Ads API → Overview → solicitar acesso
  **Explorer** (contas reais, revisão automática na maioria dos casos);
  Basic depois, se precisar, com verificação de marca.
- **Perfil da Empresa**: exige projeto aprovado. Requisitos: perfil
  verificado e ativo há 60+ dias e empresa com site. Solicitar
  "Application for Basic API Access" no formulário do Business Profile
  com o número do projeto e e-mail dono/gerente do perfil. Aprovado =
  cota 300 QPM; 0 QPM = ainda não aprovado. Sem isso, o botão autoriza,
  mas a lista de locais volta parcial com o motivo na tela.

## 4. Conectar no sistema
Google Connect → Conectar cada produto → escolher a conta dona do
acesso → aceitar. Volta sozinho com "conectado: N recurso(s)".
Sincronizar atualiza a lista; Desconectar revoga no Google e apaga o
token cifrado.

## Mapa-múndi Dashboard/Hoje (mesmo pacote, sem publicar)
- Novo `src/components/modules/WorldMapInteractive.tsx`; Dashboard e Hoje
  substituídos pelas cópias staged ao lado; CSS em `src/app/world-map.css`
  para anexar ao `globals.css` na publicação agrupada.
- Oceano/relevo em degradê sem tile/CDN, hover país, busca de país, clique
  aproxima (Brasil mostra os 27 estados da malha IBGE embutida), zoom
  botão/roda/pinça com %, arrastar, alfinetes vermelhos com total.
- Validado em cópia do repo: `tsc --noEmit` e `eslint` dos 3 arquivos OK.
  Não conferido visualmente em aparelho; estados detalhados só do Brasil
  (demais países: zoom + cidades com alfinete).

## Moeda, período, mapa e taxas (29/12)
- Seletor só BRL e USD. Trocar moeda não converte: só registros na moeda original (vendeu BRL, USD = zero).
- Filtros Hoje, Ontem, 7 dias, 15 dias, 30 dias, Por mês e Por ano em Dashboard, Financeiro, Contratos, Clientes, Propostas, Cobranças e Projetos.
- Mapa: venda Cakto confirmada usa countryCode/cidade do payload quando vier; alfinete na cidade conhecida ou no país. Migration 079 guarda sale_country_code/sale_city/sale_state.
- Taxas: usa feeCents real do payload Cakto e cálculos já existentes (0% à vista, 35,94% em 12x, intermediária só com taxa real informada). Nenhuma taxa por país inventada.
