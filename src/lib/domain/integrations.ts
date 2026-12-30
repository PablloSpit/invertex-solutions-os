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
    data: "Todos os registros do sistema, o acesso de cada usuário e os documentos privados.",
    scopes: "Cada pessoa só vê o que o papel dela permite; a chave principal fica protegida no servidor.",
    owner: "Sócios (organização do Pabllo)",
    status: "ativo",
    lastSync: "Contínua; se falhar, o aviso aparece na tela.",
    reconnect: "Conferir as chaves no painel da Vercel; nunca colar chave no chat.",
    docsUrl: "https://supabase.com/docs",
  },
  {
    id: "vercel", name: "Hospedagem e tarefas agendadas",
    provider: "Vercel",
    purpose: "Publica o sistema e roda as rotinas diárias (sincronização, busca 07h, automações).",
    data: "Código do sistema, chaves de configuração e registros de publicação.",
    scopes: "Entrada na Vercel pela conta do GitHub; as rotinas têm chave própria.",
    owner: "Sócios",
    status: "ativo",
    lastSync: "Nova publicação a cada mudança aprovada.",
    reconnect: "Painel da Vercel do projeto; publicar de novo só com autorização do Pabllo.",
    docsUrl: "https://vercel.com/docs",
  },
  {
    id: "github", name: "Código e verificação automática",
    provider: "GitHub",
    purpose: "Guarda o código do sistema e confere cada mudança antes de publicar.",
    data: "Somente código e documentação — dado de cliente nunca sobe (LGPD).",
    scopes: "Matheus propõe mudanças; publicar só com aprovação do Pabllo.",
    owner: "Sócios",
    status: "ativo",
    lastSync: "A cada mudança proposta; o resultado fica no GitHub.",
    reconnect: "Acesso pela conta GitHub de cada sócio.",
    docsUrl: "https://docs.github.com",
  },
  {
    id: "wallet", name: "Google Wallet (Comércio Fideliza)",
    provider: "Google Wallet API",
    purpose: "Cartão de pontos do cliente na carteira do Google, com saldo atualizado.",
    data: "Programa, cliente, saldo e QR do cartão; a chave fica protegida no servidor.",
    scopes: "Emissor aprovado em produção desde 23/12/2026; sem modo de demonstração para comércio real.",
    owner: "Sócios",
    status: "ativo",
    lastSync: "Cada atualização fica registrada no histórico do Fideliza.",
    reconnect: "Gerar nova chave no Google Cloud e trocar no painel da Vercel.",
    docsUrl: "https://developers.google.com/wallet",
  },
  {
    id: "sheets", name: "Planilhas Google (CRM e financeiro)",
    provider: "Google Sheets via Apps Script",
    purpose: "Planilha vinculada como cérebro de conferência dos leads e do financeiro.",
    data: "Leads por etapa, controle de envio e lançamentos resumidos; fila de sincronização no sistema.",
    scopes: "Script na conta Google do Pabllo, com chave própria.",
    owner: "Pabllo",
    status: "ativo com divergência conhecida",
    lastSync: "Os envios entram em fila. A planilha CRM tem leads antigos diferentes do sistema, aguardando decisão do Pabllo; nada é apagado sem ordem dele.",
    reconnect: "Publicar de novo o script da planilha e conferir a fila de envio.",
    docsUrl: "https://developers.google.com/apps-script",
  },
  {
    id: "agentes", name: "Ponte de agentes e Conexões IA",
    provider: "Muse (ativo) · Codex e Claude Code (preparados)",
    purpose: "Cada IA pega só as tarefas do seu dono (buscas, rotas), com chave por pessoa e provedor.",
    data: "Tarefas de busca e rota e os leads encontrados; a chave aparece uma única vez, ao ser gerada.",
    scopes: "Cada chave tem validade e só mexe nas tarefas do dono; dá para revogar na hora em Usuários.",
    owner: "Cada sócio, a sua chave",
    status: "preparado, sem conexão",
    lastSync: "Muse processa a fila diariamente; Codex/Claude Code sem chave gerada e sem conexão.",
    reconnect: "Gerar a chave em Usuários → Conexões IA e seguir o passo a passo da mesma tela.",
  },
  {
    id: "push", name: "Notificações no aparelho (push)",
    provider: "Notificação do navegador e do celular",
    purpose: "Aviso de lote pronto, resposta de lead e venda, com som de caixa registradora.",
    data: "Inscrição do aparelho e título do aviso; sem dado sensível no conteúdo.",
    scopes: "Cada pessoa autoriza no próprio aparelho.",
    owner: "Cada usuário, no seu aparelho",
    status: "ativo",
    lastSync: "Cada envio fica registrado; confirmação no aparelho do Pabllo ainda pendente.",
    reconnect: "Ativar notificações no sistema instalado no celular.",
  },
  {
    id: "firebase-fcm", name: "Notificações push do aplicativo (Firebase)",
    provider: "Google Firebase Cloud Messaging",
    purpose: "Aviso nativo no APK Android mesmo com o aplicativo fechado, além do push do navegador e da busca periódica do app.",
    data: "Token do aparelho por usuário e histórico de envios da Central de Notificações; a credencial privada fica só no servidor.",
    scopes: "Somente ADM Master ativa, testa e envia pela Central; cada usuário só recebe os próprios avisos.",
    owner: "Sócios",
    status: "pendente de configuração",
    lastSync: "O estado real (projeto, aparelhos e histórico de envios) aparece no cartão do Firebase nesta mesma tela.",
    reconnect: "Conferir a conta de serviço na Vercel e testar a conexão no cartão do Firebase nesta mesma tela.",
    docsUrl: "https://firebase.google.com/docs/cloud-messaging",
  },
  {
    id: "cakto", name: "Cakto (pagamento por cartão)",
    provider: "Cakto",
    purpose: "Link de pagamento por cartão do contrato, com taxa repassada ao cliente.",
    data: "Produtos e links por sócio; o aviso da Cakto identifica a venda (CPF/CNPJ, e-mail ou nome) e alimenta Financeiro, Cobranças e planilha.",
    scopes: "Conta do Pabllo conectada; a do Matheus entra pelo pacote dele. Mensalidade após 30 dias é lembrete em Cobranças (a Cakto não oferece o adiamento).",
    owner: "Cada sócio, a sua conta",
    status: "ativo (Pabllo) · Matheus a conectar",
    lastSync: "Cada venda, estorno ou cancelamento da Cakto fica registrado no sistema.",
    reconnect: "Conferir o aviso de vendas na Cakto e a chave na Vercel; links em Configurações → Meus links de pagamento.",
  },
  {
    id: "assinatura", name: "Assinatura eletrônica com provedor",
    provider: "A contratar pelos sócios",
    purpose: "Assinatura com validade jurídica externa do contrato.",
    data: "O aceite por link, com registro de data e assinatura, já funciona. A ligação com um provedor está pronta e desligada.",
    scopes: "Falta contratar o provedor escolhido e cadastrar a chave dele.",
    owner: "Sócios",
    status: "preparado, aguardando contratação",
    lastSync: "Nunca sincronizou: provedor não contratado.",
    reconnect: "Contratar provedor, cadastrar a chave na Vercel e ligar a assinatura eletrônica.",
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
    provider: "Google Agenda",
    purpose: "Espelhar agenda e tarefas no calendário dos sócios.",
    data: "Agenda interna já funciona no sistema; calendário externo não conectado.",
    scopes: "Depende de cada sócio autorizar na própria conta Google.",
    owner: "Cada sócio",
    status: "pendente de configuração",
    lastSync: "Nunca sincronizou.",
    reconnect: "Autorizar a conta quando os sócios decidirem conectar.",
    docsUrl: "https://developers.google.com/calendar",
  },
  {
    id: "whatsapp", name: "WhatsApp Business (oficial)",
    provider: "Meta WhatsApp Business Platform",
    purpose: "Atendimento e avisos oficiais pelo número da empresa.",
    data: "Hoje o contato é manual (wa.me) pelo canal de origem; o WhatsApp do Pabllo é só para falar com a Muse.",
    scopes: "Depende de número oficial, aplicativo Meta e aprovação de modelos.",
    owner: "Sócios",
    status: "pendente de configuração",
    lastSync: "Nunca sincronizou.",
    reconnect: "Criar o aplicativo na Meta e cadastrar as chaves.",
  },
  {
    id: "ads", name: "Google Ads e Meta Ads",
    provider: "Google e Meta",
    purpose: "Métricas de campanha direto no Marketing.",
    data: "Hoje campanhas e métricas são manuais e identificadas como manuais.",
    scopes: "Depende de acesso às contas de anúncio.",
    owner: "Sócios",
    status: "pendente de configuração",
    lastSync: "Nunca sincronizou.",
    reconnect: "Autorizar cada plataforma quando houver conta ativa.",
  },
  {
    id: "ia", name: "IA generativa e Creative AI",
    provider: "A definir pelos sócios",
    purpose: "Texto/criativo gerado e respostas generativas do Intelligence.",
    data: "Hoje o Intelligence responde a perguntas prontas sobre os registros do sistema.",
    scopes: "Depende de provedor e chave dos sócios, com custo por uso.",
    owner: "Sócios",
    status: "pendente de configuração",
    lastSync: "Nunca sincronizou.",
    reconnect: "Escolher provedor, cadastrar a chave e ligar com limite de custo.",
  },
  {
    id: "cofre", name: "Cofre de acessos (criptografia)",
    provider: "Criptografia do próprio sistema",
    purpose: "Guardar segredo de cliente cifrado, só sócios revelam.",
    data: "Os segredos ficam cifrados; a chave que abre fica guardada em outro lugar.",
    scopes: "Sem a chave, ninguém lê o cofre. Guarde uma cópia fora do sistema.",
    owner: "Sócios",
    status: "preparado, aguardando cadastro da chave",
    lastSync: "Não funciona até a chave ser cadastrada; a tela avisa.",
    reconnect: "Gerar a chave em arquivo privado, cadastrar na Vercel e guardar cópia segura.",
  },
  {
    id: "reviews", name: "Google Reviews (Business Profile)",
    provider: "Perfil da Empresa no Google",
    purpose: "Ler avaliações e responder com rascunho aprovado por humano.",
    data: "Avaliações do perfil autorizado; o acesso fica cifrado com a chave do cofre.",
    scopes: "Depende de autorização do dono ou gerente e de perfil verificado.",
    owner: "Sócios + dono do perfil",
    status: "pendente de configuração",
    lastSync: "Nunca sincronizou.",
    reconnect: "Criar o acesso no Google Cloud, autorizar o perfil e sincronizar em Reviews.",
    docsUrl: "https://developers.google.com/my-business",
  },
  {
    id: "apple-wallet", name: "Apple Wallet",
    provider: "Apple Wallet (PassKit)",
    purpose: "Cartão de pontos também no iPhone.",
    data: "Google Wallet já atende Android; Apple exige conta de desenvolvedor e certificado.",
    scopes: "Depende de conta de desenvolvedor na Apple e do certificado.",
    owner: "Sócios",
    status: "pendente de configuração",
    lastSync: "Nunca sincronizou.",
    reconnect: "Assinar o programa da Apple e cadastrar o certificado.",
    docsUrl: "https://developer.apple.com/wallet",
  },
  {
    id: "antivirus", name: "Antivírus de upload",
    provider: "Varredura do próprio sistema",
    purpose: "Varredura de arquivo enviado em Documentos.",
    data: "Bloqueia programa disfarçado, script e documento com macro, além de conferir tipo e tamanho.",
    scopes: "Sem custo e sem conta externa; contratar um antivírus completo é opcional.",
    owner: "Sócios",
    status: "ativo (varredura local)",
    lastSync: "Roda a cada envio; arquivo recusado é removido.",
    reconnect: "Nada a conectar; provedor externo só se os sócios contratarem.",
  },
  {
    id: "paperclip", name: "Paperclip (orquestração AI City, segurança)",
    provider: "paperclipai/paperclip (MIT)",
    purpose: "Referência de orquestração da AI City: organograma, metas, fila, orçamento, aprovações e custo por agente.",
    data: "Organograma, fila, orçamento e custo por agente como desenho; achados de revisão registrados por fase.",
    scopes: "Não substitui o sistema nem roda em produção sem revisão de segurança e aprovação dos sócios.",
    owner: "Sócios",
    status: "preparado, sem conexão",
    lastSync: "Só referência documentada; nenhum teste real rodando.",
    reconnect: "Revisão de segurança antes de qualquer teste real.",
  },
];
