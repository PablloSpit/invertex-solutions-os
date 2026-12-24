# Comércio Fideliza (teste interno)

V1 interna de fidelidade digital multiempresa dentro do InVertex Solutions.
Sem conta Google Wallet, o módulo funciona inteiro em modo de preparação:
cadastro, programa, inscrição pública, QR individual e ledger — sem emitir
nem fingir cartão. Apple Wallet é estrutura futura ("Em breve").

## Rotas

- `/comercio-fideliza` — painel (menu Gestão, badge **Teste**), abas internas:
  Visão geral, Programa, Clientes, Operações, Equipe, Página pública,
  Carteiras e Auditoria.
- `/fideliza/{slug}` — inscrição pública do cliente. A mesma URL serve para
  o **QR Code impresso da loja** e para **gravar na placa NFC** (NDEF URL).
  A placa só abre a inscrição; pontos/resgate usam o QR individual no caixa.
- `/fideliza/cartao/{token}` — página do cartão, conteúdo do QR individual
  (Carteira do Google e tela). Escanear com qualquer câmera abre esta
  página: cliente/sem login vê comércio, programa e saldo (só primeiro
  nome) e a instrução de mostrar o QR no caixa; operador logado com papel
  no comércio pontua/resgata ali mesmo. O token na URL nunca altera
  pontos — operação exige sessão autorizada. Cartões antigos com QR
  `FIDELIZA:<token>` continuam aceitos no caixa e são migrados para a URL
  na recuperação e na sincronização de saldo (mesmo token, saldo intacto).
- APIs: `GET/POST /api/fideliza/{slug}` (pública, com rate limit),
  `GET /api/fideliza/cartao/{token}` (leitura do cartão, com rate limit),
  `POST /api/comercio-fideliza/operations` (caixa, sessão),
  `POST /api/comercio-fideliza/members/{id}/regenerate-qr`,
  `GET/POST /api/comercio-fideliza/wallet`.

## Papéis e isolamento

- `super_admin` = ADM Master InVertex: todos os comércios e carteiras.
- `merchant_owner`: só o próprio comércio (configura programa/equipe).
- `merchant_staff`: só caixa (identificar cliente, pontos, resgate).
- Isolamento por RLS (`loyalty_can_access`/`loyalty_can_configure`) e
  validação de papel no servidor nas APIs. Atendente não vê outro tenant.

## Ledger

`loyalty_transactions` é imutável (trigger + sem UPDATE/DELETE). Saldo só
muda pela RPC atômica `loyalty_apply_transaction` (lock do membro, sem
saldo negativo, idempotência por `external_reference`). Correção é
`adjustment`/`reversal`, nunca edição. Tokens de QR/público ficam só como
hash SHA-256; o texto puro aparece uma vez na emissão/regeneração.

## Variáveis de ambiente (sem valores)

```
GOOGLE_WALLET_ISSUER_ID=
GOOGLE_WALLET_SERVICE_ACCOUNT_JSON_BASE64=
GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL=
GOOGLE_WALLET_PROJECT_ID=
GOOGLE_WALLET_ENABLED=false
APP_BASE_URL=
```

## Ativar Google Wallet em modo de teste

1. Criar conta de emissor no Google Pay & Wallet Console.
2. Criar projeto no Google Cloud e ativar a Google Wallet API.
3. Criar conta de serviço e chave JSON.
4. Adicionar o e-mail da conta de serviço como Developer no console.
5. Configurar os segredos acima no ambiente (produção), com
   `GOOGLE_WALLET_ENABLED=true`. Nunca commitar a chave.
6. Contas novas começam em Demo Mode: só testadores autorizados adicionam.
7. No painel, aba Carteiras, o super admin clica em
   "Ativar Google Wallet (criar classe)" por programa.
8. Para emissão pública, solicitar Publishing Access após preencher o
   perfil do negócio e criar uma classe.

Falha de sincronização não perde ponto: a transação fica no ledger e o
log em `wallet_sync_logs` como pendente, com retry manual do super admin
na aba Carteiras. (Retry automático agendado é ponto de extensão futuro.)

## Testar o fluxo completo

1. ADM Master abre **Comércio Fideliza → Novo comércio** (fictício rotulado),
   cria unidade e programa ativo com recompensa.
2. Aba **Equipe**: adicionar um usuário ativo como atendente.
3. Aba **Página pública**: imprimir o QR ou copiar a URL para a placa NFC;
   abrir a URL, inscrever 1 cliente (nome + telefone ou e-mail + aceite) e
   guardar o QR individual exibido.
4. Entrar como atendente, aba **Operações**: colar o código do cliente,
   adicionar pontos, confirmar; repetir até o limite e resgatar.
5. Conferir saldo, histórico na ficha do cliente e Auditoria.
6. Sem credenciais Google, a inscrição mostra
   "Integração Google ainda não configurada" e nenhum cartão é emitido.

## Recuperação do cartão (quem já participa)

Na página pública, quem já tem cadastro preenche o **mesmo nome e
telefone/e-mail do cadastro** e toca em "Participar ou recuperar meu
cartão". O servidor confere contato + nome (completo ou primeiro+último,
sem acento/caixa) e devolve novo link "Adicionar à Carteira do Google"
do **mesmo cartão** — sem duplicar cliente e sem zerar saldo. Nome que
não bate recebe erro genérico, sem confirmar cadastro de outra pessoa.
Se o cartão nunca foi emitido, o QR é rotacionado (o antigo deixa de
valer) e o cartão é emitido na recuperação; se a integração estiver
indisponível, o QR do cartão salvo não é invalidado. Toda recuperação
gera auditoria `member.wallet_recovered` e a rota tem rate limit por IP.
Limitação conhecida: ainda não há código de verificação por
WhatsApp/e-mail; a conferência é nome + contato cadastrado.

## Personalização do cartão e proximidade (23/12/2026)

Aba **Cartão** do painel, por comércio: logo (URL https pública), cor de
fundo (`#RRGGBB`), faixa de imagem da marca (hero, larga — ex.:
1032×336) e pré-visualização fiel ao layout fixo do Google Wallet (logo
pequeno no topo, nome do programa, faixa larga, saldo, QR). Não há
upload nesta fase: a imagem precisa estar hospedada em URL pública
https. Ao salvar, a classe do Google é atualizada
(`programLogo`/`hexBackgroundColor`/`heroImage`) e os cartões já
emitidos refletem a identidade nova; página pública e página do cartão
mostram logo/faixa/cor do comércio. Trocar a imagem funciona; remover a
faixa já enviada ao Google pode exigir nova sincronização manual (o
PATCH sem `heroImage` não apaga a anterior).

Proximidade: interruptor por comércio + latitude/longitude de cada
unidade (aba Cartão; pegar no Google Maps tocando e segurando no ponto
da loja — nunca inventar coordenada). Ligado, os locais vão como
`merchantLocations` (locais relevantes, limite de 10) na classe e o
Android mostra o cartão ao cliente perto do comércio. Precisão depende
do GPS do aparelho, não é exata de 10 m, e quem é avisado é o
**cliente**: o passe não avisa o restaurante nem rastreia ninguém.
Desligar limpa os locais na classe. O aviso ao comércio é a
movimentação no caixa: aba Operações lista as movimentações recentes
(cliente, tipo, pontos, saldo) assim que pontua/resgata.

Requer a migration `202612230029_fideliza_personalizacao_proximidade.sql`
aplicada no Supabase; sem ela o código degrada sem quebrar (páginas sem
personalização, salvar acusa o erro do banco).

## reviewStatus da classe (Demo x produção)

Criação e sincronização da classe enviam sempre
`reviewStatus: "UNDER_REVIEW"`. É o único status aceito ao gravar: a
plataforma promove a classe para `APPROVED` sozinha, e atualizar uma
classe já aprovada exige reenviar `UNDER_REVIEW` (documentação oficial
do Google Wallet). Omitir o campo no PATCH faz o Google validar o
`APPROVED` atual e recusar com 400 `Invalid review status "APPROVED".
Use "UNDER_REVIEW" instead` — foi o erro ao salvar a personalização em
23/12/2026, ainda em Demo. Não é rebaixamento: vale igual depois do
Publishing Access aprovado, sem troca de código.

## Apple Wallet (pendente intencional)

Falta Apple Developer Program, Pass Type ID, certificado e chave de
atualização. O código tem `AppleWalletProvider` retornando
`not_configured`, campos `apple_pass_type_identifier` /
`apple_pass_serial_number` e o card "Em breve" — sem emissão `.pkpass`.

Nenhuma credencial foi escrita no repositório.

## Upload de imagem, tamanhos e apagar cliente (23/12/2026)

Aba **Cartão**: logo e faixa aceitam **selecionar imagem do celular/PC**
(upload para o bucket público `fideliza-brand` do Supabase Storage, só
dono do comércio/ADM Master envia pela RLS, caminho
`<merchant_id>/<tipo>-<aleatório>.<ext>` sem dado pessoal) ou colar URL
https. Tamanhos exibidos na tela: **logo 660×660 px** (quadrado, margem
de 15%) e **faixa 1032×336 px**, PNG/JPG/WebP até 2 MB. Proporção muito
fora do recomendado gera aviso na tela, sem bloquear. Requer a migration
`202612230030_fideliza_upload_exclusao_cliente.sql`; sem ela, o upload
avisa que ainda não foi ativado e a URL continua funcionando.

Pré-visualização refeita no formato do passe (logo circular legível,
faixa sem corte com `object-fit: contain`, saldo e QR proporcionais) e
páginas públicas (inscrição e cartão) com faixa contida na coluna, sem
transbordar. A demonstração da Padaria Teste usa logo/faixa claras
(`icon-dark.png`/`wordmark-dark.png`) sobre o fundo azul-marinho.

**Apagar cliente** (aba Clientes, só dono/ADM Master): confirmação com
o nome na tela e exclusão lógica (`deleted_at` + status `archived`) —
some do painel, o cartão para de valer, a recuperação não encontra e o
cliente pode se inscrever de novo. Ledger imutável e auditoria
(`member.deleted`) ficam preservados; nada é apagado fisicamente.

Auditoria de layout página por página de 23/12/2026 registrada em
`docs/AUDITORIA-LAYOUT-2026-12-23.md`.

## Abas no topo e excluir comércio (24/12/2026)

As abas do Fideliza (Visão geral, Programa, Cartão, Clientes, Operações,
Equipe, Página pública, Carteiras, Auditoria) ficam no **topo da página**,
logo abaixo do cabeçalho, antes dos indicadores, do "Novo comércio" e do
seletor de comércio, com rolagem horizontal no celular.

**Excluir comércio** (só ADM Master): botão junto ao comércio selecionado
e área própria na Visão geral. A confirmação exige **digitar o nome do
comércio**. A exclusão é **lógica** (migration
`202612240032_conexoes_ia_exclusao_logica.sql`): o comércio some da lista,
a página pública para de funcionar, programa/clientes/equipe são
arquivados e os cartões deixam de operar; o **ledger de pontos e a
auditoria (`merchant.deleted`) são preservados**. Excluir programa segue
a mesma regra lógica.
