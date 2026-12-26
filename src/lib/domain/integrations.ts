/**
 * Ficha das integrações (Especificação Mestra §6.20 e Fase 5).
 * Status verdadeiro: "ativo" só com código real conectado;
 * "pendente de configuração" quando depende de credencial/decisão dos
 * sócios — nada aqui simula integração. Último sync/erro só aparece
 * onde o sistema registra; onde não registra, diz isso.
 */
export type IntegrationStatus =
  | "ativo"
  | "ativo com divergência conhecida"
  | "preparado, sem conexão"
  | "manual, sem API"
  | "ativo (Pabllo) · Matheus a conectar"
  | "ativo (varredura local)"
  | "preparado, aguardando contratação"
  | "preparado, aguardando cadastro da chave"
  | "pendente de configuração";

export interface IntegrationCard {
  id: string;
  name: string;
  provider: string;
  purpose: string;
  data: string;
  scopes: string;
  owner: string;
  status: IntegrationStatus;
  lastSync: string;
  reconnect: string;
  docsUrl?: string;
}

export const INTEGRATIONS: IntegrationCard[] = [
  {
    id: "supabase", name: "Banco de dados, login e arquivos",
    provider: "Supabase (PostgreSQL + Auth + Storage)",
    purpose: "Dados do sistema, login Google/e-mail por convite e arquivos privados.",
    data: "Todas as tabelas do sistema; sessão do usuário; bucket privado de documentos.",
    scopes: "Chave pública no navegador com RLS; chave de serviço só no servidor.",
    owner: "Sócios (organização do Pabllo)",
    status: "ativo",
    lastSync: "Contínuo; erro aparece na tela em português, sem dado técnico.",
    reconnect: "Variáveis na Vercel (nomes em .env.example); nunca colar chave no chat.",
    docsUrl: "https://supabase.com/docs",
  },
  {
    id: "vercel", name: "Hospedagem e tarefas agendadas",
    provider: "Vercel",
    purpose: "Publica o sistema e roda as rotinas diárias (sincronização, busca 07h, automações).",
    data: "Código do GitHub; variáveis de ambiente; logs de deploy.",
    scopes: "Login na Vercel sempre via GitHub; rotinas exigem segredo próprio.",
    owner: "Sócios",
    status: "ativo",
    lastSync: "Deploy a cada merge aprovado; rotina sem segredo responde erro honesto.",
    reconnect: "Painel da Vercel do projeto; redeploy só com autorização do Pabllo.",
    docsUrl: "https://vercel.com/docs",
  },
  {
    id: "github", name: "Código e verificação automática",
    provider: "GitHub",
    purpose: "Repositório do sistema e CI (segredos, lint, tipos, testes, build).",
    data: "Somente código e documentação — dado de cliente nunca sobe (LGPD).",
    scopes: "Matheus escreve por branch/PR; merge e produção só com aprovação do Pabllo.",
    owner: "Sócios",
    status: "ativo",
    lastSync: "A cada PR; resultado fica no próprio PR.",
    reconnect: "Acesso pela conta GitHub de cada sócio.",
    docsUrl: "https://docs.github.com",
  },
  {
    id: "wallet", name: "Google Wallet (Comércio Fideliza)",
    provider: "Google Wallet API",
    purpose: "Cartão de pontos do cliente na carteira do Google, com saldo atualizado.",
    data: "Programa, membro, saldo e QR do cartão; chave da conta de serviço só no servidor.",
    scopes: "Emissor aprovado em produção desde 23/12/2026; sem modo de demonstração para comércio real.",
    owner: "Sócios",
    status: "ativo",
    lastSync: "Sincronização registrada em wallet_sync_logs e na auditoria do Fideliza.",
    reconnect: "Gerar nova chave JSON no Google Cloud e trocar a variável na Vercel (tutorial passo a passo).",
    docsUrl: "https://developers.google.com/wallet",
  },
  {
    id: "sheets", name: "Planilhas Google (CRM e financeiro)",
    provider: "Google Sheets via Apps Script",
    purpose: "Planilha vinculada como cérebro de conferência dos leads e do financeiro.",
    data: "Leads por etapa, controle de envio e lançamentos resumidos; fila de sincronização no sistema.",
    scopes: "Apps Script na conta do Pabllo com segredo próprio; IDs ficam nas propriedades do script.",
    owner: "Pabllo",
    status: "ativo com divergência conhecida",
    lastSync: "Fila em sheet_sync_queue; planilha CRM diverge do sistema (leads legados) aguardando decisão do Pabllo — nada é apagado sem ordem dele.",
    reconnect: "Reimplantar o Code.gs atualizado e conferir a fila; procedimento em docs/FILA-SINCRONIZACAO-PLANILHA.md.",
    docsUrl: "https://developers.google.com/apps-script",
  },
  {
    id: "agentes", name: "Ponte de agentes e Conexões IA",
    provider: "Muse (ativo) · Codex e Claude Code (preparados)",
    purpose: "Cada IA pega só as tarefas do seu dono (buscas, rotas), com chave por pessoa e provedor.",
    data: "Tarefas da fila de busca/rota e retorno dos leads; chave guardada só como hash.",
    scopes: "Escopos tasks:read/tasks:work e validade por chave; revogação imediata em Usuários.",
    owner: "Cada sócio, a sua chave",
    status: "preparado, sem conexão",
    lastSync: "Muse processa a fila diariamente; Codex/Claude Code sem chave gerada e sem conexão.",
    reconnect: "Gerar a chave em Usuários → Conexões IA e conectar pelo comando de docs/CONEXOES-IA.md.",
  },
  {
    id: "push", name: "Notificações no aparelho (push)",
    provider: "Web Push (PWA)",
    purpose: "Aviso de lote pronto, resposta de lead e venda, com som de caixa registradora.",
    data: "Inscrição do aparelho e título do aviso; sem dado sensível no conteúdo.",
    scopes: "Chaves VAPID no servidor; usuário autoriza no próprio aparelho.",
    owner: "Cada usuário, no seu aparelho",
    status: "ativo",
    lastSync: "Envios registrados em push_notification_log; confirmação no aparelho do Pabllo ainda pendente.",
    reconnect: "Ativar notificações no sistema instalado no celular.",
  },
  {
    id: "cakto", name: "Cakto (pagamento por cartão)",
    provider: "Cakto",
    purpose: "Link de pagamento por cartão do contrato, com taxa repassada ao cliente.",
    data: "Produtos e links por sócio; webhook identifica a venda (CPF/CNPJ, e-mail ou nome) e alimenta Financeiro, Cobranças e planilha.",
    scopes: "Conta do Pabllo conectada (webhook com todos os eventos); a do Matheus entra pelo pacote dele. Mensalidade após 30 dias é lembrete em Cobranças (a Cakto não oferece o adiamento).",
    owner: "Cada sócio, a sua conta",
    status: "ativo (Pabllo) · Matheus a conectar",
    lastSync: "Webhook registrado no sistema a cada evento da Cakto.",
    reconnect: "Conferir o webhook na Cakto e o secret na Vercel; links em Configurações → Meus links de pagamento.",
  },
  {
    id: "assinatura", name: "Assinatura eletrônica com provedor",
    provider: "Preparado para provedor (comparação em docs/ASSINATURA-COMPARACAO-FORNECEDORES.md)",
    purpose: "Assinatura com validade jurídica externa do contrato.",
    data: "Aceite interno por link com evidência já funciona; adaptador, estados e webhook do provedor estão prontos e desligados.",
    scopes: "Falta só contratar o provedor escolhido e guardar a credencial no servidor (decisão dos sócios, 26/12/2026: pode preparar).",
    owner: "Sócios",
    status: "preparado, aguardando contratação",
    lastSync: "Nunca sincronizou: provedor não contratado.",
    reconnect: "Contratar provedor, cadastrar a chave na Vercel e ligar a chave assinatura_eletronica.",
  },
  {
    id: "envio-proposta", name: "Envio de proposta por e-mail/WhatsApp",
    provider: "A definir pelos sócios",
    purpose: "Enviar proposta e link público seguro ao cliente.",
    data: "Hoje a proposta sai em prévia/PDF e o envio é manual pelo canal de origem.",
    scopes: "Depende de serviço de e-mail e/ou WhatsApp Business oficial autorizado.",
    owner: "Sócios",
    status: "pendente de configuração",
    lastSync: "Nunca sincronizou: nenhum envio automático existe.",
    reconnect: "Configurar o provedor e autorizar o envio; nada sai automático sem isso.",
  },
  {
    id: "calendar", name: "Google Calendar",
    provider: "Google Calendar API",
    purpose: "Espelhar agenda e tarefas no calendário dos sócios.",
    data: "Agenda interna já funciona no sistema; calendário externo não conectado.",
    scopes: "Depende de OAuth de cada sócio.",
    owner: "Cada sócio",
    status: "pendente de configuração",
    lastSync: "Nunca sincronizou.",
    reconnect: "Autorizar o OAuth quando os sócios decidirem conectar.",
    docsUrl: "https://developers.google.com/calendar",
  },
  {
    id: "whatsapp", name: "WhatsApp Business (API oficial)",
    provider: "Meta WhatsApp Business Platform",
    purpose: "Atendimento e avisos oficiais pelo número da empresa.",
    data: "Hoje o contato é manual (wa.me) pelo canal de origem; o WhatsApp do Pabllo é só para falar com a Muse.",
    scopes: "Depende de número oficial, aplicativo Meta e aprovação de modelos.",
    owner: "Sócios",
    status: "pendente de configuração",
    lastSync: "Nunca sincronizou.",
    reconnect: "Criar o aplicativo na Meta e cadastrar as credenciais no servidor.",
  },
  {
    id: "ads", name: "Google Ads e Meta Ads",
    provider: "Google Ads API · Meta Marketing API",
    purpose: "Métricas reais de campanha no Marketing.",
    data: "Hoje campanhas e métricas são manuais e identificadas como manuais.",
    scopes: "Depende de OAuth e acesso às contas de anúncio.",
    owner: "Sócios",
    status: "pendente de configuração",
    lastSync: "Nunca sincronizou.",
    reconnect: "Autorizar o OAuth de cada plataforma quando houver conta ativa.",
  },
  {
    id: "ia", name: "IA generativa e Creative AI",
    provider: "A definir pelos sócios",
    purpose: "Texto/criativo gerado e respostas generativas do Intelligence.",
    data: "Intelligence hoje é consulta estruturada sobre dados reais, sem inventar número.",
    scopes: "Depende de provedor e chave dos sócios, com custo por uso.",
    owner: "Sócios",
    status: "pendente de configuração",
    lastSync: "Nunca sincronizou.",
    reconnect: "Escolher provedor, cadastrar a chave no servidor e ligar com limite de custo.",
  },
  {
    id: "cofre", name: "Cofre de acessos (criptografia)",
    provider: "AES-256-GCM no servidor",
    purpose: "Guardar segredo de cliente cifrado, só sócios revelam.",
    data: "Segredo cifrado no banco; chave de criptografia fora do banco e do GitHub.",
    scopes: "Geração preparada sem expor o valor (scripts/generate-vault-key.mjs); perder a chave torna o cofre ilegível — guardar cópia fora do sistema.",
    owner: "Sócios",
    status: "preparado, aguardando cadastro da chave",
    lastSync: "Inoperante sem a chave na Vercel: a tela avisa e não simula.",
    reconnect: "Gerar a chave em arquivo privado, cadastrar VAULT_ENCRYPTION_KEY na Vercel e guardar cópia segura.",
  },
  {
    id: "reviews", name: "Google Reviews (Business Profile)",
    provider: "Google Business Profile API",
    purpose: "Ler avaliações e responder com rascunho aprovado por humano.",
    data: "Avaliações do perfil autorizado; tokens cifrados com a chave do cofre.",
    scopes: "Depende de credencial OAuth, autorização do dono/gerente e perfil verificado.",
    owner: "Sócios + dono do perfil",
    status: "pendente de configuração",
    lastSync: "Nunca sincronizou sem credencial.",
    reconnect: "Criar a credencial OAuth, autorizar o perfil e sincronizar em Reviews.",
    docsUrl: "https://developers.google.com/my-business",
  },
  {
    id: "apple-wallet", name: "Apple Wallet",
    provider: "Apple Wallet (PassKit)",
    purpose: "Cartão de pontos também no iPhone.",
    data: "Google Wallet já atende Android; Apple exige conta de desenvolvedor e certificado.",
    scopes: "Depende de Apple Developer Program, Pass Type ID e certificado.",
    owner: "Sócios",
    status: "pendente de configuração",
    lastSync: "Nunca sincronizou.",
    reconnect: "Assinar o Apple Developer e cadastrar o certificado no servidor.",
    docsUrl: "https://developer.apple.com/wallet",
  },
  {
    id: "antivirus", name: "Antivírus de upload",
    provider: "Varredura local gratuita no servidor",
    purpose: "Varredura de arquivo enviado em Documentos.",
    data: "Bloqueia EICAR, executável disfarçado, script e documento com macro, além de tipo, tamanho e assinatura do formato.",
    scopes: "Sem custo e sem conta externa; antivírus de provedor (base completa) é opcional e não é simulado.",
    owner: "Sócios",
    status: "ativo (varredura local)",
    lastSync: "Roda no fechamento de cada upload; arquivo recusado é removido e a versão fica rejeitada.",
    reconnect: "Nada a conectar; provedor externo só se os sócios contratarem.",
  },
];
