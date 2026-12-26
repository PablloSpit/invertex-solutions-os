# Conexões e segurança — rodada de 26/12/2026

Decisões do Pabllo nesta rodada: mensalidade fica como lembrete de
30 dias em Cobranças (a Cakto não oferece adiamento); backup do
banco manual, sem plano pago agora; Google Calendar/Ads/Instagram,
WhatsApp Business API e Apple Wallet ficam para depois.

## O que entrou no código

- **Aprovações formais destravadas** (DP-05/DP-06): validade padrão
  de 7 dias (máx. 30) e textos padrão de aceite/privacidade
  (trocáveis na criação). Migration 052 liga a chave
  `client_approval`.
- **Orçamento destravado** (DP-09): ordem de cálculo `calc-v1`
  aprovada na migration 052; desconto acima de 10% ou margem abaixo
  de 20% exige aprovação de sócio. Nenhum preço foi alterado.
- **Segurança**: CSP, HSTS, anti-clickjacking, Permissions-Policy e
  demais cabeçalhos em todas as rotas; limite de requisições por IP
  nas APIs (login 10/min, rotas públicas 60/min, escrita 240/min;
  webhook/cron/ponte fora por terem segredo próprio). Limite é por
  instância serverless: reduz abuso/força bruta, não é global.
- **Antivírus gratuito local**: fechamento do upload bloqueia EICAR,
  executável disfarçado (MZ/ELF), script e documento com macro,
  além de tipo/tamanho/assinatura. Arquivo recusado é removido.
  Antivírus de provedor segue opcional, sem simulação.
- **Cofre preparado**: `scripts/generate-vault-key.mjs` gera a
  `VAULT_ENCRYPTION_KEY` em arquivo privado 600 sem imprimir o valor.
- **Backup manual**: `scripts/backup-manual.mjs` faz `pg_dump`
  datado com manifesto SHA-256 e mantém as 4 últimas exportações.
  Rotina: 1x por semana e antes de cada migration; buckets e chave
  do cofre guardados separados; testar restauração em projeto
  separado (ver `docs/BACKUP-RESTAURACAO.md`).
- **Assinatura eletrônica preparada**: adaptador/estados/webhook
  prontos e desligados; falta contratar o provedor
  (`docs/ASSINATURA-COMPARACAO-FORNECEDORES.md`).
- **Planilhas**: `Code.gs` já cobre CRM/Otimização/Financeiro pelas
  propriedades do script e backup semanal preparado; falta
  reimplantar a versão nova na conta dona e conferir a fila.

## O que depende de conta/chave/decisão dos sócios

1. Gerar a chave do cofre e cadastrar `VAULT_ENCRYPTION_KEY` na
   Vercel (Production e Preview), guardando cópia fora do sistema.
2. Aplicar a migration 052 no Supabase.
3. Reimplantar o `Code.gs` (nova versão da implantação existente),
   conferir propriedades `CRM/OTIMIZACAO/FINANCEIRO_SPREADSHEET_ID`
   e ativar `installWeeklyBackupTrigger()` uma vez.
4. Rodar o primeiro backup manual e guardar fora do GitHub.
5. Contratar o provedor de assinatura e cadastrar a credencial.
6. Reviews Google: credencial OAuth do Google Cloud (usa a chave
   do cofre para cifrar tokens).
7. E-mail próprio (Resend/SMTP com domínio verificado) para
   proposta e senha provisória do Portal saírem pelo sistema.
