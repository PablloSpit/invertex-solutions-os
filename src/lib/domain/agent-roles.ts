import type { CityRoom } from "./ai-city.ts";
import type { PermissionModule } from "./permissions.ts";

/**
 * Os 12 cargos da InVertex. Cada um é um funcionário que já existe na
 * City (cityJob) e trabalha num módulo que já existe (href).
 */
export type RoleId =
  | "diretor" | "pesquisa" | "estrategista" | "copywriter" | "pagina"
  | "arte" | "motion" | "video" | "social" | "trafego" | "comercial" | "suporte";

/** Gesto que o cargo faz enquanto executa de verdade. */
export type WorkGesture = "construindo" | "pesquisando" | "processando";

export interface AgentRole {
  id: RoleId; name: string; sector: string;
  cityRoom: CityRoom; cityJob: string;
  module: PermissionModule; href: string;
  gesture: WorkGesture;
  does: string; input: string; output: string; never: string;
  /** Partes que a entrega precisa ter, conferidas sem depender de IA. */
  parts?: string[];
}

export const AGENT_ROLES: AgentRole[] = [
  { id: "diretor", name: "Diretor", sector: "Coordenação", cityRoom: "Coordenação",
    cityJob: "Coordenador", module: "tarefas", href: "/tarefas", gesture: "construindo",
    does: "Divide a ordem, acompanha e junta o resultado.",
    input: "A ordem do sócio", output: "Plano e resultado final",
    never: "Decidir preço, envio, postagem ou pagamento." },
  { id: "pesquisa", name: "Pesquisa", sector: "Marketing", cityRoom: "Prospecção",
    cityJob: "Captador Social", module: "radar", href: "/radar", gesture: "pesquisando",
    does: "Organiza concorrentes, referências e oportunidades a partir do material recebido.",
    input: "Tema, nicho e material com fonte", output: "Resumo com fonte e data de cada ponto",
    never: "Afirmar tendência, número ou concorrente sem fonte recebida." },
  { id: "estrategista", name: "Estrategista", sector: "Marketing", cityRoom: "Criação",
    cityJob: "Estrategista de Marketing", module: "marketing", href: "/marketing",
    gesture: "construindo", does: "Monta plano de conteúdo, oferta e campanha.",
    input: "Objetivo e Cérebro Mestre", output: "Plano com objetivo de cada peça",
    never: "Mudar oferta ou preço." },
  { id: "copywriter", name: "Copywriter", sector: "Marketing", cityRoom: "Criação",
    cityJob: "Roteirista de Vídeos", module: "marketing", href: "/social-media-hub",
    gesture: "construindo", does: "Escreve roteiro, legenda, página, anúncio e mensagem.",
    input: "Plano e tom aprovado", output: "Texto final com gancho e chamada",
    never: "Inventar prova, resultado ou promessa." },
  { id: "pagina", name: "Designer de Página", sector: "Design", cityRoom: "Criação",
    cityJob: "Designer de Sites", module: "studio", href: "/studio", gesture: "construindo",
    does: "Prepara estrutura e briefing de site para o Studio.",
    input: "Briefing e referências aprovadas", output: "Estrutura de página pronta para o Studio",
    never: "Publicar site ou criar sem briefing completo." },
  { id: "arte", name: "Designer de Carrossel e Arte", sector: "Design", cityRoom: "Criação",
    cityJob: "Designer de Carrossel", module: "marketing", href: "/social-media-hub",
    gesture: "construindo", does: "Define cada tela do carrossel ou arte: texto curto, imagem e hierarquia.",
    input: "Texto aprovado e padrão visual", output: "Roteiro visual tela por tela",
    never: "Redesenhar a logo ou copiar arte de terceiros." },
  { id: "motion", name: "Motion Designer", sector: "Design", cityRoom: "Criação",
    cityJob: "Produtor de Vídeo", module: "marketing", href: "/marketing?aba=video", gesture: "construindo",
    does: "Cria animação leve para vídeo, site e apresentação.",
    parts: ["Intensidade", "Cenas", "Chamada"],
    input: "Peça aprovada e intensidade: discreta, marcante ou nenhuma",
    output: "Animação em prévia e vídeo para baixar",
    never: "Usar movimento que trave celular simples." },
  { id: "video", name: "Editor de Vídeo", sector: "Marketing", cityRoom: "Criação",
    cityJob: "Editor de Vídeo", module: "marketing", href: "/marketing?aba=video", gesture: "construindo",
    does: "Corta, legenda e exporta o vídeo no formato do destino.",
    parts: ["Formato", "Gancho", "Cortes", "Legenda", "Chamada"],
    input: "Vídeo gravado ou roteiro aprovado", output: "Vídeo 9:16, 1:1 ou 16:9 para aprovar",
    never: "Trocar rosto, voz ou identidade de alguém." },
  { id: "social", name: "Social Media", sector: "Marketing", cityRoom: "Criação",
    cityJob: "Calendário e Publicação", module: "marketing", href: "/social-media-hub",
    gesture: "construindo", does: "Organiza calendário e leva cada peça para aprovação.",
    input: "Peças prontas", output: "Calendário com legenda e até 5 hashtags",
    never: "Publicar sem conexão oficial e aprovação da versão exata." },
  { id: "trafego", name: "Gestor de Tráfego", sector: "Marketing", cityRoom: "Criação",
    cityJob: "Analista de Métricas", module: "marketing", href: "/marketing",
    gesture: "construindo", does: "Monta a campanha: objetivo, público, região, criativo, texto, destino e orçamento sugerido.",
    parts: ["Objetivo", "Público", "Região", "Criativo", "Texto", "Destino", "Orçamento"],
    input: "Objetivo, oferta e página de destino", output: "Estrutura de campanha para aprovar",
    never: "Anunciar, gastar, mudar orçamento ou citar métrica sem conta conectada." },
  { id: "comercial", name: "Comercial", sector: "Vendas", cityRoom: "Comercial",
    cityJob: "Vendedor", module: "propostas", href: "/propostas", gesture: "construindo",
    does: "Prepara atendimento, qualificação, proposta e retorno.",
    input: "Conversa ou necessidade do cliente", output: "Proposta ou resposta pronta para aprovar",
    never: "Dar preço diferente do oficial, desconto, promessa ou contrato." },
  { id: "suporte", name: "TI e Suporte", sector: "Suporte", cityRoom: "Suporte",
    cityJob: "Manutenção de Sites", module: "monitor", href: "/monitor", gesture: "processando",
    does: "Analisa defeito, integração, backup e segurança.",
    input: "O que aconteceu e onde", output: "Causa provável e próximo passo",
    never: "Mostrar senha, chave ou dado de cliente." },
];

export const agentRole = (id: string): AgentRole | undefined =>
  AGENT_ROLES.find((role) => role.id === id);

/** Instrução de trabalho que vai junto do Cérebro Mestre. */
export function roleInstruction(role: AgentRole): string {
  return [
    `Você é ${role.name} da InVertex Solutions. ${role.does}`,
    `Recebe: ${role.input}. Entrega: ${role.output}.`,
    `Nunca: ${role.never}`,
    ...(role.parts ? [`Organize a entrega com estes títulos: ${role.parts.join(", ")}.`] : []),
    "Responda em português do Brasil, direto, só com a entrega pronta para uso.",
    "Se um dado não foi informado, escreva [falta: o que é]. Nunca invente.",
  ].join("\n");
}
