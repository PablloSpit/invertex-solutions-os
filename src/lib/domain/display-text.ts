/**
 * Texto de tela: transforma valor interno em português legível.
 * Nada aqui muda o que é gravado; só o que a pessoa lê e digita.
 */

/** Valores internos de status, tipo, prioridade e canal. */
const DISPLAY_LABELS: Record<string, string> = {
  // Leads e buscas
  sem_interesse: "Sem interesse", nunca_abordar: "Nunca abordar",
  em_negociacao: "Em negociação", enviado: "Enviado",
  aguardando_aprovacao: "Aguardando aprovação",
  em_execucao: "Em execução", na_fila: "Na fila",
  // Propostas, contratos e projetos
  aguardando_criacao: "Aguardando criação", em_producao: "Em produção",
  em_revisao: "Em revisão", alteracao_solicitada: "Alteração solicitada",
  ajustes_solicitados: "Ajustes solicitados",
  aguardando_revisao_interna: "Aguardando revisão interna",
  substituida: "Substituída", substituido: "Substituído",
  // Financeiro
  estornado: "Estornado", estornada: "Estornada",
  reembolsado: "Reembolsado", chargeback: "Contestado no cartão",
  aguardando_conferencia: "Aguardando conferência",
  aguardando_vinculo: "Aguardando vínculo",
  aguardando_pagamento: "Aguardando pagamento",
  // Solicitações, chamados e tarefas
  em_analise: "Em análise", aguardando_informacoes: "Aguardando informações",
  aguardando_orcamento: "Aguardando orçamento", liberada: "Liberada",
  concluida: "Concluída", concluido: "Concluído",
  em_atendimento: "Em atendimento", em_andamento: "Em andamento",
  aguardando_cliente: "Aguardando cliente", nao_iniciada: "Não iniciada",
  nao_aplicavel: "Não se aplica", em_contato: "Em contato",
  correcao_entrega: "Correção de entrega", alteracao: "Alteração",
  novo_servico: "Novo serviço", conteudo: "Conteúdo",
  manutencao: "Manutenção", urgencia: "Urgência", duvida: "Dúvida",
  renovacao: "Renovação", expansao: "Expansão", indicacao: "Indicação",
  informacao: "Informação", aprovacao: "Aprovação",
  horario: "Horário", servico: "Serviço", video: "Vídeo",
  print_antes: "Print de antes", print_depois: "Print de depois",
  critica: "Crítica", media: "Média",
  // Catálogo de serviços
  projetos_completos: "Projetos completos", servicos_avulsos: "Serviços avulsos",
  urgencias: "Urgências", renovacoes: "Renovações",
  fixo: "Valor fixo", por_unidade: "Por unidade", por_hora: "Por hora",
  faixa_progressiva: "Por faixa de quantidade", recorrente: "Mensal",
  // Conexões, monitor e automações
  nao_conectado: "Não conectado", reconexao_necessaria: "Precisa reconectar",
  em_tratamento: "Em tratamento", falso_positivo: "Alarme falso",
  em_manutencao: "Em manutenção", indisponivel: "Fora do ar",
  com_erro: "Com erro", ignorado_duplicado: "Ignorado por repetição",
  pendente_configuracao: "Pendente de configuração",
  aguardando_autorizacao: "Aguardando autorização",
  aguardando_retry: "Vai tentar de novo", simulacao: "Simulação",
  "solicitacao.criada": "Nova solicitação",
  "orcamento.aprovado": "Orçamento aprovado",
  "execucao.liberada": "Execução liberada",
  "incidente.aberto": "Incidente aberto",
  "escopo.limite_proximo": "Limite do escopo próximo",
  // Otimização Google
  onboarding_pendente: "Onboarding pendente", aguardando_dados: "Aguardando dados",
  aguardando_acesso_google: "Aguardando acesso ao Google",
  auditoria_em_andamento: "Auditoria em andamento",
  otimizacao_em_andamento: "Otimização em andamento",
  relatorio_em_preparo: "Relatório em preparo",
  diagnostico: "Diagnóstico", textos_base: "Textos-base",
  relatorio_final: "Relatório final", relatorio_mensal: "Relatório mensal",
  // Origens e canais
  ga4: "Google Analytics", search_console: "Search Console",
  business_profile: "Perfil da Empresa",
  google_maps: "Google Maps", link_inteligente: "Link inteligente",
  meta_ads: "Meta Ads", google_ads: "Google Ads", whatsapp: "WhatsApp",
  email: "E-mail", sessao: "Sessão aberta", presencial: "Presencial",
  nao_autorizado: "Sem autorização", ip_bloqueado: "Endereço bloqueado",
  sem_convite: "Sem convite",
  // Valores gravados em inglês
  pending: "Pendente", accepted: "Aceito", revoked: "Revogado",
  expired: "Expirado", active: "Ativo", inactive: "Inativo",
  paused: "Pausado", archived: "Arquivado", suspended: "Suspenso",
  blocked: "Bloqueado", draft: "Rascunho", ready: "Pronto",
  queued: "Na fila", claimed: "Assumida", running: "Em andamento",
  done: "Concluída", partial: "Parcial", error: "Erro",
  cancelled: "Cancelada", conflict: "Conflito", success: "Concluído",
  failed: "Falhou", normal: "Normal",
  public: "Público", internal: "Interno", confidential: "Confidencial",
  created: "Criação", destination_changed: "Troca de destino",
  status_changed: "Mudança de status",
};

/**
 * Rótulo de um valor interno. Desconhecido em formato de código perde o
 * sublinhado e ganha maiúscula; texto comum passa sem mudança.
 */
export function displayLabel(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  const text = String(value);
  if (Object.hasOwn(DISPLAY_LABELS, text)) return DISPLAY_LABELS[text];
  if (!/^[a-z0-9]+([_.][a-z0-9]+)*$/.test(text)) return text;
  const words = text.replace(/[_.]/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const ERROR_PATTERNS: [RegExp, string][] = [
  [/failed to fetch|networkerror|load failed|fetch failed/i,
    "Sem conexão com o sistema. Confira sua internet e tente de novo."],
  [/jwt|refresh token|session (missing|expired)/i,
    "Sua sessão expirou. Entre de novo para continuar."],
  [/permission denied|row-level security|not authorized/i,
    "Você não tem permissão para esta ação."],
  [/duplicate key/i, "Este registro já existe."],
  [/\bmigration\b|schema cache|relation ".*" does not exist/i,
    "Esta função ainda não está disponível. Avise o administrador."],
  [/violates .*constraint|invalid input syntax|null value in column|column .* does not exist|function .* does not exist|PGRST\d+|unexpected token|syntax error|statement timeout|internal server error/i,
    "Não foi possível concluir. Confira os dados e tente de novo."],
];

/** Troca erro técnico por aviso em português; aviso já legível fica igual. */
export function friendlyError(message: string): string {
  return ERROR_PATTERNS.find(([pattern]) => pattern.test(message))?.[1] ?? message;
}

/**
 * Lê valor em reais como a pessoa digita: "1500", "1.500", "1500,50",
 * "1.500,50", "1500.50" ou "R$ 1.500". Vazio ou inválido vira null.
 */
export function parseReais(value: string): number | null {
  const clean = value.replace(/^\s*R\$/i, "").replace(/\s/g, "");
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(clean)) {
    return Number(clean.replace(/\./g, "").replace(",", "."));
  }
  if (/^\d+([.,]\d{1,2})?$/.test(clean)) return Number(clean.replace(",", "."));
  return null;
}

/** Reais digitados para centavos inteiros; inválido vira null. */
export function reaisToCents(value: string): number | null {
  const reais = parseReais(value);
  return reais === null ? null : Math.round(reais * 100);
}

/** Valor gravado de volta ao campo, com vírgula: 297.5 vira "297,50". */
export function reaisInput(value: number | null | undefined): string {
  if (value === null || value === undefined) return "";
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(".", ",");
}
