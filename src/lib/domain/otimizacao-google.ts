/**
 * Otimização Google — central operacional do serviço de Otimização do
 * Perfil da Empresa no Google (especificação V1 de Pabllo, 2026-12-17),
 * interligada ao sistema inteiro: Otimização Buscar (lead interessado/
 * fechado cai aqui), Contratos/Financeiro, Dashboard e planilhas cérebro
 * (jobs de sincronização). Inclui, a pedido de Pabllo, a otimização
 * mensal recorrente e a pasta própria de cada cliente no Drive.
 *
 * Regras inegociáveis da especificação: nunca pedir/guardar senha do
 * cliente (acesso só por convite de gerenciador), nunca prometer posição
 * no Google, nunca avaliação falsa, nome comercial fiel ao real e textos
 * gerados somente de dados reais informados.
 */

export const OTIMIZACAO_SERVICE_NAME = "Otimização do Perfil da Empresa no Google";

/** Status do projeto (especificação 7.4) + entrada pelo interesse. */
export const OTIMIZACAO_PROJECT_STATUSES = [
  "interessado",
  "aguardando_pagamento",
  "onboarding_pendente",
  "aguardando_dados",
  "aguardando_acesso_google",
  "auditoria_em_andamento",
  "otimizacao_em_andamento",
  "aguardando_aprovacao",
  "relatorio_em_preparo",
  "entregue",
  "concluido",
  "pausado",
  "cancelado",
] as const;
export type OtimizacaoProjectStatus = (typeof OTIMIZACAO_PROJECT_STATUSES)[number];

export const OTIMIZACAO_STATUS_LABELS: Record<string, string> = {
  interessado: "Interessado (diagnóstico/proposta)",
  aguardando_pagamento: "Aguardando pagamento",
  onboarding_pendente: "Onboarding pendente",
  aguardando_dados: "Aguardando dados",
  aguardando_acesso_google: "Aguardando acesso Google",
  auditoria_em_andamento: "Auditoria em andamento",
  otimizacao_em_andamento: "Otimização em andamento",
  aguardando_aprovacao: "Aguardando aprovação",
  relatorio_em_preparo: "Relatório em preparo",
  entregue: "Entregue",
  concluido: "Concluído",
  pausado: "Pausado",
  cancelado: "Cancelado",
};

export const OTIMIZACAO_PAYMENT_STATUSES = [
  "pendente", "parcial", "pago", "vencido", "reembolsado",
] as const;
export const OTIMIZACAO_PAYMENT_LABELS: Record<string, string> = {
  pendente: "Pendente", parcial: "Parcial", pago: "Pago",
  vencido: "Vencido", reembolsado: "Reembolsado",
};

export const OTIMIZACAO_TASK_STATUSES = [
  "nao_iniciada", "aguardando_cliente", "em_andamento", "em_revisao",
  "concluida", "nao_aplicavel", "bloqueada",
] as const;
export const OTIMIZACAO_TASK_LABELS: Record<string, string> = {
  nao_iniciada: "Não iniciada",
  aguardando_cliente: "Aguardando cliente",
  em_andamento: "Em andamento",
  em_revisao: "Em revisão",
  concluida: "Concluída",
  nao_aplicavel: "Não aplicável",
  bloqueada: "Bloqueada",
};

export const OTIMIZACAO_ACCESS_STATUSES = [
  "pendente", "solicitado", "confirmado", "problema_propriedade",
] as const;
export const OTIMIZACAO_ACCESS_LABELS: Record<string, string> = {
  pendente: "Pendente",
  solicitado: "Solicitado ao cliente",
  confirmado: "Acesso confirmado",
  problema_propriedade: "Problema de propriedade",
};

/** Pasta do cliente no Drive (especificação 6): CL-0001 | Empresa | Cidade. */
export function driveFolderName(code: string, companyName: string, city?: string | null): string {
  const clean = (value: string) => value.replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim();
  return [clean(code), clean(companyName), city ? clean(city) : ""].filter(Boolean).join(" | ");
}

export const DRIVE_SUBFOLDERS = [
  { key: "01_formulario_dados", label: "01 - FORMULARIO E DADOS" },
  { key: "02_auditoria_inicial", label: "02 - AUDITORIA INICIAL" },
  { key: "03_fotos_originais", label: "03 - FOTOS ORIGINAIS" },
  { key: "04_fotos_tratadas", label: "04 - FOTOS TRATADAS" },
  { key: "05_otimizacao_textos", label: "05 - OTIMIZACAO E TEXTOS" },
  { key: "06_relatorio_final", label: "06 - RELATORIO FINAL" },
  { key: "07_financeiro", label: "07 - FINANCEIRO" },
] as const;

/** Raiz criada no Drive do Pabllo (IDs/links ficam fora do repositório). */
export const DRIVE_ROOT_FOLDERS = [
  "01 - CLIENTES ATIVOS",
  "02 - CLIENTES CONCLUIDOS",
  "03 - MODELOS",
  "04 - RELATORIOS GERAIS",
  "05 - BACKUP E EXPORTACOES",
] as const;

// ---------------------------------------------------------- onboarding A–F
export type OnboardingFieldType = "text" | "textarea" | "select" | "url" | "tel" | "email";
export interface OnboardingField {
  key: string;
  label: string;
  type: OnboardingFieldType;
  options?: string[];
  required?: boolean;
  hint?: string;
}
export interface OnboardingSection {
  key: string;
  title: string;
  fields: OnboardingField[];
}

const SIM_NAO = ["Sim", "Não"];
const SIM_NAO_NAOSEI = ["Sim", "Não", "Não sei"];

/** Formulário de onboarding pós-venda completo (especificação 8.2, A–F). */
export const ONBOARDING_SECTIONS: OnboardingSection[] = [
  {
    key: "a_empresa",
    title: "A — Dados da empresa",
    fields: [
      { key: "nome_comercial_exato", label: "Nome comercial exato (como está na fachada)", type: "text", required: true },
      { key: "razao_social", label: "Razão social (opcional)", type: "text" },
      { key: "cnpj", label: "CNPJ (opcional)", type: "text" },
      { key: "responsavel", label: "Nome do responsável", type: "text", required: true },
      { key: "cargo", label: "Cargo/função do responsável", type: "text" },
      { key: "whatsapp", label: "WhatsApp", type: "tel", required: true },
      { key: "email", label: "E-mail", type: "email" },
      { key: "endereco_completo", label: "Endereço completo e CEP (se recebe clientes no local)", type: "textarea" },
      { key: "ponto_referencia", label: "Ponto de referência", type: "text" },
      {
        key: "tipo_atendimento", label: "A empresa atende…", type: "select", required: true,
        options: ["No local", "Na área do cliente (vai até o cliente)", "Ambos"],
      },
      { key: "regioes_atendidas", label: "Cidades, bairros e regiões atendidas", type: "textarea" },
      { key: "link_maps", label: "Link atual do Perfil da Empresa no Google Maps", type: "url" },
      { key: "site", label: "Site", type: "url" },
      { key: "instagram", label: "Instagram", type: "text" },
      { key: "facebook", label: "Facebook", type: "text" },
      { key: "catalogo_cardapio", label: "Catálogo/cardápio (link)", type: "url" },
      { key: "agendamento", label: "Link de agendamento", type: "url" },
    ],
  },
  {
    key: "b_funcionamento",
    title: "B — Funcionamento",
    fields: [
      { key: "horarios", label: "Dias e horários de atendimento", type: "textarea", required: true, hint: "Ex.: seg a sex 8h–18h, sáb 8h–12h" },
      { key: "horario_almoco", label: "Horário de almoço (se fecha)", type: "text" },
      { key: "por_agendamento", label: "Atendimento por agendamento?", type: "select", options: ["Sim", "Não", "Com e sem agendamento"] },
      { key: "horarios_especiais", label: "Horários especiais e feriados", type: "textarea" },
      { key: "formas_pagamento", label: "Formas de pagamento aceitas", type: "text", hint: "Pix, cartão, dinheiro…" },
    ],
  },
  {
    key: "c_servicos",
    title: "C — Serviços e posicionamento",
    fields: [
      { key: "servicos_lista", label: "Lista completa dos serviços (um por linha)", type: "textarea", required: true },
      { key: "servico_principal", label: "Serviço principal / mais lucrativo", type: "text", required: true },
      { key: "precos", label: "Preços ou valores “a partir de” (se quiser divulgar)", type: "textarea" },
      { key: "diferenciais", label: "Diferenciais reais da empresa", type: "textarea" },
      { key: "marcas_produtos", label: "Marcas/produtos utilizados (se relevantes)", type: "textarea" },
      { key: "cliente_ideal", label: "Cliente ideal", type: "textarea" },
      { key: "perguntas_frequentes", label: "Perguntas frequentes dos clientes", type: "textarea" },
      { key: "garantias_certificacoes", label: "Garantias, certificações ou autorizações", type: "textarea" },
    ],
  },
  {
    key: "d_concorrencia",
    title: "D — Concorrência e objetivo",
    fields: [
      { key: "concorrentes", label: "3 concorrentes locais (se conhecer)", type: "textarea" },
      { key: "busca_desejada", label: "Em qual busca quer aparecer melhor?", type: "text", hint: "Ex.: barbearia no Jardim Satélite" },
      {
        key: "objetivo_principal", label: "Principal objetivo da otimização", type: "select", required: true,
        options: ["Mais ligações", "Mais WhatsApp", "Mais orçamentos", "Mais agendamentos", "Mais visitas na loja"],
      },
    ],
  },
  {
    key: "e_fotos",
    title: "E — Fotos e conteúdo",
    fields: [
      { key: "link_fotos_videos", label: "Link da pasta com logo, fotos e vídeos reais", type: "url" },
      { key: "autoriza_imagens", label: "Autoriza o uso das imagens no Perfil da Empresa no Google?", type: "select", options: SIM_NAO, required: true },
      { key: "precisa_captacao", label: "Precisa de captação de fotos?", type: "select", options: ["Sim", "Não", "Quero orçamento"] },
      { key: "fotos_restricoes", label: "Observações sobre fotos que não podem ser usadas", type: "textarea" },
    ],
  },
  {
    key: "f_acesso",
    title: "F — Acesso e autorização",
    fields: [
      { key: "perfil_verificado", label: "O perfil já está verificado?", type: "select", options: SIM_NAO_NAOSEI, required: true },
      { key: "tem_acesso_perfil", label: "Você tem acesso ao perfil atual?", type: "select", options: SIM_NAO_NAOSEI, required: true },
      { key: "email_proprietario", label: "E-mail da conta proprietária (se quiser informar — nunca a senha)", type: "email" },
      { key: "confirma_gerenciador", label: "Confirma que adicionará nossa conta como gerenciador do perfil?", type: "select", options: SIM_NAO, required: true },
      {
        key: "autoriza_edicao", label: "Autoriza editar dados, categorias, serviços, fotos e informações do perfil (com revisão quando necessário)?",
        type: "select", options: SIM_NAO, required: true,
      },
      {
        key: "declaracao_veracidade",
        label: "Declara que todas as informações e imagens fornecidas são verdadeiras e autorizadas?",
        type: "select", options: SIM_NAO, required: true,
      },
    ],
  },
];

export const ONBOARDING_FIELDS: OnboardingField[] =
  ONBOARDING_SECTIONS.flatMap((section) => section.fields);

export type OnboardingAnswers = Record<string, string>;

const filled = (value: unknown) => typeof value === "string" && value.trim() !== "";

/** Completude do onboarding: % dos campos obrigatórios + cobertura geral. */
export function onboardingCompleteness(answers: OnboardingAnswers | null | undefined): {
  percent: number;
  requiredPercent: number;
  missingRequired: OnboardingField[];
  missing: OnboardingField[];
} {
  const data = answers ?? {};
  const missing = ONBOARDING_FIELDS.filter((field) => !filled(data[field.key]));
  const required = ONBOARDING_FIELDS.filter((field) => field.required);
  const missingRequired = required.filter((field) => !filled(data[field.key]));
  const percent = ONBOARDING_FIELDS.length
    ? Math.round(((ONBOARDING_FIELDS.length - missing.length) / ONBOARDING_FIELDS.length) * 100)
    : 0;
  const requiredPercent = required.length
    ? Math.round(((required.length - missingRequired.length) / required.length) * 100)
    : 100;
  return { percent, requiredPercent, missingRequired, missing };
}

/** Status após onboarding: completo libera acesso/auditoria (automação 3). */
export function statusAfterOnboarding(
  answers: OnboardingAnswers,
  accessConfirmed: boolean,
  currentStatus: string,
): OtimizacaoProjectStatus {
  const { missingRequired } = onboardingCompleteness(answers);
  if (missingRequired.length > 0) return "aguardando_dados";
  if (["entregue", "concluido", "cancelado", "pausado"].includes(currentStatus)) {
    return currentStatus as OtimizacaoProjectStatus;
  }
  return accessConfirmed ? "auditoria_em_andamento" : "aguardando_acesso_google";
}

// --------------------------------------------------------------- auditoria
export interface AuditCriterion { key: string; label: string; weight: number }

/** Critérios da auditoria estruturada (especificação 7.7). */
export const AUDIT_CRITERIA: AuditCriterion[] = [
  { key: "perfil_encontrado", label: "Perfil encontrado e é o perfil correto", weight: 6 },
  { key: "perfil_verificado", label: "Perfil verificado", weight: 6 },
  { key: "nome_correto", label: "Nome comercial correto (fiel à fachada/marca)", weight: 6 },
  { key: "categoria_principal", label: "Categoria principal adequada e específica", weight: 8 },
  { key: "categorias_secundarias", label: "Categorias secundárias adequadas", weight: 4 },
  { key: "endereco_area", label: "Endereço/área de atendimento correto", weight: 6 },
  { key: "horario_completo", label: "Horário completo (incl. especiais)", weight: 6 },
  { key: "telefone_correto", label: "Telefone/WhatsApp correto", weight: 6 },
  { key: "links_corretos", label: "Links de site/WhatsApp/agendamento corretos", weight: 5 },
  { key: "descricao_adequada", label: "Descrição presente e adequada", weight: 6 },
  { key: "servicos_cadastrados", label: "Serviços cadastrados", weight: 6 },
  { key: "produtos_cardapio", label: "Produtos/cardápio cadastrados (quando aplicável)", weight: 4 },
  { key: "atributos", label: "Atributos configurados", weight: 4 },
  { key: "foto_capa", label: "Foto de capa presente e boa", weight: 5 },
  { key: "logo_presente", label: "Logo presente", weight: 4 },
  { key: "fotos_recentes", label: "Fotos recentes e reais do estabelecimento", weight: 6 },
  { key: "respostas_avaliacoes", label: "Avaliações respondidas", weight: 5 },
  { key: "posts_recentes", label: "Posts recentes (quando aplicável)", weight: 3 },
  { key: "sem_duplicidade", label: "Sem duplicidade de perfil", weight: 4 },
];

export type AuditAnswer = "ok" | "parcial" | "nao" | "nao_aplicavel" | "";
export const AUDIT_ANSWER_LABELS: Record<string, string> = {
  ok: "OK", parcial: "Parcial", nao: "Não / problema",
  nao_aplicavel: "Não aplicável", "": "Não avaliado",
};

/** Nota interna 0–100 ponderada; não avaliado não pontua nem penaliza o denominador? Penaliza: auditoria incompleta não infla nota. */
export function auditScore(criteria: Record<string, string> | null | undefined): number {
  const data = criteria ?? {};
  let earned = 0;
  let total = 0;
  for (const criterion of AUDIT_CRITERIA) {
    const answer = data[criterion.key] ?? "";
    if (answer === "nao_aplicavel") continue;
    total += criterion.weight;
    if (answer === "ok") earned += criterion.weight;
    else if (answer === "parcial") earned += criterion.weight / 2;
  }
  if (total === 0) return 0;
  return Math.round((earned / total) * 100);
}

/** Prioridades automáticas a partir do que está "não" na auditoria. */
export function auditPriorities(criteria: Record<string, string> | null | undefined): {
  critica: string[]; alta: string[]; media: string[];
} {
  const data = criteria ?? {};
  const critica: string[] = [];
  const alta: string[] = [];
  const media: string[] = [];
  const criticalKeys = new Set([
    "perfil_encontrado", "perfil_verificado", "nome_correto",
    "categoria_principal", "telefone_correto", "endereco_area", "sem_duplicidade",
  ]);
  for (const criterion of AUDIT_CRITERIA) {
    const answer = data[criterion.key] ?? "";
    if (answer === "nao") {
      (criticalKeys.has(criterion.key) ? critica : alta).push(criterion.label);
    } else if (answer === "parcial") {
      media.push(criterion.label);
    }
  }
  return { critica, alta, media };
}

// --------------------------------------------------------------- checklist
export interface ChecklistStage { key: string; title: string; tasks: { key: string; label: string }[] }

/** Checklist real das 6 etapas (especificação 9). */
export const OTIMIZACAO_CHECKLIST: ChecklistStage[] = [
  {
    key: "preparacao", title: "Etapa 1 — Preparação",
    tasks: [
      { key: "prep_pagamento", label: "Confirmar pagamento ou autorização de início" },
      { key: "prep_ficha", label: "Criar ID e ficha do cliente" },
      { key: "prep_pasta_drive", label: "Criar pasta do cliente no Drive (7 subpastas)" },
      { key: "prep_enviar_onboarding", label: "Enviar formulário de onboarding" },
      { key: "prep_validar_onboarding", label: "Validar se o onboarding foi preenchido por completo" },
      { key: "prep_solicitar_faltantes", label: "Solicitar dados ou fotos faltantes" },
      { key: "prep_acesso_gerente", label: "Confirmar acesso de gerenciador ao perfil Google" },
      { key: "prep_metricas_base", label: "Registrar linha de base das métricas disponíveis" },
    ],
  },
  {
    key: "auditoria", title: "Etapa 2 — Auditoria",
    tasks: [
      { key: "aud_perfil_correto", label: "Confirmar se o perfil existe e é o perfil correto" },
      { key: "aud_duplicidades", label: "Verificar duplicidades" },
      { key: "aud_nome", label: "Verificar nome comercial conforme fachada/marca oficial" },
      { key: "aud_categoria", label: "Analisar categoria atual" },
      { key: "aud_endereco_area", label: "Analisar endereço ou área de atendimento" },
      { key: "aud_horario", label: "Analisar horário e horários especiais" },
      { key: "aud_contatos_links", label: "Analisar telefone, site, WhatsApp e agendamento" },
      { key: "aud_descricao", label: "Analisar descrição" },
      { key: "aud_servicos_produtos", label: "Analisar serviços e produtos" },
      { key: "aud_atributos", label: "Analisar atributos disponíveis" },
      { key: "aud_fotos", label: "Analisar fotos, logo e capa" },
      { key: "aud_avaliacoes", label: "Analisar avaliações e respostas" },
      { key: "aud_concorrentes", label: "Analisar 3 concorrentes locais" },
      { key: "aud_prioridades", label: "Registrar prioridades (crítica/alta/média/baixa)" },
    ],
  },
  {
    key: "informacoes", title: "Etapa 3 — Otimização de informações",
    tasks: [
      { key: "info_nome", label: "Corrigir nome comercial (só se diferente do nome real)" },
      { key: "info_categoria_principal", label: "Definir categoria principal mais específica e verdadeira" },
      { key: "info_categorias_secundarias", label: "Definir categorias secundárias relevantes" },
      { key: "info_endereco_contatos", label: "Corrigir endereço, CEP, pino do mapa, telefone e links" },
      { key: "info_area_atendimento", label: "Configurar área de atendimento (se vai até o cliente)" },
      { key: "info_horarios", label: "Configurar dias, horários e horários especiais" },
      { key: "info_descricao", label: "Criar descrição comercial clara, fiel e localmente relevante" },
      { key: "info_servicos", label: "Cadastrar serviços com títulos claros, descrição e preço quando aplicável" },
      { key: "info_produtos", label: "Cadastrar produtos/cardápio quando aplicável" },
      { key: "info_atributos", label: "Configurar atributos elegíveis do nicho" },
      { key: "info_links", label: "Inserir links de site, WhatsApp ou agendamento" },
    ],
  },
  {
    key: "visual", title: "Etapa 4 — Otimização visual",
    tasks: [
      { key: "vis_logo", label: "Inserir logo correto" },
      { key: "vis_capa", label: "Inserir foto de capa adequada" },
      { key: "vis_fotos_reais", label: "Inserir fotos reais de fachada, ambiente, equipe, produtos e serviços" },
      { key: "vis_organizar_arquivos", label: "Nomear e organizar arquivos internos antes do envio" },
      { key: "vis_qualidade", label: "Verificar qualidade, enquadramento e coerência das imagens" },
      { key: "vis_sem_ia", label: "Confirmar: nenhuma imagem de IA/banco fingindo ser o estabelecimento" },
    ],
  },
  {
    key: "confianca", title: "Etapa 5 — Confiança e conversão",
    tasks: [
      { key: "conf_link_avaliacao", label: "Criar link direto de avaliação do Google" },
      { key: "conf_qr_avaliacao", label: "Criar QR Code de avaliação (se no escopo contratado)" },
      { key: "conf_orientacao_avaliacoes", label: "Criar orientação para solicitar avaliações reais" },
      { key: "conf_respostas_modelo", label: "Preparar respostas-modelo (positivas, neutras e negativas)" },
      { key: "conf_sem_avaliacao_falsa", label: "Registrar que avaliações falsas/incentivadas são proibidas" },
      { key: "conf_links_rastreaveis", label: "Criar links rastreáveis para site/WhatsApp quando possível" },
    ],
  },
  {
    key: "entrega", title: "Etapa 6 — Revisão e entrega",
    tasks: [
      { key: "ent_revisar_campos", label: "Revisar todos os campos alterados" },
      { key: "ent_sem_inventado", label: "Confirmar que nenhuma informação inventada foi publicada" },
      { key: "ent_reflete_real", label: "Confirmar que categorias, serviços e horários refletem a operação real" },
      { key: "ent_antes_depois", label: "Fazer capturas de tela do antes/depois quando possível" },
      { key: "ent_relatorio", label: "Gerar relatório final" },
      { key: "ent_enviar_relatorio", label: "Enviar relatório ao cliente" },
      { key: "ent_data_entrega", label: "Registrar data de entrega" },
      { key: "ent_avaliacao_servico", label: "Solicitar avaliação do próprio serviço" },
      { key: "ent_concluir", label: "Mover projeto para Concluído (pasta para CLIENTES CONCLUIDOS)" },
    ],
  },
];

export const OTIMIZACAO_CHECKLIST_TASKS = OTIMIZACAO_CHECKLIST.flatMap((stage) =>
  stage.tasks.map((task) => ({ stage: stage.key, stageTitle: stage.title, ...task })));

export function checklistProgress(
  items: { item_key: string; status: string }[],
): { done: number; total: number; percent: number; pending: string[] } {
  const byKey = new Map(items.map((item) => [item.item_key, item.status]));
  const done = OTIMIZACAO_CHECKLIST_TASKS.filter((task) =>
    ["concluida", "nao_aplicavel"].includes(byKey.get(task.key) ?? "")).length;
  const pending = OTIMIZACAO_CHECKLIST_TASKS
    .filter((task) => !["concluida", "nao_aplicavel"].includes(byKey.get(task.key) ?? ""))
    .map((task) => task.label);
  const total = OTIMIZACAO_CHECKLIST_TASKS.length;
  return { done, total, percent: total ? Math.round((done / total) * 100) : 0, pending };
}

// ------------------------------------------------- mensal recorrente
/** Tarefas do plano mensal de otimização recorrente (pedido de Pabllo). */
export const MONTHLY_TASKS = [
  { key: "mensal_post", label: "Publicar post/novidade do mês no perfil" },
  { key: "mensal_avaliacoes", label: "Responder avaliações novas do mês" },
  { key: "mensal_conferir_info", label: "Conferir horários, telefone, links e informações" },
  { key: "mensal_fotos", label: "Adicionar fotos reais novas (se o cliente enviar)" },
  { key: "mensal_servicos", label: "Revisar serviços/preços cadastrados" },
  { key: "mensal_concorrentes", label: "Conferir concorrentes locais" },
  { key: "mensal_metricas", label: "Registrar métricas do mês (nota, avaliações, fotos)" },
  { key: "mensal_relatorio", label: "Enviar resumo mensal curto ao cliente" },
  { key: "mensal_cobranca", label: "Conferir cobrança do mês" },
] as const;

export const MONTHLY_PLAN_STATUSES = ["inativo", "ativo", "pausado", "cancelado"] as const;
export const MONTHLY_PLAN_LABELS: Record<string, string> = {
  inativo: "Sem plano mensal", ativo: "Plano mensal ativo",
  pausado: "Plano mensal pausado", cancelado: "Plano mensal cancelado",
};

/** Período YYYY-MM no fuso de São Paulo. */
export function currentPeriod(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit",
  }).format(now);
  return parts.slice(0, 7);
}

export function periodLabel(period: string): string {
  const [year, month] = period.split("-").map(Number);
  if (!year || !month) return period;
  return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, 1)));
}

// ------------------------------------------------- snapshot do lead
export interface ProfileSnapshot {
  avaliacoes: number | null;
  nota: number | null;
  fotos: number | null;
  perfilIncompleto: boolean | null;
  fotosDesatualizadas: boolean | null;
  problemas: string[];
}

/** Dados do perfil registrados na busca (other_links), sem inventar. */
export function profileSnapshot(otherLinks: Record<string, unknown> | null | undefined): ProfileSnapshot {
  const links = otherLinks ?? {};
  const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
  const problems = links.problemas ?? links.problems;
  return {
    avaliacoes: num(links.avaliacoes),
    nota: num(links.nota),
    fotos: num(links.fotos ?? links.photos),
    perfilIncompleto: typeof links.perfil_incompleto === "boolean" ? links.perfil_incompleto : null,
    fotosDesatualizadas: typeof links.fotos_desatualizadas === "boolean" ? links.fotos_desatualizadas : null,
    problemas: Array.isArray(problems)
      ? problems.filter((p): p is string => typeof p === "string" && p.trim() !== "")
      : [],
  };
}

export function snapshotLines(snapshot: ProfileSnapshot): string[] {
  const lines: string[] = [];
  if (snapshot.avaliacoes != null) lines.push(`${snapshot.avaliacoes} avaliações no Google`);
  if (snapshot.nota != null) lines.push(`nota ${String(snapshot.nota).replace(".", ",")}`);
  if (snapshot.fotos != null) lines.push(`${snapshot.fotos} foto(s) no perfil`);
  if (snapshot.perfilIncompleto) lines.push("perfil incompleto ou com informação errada");
  if (snapshot.fotosDesatualizadas) lines.push("fotos desatualizadas/feias");
  for (const problem of snapshot.problemas) lines.push(problem);
  return lines;
}

// ------------------------------------------------- textos-base e relatório
export interface OtimizacaoClientInfo {
  code?: string | null;
  companyName: string;
  officialName?: string | null;
  city?: string | null;
  state?: string | null;
  niche?: string | null;
  contactName?: string | null;
  status?: string | null;
  contractedAmount?: number | null;
  deadline?: string | null;
  deliveredAt?: string | null;
  mapsUrl?: string | null;
  driveFolderUrl?: string | null;
}

const brl = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const lines = (value: string | undefined) =>
  (value ?? "").split(/\n|;/).map((part) => part.trim()).filter(Boolean);

/**
 * Textos-base para revisão humana, gerados SOMENTE dos dados reais do
 * onboarding/ficha. Campo sem dado vira [preencher], nunca invenção.
 */
export function buildBaseTexts(
  client: OtimizacaoClientInfo,
  answers: OnboardingAnswers,
): string {
  const name = answers.nome_comercial_exato?.trim() || client.officialName || client.companyName;
  const city = client.city ? ` em ${client.city}${client.state ? `/${client.state}` : ""}` : "";
  const servicos = lines(answers.servicos_lista);
  const principal = answers.servico_principal?.trim();
  const diferenciais = answers.diferenciais?.trim();
  const regioes = answers.regioes_atendidas?.trim();
  const horarios = answers.horarios?.trim();

  const descricaoParts = [
    `${name}${city}${principal ? ` — ${principal}` : ""}.`,
    servicos.length ? `Serviços: ${servicos.join(", ")}.` : "[preencher: lista de serviços]",
    diferenciais ? `${diferenciais}` : "",
    regioes ? `Atendemos: ${regioes}.` : "",
    horarios ? `Horário: ${horarios}.` : "",
  ].filter(Boolean);

  return [
    `# Textos-base — ${name}`,
    "",
    "> Rascunhos para revisão humana antes de publicar. Gerados só dos dados informados; campo sem dado está marcado [preencher].",
    "",
    "## Descrição comercial (rascunho)",
    "",
    descricaoParts.join(" "),
    "",
    "## Serviços para cadastrar",
    "",
    ...(servicos.length
      ? servicos.map((servico) => `- **${servico}** — [descrever em 1–2 frases com dado real${answers.precos?.trim() ? "; preço informado pelo cliente no onboarding" : ""}]`)
      : ["- [preencher: serviços no onboarding]"]),
    "",
    "## Respostas-modelo de avaliações",
    "",
    `- **Positiva:** “Obrigado pela avaliação! Ficamos felizes em atender você na ${name}. Volte sempre!”`,
    `- **Neutra:** “Obrigado pelo retorno. Queremos melhorar: conta pra gente no WhatsApp o que faltou para a experiência ser nota máxima?”`,
    `- **Negativa:** “Sentimos muito pela experiência. Isso não é o padrão da ${name}. Chama a gente no WhatsApp para resolvermos direto com você.”`,
    "",
    "## Sugestões de posts (usar só fato real)",
    "",
    ...(principal ? [`- Apresentar o serviço principal: ${principal} (foto real do trabalho).`] : []),
    ...(horarios ? [`- Horário de funcionamento: ${horarios}.`] : []),
    "- Foto real da fachada/equipe com convite para conhecer a loja.",
    "- Pedir avaliação real a clientes atendidos (nunca avaliação falsa ou incentivada).",
    "",
    "## Orientação para pedir avaliações reais",
    "",
    "Após atender, envie o link direto de avaliação e peça, com educação, que o cliente conte como foi. Nunca ofereça desconto/brinde em troca de avaliação e nunca crie avaliações.",
    "",
  ].join("\n");
}

/** Relatório final (especificação 14), em Markdown para copiar/baixar. */
export function buildFinalReport(input: {
  client: OtimizacaoClientInfo;
  answers: OnboardingAnswers;
  snapshot: ProfileSnapshot;
  audit: { score: number; criteria: Record<string, string>; priorities?: string | null } | null;
  checklist: { item_key: string; status: string; note?: string | null }[];
  responsibleName?: string | null;
  dateLabel: string;
}): string {
  const { client, answers, snapshot, audit, checklist } = input;
  const name = answers.nome_comercial_exato?.trim() || client.officialName || client.companyName;
  const progress = checklistProgress(checklist);
  const doneLabels = OTIMIZACAO_CHECKLIST_TASKS
    .filter((task) => checklist.some((item) =>
      item.item_key === task.key && item.status === "concluida"))
    .map((task) => task.label);
  const pendingLabels = checklist
    .filter((item) => item.status === "aguardando_cliente" || item.status === "bloqueada")
    .map((item) => {
      const task = OTIMIZACAO_CHECKLIST_TASKS.find((t) => t.key === item.item_key);
      return task ? `${task.label}${item.note ? ` — ${item.note}` : ""}` : item.item_key;
    });

  return [
    `# Relatório de Otimização — Perfil da Empresa no Google`,
    "",
    `**Empresa:** ${name}${client.city ? ` · ${client.city}${client.state ? `/${client.state}` : ""}` : ""}`,
    `**Data:** ${input.dateLabel}`,
    ...(input.responsibleName ? [`**Responsável:** ${input.responsibleName}`] : []),
    ...(client.mapsUrl ? [`**Perfil no Google Maps:** ${client.mapsUrl}`] : []),
    "",
    "## Objetivo",
    "",
    "Organizar e otimizar o Perfil da Empresa no Google para que o negócio tenha informações corretas, mais confiança, melhor apresentação e maior chance de ser encontrado por clientes da região.",
    "",
    "## Situação inicial",
    "",
    ...(snapshotLines(snapshot).length
      ? snapshotLines(snapshot).map((line) => `- ${line}`)
      : ["- Situação inicial registrada na auditoria do perfil."]),
    ...(audit ? [`- Nota interna de auditoria inicial: ${audit.score}/100.`] : []),
    "",
    "## Itens otimizados",
    "",
    ...(doneLabels.length
      ? doneLabels.map((label) => `- ${label}`)
      : ["- Itens concluídos conforme checklist do projeto."]),
    `- Checklist do projeto: ${progress.done}/${progress.total} itens concluídos (${progress.percent}%).`,
    "",
    "## Pendências que dependem do cliente",
    "",
    ...(pendingLabels.length
      ? pendingLabels.map((label) => `- ${label}`)
      : ["- Nenhuma pendência registrada no momento da entrega."]),
    "",
    "## Orientações para os próximos 30 dias",
    "",
    "- Responder toda avaliação nova em até 48h, com educação.",
    "- Pedir avaliação real a clientes atendidos pelo link direto (nunca avaliação falsa/incentivada).",
    "- Manter horários atualizados, inclusive feriados.",
    "- Enviar fotos reais novas do estabelecimento para manter o perfil vivo.",
    "- Avisar qualquer mudança de telefone, endereço ou serviços.",
    "",
    "## Métricas iniciais registradas",
    "",
    ...(snapshot.avaliacoes != null ? [`- Avaliações: ${snapshot.avaliacoes}`] : []),
    ...(snapshot.nota != null ? [`- Nota média: ${String(snapshot.nota).replace(".", ",")}`] : []),
    ...(snapshot.fotos != null ? [`- Fotos no perfil: ${snapshot.fotos}`] : []),
    ...(snapshot.avaliacoes == null && snapshot.nota == null && snapshot.fotos == null
      ? ["- Sem métricas registradas na linha de base."] : []),
    "",
    "## Aviso importante",
    "",
    "O posicionamento no Google depende de relevância, distância, concorrência, avaliações, consistência das informações e outros fatores da plataforma. Este serviço organiza e otimiza o perfil, mas não garante posição, quantidade de ligações, vendas ou avaliações.",
    "",
  ].join("\n");
}

/** Mensagens prontas para copiar (envio sempre manual). */
export function buildClientMessages(input: {
  client: OtimizacaoClientInfo;
  senderName: string;
  missingQuestions: string[];
}): { boasVindas: string; instrucaoGerenciador: string; pendencias: string } {
  const name = input.client.officialName || input.client.companyName;
  const sender = input.senderName.trim() || "Pablo";
  return {
    boasVindas:
      `Olá! Aqui é o ${sender}. Fechamos a otimização do perfil da ${name} no Google. ` +
      "Para começar, preciso que você preencha um formulário rápido com os dados da empresa " +
      "(horários, serviços, fotos) e me envie fotos/vídeos reais do estabelecimento por aqui. " +
      "Com isso eu organizo tudo e te mostro o antes/depois.",
    instrucaoGerenciador:
      "Para eu otimizar o perfil, você precisa me adicionar como gerenciador (não precisa passar sua senha, nunca):\n" +
      "1. Abra o Google Maps no celular e toque na sua foto de perfil.\n" +
      "2. Toque em “Seu Perfil da Empresa” e escolha a empresa.\n" +
      "3. Toque em “Configurações do perfil” → “Gerenciadores” → “Adicionar”.\n" +
      "4. Digite o e-mail que eu te passar, escolha “Gerenciador” e convide.\n" +
      "Quando fizer, me avisa aqui que eu confirmo o acesso.",
    pendencias: input.missingQuestions.length
      ? `Para continuar a otimização da ${name}, faltam estas informações:\n` +
        input.missingQuestions.map((question, index) => `${index + 1}. ${question}`).join("\n") +
        "\nPode responder por aqui mesmo, do seu jeito."
      : `A otimização da ${name} está sem pendências de informação no momento.`,
  };
}

// ------------------------------------------ próximas ações e perguntas
export interface OtimizacaoProjectState {
  status: string;
  paymentStatus: string;
  deadline?: string | null;
  driveFolderUrl?: string | null;
  driveSubfolders?: Record<string, { url?: string | null }> | null;
  monthlyPlanStatus?: string | null;
  nextContactAt?: string | null;
}

export interface NextAction {
  priority: "critica" | "alta" | "media";
  label: string;
  owner: "equipe" | "cliente";
}

/**
 * Próximas ações + perguntas pendentes ao cliente, geradas do estado real
 * da ficha — é a base para a Muse saber o que fazer, o que falta e o que
 * perguntar, sem depender de memória ou conversa solta.
 */
export function nextActionsAndQuestions(input: {
  project: OtimizacaoProjectState;
  answers: OnboardingAnswers;
  access: {
    status: string;
    inviteSent: boolean;
    managerConfirmed: boolean;
    duplicated: boolean;
    suspended: boolean;
  } | null;
  auditDone: boolean;
  checklist: { item_key: string; status: string }[];
  filesCount: number;
  openPendencias: number;
  monthlyPendingTasks: number;
  todayIso: string;
}): { actions: NextAction[]; questions: string[] } {
  const actions: NextAction[] = [];
  const questions: string[] = [];
  const { project, answers, access } = input;
  const completeness = onboardingCompleteness(answers);
  const progress = checklistProgress(input.checklist);
  const finished = ["entregue", "concluido", "cancelado"].includes(project.status);

  if (project.status === "interessado") {
    actions.push({ priority: "alta", label: "Fazer diagnóstico do perfil público e enviar proposta", owner: "equipe" });
  }
  if (!finished && project.paymentStatus !== "pago" && project.status !== "interessado") {
    actions.push({
      priority: project.paymentStatus === "vencido" ? "critica" : "alta",
      label: project.paymentStatus === "vencido"
        ? "Pagamento vencido: cobrar antes de continuar"
        : "Confirmar pagamento ou autorização de início",
      owner: "equipe",
    });
  }
  if (!project.driveFolderUrl) {
    actions.push({
      priority: "alta",
      label: "Criar a pasta do cliente no Drive (CL | Empresa | Cidade) com as 7 subpastas e colar o link na ficha",
      owner: "equipe",
    });
  } else {
    const missingFolders = DRIVE_SUBFOLDERS.filter(
      (folder) => !project.driveSubfolders?.[folder.key]?.url);
    if (missingFolders.length > 0) {
      actions.push({
        priority: "media",
        label: `Completar links das subpastas do Drive (${missingFolders.length} faltando)`,
        owner: "equipe",
      });
    }
  }
  if (!finished && completeness.missingRequired.length > 0) {
    actions.push({
      priority: "alta",
      label: `Onboarding incompleto (${completeness.requiredPercent}% do obrigatório): cobrar o cliente`,
      owner: "cliente",
    });
    for (const field of completeness.missingRequired) questions.push(field.label);
  }
  if (!finished && !access?.managerConfirmed) {
    if (access?.status === "problema_propriedade" || access?.duplicated || access?.suspended) {
      actions.push({
        priority: "critica",
        label: "Resolver propriedade/duplicidade/suspensão do perfil antes de otimizar",
        owner: "equipe",
      });
      questions.push("Quem é o dono atual do perfil no Google? Você consegue entrar nele com sua conta?");
    } else if (access?.inviteSent) {
      actions.push({ priority: "alta", label: "Confirmar se o convite de gerenciador foi aceito", owner: "equipe" });
      questions.push("Você conseguiu me adicionar como gerenciador do perfil? Se travar em alguma tela, me manda um print.");
    } else {
      actions.push({ priority: "alta", label: "Enviar instrução para o cliente adicionar gerenciador (nunca pedir senha)", owner: "equipe" });
      questions.push("Você tem acesso ao perfil da empresa no Google hoje? Consegue me adicionar como gerenciador?");
    }
  }
  if (!finished && access?.managerConfirmed && !input.auditDone) {
    actions.push({ priority: "alta", label: "Executar a auditoria estruturada do perfil", owner: "equipe" });
  }
  if (!finished && input.filesCount === 0) {
    actions.push({ priority: "media", label: "Pedir fotos/vídeos reais do estabelecimento (fachada, ambiente, equipe, produtos)", owner: "cliente" });
    questions.push("Pode me enviar fotos e vídeos reais da loja (fachada, ambiente, equipe e produtos) e a logo, se tiver?");
  }
  if (input.openPendencias > 0) {
    actions.push({ priority: "media", label: `Resolver ${input.openPendencias} pendência(s) aberta(s) do cliente`, owner: "equipe" });
  }
  if (!finished && project.deadline) {
    const days = Math.ceil(
      (new Date(`${project.deadline.slice(0, 10)}T12:00:00`).getTime() -
        new Date(`${input.todayIso.slice(0, 10)}T12:00:00`).getTime()) / 86_400_000);
    if (days < 0) {
      actions.push({ priority: "critica", label: `Prazo vencido há ${Math.abs(days)} dia(s) com checklist em ${progress.percent}%`, owner: "equipe" });
    } else if (days <= 2 && progress.percent < 100) {
      actions.push({ priority: "critica", label: `Prazo em ${days} dia(s) e checklist em ${progress.percent}%: priorizar ou renegociar`, owner: "equipe" });
    }
  }
  if (!finished && progress.percent >= 90 && project.status !== "relatorio_em_preparo") {
    actions.push({ priority: "alta", label: "Checklist quase completa: gerar relatório final e entregar", owner: "equipe" });
  }
  if (project.monthlyPlanStatus === "ativo" && input.monthlyPendingTasks > 0) {
    actions.push({
      priority: "media",
      label: `Plano mensal: ${input.monthlyPendingTasks} tarefa(s) deste mês pendente(s)`,
      owner: "equipe",
    });
  }
  if (project.status === "entregue") {
    actions.push({ priority: "media", label: "Pedir avaliação do serviço e oferecer o plano mensal de otimização", owner: "equipe" });
  }

  const order = { critica: 0, alta: 1, media: 2 } as const;
  actions.sort((a, b) => order[a.priority] - order[b.priority]);
  return { actions, questions: [...new Set(questions)] };
}

// ---------------------------------------------------------- resumo/dashboard
export interface OtimizacaoSummaryInput {
  status: string;
  paymentStatus: string;
  contractedAmount: number | null;
  deadline: string | null;
  deliveredAt: string | null;
  createdAt: string;
  monthlyPlanStatus: string | null;
  monthlyAmount: number | null;
}

export function summarizeOtimizacao(
  projects: OtimizacaoSummaryInput[],
  nowIso: string,
): {
  total: number;
  interessados: number;
  emOnboarding: number;
  aguardandoAcesso: number;
  emExecucao: number;
  atrasados: number;
  concluidosNoMes: number;
  vendidoNoMes: number;
  ticketMedio: number | null;
  mensalAtivos: number;
  mensalRecorrente: number;
} {
  const month = nowIso.slice(0, 7);
  const active = projects.filter((p) => !["concluido", "cancelado"].includes(p.status));
  const amount = (v: unknown) => Number(v) || 0;
  const day = (v: unknown) => (typeof v === "string" ? v : "");
  const sold = projects.filter((p) => amount(p.contractedAmount) > 0);
  return {
    total: projects.length,
    interessados: projects.filter((p) => p.status === "interessado").length,
    emOnboarding: projects.filter((p) =>
      ["onboarding_pendente", "aguardando_dados", "aguardando_pagamento"].includes(p.status)).length,
    aguardandoAcesso: projects.filter((p) => p.status === "aguardando_acesso_google").length,
    emExecucao: projects.filter((p) =>
      ["auditoria_em_andamento", "otimizacao_em_andamento", "aguardando_aprovacao", "relatorio_em_preparo"].includes(p.status)).length,
    atrasados: active.filter((p) =>
      day(p.deadline) && day(p.deadline).slice(0, 10) < nowIso.slice(0, 10) && p.status !== "entregue").length,
    concluidosNoMes: projects.filter((p) =>
      day(p.deliveredAt).slice(0, 7) === month).length,
    vendidoNoMes: projects
      .filter((p) => day(p.createdAt).slice(0, 7) === month)
      .reduce((sum, p) => sum + amount(p.contractedAmount), 0),
    ticketMedio: sold.length
      ? sold.reduce((sum, p) => sum + amount(p.contractedAmount), 0) / sold.length
      : null,
    mensalAtivos: projects.filter((p) => p.monthlyPlanStatus === "ativo").length,
    mensalRecorrente: projects
      .filter((p) => p.monthlyPlanStatus === "ativo")
      .reduce((sum, p) => sum + amount(p.monthlyAmount), 0),
  };
}

/**
 * Planilha mestre "CRM — OTIMIZACAO PERFIL DA EMPRESA NO GOOGLE"
 * (criada na pasta Drive da operação; ID fora do repositório).
 * Esquema saneado em spreadsheet/schema/OTIMIZACAO-GOOGLE.md.
 */
export const OTIMIZACAO_SHEET_NAME = "CRM — OTIMIZACAO PERFIL DA EMPRESA NO GOOGLE";

export const OTIMIZACAO_SHEET_TABS = {
  dashboard: "DASHBOARD",
  leads: "LEADS",
  propostasVendas: "PROPOSTAS E VENDAS",
  clientes: "CLIENTES",
  onboarding: "ONBOARDING",
  acessoGoogle: "ACESSO GOOGLE",
  auditoria: "AUDITORIA",
  checklist: "CHECKLIST DE OTIMIZACAO",
  metricas: "METRICAS INICIAIS",
  financeiro: "FINANCEIRO",
  mensal: "MENSAL RECORRENTE",
} as const;

/** Cabeçalhos esperados por aba (ordem da especificação 7). */
export const OTIMIZACAO_SHEET_HEADERS: Record<string, string[]> = {
  [OTIMIZACAO_SHEET_TABS.leads]: [
    "ID do lead", "Data de entrada", "Nome da empresa", "Nome do responsavel",
    "WhatsApp", "E-mail", "Cidade", "Nicho", "Link do Perfil Google Maps",
    "Site/Instagram", "Origem do lead", "Interesse declarado",
    "Diagnostico enviado", "Status do lead", "Proximo contato",
    "Responsavel interno", "Observacoes",
  ],
  [OTIMIZACAO_SHEET_TABS.propostasVendas]: [
    "ID da proposta", "ID do lead", "ID do cliente", "Empresa", "Servico",
    "Valor proposto", "Desconto concedido", "Valor final", "Forma de pagamento",
    "Status do pagamento", "Data de proposta", "Validade", "Data de fechamento",
    "Prazo de entrega prometido", "Link da proposta", "Motivo de perda",
  ],
  [OTIMIZACAO_SHEET_TABS.clientes]: [
    "ID do cliente", "Empresa", "Nome comercial oficial", "Razao social",
    "CNPJ", "Responsavel", "WhatsApp", "E-mail", "Cidade/UF", "Nicho",
    "Data de inicio", "Prazo de entrega", "Status do projeto",
    "Valor contratado", "Status do pagamento", "Link da pasta Drive",
    "Link do Perfil Google Maps", "Link do formulario de onboarding",
    "Link do relatorio final", "Proximo contato", "Observacoes internas",
  ],
  [OTIMIZACAO_SHEET_TABS.onboarding]: [
    "ID do cliente", "Empresa", "Data de envio", "Completude (%)",
    ...ONBOARDING_FIELDS.map((field) => field.label),
  ],
  [OTIMIZACAO_SHEET_TABS.acessoGoogle]: [
    "ID cliente", "Link Maps", "Perfil verificado", "Status de propriedade",
    "Convite de gerente enviado", "Acesso de gerente confirmado",
    "Data de acesso", "Perfil duplicado identificado", "Perfil suspenso",
    "Pendencia atual", "Instrucao enviada ao cliente", "Ultima atualizacao",
  ],
  [OTIMIZACAO_SHEET_TABS.auditoria]: [
    "ID cliente", "Data da auditoria",
    ...AUDIT_CRITERIA.map((criterion) => criterion.label),
    "Quantidade de fotos", "Nota media", "Quantidade de avaliacoes",
    "Concorrentes analisados", "Nota interna de auditoria (0 a 100)",
    "Prioridades encontradas", "Observacoes",
  ],
  [OTIMIZACAO_SHEET_TABS.checklist]: [
    "ID cliente", "Etapa", "Tarefa", "Responsavel", "Status",
    "Data de criacao", "Prazo", "Data de conclusao", "Evidencia/link", "Observacao",
  ],
  [OTIMIZACAO_SHEET_TABS.metricas]: [
    "ID cliente", "Data de coleta", "Nota media", "Numero de avaliacoes",
    "Numero de fotos", "Visualizacoes do perfil", "Ligacoes", "Cliques no site",
    "Pedidos de rota", "Cliques em WhatsApp/agendamento",
    "Termos de busca disponiveis", "Capturas de tela/links de evidencia",
  ],
  [OTIMIZACAO_SHEET_TABS.financeiro]: [
    "ID lancamento", "ID cliente", "Empresa", "Servico", "Valor contratado",
    "Valor recebido", "Data de vencimento", "Data de pagamento",
    "Forma de pagamento", "Status", "Comprovante/link", "Observacoes",
  ],
  [OTIMIZACAO_SHEET_TABS.mensal]: [
    "ID cliente", "Empresa", "Periodo", "Plano mensal", "Valor mensal",
    "Dia da cobranca", "Status da cobranca", "Data de pagamento",
    "Tarefas do mes concluidas", "Tarefas do mes total", "Observacoes",
  ],
};

/** Aba da planilha mestre para cada evento sincronizado. */
export function otimizacaoSheetTabForEvent(eventType: string): string {
  switch (eventType) {
    case "lead_interessado": return OTIMIZACAO_SHEET_TABS.leads;
    case "venda_fechada":
    case "contrato_ligado": return OTIMIZACAO_SHEET_TABS.propostasVendas;
    case "onboarding_recebido": return OTIMIZACAO_SHEET_TABS.onboarding;
    case "acesso_google_atualizado": return OTIMIZACAO_SHEET_TABS.acessoGoogle;
    case "auditoria_registrada": return OTIMIZACAO_SHEET_TABS.auditoria;
    case "checklist_atualizada": return OTIMIZACAO_SHEET_TABS.checklist;
    case "cobranca_mensal":
    case "tarefa_mensal_atualizada":
    case "tarefas_mensais_geradas": return OTIMIZACAO_SHEET_TABS.mensal;
    case "arquivo_adicionado":
    case "documento_gerado":
    case "ficha_criada":
    case "ficha_atualizada":
    default: return OTIMIZACAO_SHEET_TABS.clientes;
  }
}

/** Linha do onboarding na ordem dos cabeçalhos da aba ONBOARDING. */
export function onboardingSheetRow(
  code: string | null,
  companyName: string,
  answers: OnboardingAnswers,
  submittedAtIso: string,
): string[] {
  const completeness = onboardingCompleteness(answers);
  return [
    code ?? "",
    companyName,
    submittedAtIso.slice(0, 10),
    String(completeness.requiredPercent),
    ...ONBOARDING_FIELDS.map((field) => answers[field.key]?.trim() ?? ""),
  ];
}

/** Payload do job para a planilha cérebro (aba da operação de otimização). */
export function buildOtimizacaoSyncPayload(input: {
  projectId: string;
  code: string | null;
  companyName: string;
  city: string | null;
  status: string;
  paymentStatus: string;
  contractedAmount: number | null;
  deadline: string | null;
  driveFolderUrl: string | null;
  eventType: string;
  extra?: Record<string, unknown>;
}): Record<string, unknown> {
  return {
    entity: "otimizacao_google",
    planilha: OTIMIZACAO_SHEET_NAME,
    aba_planilha: otimizacaoSheetTabForEvent(input.eventType),
    cabecalhos_aba: OTIMIZACAO_SHEET_HEADERS[otimizacaoSheetTabForEvent(input.eventType)],
    chave_linha: input.code,
    project_id: input.projectId,
    codigo_cliente: input.code,
    empresa: input.companyName,
    cidade: input.city,
    status_projeto: OTIMIZACAO_STATUS_LABELS[input.status] ?? input.status,
    status_pagamento: OTIMIZACAO_PAYMENT_LABELS[input.paymentStatus] ?? input.paymentStatus,
    valor_contratado: input.contractedAmount,
    prazo_entrega: input.deadline,
    pasta_drive: input.driveFolderUrl,
    pasta_drive_nome: input.code
      ? driveFolderName(input.code, input.companyName, input.city)
      : null,
    subpastas_drive: DRIVE_SUBFOLDERS.map((folder) => folder.label),
    event_type: input.eventType,
    ...(input.extra ?? {}),
  };
}

export function validateOtimizacaoProject(input: {
  companyName: string;
  contractedAmount?: number | null;
  monthlyAmount?: number | null;
  monthlyDay?: number | null;
}): string | null {
  if (!input.companyName.trim()) return "Informe o nome do estabelecimento.";
  if (input.contractedAmount != null &&
      (!Number.isFinite(input.contractedAmount) || input.contractedAmount < 0)) {
    return "Valor contratado não pode ser negativo.";
  }
  if (input.monthlyAmount != null &&
      (!Number.isFinite(input.monthlyAmount) || input.monthlyAmount < 0)) {
    return "Valor mensal não pode ser negativo.";
  }
  if (input.monthlyDay != null &&
      (!Number.isInteger(input.monthlyDay) || input.monthlyDay < 1 || input.monthlyDay > 28)) {
    return "Dia da cobrança mensal deve ficar entre 1 e 28.";
  }
  return null;
}

export { brl as otimizacaoBrl };
