/**
 * Geração de sites em massa dentro do Studio (decisões de Pabllo, 24/12/2026).
 *
 * Dois modos: demonstrativo (prospecção, comércio sem site) e final
 * (cliente fechado). A IA conectada cria livre a cada site pela ponte de
 * agentes; Pabllo aprova o preview antes de qualquer mensagem; rejeitado
 * regenera dentro da aba. Preview aprovado é servido pelo próprio sistema
 * (um endereço só, nome do comércio no link: /preview/<nome>). Mensagem
 * personalizada sai pronta com o link, mas o envio continua 100% manual
 * pelo canal de origem. "Não quis" segue o ciclo de 3 tentativas; ao
 * bloquear, o preview é apagado (trigger na migration 041).
 *
 * Divisão de execução (decisão de Pabllo, 26/12/2026): site demonstrativo
 * quem cria é a Muse, modelando o pensamento das skills do kit (sem fingir
 * que ativou skill instalada no Claude Code); site final de cliente quem
 * executa é o Claude Code, com as 43 skills do kit instaladas por Pabllo,
 * seguindo o comando oficial gerado por site a partir das especificações
 * do cliente — skills selecionadas em passo a passo (planejamento, design,
 * texto, animação, revisão, verificação) e entrega de volta ao sistema
 * pela fila/MCP (submit_site), aguardando aprovação no Studio. A tarefa
 * carrega o executor e só a chave daquele provedor enxerga/assume/devolve.
 */

import { countryByCode, countryByName, LANGUAGE_NAMES, messageLanguageFor } from "./countries.ts";

export const MAX_GENERATION_BATCH = 10;

export type GenerationMode = "demonstrativo" | "final";
export type GenerationOrigin =
  | "lote_aprovado" | "frios" | "busca_studio" | "cliente_fechado";
export type GenerationStatus =
  | "na_fila" | "gerando" | "aguardando_aprovacao" | "aprovado_publicado"
  | "rejeitado" | "bloqueado_apagado" | "falhou" | "cancelado";

export const GENERATION_STATUS_LABELS: Record<GenerationStatus, string> = {
  na_fila: "Na fila",
  gerando: "Gerando",
  aguardando_aprovacao: "Aguardando aprovação",
  aprovado_publicado: "Aprovado e publicado",
  rejeitado: "Rejeitado — regenerar",
  bloqueado_apagado: "Bloqueado — preview apagado",
  falhou: "Falhou",
  cancelado: "Cancelado",
};

export const GENERATION_MODE_LABELS: Record<GenerationMode, string> = {
  demonstrativo: "Demonstrativo (prospecção)",
  final: "Final (cliente fechado)",
};

/** Slug do preview: nome do comércio, sem acento, seguro para URL. */
export function previewSlug(businessName: string): string {
  const slug = businessName
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/g, "");
  return slug || "comercio";
}

/** Caminho público do preview aprovado (um endereço só do sistema). */
export function previewPath(slug: string): string {
  return `/preview/${slug}`;
}

export interface GenerationCandidate {
  leadId?: string | null;
  clientId?: string | null;
  companyName: string;
  niche?: string | null;
  city?: string | null;
  state?: string | null;
  status?: string | null;
  website?: string | null;
  phone?: string | null;
  email?: string | null;
  instagramUrl?: string | null;
  source?: string | null;
  refusalCount?: number | null;
  country?: string | null;
  countryCode?: string | null;
}

const DEMO_ALLOWED_STATUSES = [
  "frio", "morno", "quente", "enviado", "respondeu",
  "interessado", "em_negociacao",
];

/**
 * Elegibilidade por modo. Demonstrativo: só lead de lote aprovado/Frios
 * (nunca aguardando aprovação, recusado ou bloqueado), sem site e com
 * contato real. Final: cliente cadastrado ou lead fechado.
 */
export function generationEligibility(
  candidate: GenerationCandidate, mode: GenerationMode,
): { ok: boolean; error?: string } {
  if (!candidate.companyName?.trim()) {
    return { ok: false, error: "Nome do comércio obrigatório." };
  }
  if (mode === "final") {
    if (candidate.clientId || candidate.status === "fechado") return { ok: true };
    return {
      ok: false,
      error: "Modo final é só para cliente fechado (cliente cadastrado ou lead fechado).",
    };
  }
  if (!candidate.leadId) {
    return { ok: false, error: "Demonstrativo precisa de um lead do lote aprovado/Frios." };
  }
  if (candidate.status === "bloqueado" || candidate.status === "nunca_abordar"
    || (candidate.refusalCount ?? 0) >= 3) {
    return { ok: false, error: "Lead bloqueado/nunca abordar: nenhum site demonstrativo." };
  }
  if (!DEMO_ALLOWED_STATUSES.includes(candidate.status ?? "")) {
    return {
      ok: false,
      error: "Lead fora do lote aprovado/Frios (aguardando aprovação, recusado ou arquivado não entra).",
    };
  }
  if (candidate.website?.trim()) {
    return { ok: false, error: "Este comércio já tem site registrado; demonstrativo é para quem não tem." };
  }
  if (!candidate.phone?.trim() && !candidate.email?.trim()
    && !candidate.instagramUrl?.trim()) {
    return { ok: false, error: "Lead sem contato real (telefone, e-mail ou Instagram)." };
  }
  return { ok: true };
}

/** Valida a seleção: 1 a 10 comércios, sem repetir o mesmo lead/cliente. */
export function validateGenerationSelection(
  candidates: GenerationCandidate[], mode: GenerationMode,
): { ok: boolean; error?: string } {
  if (candidates.length === 0) return { ok: false, error: "Selecione ao menos um comércio." };
  if (candidates.length > MAX_GENERATION_BATCH) {
    return { ok: false, error: `Máximo de ${MAX_GENERATION_BATCH} comércios por vez.` };
  }
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const key = candidate.leadId ?? candidate.clientId ?? candidate.companyName;
    if (seen.has(key)) return { ok: false, error: "Comércio repetido na seleção." };
    seen.add(key);
    const eligible = generationEligibility(candidate, mode);
    if (!eligible.ok) return eligible;
  }
  return { ok: true };
}

/** Os 9 detalhes profissionais obrigatórios em todo site gerado. */
export const SITE_NINE_DETAILS = [
  "navbar retrátil inteligente (esconde ao rolar para baixo, reaparece ao subir, blur + hairline, foco por teclado)",
  "scroll personalizado fino nas cores da marca (desktop, sem esconder a barra)",
  "scroll suave com âncoras compensando a navbar e prefers-reduced-motion respeitado",
  "logo clicável voltando ao topo suavemente, com aria-label e foco visível",
  "favicon completo embutido (SVG/ICO/PNG coerente com a marca do comércio)",
  "imagem do link Open Graph 1200x630 + metas og/twitter completas",
  "animações fluidas com easing consistente e reduced-motion respeitado",
  "hover profissional em todos os botões/links/cards, com foco visível e estado active",
  "footer criativo completo: logo clicável, navegação, contato real, assinatura, copyright e voltar ao topo",
] as const;

/** Quem executa cada modo: demonstrativo = Muse; final = Claude Code. */
export type GenerationExecutor = "muse" | "claude_code";

export const GENERATION_EXECUTOR_LABELS: Record<GenerationExecutor, string> = {
  muse: "Muse",
  claude_code: "Claude Code",
};

export function executorForMode(mode: GenerationMode): GenerationExecutor {
  return mode === "final" ? "claude_code" : "muse";
}

/**
 * Executor de uma tarefa da fila. Tarefa nova carrega filters.executor;
 * tarefa antiga de site (sem o campo) infere pelo modo gravado — final
 * sempre foi do Claude Code pela decisão de 26/12/2026. Busca e demais
 * tarefas não têm executor de site: retornam null e seguem a regra atual.
 */
export function taskGenerationExecutor(
  taskType: string | null | undefined,
  filters: Record<string, unknown> | null | undefined,
): GenerationExecutor | null {
  if (taskType !== "site_generation") return null;
  if (filters?.executor === "claude_code" || filters?.executor === "muse") {
    return filters.executor;
  }
  return filters?.mode === "final" ? "claude_code" : "muse";
}

/** Só a chave do provedor executor enxerga/assume/devolve o site. */
export function canProviderExecuteGeneration(
  provider: string | null | undefined,
  taskType: string | null | undefined,
  filters: Record<string, unknown> | null | undefined,
): boolean {
  const executor = taskGenerationExecutor(taskType, filters);
  return executor === null || provider === executor;
}

export function generationExecutorError(executor: GenerationExecutor): string {
  return executor === "claude_code"
    ? "Site final de cliente é executado pelo Claude Code. Esta chave não assume esta tarefa."
    : "Site demonstrativo é criado pela Muse. Esta chave não assume esta tarefa.";
}

/**
 * Especificações do cliente para o site final: o que ele precisa, do
 * briefing do projeto no Studio e/ou dos campos da geração. Campo vazio
 * não é inventado — o comando manda registrar a pendência, não chutar.
 */
/** Intensidade de animação escolhida por Pabllo para o site (02/01/2027). */
export type AnimationIntensity = "discreta" | "marcante" | "nenhuma";
export type SmoothScrollLevel = "leve" | "media" | "forte";

export interface SiteMotionPrefs {
  animation: AnimationIntensity;
  smoothScroll: SmoothScrollLevel;
}

export const ANIMATION_INTENSITY_LABELS: Record<AnimationIntensity, string> = {
  discreta: "Discreta", marcante: "Marcante", nenhuma: "Nenhuma",
};
export const SMOOTH_SCROLL_LABELS: Record<SmoothScrollLevel, string> = {
  leve: "Leve", media: "Média", forte: "Forte",
};
export const DEFAULT_SITE_MOTION: SiteMotionPrefs = {
  animation: "discreta", smoothScroll: "media",
};

export function parseSiteMotion(value: unknown): SiteMotionPrefs {
  const raw = (value && typeof value === "object"
    ? value : {}) as Record<string, unknown>;
  return {
    animation: ["discreta", "marcante", "nenhuma"].includes(String(raw.animation))
      ? raw.animation as AnimationIntensity : DEFAULT_SITE_MOTION.animation,
    smoothScroll: ["leve", "media", "forte"].includes(String(raw.smoothScroll))
      ? raw.smoothScroll as SmoothScrollLevel : DEFAULT_SITE_MOTION.smoothScroll,
  };
}

export interface ClientSiteSpecs {
  objective: string;
  pages: string[];
  features: string[];
  visualIdentity: string;
  colorPalette: string;
  approvedData: string;
  references: string[];
  pendingDecisions: string;
  /** Briefing do gerente: o que o cliente entregou (ou "não tem"). */
  services: string;
  photos: string;
  logo: string;
  testimonials: string;
  motion: SiteMotionPrefs;
}

export const EMPTY_CLIENT_SITE_SPECS: ClientSiteSpecs = {
  objective: "", pages: [], features: [], visualIdentity: "",
  colorPalette: "", approvedData: "", references: [], pendingDecisions: "",
  services: "", photos: "", logo: "", testimonials: "",
  motion: { ...DEFAULT_SITE_MOTION },
};

const specText = (value: unknown, max: number): string =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
const specList = (value: unknown, maxItems: number): string[] => {
  const items = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[\n,;]/)
      : [];
  return [...new Set(items
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().slice(0, 160))
    .filter(Boolean))].slice(0, maxItems);
};

/** Normaliza especificações vindas da tela/briefing, com limites sãos. */
export function parseClientSiteSpecs(value: unknown): ClientSiteSpecs {
  const raw = (value && typeof value === "object"
    ? value : {}) as Record<string, unknown>;
  return {
    objective: specText(raw.objective, 600),
    pages: specList(raw.pages, 20),
    features: specList(raw.features, 30),
    visualIdentity: specText(raw.visualIdentity, 600),
    colorPalette: specText(raw.colorPalette, 300),
    approvedData: specText(raw.approvedData, 2000),
    references: specList(raw.references ?? raw.referenceUrls, 10),
    pendingDecisions: specText(raw.pendingDecisions, 600),
    services: specText(raw.services, 1000),
    photos: specText(raw.photos, 600),
    logo: specText(raw.logo, 600),
    testimonials: specText(raw.testimonials, 1000),
    motion: parseSiteMotion(raw.motion ?? {
      animation: raw.animationIntensity, smoothScroll: raw.smoothScroll,
    }),
  };
}

/** Mescla briefing do projeto (base) com o que foi digitado na geração. */
export function mergeClientSiteSpecs(
  base: ClientSiteSpecs, override: ClientSiteSpecs,
): ClientSiteSpecs {
  return {
    objective: override.objective || base.objective,
    pages: override.pages.length ? override.pages : base.pages,
    features: override.features.length ? override.features : base.features,
    visualIdentity: override.visualIdentity || base.visualIdentity,
    colorPalette: override.colorPalette || base.colorPalette,
    approvedData: override.approvedData || base.approvedData,
    references: override.references.length ? override.references : base.references,
    pendingDecisions: override.pendingDecisions || base.pendingDecisions,
    services: override.services || base.services,
    photos: override.photos || base.photos,
    logo: override.logo || base.logo,
    testimonials: override.testimonials || base.testimonials,
    motion: override.motion,
  };
}

/**
 * Gerente de briefing (02/01/2027, ordem de Pabllo): antes de construir
 * site final, o funcionário gerente confere a ficha. Faltou essencial,
 * não começa — vira pendência com mensagem pronta ao cliente (envio só
 * com aprovação). Completou, libera sozinho e reporta ao supervisor.
 * "Não tem" registrado conta como entregue: o que não pode é silêncio,
 * porque silêncio vira foto de banco, depoimento inventado e genérico.
 * Demonstrativo não trava: é prospecção, o comércio ainda não é cliente.
 */
export interface BriefingCheckItem {
  key: string; label: string; ok: boolean; essential: boolean;
}
export interface BriefingAssessment {
  complete: boolean;
  blocked: boolean;
  items: BriefingCheckItem[];
  missing: string[];
  supervisorNote: string;
}

export function assessSiteBriefing(input: {
  mode: GenerationMode;
  candidate: GenerationCandidate;
  specs: ClientSiteSpecs;
}): BriefingAssessment {
  const { candidate, specs } = input;
  const has = (value: string | null | undefined) => Boolean(value?.trim());
  const items: BriefingCheckItem[] = [
    { key: "comercio", label: "Nome do comércio", essential: true, ok: has(candidate.companyName) },
    { key: "cidade", label: "Cidade", essential: true, ok: has(candidate.city) },
    { key: "whatsapp", label: "WhatsApp/telefone real", essential: true, ok: has(candidate.phone) },
    { key: "objetivo", label: "Objetivo do site", essential: true, ok: has(specs.objective) },
    { key: "servicos", label: "Serviços reais", essential: true, ok: has(specs.services) || has(specs.approvedData) },
    { key: "fotos", label: "Fotos (ou registro de que não tem)", essential: true, ok: has(specs.photos) },
    { key: "logo", label: "Logo (ou registro de que não tem)", essential: true, ok: has(specs.logo) || has(specs.visualIdentity) },
    { key: "depoimentos", label: "Depoimentos (ou registro de que não tem)", essential: true, ok: has(specs.testimonials) },
    { key: "referencias", label: "Referências aprovadas", essential: true, ok: specs.references.length > 0 },
  ];
  const missing = items.filter((i) => i.essential && !i.ok).map((i) => i.label);
  const complete = missing.length === 0;
  const blocked = input.mode === "final" && !complete;
  return {
    complete, blocked, items, missing,
    supervisorNote: blocked
      ? `Gerente segurou a construção: faltam ${missing.join(", ")}. Pendência registrada e mensagem pronta ao cliente; nada começa até completar ou Pabllo liberar manualmente.`
      : complete
        ? "Gerente conferiu o briefing completo e liberou para construção; supervisor acompanha a entrega."
        : "Demonstrativo de prospecção: briefing incompleto não trava, mas nada é inventado.",
  };
}

/** Mensagem pronta para pedir o que falta. Envio sempre manual/aprovado. */
export function buildBriefingRequestMessage(input: {
  companyName: string; missing: string[]; senderName?: string;
}): string {
  const sender = (input.senderName ?? "Pablo").trim().split(/\s+/)[0] || "Pablo";
  const list = input.missing.map((item) => `- ${item}`).join("\n");
  return `Olá, ${input.companyName}! Para começar o site de vocês do jeito certo, `
    + `preciso que me mandem:\n${list}\n\n`
    + "Se algum item vocês não tiverem, me fala que eu registro e a gente segue sem inventar nada.\n\n"
    + sender;
}

/**
 * Editor visual simples do preview (02/01/2027): ajuste fino registrado
 * (texto, cor, fonte dos títulos), aplicado na prévia e levado no
 * comando oficial da próxima versão para o Claude não desfazer.
 * Estrutura, seção nova e animação continuam sendo construção.
 */
export interface VisualAdjustment {
  id: string;
  kind: "texto" | "cor_botoes" | "fonte_titulos";
  /** Texto antigo exato (kind texto) ou alvo do ajuste. */
  target: string;
  value: string;
  createdAt: string;
}

export function parseVisualAdjustments(value: unknown): VisualAdjustment[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const raw = (item && typeof item === "object"
      ? item : {}) as Record<string, unknown>;
    const kind = ["texto", "cor_botoes", "fonte_titulos"].includes(String(raw.kind))
      ? raw.kind as VisualAdjustment["kind"] : null;
    const target = specText(raw.target, 300);
    const val = specText(raw.value, 300);
    if (!kind || !val || (kind === "texto" && !target)) return [];
    if (kind === "cor_botoes" && !/^#[0-9a-fA-F]{6}$/.test(val)) return [];
    return [{
      id: specText(raw.id, 64) || `${kind}-${target}-${val}`,
      kind, target, value: val,
      createdAt: specText(raw.createdAt, 40) || new Date().toISOString(),
    }];
  }).slice(0, 50);
}

const escapeHtml = (text: string): string => text
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Aplica os ajustes registrados no HTML da prévia (sem reescrever o site). */
export function applyVisualAdjustments(
  html: string, adjustments: VisualAdjustment[],
): string {
  let result = html;
  const css: string[] = [];
  for (const adjustment of adjustments) {
    if (adjustment.kind === "texto") {
      result = result.split(escapeHtml(adjustment.target))
        .join(escapeHtml(adjustment.value));
      if (!result.includes(escapeHtml(adjustment.value))) {
        result = result.split(adjustment.target).join(adjustment.value);
      }
    } else if (adjustment.kind === "cor_botoes") {
      css.push(`a[class*="btn"],button,.btn{background-color:${adjustment.value}!important;border-color:${adjustment.value}!important}`);
    } else if (adjustment.kind === "fonte_titulos") {
      const family = adjustment.value.replace(/[^a-zA-Z0-9 ,-]/g, "");
      if (family) css.push(`h1,h2,h3{font-family:${family},sans-serif!important}`);
    }
  }
  if (css.length) {
    const style = `<style data-invertex-ajustes>${css.join("\n")}</style>`;
    result = result.includes("</head>")
      ? result.replace("</head>", `${style}</head>`)
      : style + result;
  }
  return result;
}

export function visualAdjustmentsCommandLines(
  adjustments: VisualAdjustment[],
): string[] {
  if (!adjustments.length) return [];
  return [
    "Ajustes visuais já aprovados por Pabllo no editor do preview (manter exatamente, não desfazer):",
    ...adjustments.map((a) => a.kind === "texto"
      ? `- Texto: trocar "${a.target}" por "${a.value}".`
      : a.kind === "cor_botoes"
        ? `- Cor dos botões: ${a.value}.`
        : `- Fonte dos títulos: ${a.value}.`),
  ];
}

export function siteMotionCommandLines(motion: SiteMotionPrefs): string[] {
  const animation = motion.animation === "nenhuma"
    ? "Animação: nenhuma. Site estático, sem movimento decorativo; só estados de hover/foco e transições mínimas de acessibilidade."
    : motion.animation === "marcante"
      ? "Animação: marcante. Entradas, hover e revelações de rolagem bem presentes e fluidas, sem poluição, sem travar o celular e com prefers-reduced-motion respeitado."
      : "Animação: discreta. Entradas e hover suaves, movimento contido, sem chamar mais atenção que o conteúdo.";
  const scroll = {
    leve: "Rolagem suave: leve, quase nativa, sem efeito de deslize longo.",
    media: "Rolagem suave: média, deslize perceptível e confortável, âncoras compensando a navbar.",
    forte: "Rolagem suave: forte, deslize longo e marcante, sem prender o usuário nem atrasar a leitura no celular.",
  }[motion.smoothScroll];
  return [animation, scroll,
    "Supervisor confere na entrega se a intensidade escolhida foi respeitada: marcante não vira poluição, discreta não vira site morto, nenhuma não ganha animação escondida."];
}

/**
 * Craft Anything padronizado (02/01/2027, ordem de Pabllo): programa
 * aberto storytold/craft-anything (MIT/Apache-2.0, alfa) — não é
 * skill. Estuda a referência em 3 larguras, o Claude Code constrói e
 * ele pontua a semelhança em loop até ~90%, usando o limite da conta
 * Claude. Primeira criação de site: instalar primeiro. Depois: sempre
 * ativo junto das referências aprovadas, antes de gerar, e junto da
 * skill de economia de tokens. Só recriar o que é do dono/cliente ou
 * com permissão; clean room, sem copiar logo/texto de terceiros.
 */
export const CRAFT_ANYTHING = {
  repo: "storytold/craft-anything",
  url: "https://github.com/storytold/craft-anything",
  license: "MIT/Apache-2.0",
  status: "alfa",
} as const;

export const CRAFT_ANYTHING_STANDARD_LINES = [
  `Craft Anything (${CRAFT_ANYTHING.repo}, ${CRAFT_ANYTHING.license}, ${CRAFT_ANYTHING.status}): padrão obrigatório em toda criação de site pelo Claude Code. Não é skill, é programa aberto que estuda a referência e pontua a semelhança da construção.`,
  "Primeira criação de site nesta máquina: instalar primeiro a partir do repositório oficial " + CRAFT_ANYTHING.url + " (releases oficiais), conferir com o comando doctor da ferramenta e só então gerar. Nada é instalado sem o Pabllo estar presente/autorizar na máquina dele.",
  "Depois de instalado: ativar o Craft Anything junto das referências aprovadas ANTES de gerar o site, e junto da skill de economia de tokens (caveman). Estudar a referência aprovada em 3 larguras (desktop, tablet, celular), construir, conferir a semelhança com o layout aprovado e refinar em loop até ~90% ou até o limite de cota — registrando a nota no resumo da entrega.",
  "Clean room sempre: só recriar o que é do Pabllo/cliente ou com permissão registrada. Para cliente, é estudo de referência + conferência de semelhança com o layout aprovado — nunca cópia de site, logo, foto ou texto de terceiros.",
  "A construção usa o limite da conta Claude: não abrir loop infinito. Se a nota travar ou a cota apertar, entregar o melhor resultado com a nota e o que falta, sem fingir 90%.",
] as const;

export interface SiteSkillStep {
  order: number;
  phase: string;
  skill: string;
  purpose: string;
}

const specsText = (specs: ClientSiteSpecs): string => [
  specs.objective, specs.pages.join(" "), specs.features.join(" "),
  specs.visualIdentity, specs.pendingDecisions,
].join(" ").toLowerCase();

/**
 * Skills do kit selecionadas para ESTE site, em ordem de execução.
 * Núcleo sempre: planejar, design, texto, animação com performance,
 * revisão de acabamento e verificação com evidência. Condicionais só
 * quando a especificação pede (3D, logo nova, opções visuais, gesto
 * mobile, biblioteca nova) — skill fora da necessidade não entra, para
 * não pesar o site nem consumir cota à toa. Fora sempre: using-superpowers
 * (burocratiza), indie-payment-kit (Stripe/PayPal; nosso pagamento é
 * Cakto/Pix), scraping/reverse-engineering (não é criação de site).
 */
export function selectSiteSkillPlan(
  specs: ClientSiteSpecs, mode: GenerationMode,
): SiteSkillStep[] {
  const text = specsText(specs);
  const steps: Omit<SiteSkillStep, "order">[] = [];
  const add = (phase: string, skill: string, purpose: string) =>
    steps.push({ phase, skill, purpose });

  if (mode === "final") {
    add("Economia", "caveman",
      "Skill de economia de tokens do kit: ativa do começo ao fim da criação, junto do Craft Anything e das referências aprovadas, sem perder qualidade nem evidência.");
    add("Planejamento", "writing-plans",
      "Transformar as especificações do cliente em plano curto e verificável antes de codar; especificação essencial faltando vira pendência registrada, nunca chute.");
  }
  add("Design", "design-taste-frontend",
    "Direção visual principal do site: composição, tipografia e cor próprias deste comércio, sem cara de IA/template. É a skill de design que manda; frontend-design só entra se esta não estiver disponível.");
  if (/opç(ão|ões)|variaç(ão|ões)|protótipo|prototipo|duas vers|alternativ/.test(text)) {
    add("Design", "prototype",
      "Cliente pediu opções: gerar 2–3 direções visuais realmente diferentes para escolha, sem multiplicar versão à toa.");
  }
  if (/logo|logotipo|marca nova|identidade nova/.test(text)) {
    add("Design", "logo-designer",
      "Só porque o cliente pediu logo nova. Logo oficial existente nunca é redesenhada.");
  }
  if (/mobile|celular|gesto|arrastar|deslizar|app|pwa/.test(text)) {
    add("Design", "apple-design",
      "Princípios de gesto, folha deslizante e movimento físico na experiência mobile, sem copiar a cara da Apple nem descaracterizar a marca do cliente.");
  }
  if (/agendamento|reserva|carrinho|loja|checkout|pagamento|gráfico|grafico|mapa|formulário|formulario|catálogo|catalogo|cardápio|cardapio|pedido/.test(text)) {
    add("Programação", "pick-ui-library",
      "Funcionalidade pede componente/biblioteca: escolher a biblioteca certa e conferir licença antes de adotar; nada de inventar componente complexo do zero.");
  }
  add("Texto", "avoid-ai-writing",
    "Texto do site natural e persuasivo, sem cara de IA, usando só dado real do cliente.");
  add("Animação", "find-animation-opportunities",
    "Mapear onde animação ajuda de verdade — e onde não deve animar — antes de implementar movimento.");
  add("Animação", "gsap-core",
    "Animações fluidas do site (entrada, hover, microinteração) com easing consistente e prefers-reduced-motion respeitado.");
  add("Animação", "gsap-scrolltrigger",
    "Revelações e narrativa ligadas à rolagem, sem travar a rolagem no celular.");
  if (/hero|sequência|sequencia|etapas|linha do tempo/.test(text)) {
    add("Animação", "gsap-timeline",
      "Sequenciar a animação em etapas (hero/cards) com ordem e sobreposição controladas.");
  }
  if (/3d|three|webgl|imersiv|produto girando/.test(text)) {
    add("Animação", "threejs-animation",
      "Só porque a especificação pede 3D: cena leve, com alternativa sem 3D para celular fraco e conteúdo visível se o 3D falhar.");
  }
  if (/shader|gradiente animado|efeito visual único|efeito visual unico/.test(text)) {
    add("Animação", "shader-glsl",
      "Só porque a especificação pede efeito que CSS não faz; conferir performance e compatibilidade mobile.");
  }
  add("Animação", "gsap-performance",
    "Freio de qualidade do movimento: transform/opacity, 60fps, nada de animação pesada derrubando o celular do cliente.");
  add("Revisão", "emil-design-eng",
    "Critério de polimento e microinteração no acabamento dos componentes.");
  add("Revisão", "impeccable",
    "Auditoria e polimento da interface pronta: hierarquia, tipografia, cor, acessibilidade, responsivo mobile/desktop, estados vazios e de erro.");
  add("Revisão", "review-animations",
    "Revisar o código de animação contra padrão alto de acabamento antes de entregar.");
  add("Verificação", "systematic-debugging",
    "Se algo quebrar na construção ou no teste: investigar causa raiz antes de corrigir, sem chute.");
  add("Verificação", "verification-before-completion",
    "Só declarar pronto com evidência: conferir mobile e desktop, links/botões, âncoras, foco, contraste, reduced-motion e os 9 detalhes profissionais.");
  return steps.map((step, index) => ({ order: index + 1, ...step }));
}

export interface GenerationBrief {
  mode: GenerationMode;
  /** Demonstrativo = muse; final = claude_code (decisão 26/12/2026). */
  executor: GenerationExecutor;
  business: {
    name: string; niche: string | null; city: string | null;
    state: string | null; country: string | null; language: string;
    phone: string | null; email: string | null;
    instagramUrl: string | null; address?: string | null; pain?: string | null;
    notes?: string | null;
  };
  /** Especificações do cliente (site final); vazio honesto no demonstrativo. */
  specs: ClientSiteSpecs;
  /** Skills selecionadas para este site, em ordem de execução. */
  skillPlan: SiteSkillStep[];
  /**
   * Comando oficial deste site: texto pronto para executar direto no
   * executor (Claude Code no final, Muse no demonstrativo), sem arquivo
   * MD intermediário. A entrega volta pela fila/MCP do sistema.
   */
  officialCommand: string;
  /** Conferência do gerente de briefing antes de construir. */
  briefing: BriefingAssessment;
  visualAdjustments: VisualAdjustment[];
  instructions: string[];
  feedback: string | null;
  previousVersion: number;
}

const specLine = (label: string, value: string | string[]): string => {
  const text = Array.isArray(value) ? value.join(", ") : value;
  return `- ${label}: ${text || "[não informado — não inventar; registrar como pendência]"}`;
};

/**
 * Comando oficial por site. No final, é a instrução que o Claude Code
 * executa direto (skills do kit instaladas por Pabllo, ativadas na ordem
 * do plano) e devolve pelo MCP do sistema. No demonstrativo, é a
 * instrução da Muse modelando o pensamento das mesmas skills.
 */
export function buildOfficialSiteCommand(input: {
  mode: GenerationMode;
  business: GenerationBrief["business"];
  specs: ClientSiteSpecs;
  skillPlan: SiteSkillStep[];
  feedback?: string | null;
  previousVersion?: number;
  visualAdjustments?: VisualAdjustment[];
}): string {
  const { mode, business, specs, skillPlan } = input;
  const executor = executorForMode(mode);
  const contact = [
    business.phone ? `telefone/WhatsApp ${business.phone}` : null,
    business.email ? `e-mail ${business.email}` : null,
    business.instagramUrl ? `Instagram ${business.instagramUrl}` : null,
    business.address ? `endereço ${business.address}` : null,
  ].filter(Boolean).join("; ") || "[nenhum contato real no cadastro]";
  const skillLines = skillPlan.map((step) =>
    `${step.order}. [${step.phase}] Use a skill \`${step.skill}\` — ${step.purpose}`);
  const lines = [
    mode === "final"
      ? `COMANDO OFICIAL — SITE FINAL DE CLIENTE (executor: Claude Code)`
      : `COMANDO OFICIAL — SITE DEMONSTRATIVO (executor: Muse)`,
    "",
    mode === "final"
      ? "Você é o Claude Code da InVertex Solutions, com as 43 skills do kit instaladas. Execute este site de cliente fechado seguindo as skills selecionadas abaixo, na ordem, ativando uma de cada vez. Não é arquivo MD para guardar: é execução direta, com entrega de volta ao sistema pela fila/MCP."
      : "Você é a Muse da InVertex Solutions. Crie este site demonstrativo modelando o pensamento das skills do kit listadas abaixo (critério de design, animação, revisão e verificação), sem fingir que ativou skill instalada no Claude Code — demonstrativo é seu; site final de cliente é do Claude Code.",
    "",
    "## Cliente / comércio (só dado real)",
    `- Nome: ${business.name}`,
    `- Nicho: ${business.niche ?? "[não informado]"}`,
    `- Cidade/UF: ${[business.city, business.state].filter(Boolean).join("/") || "[não informado]"} · País: ${business.country ?? "Brasil"} · Idioma do site: ${business.language}`,
    `- Contato real: ${contact}`,
    ...(business.pain ? [`- Dor registrada: ${business.pain}`] : []),
    ...(business.notes ? [`- Observações do cadastro: ${business.notes}`] : []),
    "",
    "## Especificações do cliente",
    specLine("Objetivo", specs.objective),
    specLine("Páginas/seções", specs.pages),
    specLine("Funcionalidades", specs.features),
    specLine("Identidade visual", specs.visualIdentity),
    specLine("Paleta", specs.colorPalette),
    specLine("Dados aprovados", specs.approvedData),
    specLine("Referências (modelar, nunca copiar marca/texto)", specs.references),
    specLine("Serviços reais", specs.services),
    specLine("Fotos entregues", specs.photos),
    specLine("Logo entregue", specs.logo),
    specLine("Depoimentos entregues", specs.testimonials),
    specLine("Pendências/decisões em aberto", specs.pendingDecisions),
    "",
    "## Movimento escolhido por Pabllo",
    ...siteMotionCommandLines(specs.motion).map((line) => `- ${line}`),
    ...(input.visualAdjustments?.length ? [
      "",
      "## Ajustes do editor visual (aprovados, manter)",
      ...visualAdjustmentsCommandLines(input.visualAdjustments)
        .map((line) => `- ${line}`),
    ] : []),
    "",
    `## Skills selecionadas para este site, nesta ordem (${skillPlan.length})`,
    ...skillLines,
    "",
    ...(mode === "final" ? [
      "",
      "## Craft Anything — padrão obrigatório antes de gerar",
      ...CRAFT_ANYTHING_STANDARD_LINES.map((line) => `- ${line}`),
      specs.references.length
        ? `- Referências aprovadas deste site para estudar/conferir: ${specs.references.join("; ")}`
        : "- Sem referência aprovada registrada: estudar o layout aprovado nas especificações; não inventar referência nem copiar site de terceiro.",
    ] : []),
    "",
    "Skills fora deste site, não usar: using-superpowers, indie-payment-kit (pagamento nosso é Cakto/Pix), google-maps-scraper, scrapling-official, reverse-engineering-saas e qualquer skill que a especificação não pediu.",
    "",
    "## Regras da casa (valem acima de qualquer skill)",
    "- Só dado real deste comando: serviço, preço, depoimento, avaliação, foto ou cliente que não esteja aqui não existe. Não inventar.",
    "- Identidade do cliente manda no site dele; paleta InVertex (#0A1628, #0057FF, #5B6B82, branco) só onde houver marca do sistema. Logo oficial existente nunca é redesenhada; ícone/logo de marca só arquivo real, nunca redesenho genérico.",
    `- Os 9 detalhes profissionais, todos: ${SITE_NINE_DETAILS.join("; ")}.`,
    "- Um único HTML autocontido (CSS/JS embutidos, até 1,5 MB), responsivo mobile e desktop. Animação é progressiva: conteúdo visível e site utilizável mesmo sem JS ou sem CDN; dependência externa nunca é obrigatória.",
    "- Botão de WhatsApp somente com o telefone real acima, número exato. Sem telefone real, sem botão.",
    mode === "final"
      ? "- Especificação essencial faltando ou pendência que muda o site: não chutar. Registre a pendência no resumo da entrega; se impedir a construção, devolva a falha pela fila (fail_task) com o motivo."
      : "- Demonstrativo de prospecção: sem preço, sem promessa de resultado, sem depoimento. O comércio ainda não é cliente.",
    "- Não publicar, não fazer deploy, não mexer em domínio e não enviar mensagem ao cliente. Quem aprova e publica é o Pabllo no Studio.",
    ...(input.feedback
      ? ["", "## Feedback da versão anterior (corrigir nesta versão)", input.feedback]
      : []),
    ...(input.previousVersion
      ? [`- Versão anterior: ${input.previousVersion}. Esta é uma regeneração: manter o que foi aprovado e corrigir o feedback.`]
      : []),
    "",
    "## Entrega de volta ao sistema (fila/MCP)",
    executor === "claude_code"
      ? "1. No MCP invertex, liste com list_pending_tasks (taskType: \"site_generation\") e assuma esta tarefa com claim_task. Só tarefa com executor claude_code é sua; demonstrativo é da Muse."
      : "1. Assuma esta tarefa na fila (claim). Só tarefa com executor muse é sua; site final de cliente é do Claude Code.",
    "2. Construa e verifique o site seguindo o plano de skills acima.",
    executor === "claude_code"
      ? "3. Devolva pelo MCP com submit_site (taskId da tarefa assumida, html completo e summary curto com as skills usadas e a evidência de verificação). Sem MCP, o equivalente é POST /api/agent/tasks/{id}/site com { html, summary }."
      : "3. Devolva o HTML completo em POST /api/agent/tasks/{id}/site com { html, summary } (summary curto com a evidência de verificação).",
    "4. A entrega entra como aguardando aprovação no Studio. Não declare o site publicado: aprovação e publicação são do Pabllo.",
    "5. Se não der para construir, registre fail_task com o motivo real em português. Nunca devolva site incompleto fingindo pronto.",
  ];
  return lines.join("\n");
}

/**
 * Briefing da tarefa da ponte: só dado real do lead/cliente. A IA cria o
 * visual livremente, mas nunca inventa serviço, preço, depoimento, cliente
 * ou avaliação que não esteja no cadastro.
 */
export function buildGenerationBrief(input: {
  mode: GenerationMode;
  candidate: GenerationCandidate & { address?: string | null; pain?: string | null; notes?: string | null };
  feedback?: string | null;
  previousVersion?: number;
  /** Especificações do cliente (site final): briefing do projeto + tela. */
  specs?: ClientSiteSpecs;
  visualAdjustments?: VisualAdjustment[];
}): GenerationBrief {
  const c = input.candidate;
  const country = c.countryCode ? countryByCode(c.countryCode)
    : countryByName(c.country) ?? countryByCode("BR");
  const language = messageLanguageFor(country);
  const executor = executorForMode(input.mode);
  const specs = input.specs ?? EMPTY_CLIENT_SITE_SPECS;
  const skillPlan = selectSiteSkillPlan(specs, input.mode);
  const business: GenerationBrief["business"] = {
    name: c.companyName.trim(),
    niche: c.niche?.trim() || null,
    city: c.city?.trim() || null,
    state: c.state?.trim() || null,
    country: country.name,
    language,
    phone: c.phone?.trim() || null,
    email: c.email?.trim() || null,
    instagramUrl: c.instagramUrl?.trim() || null,
    address: c.address?.trim() || null,
    pain: c.pain?.trim() || null,
    notes: c.notes?.trim() || null,
  };
  const feedback = input.feedback?.trim() || null;
  const previousVersion = input.previousVersion ?? 0;
  const visualAdjustments = input.visualAdjustments ?? [];
  const briefing = assessSiteBriefing({
    mode: input.mode, candidate: c, specs,
  });
  return {
    mode: input.mode,
    executor,
    business,
    specs,
    skillPlan,
    briefing,
    visualAdjustments,
    officialCommand: buildOfficialSiteCommand({
      mode: input.mode, business, specs, skillPlan, feedback,
      previousVersion, visualAdjustments,
    }),
    instructions: [
      input.mode === "demonstrativo"
        ? "Executor: Muse. Site demonstrativo premium para prospecção, modelando o pensamento das skills do kit (plano em skillPlan), sem fingir skill ativada. O comércio ainda não é cliente: sem preço, sem promessa de resultado, sem depoimento inventado."
        : "Executor: Claude Code, com as 43 skills do kit instaladas. Site final de cliente fechado: executar o comando oficial (officialCommand) ativando as skills do plano (skillPlan) na ordem e devolver pelo MCP submit_site para aprovação no Studio.",
      ...(input.mode === "final"
        ? [`Craft Anything padronizado: ${CRAFT_ANYTHING_STANDARD_LINES.join(" ")}`]
        : []),
      "Qualidade extrema, cara de expert: nada de cara de IA, caixas quadradas genéricas ou ícones genéricos. Composição própria para este comércio e nicho.",
      "Paleta InVertex quando houver marca do sistema (azul-marinho #0A1628, azul vivo #0057FF, cinza-azulado #5B6B82, branco); a identidade visual do comércio manda no site dele.",
      `Aplicar e conferir os 9 detalhes profissionais: ${SITE_NINE_DETAILS.join("; ")}.`,
      "Usar somente os dados reais deste briefing e das especificações. Serviço, preço, avaliação, depoimento ou foto que não esteja aqui não existe: não inventar.",
      "Botão de WhatsApp somente se houver telefone real no briefing, com o número exato. Contato exibido é só o real.",
      `Devolver um único HTML autocontido (CSS/JS embutidos, sem dependência externa obrigatória), responsivo mobile e desktop, no idioma do país do comércio (${LANGUAGE_NAMES[language] ?? language}, lang="${language}"), moeda ${country.currency} se houver preço real.`,
      "Antes de devolver, conferir: sem overflow, âncoras abaixo da navbar, foco visível, contraste, reduced-motion.",
      "Não publicar, não fazer deploy e não enviar mensagem: a entrega entra aguardando aprovação do Pabllo no Studio.",
    ],
    feedback,
    previousVersion,
  };
}

const MAX_SITE_HTML_BYTES = 1_500_000;

/**
 * Valida o HTML devolvido pela IA: documento completo, autocontido e com
 * os marcadores mínimos dos 9 detalhes verificáveis por código (favicon,
 * OG, viewport, footer, âncoras). O restante é conferência humana na
 * aprovação do preview — nada aqui finge qualidade visual.
 */
export function validateGeneratedSiteHtml(html: unknown): {
  ok: boolean; error?: string; checks: Record<string, boolean>;
} {
  const checks: Record<string, boolean> = {
    documento: false, viewport: false, titulo: false, favicon: false,
    openGraph: false, footer: false, scrollSuave: false, reducedMotion: false,
  };
  if (typeof html !== "string" || !html.trim()) {
    return { ok: false, error: "HTML do site vazio.", checks };
  }
  if (new TextEncoder().encode(html).length > MAX_SITE_HTML_BYTES) {
    return { ok: false, error: "HTML acima do limite de 1,5 MB.", checks };
  }
  const lower = html.toLowerCase();
  checks.documento = lower.includes("<!doctype html") && lower.includes("</html>");
  checks.viewport = /name=["']viewport["']/.test(lower);
  checks.titulo = /<title>[^<]+<\/title>/.test(lower);
  checks.favicon = /rel=["'][^"']*icon[^"']*["']/.test(lower);
  checks.openGraph = lower.includes('property="og:title"')
    || lower.includes("property='og:title'");
  checks.footer = lower.includes("<footer");
  checks.scrollSuave = lower.includes("scroll-behavior") || lower.includes("lenis");
  checks.reducedMotion = lower.includes("prefers-reduced-motion");
  const missing = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length > 0) {
    return {
      ok: false,
      error: `Site incompleto, faltando: ${missing.join(", ")}.`,
      checks,
    };
  }
  return { ok: true, checks };
}

/**
 * Mensagem personalizada com o link do preview publicado. Só dado real;
 * assinatura só com o primeiro nome de quem chama. Envio manual, sempre.
 */
export function buildPreviewMessage(input: {
  companyName: string;
  city?: string | null;
  niche?: string | null;
  mode: GenerationMode;
  previewUrl: string;
  senderName: string;
  country?: string | null;
  countryCode?: string | null;
}): string {
  const sender = input.senderName.trim().split(/\s+/)[0] || "Pablo";
  const country = input.countryCode ? countryByCode(input.countryCode)
    : countryByName(input.country);
  const lang = country ? messageLanguageFor(country) : "pt";
  if (lang === "en") {
    return input.mode === "final"
      ? `Hi ${input.companyName}! Your website is ready: ${input.previewUrl}\n\nTake a look and tell me what you'd like adjusted.\n\n${sender}`
      : `Hi ${input.companyName}! I noticed you don't have a website yet and built a preview of how yours could look: ${input.previewUrl}\n\nIt's just a demo, no commitment. If you like it, I can put it live with your domain. Want the details?\n\n${sender}`;
  }
  if (lang === "es") {
    return input.mode === "final"
      ? `¡Hola, ${input.companyName}! Su sitio web está listo: ${input.previewUrl}\n\nÉchenle un vistazo y díganme qué quieren ajustar.\n\n${sender}`
      : `¡Hola, ${input.companyName}! Vi que todavía no tienen sitio web y preparé una vista previa de cómo quedaría el suyo: ${input.previewUrl}\n\nEs solo una demostración, sin compromiso. Si les gusta, lo dejo en línea con su dominio. ¿Quieren los detalles?\n\n${sender}`;
  }
  if (lang !== "pt") {
    return input.mode === "final"
      ? `Hi ${input.companyName}! Your website is ready: ${input.previewUrl}\n\n${sender}`
      : `Hi ${input.companyName}! I built a preview of your future website: ${input.previewUrl}\n\nIt's just a demo, no commitment. Want the details?\n\n${sender}`;
  }
  const city = input.city?.trim() ? ` aqui em ${input.city.trim()}` : "";
  if (input.mode === "final") {
    return `Olá, ${input.companyName}! O site de vocês ficou pronto: ${input.previewUrl}\n\n`
      + `Dá uma olhada com calma e me fala o que quer ajustar.\n\n${sender}`;
  }
  return `Olá, ${input.companyName}! Vi que vocês ainda não têm site${city} `
    + `e montei uma prévia de como ficaria o de vocês: ${input.previewUrl}\n\n`
    + `É só uma demonstração, sem compromisso. Se gostar, eu deixo ele no ar `
    + `com o domínio de vocês. Quer que eu te passe os detalhes?\n\n${sender}`;
}

/** Próximo estado ao aprovar/rejeitar; transição inválida retorna null. */
export function nextGenerationStatus(
  current: GenerationStatus,
  action: "aprovar" | "rejeitar" | "regenerar" | "cancelar",
): GenerationStatus | null {
  if (action === "aprovar") {
    return current === "aguardando_aprovacao" ? "aprovado_publicado" : null;
  }
  if (action === "rejeitar") {
    return current === "aguardando_aprovacao" ? "rejeitado" : null;
  }
  if (action === "regenerar") {
    return ["rejeitado", "falhou", "aprovado_publicado"].includes(current)
      ? "na_fila" : null;
  }
  return ["na_fila", "gerando", "rejeitado", "falhou"].includes(current)
    ? "cancelado" : null;
}
