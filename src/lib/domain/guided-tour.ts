import { NAV_GROUPS } from "../navigation.ts";

/**
 * Guia completo do sistema (pedido do Pabllo em 26/12/2026): um passo
 * para cada aba do menu, na ordem em que o menu aparece, navegando para
 * a tela de verdade ao avançar. Texto curto e direto, sem promessa que
 * o sistema não cumpre. Se uma aba nova entrar no menu sem texto aqui,
 * o teste do tour acusa — guia incompleto não passa.
 */
export type TourStep = {
  /** Rota da tela; null no passo de abertura e no de encerramento. */
  href: string | null;
  group: string;
  title: string;
  text: string;
};

/** Texto de cada aba, chaveado pelo href do menu. */
export const TOUR_TEXT_BY_HREF: Record<string, string> = {
  "/dashboard":
    "Vendas e caixa num lugar só: valor vendido, ticket médio, recebido e a receber, quem mais vendeu e o que mais vendeu. Troque o período e a moeda no topo.",
  "/hoje":
    "Comece o dia aqui: resumo do dia com meta de contatos, follow-ups vencidos e de hoje e quem aguarda retorno. A gestão do lead fica em Leads e CRM.",
  "/notificacoes":
    "Todos os avisos do sistema: lote pronto para aprovar, cliente respondeu, cobrança vencendo, venda nova e estoque acabando.",
  "/ai-city":
    "Os dois prédios da empresa em 3D: cada sala mostra os números reais da área e abre a aba certa. A cidade só consulta, não aprova nem envia nada.",
  "/invertex-ai-hub":
    "Central de inteligência artificial: conecte provedores, escolha modelos gratuitos ou pagos, defina prioridade e fallback e acompanhe uso e custos reais.",
  "/buscar":
    "Crie a lista por país, cidade, nicho e fonte (Maps, Instagram, Threads, Facebook e Google). O lote volta aguardando a sua aprovação — nada é enviado sozinho.",
  "/nfc-buscar":
    "Busca no Brasil inteiro por comércios para oferecer a plaquinha NFC de avaliação no Google.",
  "/otimizacao-buscar":
    "Encontra perfis do Google precários, que são os candidatos certos para vender a Otimização Google.",
  "/proximo-lead":
    "Rota presencial: comércios perto de você no mapa, script focado em NFC e botão para abrir a rota no Waze.",
  "/espiao-ticket":
    "Ofertas low ticket validadas: anúncios ativos há 15 dias ou mais, preço conferido, favoritos com alerta de escala e ranking de nichos.",
  "/leads":
    "O CRM: pipeline de leads, ficha completa com nota e presença online, mensagem pronta no idioma do país, scripts de objeção e aprovação do lote.",
  "/clientes":
    "A carteira única de clientes, com histórico e tudo que já foi vendido para cada um.",
  "/propostas":
    "Propostas e orçamentos enviados, com status de cada negociação.",
  "/contratos":
    "Gere o contrato e registre o pagamento (Pix, Cakto ou Infinity Pay). Contrato fechado vira venda no Dashboard; a assinatura fica na aba seguinte.",
  "/assinatura-contratos":
    "Assinatura de contratos: gere o link único de 15 minutos e mande para o cliente. Ele lê as cláusulas, desenha a assinatura, marca os aceites, finaliza e baixa o contrato assinado em PDF. O link expira sem assinar e morre depois de assinar.",
  "/links":
    "Os links de pagamento da sua Cakto, por produto e valor: um toque copia e você manda para o cliente. Cada sócio vê só os próprios links.",
  "/cobrancas":
    "Lembrete da mensalidade 30 dias depois da venda: contato do cliente, mensagem pronta no WhatsApp já com o link e aviso no celular e no computador.",
  "/whatsapp-auto":
    "Funcionário de WhatsApp no seu número: conversas com resumo e temperatura, fila de aprovação do piloto, banco de áudios seus e configurações. Cada sócio vê só as próprias conversas; o QR Code de conexão entra na próxima etapa.",
  "/onboarding":
    "Coleta de dados e primeiros passos de cada cliente novo, para começar o projeto sem retrabalho.",
  "/tarefas":
    "Agenda e tarefas da operação, com prazo e responsável por cada uma.",
  "/aprovacoes":
    "Entregas em revisão aguardando aprovação antes de ir para o cliente.",
  "/atendimento":
    "Chamados e pós-venda: o que o cliente pediu depois da entrega, com acompanhamento.",
  "/otimizacao-google":
    "A operação do Perfil da Empresa no Google: onboarding, mensalidade e acesso só pelo gerenciador — nunca a senha do cliente.",
  "/studio":
    "Onde nascem os sites, mini apps e o link inteligente: demonstrativo a Muse cria, site final de cliente o Claude Code executa com as skills e o comando oficial. Você aprova o preview antes de mandar para o cliente.",
  "/referencias-cliente": "Referências buscadas após o pagamento: aprove ou reprove cada uma ou tudo; aprovado inicia o Studio.",
  "/projetos":
    "Projetos em andamento e entregas, com prazo e etapa de cada um.",
  "/comercio-fideliza":
    "Fidelidade digital do comércio: cartão na carteira do celular do cliente, pontos, resgate e inscrição por QR ou NFC.",
  "/portal-clientes":
    "Portal do Cliente: acesso automático na venda/contrato, aba Enviar acesso para enviar ou reenviar o link com senha provisória, e liberações do que cada cliente pode ver.",
  "/documentos":
    "Documentos e cofre: arquivos e acessos importantes guardados num lugar só.",
  "/nfc-qr":
    "Placas NFC e QR dinâmico: cadastre a placa e troque o destino dela quando quiser, sem trocar a placa.",
  "/reviews":
    "Avaliações do Google dos clientes, só as autorizadas, para acompanhar e responder.",
  "/sites-dominios":
    "Sites e domínios sob cuidado, com aviso antes do vencimento. Incidentes ficam no InVertex Monitor.",
  "/pendencias":
    "Pendências: só o que espera decisão, pagamento, conferência ou tratamento, num lugar só.",
  "/solicitacoes":
    "Pedidos e alterações que o cliente solicita depois da entrega, organizados por cliente.",
  "/escopo":
    "Escopo contratado: o que foi vendido, quanto já foi consumido e o saldo que resta.",
  "/aprovacoes-formais":
    "Aprovação formal por link, com evidência registrada de quem aprovou e quando.",
  "/orcamentos":
    "Calculadora de orçamentos com o catálogo e os preços oficiais, para montar o valor sem conta de cabeça.",
  "/quoteflow":
    "QuoteFlow: orçamento com link para o cliente aprovar ou recusar, follow-up, PDF e conversão em contrato e projeto.",
  "/cakto-infinity":
    "Cakto e Infinity: pagamentos da Cakto automáticos e Infinity Pay manual, separados e conciliados.",
  "/monitor":
    "InVertex Monitor: incidentes e certificado SSL dos sites monitorados, com alerta quando algo cai.",
  "/google-connect":
    "Google Connect: conexões Google somente leitura (Agenda, Analytics, Search Console, Ads e Perfil da Empresa).",
  "/regras-automacao":
    "Regras de automação: gatilho e ações que você configura e ativa. Nada roda sem você ligar.",
  "/financeiro":
    "Financeiro completo: recebido, a receber, parcelas, assinaturas, custos e divisão de lucro. O resumo de vendas fica no Dashboard.",
  "/estoque":
    "Estoque de placas NFC e produtos, com baixa automática quando a venda acontece.",
  "/radar":
    "Oportunidades explicáveis: o sistema aponta onde vale atacar e mostra o porquê de cada nota.",
  "/checkup":
    "Check-up rápido da presença digital de um comércio, com score para usar na abordagem.",
  "/relatorios":
    "Relatórios dos dados do sistema, com exportação para conferir fora da tela.",
  "/automacoes":
    "Regras fixas A–I do sistema, com simulação e histórico. Monitoramento fica no InVertex Monitor.",
  "/intelligence":
    "Intelligence: consulta aos dados do sistema e ao Diagnóstico Digital para decidir com número, não com achismo.",
  "/diagnosticos/novo":
    "Novo Diagnóstico Digital: análise em etapas da presença online do comércio, gerando o PDF executivo.",
  "/diagnosticos":
    "Diagnósticos salvos, com histórico e status de cada análise feita.",
  "/diagnosticos/modelos":
    "Modelos de análise: os checklists por canal usados em cada diagnóstico.",
  "/diagnosticos/relatorios":
    "Biblioteca de relatórios: os PDFs de diagnóstico já gerados, prontos para baixar e mandar.",
  "/diagnosticos/configuracoes":
    "Configurações do diagnóstico: contatos e critérios do score.",
  "/marketing":
    "Marketing: campanhas e criativos organizados por cliente e objetivo.",
  "/social-media-hub":
    "Social Media Hub: contas próprias e serviço Social Media / Makers para clientes, separados por sócio, com pacotes, captação, banco do cliente, radar, padrões, calendário, publicação aprovada, relatório e IA por função.",
  "/conhecimento":
    "Base de conhecimento: procedimentos internos e padrões da InVertex para consultar rápido.",
  "/usuarios":
    "Usuários, convites e papéis de acesso. É aqui também que ficam as Conexões IA: a função de cada IA da equipe.",
  "/auditoria":
    "Auditoria: o registro de atividades do sistema — quem fez o quê e quando.",
  "/configuracoes":
    "Configurações: preços oficiais, os links da sua Cakto, notificações no celular e no computador e as integrações.",
};

/**
 * Passos do guia na ordem do menu. `visibleHrefs` filtra pelas abas que
 * a pessoa pode ver (permissão); sem filtro, entra o menu inteiro.
 */
export function buildTourSteps(visibleHrefs?: readonly string[]): TourStep[] {
  const visible = visibleHrefs ? new Set(visibleHrefs) : null;
  const steps: TourStep[] = [
    {
      href: null,
      group: "Guia completo",
      title: "Guia completo do sistema",
      text: "Vou te mostrar cada aba do menu, uma por uma, abrindo a tela de verdade. Use Próximo e Voltar para navegar, ou Pular tour para sair quando quiser. Você pode reabrir este guia no botão de interrogação, no topo.",
    },
  ];
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (visible && !visible.has(item.href)) continue;
      steps.push({
        href: item.href,
        group: group.label,
        title: item.label,
        text: TOUR_TEXT_BY_HREF[item.href] ?? item.hint,
      });
    }
  }
  steps.push({
    href: null,
    group: "Guia completo",
    title: "Pronto, você viu tudo",
    text: "Esse é o sistema inteiro. No dia a dia, o caminho é: Buscar, aprovar o lote, chamar pelo Leads, fechar no Contrato e cobrar pela tela Cobranças. Qualquer dúvida, o botão de interrogação reabre este guia.",
  });
  return steps;
}
