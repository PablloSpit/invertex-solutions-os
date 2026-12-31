import { MAKERS_PACKAGES, makersPackageForName } from "./makers.ts";

export const SOCIAL_TABS = [
  { id: "visao", label: "Visão geral" },
  { id: "makers", label: "Social Media / Makers" },
  { id: "banco", label: "Banco do cliente" },
  { id: "contas", label: "Contas" },
  { id: "radar", label: "Radar e concorrentes" },
  { id: "conteudo", label: "Conteúdo e roteiros" },
  { id: "padroes", label: "Padrões" },
  { id: "calendario", label: "Calendário e aprovações" },
  { id: "mensagens", label: "Mensagens e automações" },
  { id: "threads", label: "Threads" },
  { id: "metricas", label: "Métricas" },
  { id: "configuracoes", label: "Configurações e IAs" },
] as const;

export const SOCIAL_AI_FUNCTIONS = [
  { id: "captacao", label: "Captação de clientes" },
  { id: "radar", label: "Radar e concorrentes" },
  { id: "conteudo", label: "Ideias e roteiros" },
  { id: "carrossel", label: "Carrosséis e posts (Codex)" },
  { id: "video", label: "Vídeos e edição (Claude)" },
  { id: "calendario", label: "Calendário de conteúdo (Muse)" },
  { id: "publicacao", label: "Publicação aprovada (Muse)" },
  { id: "relatorio", label: "Relatório do cliente (Muse)" },
  { id: "mensagens", label: "Mensagens e vendas" },
  { id: "metricas", label: "Métricas e aprendizado" },
] as const;

/** Divisão definida por Pabllo em 30/12/2026. Editável na tela. */
export const SOCIAL_AI_DEFAULTS: Record<string, string> = {
  captacao: "agent:muse", radar: "agent:muse", conteudo: "agent:muse",
  carrossel: "agent:codex", video: "agent:claude_code",
  calendario: "agent:muse", publicacao: "agent:muse",
  relatorio: "agent:muse", mensagens: "agent:muse", metricas: "agent:muse",
};

export type SocialPlatform = "instagram" | "threads";
export type SocialAccountType = "pessoal" | "empresa" | "outro";
export type SocialContentStatus =
  | "ideia" | "roteiro" | "producao" | "aguardando_aprovacao"
  | "aprovado" | "agendado" | "publicado" | "recusado" | "erro";

export interface SocialAccount {
  id: string;
  platform: SocialPlatform;
  handle: string;
  label: string;
  type: SocialAccountType;
  connected: boolean;
  connectionStatus: string;
  lastSyncAt: string | null;
  tone: string;
  audience: string;
  objective: string;
  whatsapp: string;
  welcomeEnabled: boolean;
  welcomeMessage: string;
  keywordEnabled: boolean;
  keyword: string;
  keywordReply: string;
  keywordDirect: string;
  fallbackMessage: string;
  salesMessage: string;
  approvalRequired: boolean;
  paused: boolean;
}

export interface SocialCompetitor {
  id: string;
  accountId: string;
  handle: string;
  niche: string;
  priority: "alta" | "media" | "baixa";
  notes: string;
}

export interface SocialTrend {
  id: string;
  accountId: string;
  competitor: string;
  url: string;
  format: string;
  theme: string;
  hook: string;
  publishedAt: string;
  views: number | null;
  profileAverageViews: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  ageHours: number | null;
  hookScore: number;
  trendScore: number;
  fitScore: number;
  notes: string;
}

export interface SocialPattern {
  id: string;
  accountId: string;
  kind: "carrossel" | "reel_ia" | "video_rosto" | "post" | "stories" | "threads";
  name: string;
  structure: string;
  visual: string;
  editing: string;
  caption: string;
  hashtags: string;
  cta: string;
  active: boolean;
}

export interface SocialContent {
  id: string;
  accountId: string;
  /** Cliente do serviço Makers; vazio = conta própria. */
  clientId: string;
  platform: SocialPlatform;
  format: string;
  title: string;
  objective: string;
  hook: string;
  script: string;
  scenes: string;
  caption: string;
  hashtags: string;
  cta: string;
  mediaUrl: string;
  status: SocialContentStatus;
  scheduledAt: string;
  version: number;
  approvedVersion: number | null;
  approvedAt: string | null;
  sourceTrendId: string;
  notes: string;
  updatedAt: string;
}

export interface SocialFlow {
  id: string;
  accountId: string;
  name: string;
  trigger: "novo_seguidor" | "palavra_chave" | "comentario" | "direct" | "intencao_venda";
  keyword: string;
  publicReply: string;
  directMessage: string;
  destination: "direct" | "whatsapp" | "humano";
  enabled: boolean;
  requiresApproval: boolean;
}

export interface SocialMetric {
  id: string;
  accountId: string;
  date: string;
  followers: number | null;
  reach: number | null;
  views: number | null;
  interactions: number | null;
  profileVisits: number | null;
  linkClicks: number | null;
  directs: number | null;
  leads: number | null;
  sales: number | null;
  source: "manual" | "api_oficial";
  notes: string;
}

export interface SocialEvent {
  id: string;
  at: string;
  accountId: string;
  type: string;
  detail: string;
  status: string;
}

export interface SocialPackage {
  id: string;
  name: string;
  /** O que entra no pacote, em texto editável pelo sócio. */
  deliverables: string;
  /** Quantidades mensais; null = a definir, nunca inventado. */
  carouselsPerMonth: number | null;
  videosPerMonth: number | null;
  storiesPerMonth: number | null;
  /** Preço mensal em centavos; null = preço a definir. */
  monthlyPriceCents: number | null;
  captureIncluded: boolean;
  calendarIncluded: boolean;
  reportIncluded: boolean;
  active: boolean;
}

export type SocialClientStatus =
  | "captacao" | "onboarding" | "producao" | "aguardando_aprovacao"
  | "ativo" | "pausado" | "encerrado";

export interface SocialClientService {
  id: string;
  businessName: string;
  contactName: string;
  handle: string;
  packageId: string;
  status: SocialClientStatus;
  objective: string;
  offer: string;
  keyword: string;
  whatsapp: string;
  tone: string;
  audience: string;
  /** O que o cliente já tem: fotos, vídeos, logo, depoimentos. */
  materialNotes: string;
  /** Cliente do CRM ligado pelo webhook Cakto; vazio = só no Hub. */
  crmClientId: string;
  email: string;
  /** Assinatura Cakto que paga o pacote; vazio = sem assinatura ligada. */
  caktoSubscriptionId: string;
  nextReportOn: string;
  notes: string;
  /** Acesso de parceiro Meta ao Instagram do cliente (sem senha dele). */
  metaPartnerStatus: "nao_solicitado" | "solicitado" | "conectado";
}

export type SocialCaptureStatus =
  | "novo" | "qualificando" | "whatsapp" | "proposta" | "cliente" | "perdido";

export interface SocialCaptureLead {
  id: string;
  businessName: string;
  handle: string;
  source: string;
  interest: string;
  status: SocialCaptureStatus;
  nextAction: string;
  notes: string;
}

export type SocialAssetKind =
  | "foto" | "video" | "logo" | "arte" | "texto" | "depoimento" | "referencia" | "outro";

export interface SocialClientAsset {
  id: string;
  clientId: string;
  kind: SocialAssetKind;
  title: string;
  /** Link externo ou caminho no armazenamento privado do sistema. */
  url: string;
  storagePath: string;
  mime: string;
  tags: string;
  /** Direito de uso confirmado pelo cliente; sem isso, não publicar. */
  usageConfirmed: boolean;
  notes: string;
  createdAt: string;
}

export interface SocialHubConfig {
  version: 1;
  accounts: SocialAccount[];
  competitors: SocialCompetitor[];
  trends: SocialTrend[];
  patterns: SocialPattern[];
  contents: SocialContent[];
  packages: SocialPackage[];
  clients: SocialClientService[];
  captureLeads: SocialCaptureLead[];
  clientAssets: SocialClientAsset[];
  flows: SocialFlow[];
  metrics: SocialMetric[];
  events: SocialEvent[];
  aiAssignments: Record<string, string>;
  settings: {
    hashtagCount: number;
    frequency: string;
    preferredTimes: string;
    forbiddenWords: string;
    offers: string;
    alertOwner: boolean;
    autoPublish: boolean;
    /** ID da empresa InVertex no Meta Business (o cliente concede a ele). */
    metaBusinessId: string;
  };
}

const text = (value: unknown, max = 4000) =>
  typeof value === "string" ? value.slice(0, max) : "";
const bool = (value: unknown, fallback = false) =>
  typeof value === "boolean" ? value : fallback;
const numOrNull = (value: unknown) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const score = (value: unknown) => Math.max(0, Math.min(10, Number(value) || 0));
const list = <T>(value: unknown): T[] => Array.isArray(value) ? value as T[] : [];
const id = (value: unknown, fallback: string) => text(value, 80) || fallback;

function account(input: Partial<SocialAccount>, fallback: SocialAccount): SocialAccount {
  return {
    ...fallback,
    id: id(input.id, fallback.id),
    platform: input.platform === "threads" ? "threads" : "instagram",
    handle: text(input.handle, 80).replace(/^@/, "").trim(),
    label: text(input.label, 100) || fallback.label,
    type: ["pessoal", "empresa", "outro"].includes(String(input.type))
      ? input.type as SocialAccountType : fallback.type,
    connected: bool(input.connected),
    connectionStatus: text(input.connectionStatus, 160) || fallback.connectionStatus,
    lastSyncAt: text(input.lastSyncAt, 40) || null,
    tone: text(input.tone, 500),
    audience: text(input.audience, 500),
    objective: text(input.objective, 500),
    whatsapp: text(input.whatsapp, 30).replace(/\D/g, ""),
    welcomeEnabled: bool(input.welcomeEnabled),
    welcomeMessage: text(input.welcomeMessage, 1500),
    keywordEnabled: bool(input.keywordEnabled),
    keyword: text(input.keyword, 60).trim(),
    keywordReply: text(input.keywordReply, 1000),
    keywordDirect: text(input.keywordDirect, 1500),
    fallbackMessage: text(input.fallbackMessage, 1500),
    salesMessage: text(input.salesMessage, 1500),
    approvalRequired: bool(input.approvalRequired, true),
    paused: bool(input.paused),
  };
}

export function defaultSocialHub(ownerEmail = ""): SocialHubConfig {
  const isPablo = /pabllo|pablo/i.test(ownerEmail);
  const base = {
    connected: false,
    connectionStatus: "Aguardando conexão oficial Meta",
    lastSyncAt: null,
    tone: "", audience: "", objective: "", whatsapp: isPablo ? "12988526733" : "",
    welcomeEnabled: false, welcomeMessage: "", keywordEnabled: false, keyword: "",
    keywordReply: "", keywordDirect: "", fallbackMessage: "", salesMessage: "",
    approvalRequired: true, paused: false,
  };
  const accounts: SocialAccount[] = [
    account({ ...base, id: "ig-pessoal", platform: "instagram", type: "pessoal",
      label: "Instagram pessoal", handle: isPablo ? "pabloviicto_r" : "",
      tone: "Direto, humano, empreendedorismo, família e fé sem exagero.",
      audience: "Empreendedores e pessoas que querem crescer com disciplina.",
      objective: "Autoridade, relacionamento e oportunidades qualificadas.",
      welcomeMessage: "Obrigado por seguir. Aqui eu compartilho bastidores, marketing e empreendedorismo na prática. O que você está construindo hoje?",
      keyword: "SITE", keywordReply: "Te chamei no Direct.",
      keywordDirect: "Vi seu comentário. Me conta rapidinho: qual é o seu negócio e o que você quer melhorar no site ou no Google?",
      fallbackMessage: "Obrigado pelo comentário. Me conta um pouco mais do que você precisa que eu te respondo por aqui.",
      salesMessage: "Perfeito. Para eu entender seu caso e não te passar algo genérico, me chama no WhatsApp que continuo por lá.",
    }, {} as SocialAccount),
    account({ ...base, id: "ig-empresa", platform: "instagram", type: "empresa",
      label: "Instagram da empresa", handle: isPablo ? "invertexsolutions" : "",
      tone: "Profissional, direto e comercial, sem promessa irreal.",
      audience: "Comércios locais que precisam de site, Google, NFC, Fideliza e automação.",
      objective: "Gerar conversas qualificadas e vendas.",
      welcomeMessage: "Obrigado por seguir a InVertex Solutions. Ajudamos comércios com site, Perfil do Google, placas NFC, Fideliza e automação. Qual dessas frentes você quer melhorar?",
      keyword: "SITE", keywordReply: "Te chamei no Direct com os próximos passos.",
      keywordDirect: "Vi que você comentou SITE. Qual é o nome do seu comércio e você já tem site ou Perfil no Google?",
      fallbackMessage: "Obrigado pelo comentário. Me chama no Direct com o nome do seu comércio que eu te ajudo a entender o melhor caminho.",
      salesMessage: "Ótimo. Vou te direcionar para o WhatsApp para qualificar seu comércio e passar a proposta certa, sem enrolação.",
    }, {} as SocialAccount),
    account({ ...base, id: "threads-pessoal", platform: "threads", type: "pessoal",
      label: "Threads pessoal", handle: isPablo ? "pabloviicto_r" : "",
      tone: "Conversa curta, opinião prática e bastidor.",
      audience: "Empreendedores e criadores.",
      objective: "Relacionamento, autoridade e conversas.",
    }, {} as SocialAccount),
    account({ ...base, id: "threads-empresa", platform: "threads", type: "empresa",
      label: "Threads da empresa", handle: isPablo ? "invertexsolutions" : "",
      tone: "Dicas rápidas para comércios locais.",
      audience: "Comércios locais.",
      objective: "Autoridade e conversas qualificadas.",
    }, {} as SocialAccount),
  ];
  const patterns: SocialPattern[] = [
    { id: "padrao-invertex-carrossel", accountId: "ig-empresa", kind: "carrossel",
      name: "InVertex — dor, diagnóstico e CTA",
      structure: "Capa com dor real; 3 a 5 páginas de diagnóstico; solução; exemplo; CTA por palavra-chave.",
      visual: "Azul-marinho #0A1628, azul #0057FF, branco, tipografia forte, pouco texto por página.",
      editing: "Não se aplica.", caption: "Legenda curta, direta e sem promessa garantida.",
      hashtags: "5 hashtags reais do nicho", cta: "Comente SITE", active: true },
    { id: "padrao-invertex-reel", accountId: "ig-empresa", kind: "reel_ia",
      name: "InVertex — Reel com IA",
      structure: "Problema visível; erro; solução; demonstração; CTA.",
      visual: "Motion profissional, sem personagem genérico e sem logo ocupando a tela.",
      editing: "20 a 45s, legenda palavra a palavra, cortes rápidos e áudio em alta somente quando real.",
      caption: "Legenda curta com CTA.", hashtags: "5 hashtags reais do nicho",
      cta: "Comente SITE", active: true },
    { id: "padrao-pessoal-video", accountId: "ig-pessoal", kind: "video_rosto",
      name: "Pessoal — vídeo com rosto",
      structure: "Gancho forte; história ou erro; aprendizado; aplicação prática; CTA.",
      visual: "Rosto bem iluminado, enquadramento limpo e texto de apoio sem poluição.",
      editing: "Cortes nos silêncios, zoom leve nos pontos fortes, legenda palavra a palavra e capa com frase curta.",
      caption: "Texto humano, sem clichê.", hashtags: "5 hashtags reais do nicho",
      cta: "Comente sua opinião", active: true },
    { id: "padrao-pessoal-carrossel", accountId: "ig-pessoal", kind: "carrossel",
      name: "Pessoal — aprendizado prático",
      structure: "Capa com tensão; contexto; erro; virada; passo prático; fechamento.",
      visual: "Limpo, pessoal e diferente do padrão comercial da InVertex.",
      editing: "Não se aplica.", caption: "Legenda em primeira pessoa.",
      hashtags: "5 hashtags reais do nicho", cta: "Salve e compartilhe", active: true },
  ];
  // Valores aprovados por Pabllo em 30/12/2026 (makers.ts).
  const packages: SocialPackage[] = MAKERS_PACKAGES.map((pkg) => ({
    id: pkg.id, name: pkg.name, deliverables: pkg.deliverables,
    carouselsPerMonth: pkg.carouselsPerMonth,
    videosPerMonth: pkg.videosPerMonth,
    storiesPerMonth: pkg.storiesPerMonth,
    monthlyPriceCents: pkg.monthlyPriceCents,
    captureIncluded: pkg.captureIncluded,
    calendarIncluded: pkg.calendarIncluded,
    reportIncluded: pkg.reportIncluded, active: true,
  }));
  return {
    version: 1, accounts, competitors: [], trends: [], patterns,
    contents: [], packages, clients: [], captureLeads: [], clientAssets: [],
    flows: [], metrics: [], events: [],
    aiAssignments: { ...SOCIAL_AI_DEFAULTS },
    settings: {
      hashtagCount: 5, frequency: "", preferredTimes: "",
      forbiddenWords: "primeiro lugar garantido, venda garantida, resultado garantido",
      offers: "Sites, Otimização Google, placas NFC, Fideliza, link inteligente, mini apps e Social Media / Makers.",
      alertOwner: true, autoPublish: false, metaBusinessId: "",
    },
  };
}

export function parseSocialHub(input: unknown, ownerEmail = ""): SocialHubConfig {
  const d = defaultSocialHub(ownerEmail);
  if (!input || typeof input !== "object") return d;
  const v = input as Partial<SocialHubConfig>;
  const accounts = list<Partial<SocialAccount>>(v.accounts).slice(0, 20)
    .map((item, index) => account(item, d.accounts[index] ?? d.accounts[0]));
  return {
    version: 1,
    accounts: accounts.length ? accounts : d.accounts,
    competitors: list<Partial<SocialCompetitor>>(v.competitors).slice(0, 200).map((x, i) => ({
      id: id(x.id, `concorrente-${i + 1}`), accountId: text(x.accountId, 80),
      handle: text(x.handle, 80).replace(/^@/, ""), niche: text(x.niche, 160),
      priority: ["alta", "media", "baixa"].includes(String(x.priority)) ? x.priority! : "media",
      notes: text(x.notes, 1000),
    })),
    trends: list<Partial<SocialTrend>>(v.trends).slice(0, 500).map((x, i) => ({
      id: id(x.id, `tendencia-${i + 1}`), accountId: text(x.accountId, 80),
      competitor: text(x.competitor, 80), url: text(x.url, 500),
      format: text(x.format, 60), theme: text(x.theme, 240), hook: text(x.hook, 500),
      publishedAt: text(x.publishedAt, 40), views: numOrNull(x.views),
      profileAverageViews: numOrNull(x.profileAverageViews), likes: numOrNull(x.likes),
      comments: numOrNull(x.comments), shares: numOrNull(x.shares), saves: numOrNull(x.saves),
      ageHours: numOrNull(x.ageHours), hookScore: score(x.hookScore),
      trendScore: score(x.trendScore), fitScore: score(x.fitScore), notes: text(x.notes, 1000),
    })),
    patterns: list<Partial<SocialPattern>>(v.patterns).slice(0, 100).map((x, i) => ({
      id: id(x.id, `padrao-${i + 1}`), accountId: text(x.accountId, 80),
      kind: ["carrossel", "reel_ia", "video_rosto", "post", "stories", "threads"].includes(String(x.kind))
        ? x.kind! : "post",
      name: text(x.name, 160), structure: text(x.structure, 2000),
      visual: text(x.visual, 1000), editing: text(x.editing, 2000),
      caption: text(x.caption, 1000), hashtags: text(x.hashtags, 500),
      cta: text(x.cta, 300), active: bool(x.active, true),
    })),
    contents: list<Partial<SocialContent>>(v.contents).slice(0, 1000).map((x, i) => ({
      id: id(x.id, `conteudo-${i + 1}`), accountId: text(x.accountId, 80),
      clientId: text(x.clientId, 80),
      platform: x.platform === "threads" ? "threads" : "instagram",
      format: text(x.format, 60), title: text(x.title, 240), objective: text(x.objective, 300),
      hook: text(x.hook, 500), script: text(x.script, 8000), scenes: text(x.scenes, 4000),
      caption: text(x.caption, 3000), hashtags: normalizeHashtags(text(x.hashtags, 500)),
      cta: text(x.cta, 300), mediaUrl: text(x.mediaUrl, 500),
      status: ["ideia", "roteiro", "producao", "aguardando_aprovacao", "aprovado",
        "agendado", "publicado", "recusado", "erro"].includes(String(x.status))
        ? x.status! : "ideia",
      scheduledAt: text(x.scheduledAt, 40), version: Math.max(1, Number(x.version) || 1),
      approvedVersion: numOrNull(x.approvedVersion), approvedAt: text(x.approvedAt, 40) || null,
      sourceTrendId: text(x.sourceTrendId, 80), notes: text(x.notes, 1000),
      updatedAt: text(x.updatedAt, 40),
    })),
    packages: (list<Partial<SocialPackage>>(v.packages).length
      ? list<Partial<SocialPackage>>(v.packages) : d.packages).slice(0, 50).map((x, i) => {
      // Migração 30/12/2026: pacote Makers salvo sem preço/quantidades
      // recebe os valores aprovados; preço/quantidade editados pelo
      // sócio nunca são sobrescritos.
      const approved = MAKERS_PACKAGES.find((pkg) => pkg.id === x.id)
        ?? makersPackageForName(text(x.name, 160));
      const savedPrice = numOrNull(x.monthlyPriceCents);
      const savedDeliverables = text(x.deliverables, 3000);
      const legacyDeliverables = [
        "Diagnóstico do perfil, oferta e palavra-chave de captação, bio e destaques orientados, roteiro de abordagem e direcionamento para o WhatsApp.",
        "Carrosséis pelo Codex, vídeos pelo Claude, legendas e hashtags, calendário e publicação somente após aprovação da versão exata.",
        "Captação, conteúdo, calendário, publicação aprovada, banco de conteúdo do cliente e relatório mensal com números reais.",
      ];
      return {
        id: id(x.id, `pacote-${i + 1}`), name: text(x.name, 160),
        deliverables: approved && (!savedDeliverables
          || legacyDeliverables.includes(savedDeliverables)
          || (savedDeliverables.endsWith("Pagamento mensal pela Cakto.")
            && !savedDeliverables.includes("Condição de lançamento")))
          ? approved.deliverables : savedDeliverables,
        carouselsPerMonth: numOrNull(x.carouselsPerMonth)
          ?? approved?.carouselsPerMonth ?? null,
        videosPerMonth: numOrNull(x.videosPerMonth)
          ?? approved?.videosPerMonth ?? null,
        storiesPerMonth: numOrNull(x.storiesPerMonth)
          ?? approved?.storiesPerMonth ?? null,
        monthlyPriceCents: savedPrice && savedPrice > 0
          ? savedPrice : approved?.monthlyPriceCents ?? savedPrice,
        captureIncluded: typeof x.captureIncluded === "boolean"
          ? x.captureIncluded : approved?.captureIncluded ?? false,
        calendarIncluded: typeof x.calendarIncluded === "boolean"
          ? x.calendarIncluded : approved?.calendarIncluded ?? false,
        reportIncluded: bool(x.reportIncluded, true),
        active: bool(x.active, true),
      };
    }),
    clients: list<Partial<SocialClientService>>(v.clients).slice(0, 500).map((x, i) => ({
      id: id(x.id, `cliente-makers-${i + 1}`),
      businessName: text(x.businessName, 200), contactName: text(x.contactName, 160),
      handle: text(x.handle, 80).replace(/^@/, ""), packageId: text(x.packageId, 80),
      status: ["captacao", "onboarding", "producao", "aguardando_aprovacao",
        "ativo", "pausado", "encerrado"].includes(String(x.status))
        ? x.status! : "captacao",
      objective: text(x.objective, 1000), offer: text(x.offer, 1000),
      keyword: text(x.keyword, 60), whatsapp: text(x.whatsapp, 30).replace(/\D/g, ""),
      tone: text(x.tone, 500), audience: text(x.audience, 500),
      materialNotes: text(x.materialNotes, 2000),
      crmClientId: text(x.crmClientId, 80), email: text(x.email, 200),
      caktoSubscriptionId: text(x.caktoSubscriptionId, 160),
      nextReportOn: text(x.nextReportOn, 20), notes: text(x.notes, 2000),
      metaPartnerStatus: ["solicitado", "conectado"].includes(String(x.metaPartnerStatus))
        ? x.metaPartnerStatus! : "nao_solicitado",
    })),
    captureLeads: list<Partial<SocialCaptureLead>>(v.captureLeads).slice(0, 1000).map((x, i) => ({
      id: id(x.id, `captacao-${i + 1}`), businessName: text(x.businessName, 200),
      handle: text(x.handle, 80).replace(/^@/, ""), source: text(x.source, 160),
      interest: text(x.interest, 500),
      status: ["novo", "qualificando", "whatsapp", "proposta", "cliente", "perdido"]
        .includes(String(x.status)) ? x.status! : "novo",
      nextAction: text(x.nextAction, 500), notes: text(x.notes, 1000),
    })),
    clientAssets: list<Partial<SocialClientAsset>>(v.clientAssets).slice(0, 2000).map((x, i) => ({
      id: id(x.id, `material-${i + 1}`), clientId: text(x.clientId, 80),
      kind: ["foto", "video", "logo", "arte", "texto", "depoimento", "referencia", "outro"]
        .includes(String(x.kind)) ? x.kind! : "outro",
      title: text(x.title, 200), url: text(x.url, 1000),
      storagePath: text(x.storagePath, 500), mime: text(x.mime, 120),
      tags: text(x.tags, 300), usageConfirmed: bool(x.usageConfirmed),
      notes: text(x.notes, 1000), createdAt: text(x.createdAt, 40),
    })),
    flows: list<Partial<SocialFlow>>(v.flows).slice(0, 200).map((x, i) => ({
      id: id(x.id, `fluxo-${i + 1}`), accountId: text(x.accountId, 80),
      name: text(x.name, 160),
      trigger: ["novo_seguidor", "palavra_chave", "comentario", "direct", "intencao_venda"]
        .includes(String(x.trigger)) ? x.trigger! : "comentario",
      keyword: text(x.keyword, 60), publicReply: text(x.publicReply, 1000),
      directMessage: text(x.directMessage, 2000),
      destination: ["direct", "whatsapp", "humano"].includes(String(x.destination))
        ? x.destination! : "direct",
      enabled: bool(x.enabled), requiresApproval: bool(x.requiresApproval, true),
    })),
    metrics: list<Partial<SocialMetric>>(v.metrics).slice(0, 1000).map((x, i) => ({
      id: id(x.id, `metrica-${i + 1}`), accountId: text(x.accountId, 80),
      date: text(x.date, 20), followers: numOrNull(x.followers), reach: numOrNull(x.reach),
      views: numOrNull(x.views), interactions: numOrNull(x.interactions),
      profileVisits: numOrNull(x.profileVisits), linkClicks: numOrNull(x.linkClicks),
      directs: numOrNull(x.directs), leads: numOrNull(x.leads), sales: numOrNull(x.sales),
      source: x.source === "api_oficial" ? "api_oficial" : "manual", notes: text(x.notes, 1000),
    })),
    events: list<Partial<SocialEvent>>(v.events).slice(0, 300).map((x, i) => ({
      id: id(x.id, `evento-${i + 1}`), at: text(x.at, 40), accountId: text(x.accountId, 80),
      type: text(x.type, 80), detail: text(x.detail, 1000), status: text(x.status, 120),
    })),
    aiAssignments: Object.fromEntries(SOCIAL_AI_FUNCTIONS.map((fn) => {
      const saved = text(v.aiAssignments?.[fn.id], 200);
      // Divisão de 30/12/2026: vídeo sai do padrão antigo (Muse) para o
      // Claude e carrossel para o Codex; escolha diferente é respeitada.
      const migrated = (fn.id === "video" || fn.id === "carrossel")
        && saved === "agent:muse" ? d.aiAssignments[fn.id] : saved;
      return [fn.id, migrated || d.aiAssignments[fn.id]];
    })),
    settings: {
      hashtagCount: Math.max(0, Math.min(30, Number(v.settings?.hashtagCount) || 5)),
      frequency: text(v.settings?.frequency, 300),
      preferredTimes: text(v.settings?.preferredTimes, 300),
      forbiddenWords: text(v.settings?.forbiddenWords, 1000),
      offers: text(v.settings?.offers, 1000),
      alertOwner: bool(v.settings?.alertOwner, true),
      // Publicação automática nasce desligada e continua exigindo aprovação.
      autoPublish: false,
      metaBusinessId: text(v.settings?.metaBusinessId, 40).replace(/\D/g, ""),
    },
  };
}

export function normalizeHashtags(value: string): string {
  return [...new Set(value.split(/[\s,]+/).map((tag) => tag.trim())
    .filter(Boolean).map((tag) => tag.startsWith("#") ? tag : `#${tag}`))].join(" ");
}

export function viralScore(trend: SocialTrend) {
  const missing: string[] = [];
  let velocity = 0;
  const engagement = (trend.likes ?? 0) + (trend.comments ?? 0)
    + (trend.shares ?? 0) + (trend.saves ?? 0);
  if (trend.ageHours && trend.ageHours > 0 && engagement > 0) {
    velocity = Math.min(30, Math.log10(1 + engagement / trend.ageHours) * 10);
  } else missing.push("velocidade");
  let relativeViews = 0;
  if (trend.views !== null && trend.profileAverageViews) {
    relativeViews = Math.min(20, (trend.views / trend.profileAverageViews) * 10);
  } else missing.push("visualizações relativas");
  let depth = 0;
  if (trend.comments !== null || trend.shares !== null || trend.saves !== null) {
    const base = Math.max(1, trend.views ?? engagement);
    depth = Math.min(20, (((trend.comments ?? 0) + (trend.shares ?? 0)
      + (trend.saves ?? 0)) / base) * 200);
  } else missing.push("comentários/compartilhamentos/salvamentos");
  const parts = {
    velocidade: Math.round(velocity),
    visualizacoesRelativas: Math.round(relativeViews),
    profundidade: Math.round(depth),
    gancho: Math.round(trend.hookScore),
    tendencia: Math.round(trend.trendScore),
    adequacao: Math.round(trend.fitScore),
  };
  return {
    score: Math.min(100, Object.values(parts).reduce((a, b) => a + b, 0)),
    parts, missing,
    confidence: missing.length === 0 ? "alta" : missing.length === 1 ? "média" : "baixa",
  };
}

const normalizeWord = (value: string) => value.normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export function evaluateSocialAutomation(
  account: SocialAccount,
  event: { type: string; text?: string },
) {
  if (account.paused) return { action: "pausado", detail: "Automação pausada nesta conta." };
  const message = normalizeWord(event.text || "");
  if (event.type === "novo_seguidor") {
    return account.welcomeEnabled
      ? { action: "boas_vindas", detail: account.welcomeMessage }
      : { action: "sem_acao", detail: "Boas-vindas desligadas." };
  }
  if (event.type === "comentario" && account.keywordEnabled && account.keyword
    && message.split(/\W+/).includes(normalizeWord(account.keyword))) {
    return {
      action: "palavra_chave",
      detail: `${account.keywordReply}\nDirect: ${account.keywordDirect}`,
    };
  }
  if (/(preco|valor|orcamento|contratar|comprar|site|google|nfc|fideliza)/.test(message)) {
    return { action: "intencao_venda", detail: account.salesMessage, destination: "whatsapp" };
  }
  return { action: "resposta_padrao", detail: account.fallbackMessage };
}

export function contentApprovalIssue(content: SocialContent, hashtagCount = 5): string | null {
  if (!content.accountId) return "Escolha a conta.";
  if (!content.title.trim()) return "Informe o título.";
  if (!content.hook.trim() && content.format !== "threads") return "Informe o gancho.";
  if (!content.caption.trim() && content.platform === "instagram") return "Informe a legenda.";
  const tags = content.hashtags.split(/\s+/).filter(Boolean).length;
  if (content.platform === "instagram" && hashtagCount > 0 && tags !== hashtagCount) {
    return `Use exatamente ${hashtagCount} hashtags neste padrão.`;
  }
  return null;
}


/** Passo a passo que o cliente recebe para conceder o Instagram à InVertex. */
export function metaPartnerGuideMessage(
  client: Pick<SocialClientService, "businessName" | "contactName" | "handle">,
  metaBusinessId: string,
): string {
  const nome = client.contactName || client.businessName || "tudo bem";
  const id = metaBusinessId.trim() || "[ID da InVertex — confirmar antes de enviar]";
  return [
    `Olá, ${nome}! Para a InVertex programar e publicar no Instagram` +
      `${client.handle ? ` @${client.handle}` : " da sua empresa"} sem precisar da sua senha, ` +
      `é só conceder acesso de parceiro no Meta Business. Leva 2 minutos:`,
    "",
    "1. Abra business.facebook.com no computador e entre com a conta que administra sua empresa.",
    "2. Clique em Configurações da empresa (engrenagem) → Usuários → Parceiros.",
    "3. Clique em Adicionar → Conceder acesso a um parceiro.",
    `4. Cole este ID da InVertex Solutions: ${id}`,
    "5. Selecione sua Página do Facebook e sua conta do Instagram e marque as permissões de conteúdo/publicação.",
    "6. Confirme e me avise aqui que eu aceito do meu lado.",
    "",
    "Você continua dono da conta, não compartilha senha e pode remover o acesso quando quiser no mesmo lugar.",
  ].join("\n");
}
