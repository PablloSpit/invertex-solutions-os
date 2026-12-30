import {
  CHECKUP_MIN_EVALUATED_WEIGHT, normalizeCheckupUrl,
  type CheckupCheck,
} from "./checkup.ts";

/**
 * InVertex Intelligence — Diagnóstico Digital (domínio puro, sem rede).
 *
 * Regra inegociável: achado automático só nasce de evidência real
 * (motor do Check-up para site, materiais enviados, dados declarados do
 * CRM/formulário). Sem evidência, o canal/item é `nao_avaliado` com o
 * texto exato abaixo. Google/Instagram nunca são raspados nem acessados
 * contornando login: sem material analisável, ficam não avaliados e a
 * leitura visual é revisão humana (IA generativa sem provedor conectado
 * é pendente de configuração, nunca simulada).
 */

export const DIAGNOSTIC_METHODOLOGY_VERSION = "diagnostico-v1";
export const NAO_AVALIADO_TEXTO =
  "Não foi possível avaliar com os materiais fornecidos";
export const DIAGNOSTIC_BUCKET = "diagnostico";
export const DIAGNOSTIC_ASSET_MAX_BYTES = 15 * 1024 * 1024;

export const DIAGNOSTIC_STATUSES = [
  "rascunho", "aguardando_materiais", "pronto_para_analise", "em_analise",
  "revisao_interna", "aprovado", "pdf_gerado", "apresentado",
  "convertido_proposta", "convertido_cliente", "arquivado", "erro",
] as const;
export type DiagnosticStatus = (typeof DIAGNOSTIC_STATUSES)[number];

export const DIAGNOSTIC_STATUS_LABELS: Record<DiagnosticStatus, string> = {
  rascunho: "Rascunho",
  aguardando_materiais: "Aguardando materiais",
  pronto_para_analise: "Pronto para análise",
  em_analise: "Em análise",
  revisao_interna: "Revisão interna",
  aprovado: "Aprovado",
  pdf_gerado: "PDF gerado",
  apresentado: "Apresentado ao prospect",
  convertido_proposta: "Convertido em proposta",
  convertido_cliente: "Convertido em cliente",
  arquivado: "Arquivado",
  erro: "Com erro",
};

export const DIAGNOSTIC_SCOPES = ["google", "site", "instagram", "completo"] as const;
export type DiagnosticScope = (typeof DIAGNOSTIC_SCOPES)[number];
export const DIAGNOSTIC_SCOPE_LABELS: Record<DiagnosticScope, string> = {
  google: "Google / Perfil da Empresa",
  site: "Site",
  instagram: "Instagram",
  completo: "Completo (integrado)",
};

export const DIAGNOSTIC_CHANNELS = ["google", "site", "instagram", "integrado"] as const;
export type DiagnosticChannel = (typeof DIAGNOSTIC_CHANNELS)[number];
export const DIAGNOSTIC_CHANNEL_LABELS: Record<DiagnosticChannel, string> = {
  google: "Google / Perfil da Empresa",
  site: "Site",
  instagram: "Instagram",
  integrado: "Visão integrada",
};

/** Canais que cada escopo avalia (completo inclui a leitura integrada). */
export function channelsForScope(scope: DiagnosticScope): DiagnosticChannel[] {
  if (scope === "completo") return ["google", "site", "instagram", "integrado"];
  return [scope];
}

export const FINDING_TYPES = [
  "ponto_forte", "ponto_atencao", "oportunidade", "nao_avaliado",
] as const;
export type FindingType = (typeof FINDING_TYPES)[number];
export const FINDING_TYPE_LABELS: Record<FindingType, string> = {
  ponto_forte: "Ponto forte",
  ponto_atencao: "Ponto de atenção",
  oportunidade: "Oportunidade",
  nao_avaliado: "Não avaliado",
};

export const FINDING_SOURCE_TYPES = [
  "medido", "observado", "fornecido", "hipotese",
] as const;
export type FindingSourceType = (typeof FINDING_SOURCE_TYPES)[number];

export type DiagnosticPriority = "alta" | "media" | "baixa";
export type DiagnosticConfidence = "alta" | "media" | "baixa";
export type RecommendationHorizon = "imediata" | "proxima" | "expansao";
export const HORIZON_LABELS: Record<RecommendationHorizon, string> = {
  imediata: "Prioridade imediata",
  proxima: "Próximas melhorias",
  expansao: "Expansão futura",
};

/* ------------------------------------------------------- catálogo §13 */

export type ServiceKind = "avulso" | "recorrente" | "complementar";

export interface DiagnosticService {
  key: string;
  label: string;
  kind: ServiceKind;
  description: string;
  /** Benefício esperado, sem garantia de resultado. */
  expectedBenefit: string;
}

/** Catálogo real da InVertex (especificação §13). Sem preço: valor é
 * definido na proposta, nunca inventado pelo diagnóstico. */
export const DIAGNOSTIC_SERVICES: DiagnosticService[] = [
  { key: "site", label: "Criação/reformulação de site", kind: "avulso",
    description: "Site institucional profissional, rápido e responsivo, com caminho claro até o contato.",
    expectedBenefit: "Presença própria confiável e caminho curto do visitante ao contato, sem promessa de resultado." },
  { key: "landing_page", label: "Landing page", kind: "avulso",
    description: "Página focada em uma oferta/campanha, com chamada para ação única.",
    expectedBenefit: "Concentrar a atenção do visitante em uma única ação de contato." },
  { key: "otimizacao_google", label: "Otimização Google / Perfil da Empresa", kind: "recorrente",
    description: "Organização e manutenção do Perfil da Empresa no Google/Maps: dados, fotos, serviços e publicações.",
    expectedBenefit: "Perfil completo e coerente para quem encontra a empresa na busca local." },
  { key: "seo_local", label: "SEO local", kind: "recorrente",
    description: "Base técnica e conteúdo local para o site ser encontrado por serviço e cidade.",
    expectedBenefit: "Melhorar as condições de descoberta orgânica local ao longo do tempo, sem garantia de posição." },
  { key: "anuncios", label: "Gestão de anúncios", kind: "recorrente",
    description: "Campanhas pagas (Meta/Google) com segmentação e leitura de resultados.",
    expectedBenefit: "Demanda paga mensurável, com investimento controlado e leitura por campanha." },
  { key: "rastreamento", label: "Pixel Meta, GA4, Tag Manager e conversões", kind: "complementar",
    description: "Instalação e validação de mensuração: pixel, GA4, Tag Manager e eventos de conversão.",
    expectedBenefit: "Saber de onde vêm os contatos antes de investir mais em mídia." },
  { key: "instagram", label: "Otimização/gestão de Instagram", kind: "recorrente",
    description: "Perfil, bio, destaques e rotina de conteúdo alinhados ao posicionamento.",
    expectedBenefit: "Perfil claro para quem chega pelo Instagram e caminho visível até o contato." },
  { key: "criativos_conteudo", label: "Produção de criativos e conteúdo", kind: "recorrente",
    description: "Peças e conteúdo para redes e campanhas, com identidade consistente.",
    expectedBenefit: "Comunicação profissional e constante, sem depender de improviso." },
  { key: "social_media_makers", label: "Social Media / Makers", kind: "recorrente",
    description: "Pacotes de social media para o comércio: captação, carrosséis, vídeos, calendário, publicação após aprovação, banco de conteúdo do cliente e relatório mensal.",
    expectedBenefit: "Presença constante e caminho do conteúdo até a conversa de venda, sem promessa de resultado." },
  { key: "crm", label: "CRM", kind: "recorrente",
    description: "Organização de leads, etapas e follow-ups em um só lugar.",
    expectedBenefit: "Nenhum contato interessado esquecido por falta de acompanhamento." },
  { key: "automacao_atendimento", label: "Automação de atendimento e follow-up", kind: "complementar",
    description: "Respostas e lembretes automáticos de follow-up nos canais de atendimento.",
    expectedBenefit: "Tempo de resposta menor e retorno sistemático a quem demonstrou interesse." },
  { key: "whatsapp", label: "Integração WhatsApp", kind: "complementar",
    description: "Botões e links de WhatsApp integrados ao site e aos perfis, com mensagem inicial pronta.",
    expectedBenefit: "Reduzir o atrito entre o interesse e a primeira conversa." },
  { key: "placas_nfc", label: "Placas NFC", kind: "avulso",
    description: "Placa NFC no balcão/mesa que abre avaliação, cardápio ou contato com um toque.",
    expectedBenefit: "Facilitar avaliação e contato de quem já está no local." },
  { key: "qr_codes", label: "QR Codes", kind: "complementar",
    description: "QR Codes dinâmicos para avaliação, cardápio, contato e campanhas impressas.",
    expectedBenefit: "Ponte mensurável entre o material físico e o canal digital." },
  { key: "gestao_avaliacoes", label: "Gestão de avaliações/reputação", kind: "recorrente",
    description: "Rotina de solicitação e resposta de avaliações no Google.",
    expectedBenefit: "Reputação visível e respostas consistentes a quem avalia a empresa." },
  { key: "fideliza_wallet", label: "Comércio Fideliza / Wallet", kind: "recorrente",
    description: "Cartão de fidelidade digital na carteira do celular (Google Wallet), com pontos e retorno.",
    expectedBenefit: "Incentivar o cliente a voltar, com saldo e comunicação no aparelho dele." },
  { key: "monitoramento_site", label: "Monitoramento/manutenção de site", kind: "recorrente",
    description: "Verificação periódica de disponibilidade, certificado e itens básicos do site.",
    expectedBenefit: "Descobrir queda ou certificado vencendo antes do cliente perceber." },
  { key: "dominio_hospedagem_email", label: "Domínio, hospedagem e e-mail profissional", kind: "complementar",
    description: "Domínio próprio, hospedagem adequada e e-mail com o nome da empresa.",
    expectedBenefit: "Base profissional e sob controle da empresa, sem depender de endereço genérico." },
];

export function serviceByKey(key: string | null | undefined): DiagnosticService | null {
  if (!key) return null;
  return DIAGNOSTIC_SERVICES.find((service) => service.key === key) ?? null;
}

/* ------------------------------------------------------------ achados */

export interface FindingDraft {
  channel: DiagnosticChannel;
  findingType: FindingType;
  title: string;
  description: string;
  evidenceReference: string | null;
  sourceType: FindingSourceType;
  sourceUrl: string | null;
  observedAt: string;
  priority: DiagnosticPriority;
  confidence: DiagnosticConfidence;
  serviceKey: string | null;
  internalNote: string | null;
  clientVisible: boolean;
  needsValidation: boolean;
  sortOrder: number;
  origin: "automatico" | "manual";
}

const CHECKUP_SERVICE: Record<string, string> = {
  disponibilidade: "monitoramento_site",
  https_ssl: "dominio_hospedagem_email",
  tempo_resposta: "site",
  title_description: "seo_local",
  open_graph: "site",
  viewport: "site",
  acessibilidade: "site",
  estrutura: "seo_local",
  robots_sitemap: "seo_local",
};

/** Por que importa, sem tutorial e sem promessa. */
const CHECKUP_IMPACT: Record<string, string> = {
  disponibilidade: "Se o site não responde, quem procura a empresa encontra uma porta fechada.",
  https_ssl: "Sem HTTPS válido, o navegador alerta o visitante e a confiança cai antes do contato.",
  tempo_resposta: "Resposta lenta aumenta o abandono, principalmente no celular.",
  title_description: "Title e descrição são o texto que aparece na busca e no compartilhamento; sem eles, a empresa se apresenta mal.",
  open_graph: "Sem Open Graph, o link compartilhado no WhatsApp e nas redes tende a sair sem imagem e sem texto de apresentação.",
  viewport: "Sem viewport correto, o site pode abrir encolhido no celular, onde está a maioria dos acessos locais.",
  acessibilidade: "Imagens sem texto alternativo e botões sem texto acessível dificultam o uso por parte dos visitantes e a leitura por buscadores.",
  estrutura: "Estrutura básica (título principal, idioma, ícone) ajuda buscadores e o reconhecimento da marca na aba do navegador.",
  robots_sitemap: "robots.txt e sitemap.xml orientam os buscadores sobre as páginas do site.",
  presenca_declarada: "Links declarados no site conectam os canais e facilitam o próximo passo do visitante.",
};

/**
 * Achados a partir das verificações REAIS do Check-up. Cada indicador
 * vira exatamente um achado com a evidência medida; indicador não
 * avaliado vira `nao_avaliado` — nada é preenchido por suposição.
 */
export function findingsFromCheckup(
  checks: CheckupCheck[],
  options: { sourceUrl?: string | null; sortOffset?: number } = {},
): FindingDraft[] {
  const offset = options.sortOffset ?? 0;
  return checks.map((check, index) => {
    const base = {
      channel: "site" as const,
      evidenceReference: `${check.detail} Método: ${check.method}. Limitação: ${check.limitation}`,
      sourceType: "medido" as const,
      sourceUrl: options.sourceUrl ?? null,
      observedAt: check.checkedAt,
      sortOrder: offset + index,
      origin: "automatico" as const,
      internalNote: null,
      clientVisible: true,
    };
    if (check.status === "nao_avaliado") {
      return {
        ...base,
        findingType: "nao_avaliado" as const,
        title: `${check.label}: não avaliado`,
        description: NAO_AVALIADO_TEXTO,
        priority: "baixa" as const,
        confidence: "baixa" as const,
        serviceKey: null,
        needsValidation: true,
      };
    }
    if (check.status === "ok") {
      return {
        ...base,
        findingType: "ponto_forte" as const,
        title: check.label,
        description: check.detail,
        priority: "baixa" as const,
        confidence: "alta" as const,
        serviceKey: null,
        needsValidation: false,
      };
    }
    const problema = check.status === "problema";
    return {
      ...base,
      findingType: "ponto_atencao" as const,
      title: check.label,
      description: `${check.detail} ${CHECKUP_IMPACT[check.key] ?? ""}`.trim(),
      priority: problema && check.weight >= 15 ? "alta" as const
        : problema ? "media" as const : "media" as const,
      confidence: "alta" as const,
      serviceKey: CHECKUP_SERVICE[check.key] ?? null,
      needsValidation: false,
    };
  });
}

/**
 * Canal sem material analisável (ou sem leitura automática possível):
 * um único achado honesto de não avaliado. `evidenceReference` registra
 * o que foi fornecido, para a revisão humana saber o que existe.
 */
export function channelNotEvaluatedFinding(
  channel: DiagnosticChannel,
  options: {
    observedAt: string;
    evidenceReference?: string | null;
    sourceUrl?: string | null;
    internalNote?: string | null;
    sortOrder?: number;
  },
): FindingDraft {
  return {
    channel,
    findingType: "nao_avaliado",
    title: `${DIAGNOSTIC_CHANNEL_LABELS[channel]}: não avaliado`,
    description: NAO_AVALIADO_TEXTO,
    evidenceReference: options.evidenceReference ?? null,
    sourceType: "fornecido",
    sourceUrl: options.sourceUrl ?? null,
    observedAt: options.observedAt,
    priority: "baixa",
    confidence: "baixa",
    serviceKey: null,
    internalNote: options.internalNote ?? null,
    clientVisible: true,
    needsValidation: true,
    sortOrder: options.sortOrder ?? 0,
    origin: "automatico",
  };
}

/* ------------------------------------------------- coerência integrada */

export interface DeclaredComparison {
  kind: "nome" | "telefone" | "site" | "instagram";
  a: { label: string; value: string };
  b: { label: string; value: string };
}

function normalizeComparable(kind: DeclaredComparison["kind"], value: string): string {
  const raw = value.trim().toLowerCase();
  if (kind === "telefone") {
    const digits = raw.replace(/\D/g, "");
    return digits.startsWith("55") && digits.length > 11 ? digits.slice(2) : digits;
  }
  if (kind === "site" || kind === "instagram") {
    return raw.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
  }
  return raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

const COMPARISON_LABEL: Record<DeclaredComparison["kind"], string> = {
  nome: "Nome da empresa",
  telefone: "Telefone",
  site: "Site",
  instagram: "Instagram",
};

/**
 * Coerência integrada só entre dados DECLARADOS comparáveis (formulário
 * x CRM). Divergência vira ponto de atenção a validar — pode ser dado
 * antigo em um dos lados, nunca afirmamos qual está certo. Igualdade
 * confirmada vira ponto forte. Sem par comparável, nenhum achado.
 */
export function coherenceFindings(
  comparisons: DeclaredComparison[],
  options: { observedAt: string; sortOffset?: number },
): FindingDraft[] {
  const findings: FindingDraft[] = [];
  let order = options.sortOffset ?? 0;
  for (const comparison of comparisons) {
    const aValue = comparison.a.value?.trim();
    const bValue = comparison.b.value?.trim();
    if (!aValue || !bValue) continue;
    const equal = normalizeComparable(comparison.kind, aValue)
      === normalizeComparable(comparison.kind, bValue);
    const label = COMPARISON_LABEL[comparison.kind];
    findings.push({
      channel: "integrado",
      findingType: equal ? "ponto_forte" : "ponto_atencao",
      title: equal
        ? `${label} consistente entre os registros`
        : `${label} divergente entre os registros`,
      description: equal
        ? `${comparison.a.label} e ${comparison.b.label} informam o mesmo ${label.toLowerCase()}: ${aValue}.`
        : `${comparison.a.label} informa "${aValue}" e ${comparison.b.label} informa "${bValue}". `
          + "Dados divergentes entre canais confundem o cliente e enfraquecem a confiança; "
          + "vale confirmar qual está atualizado antes de divulgar.",
      evidenceReference:
        `${comparison.a.label}: ${aValue} | ${comparison.b.label}: ${bValue}`,
      sourceType: "fornecido",
      sourceUrl: null,
      observedAt: options.observedAt,
      priority: equal ? "baixa" : "media",
      confidence: "media",
      serviceKey: equal ? null
        : comparison.kind === "telefone" ? "whatsapp"
        : comparison.kind === "instagram" ? "instagram"
        : comparison.kind === "site" ? "site" : "otimizacao_google",
      internalNote: null,
      clientVisible: true,
      needsValidation: !equal,
      sortOrder: order,
      origin: "automatico",
    });
    order += 1;
  }
  return findings;
}

/* ----------------------------------------------------- recomendações */

export interface RecommendationDraft {
  serviceKey: string;
  findingIndex: number | null;
  justification: string;
  expectedBenefit: string;
  priority: DiagnosticPriority;
  horizon: RecommendationHorizon;
  dependencies: string | null;
  questions: string | null;
  origin: "automatico" | "manual";
}

const PRIORITY_RANK: Record<DiagnosticPriority, number> = { alta: 0, media: 1, baixa: 2 };

/**
 * Recomendação só existe se houver achado (ponto de atenção ou
 * oportunidade) com serviço do catálogo que a justifique. Um serviço
 * por recomendação, citando os achados que a sustentam. Ponto forte e
 * não avaliado nunca geram venda.
 */
export function recommendationsFromFindings(
  findings: Pick<FindingDraft, "findingType" | "title" | "priority" | "serviceKey">[],
): RecommendationDraft[] {
  const byService = new Map<string, { titles: string[]; priority: DiagnosticPriority; firstIndex: number }>();
  findings.forEach((finding, index) => {
    if (finding.findingType !== "ponto_atencao" && finding.findingType !== "oportunidade") return;
    const service = serviceByKey(finding.serviceKey);
    if (!service) return;
    const current = byService.get(service.key);
    if (!current) {
      byService.set(service.key, {
        titles: [finding.title], priority: finding.priority, firstIndex: index,
      });
    } else {
      current.titles.push(finding.title);
      if (PRIORITY_RANK[finding.priority] < PRIORITY_RANK[current.priority]) {
        current.priority = finding.priority;
      }
    }
  });
  return [...byService.entries()]
    .sort((a, b) => PRIORITY_RANK[a[1].priority] - PRIORITY_RANK[b[1].priority])
    .map(([serviceKey, group]) => {
      const service = serviceByKey(serviceKey)!;
      return {
        serviceKey,
        findingIndex: group.firstIndex,
        justification:
          `Relacionado ao(s) achado(s): ${[...new Set(group.titles)].join("; ")}.`,
        expectedBenefit: service.expectedBenefit,
        priority: group.priority,
        horizon: group.priority === "alta" ? "imediata" as const
          : group.priority === "media" ? "proxima" as const : "expansao" as const,
        dependencies: null,
        questions: null,
        origin: "automatico" as const,
      };
    });
}

/* -------------------------------------------------------- validações */

export type UrlValidation =
  | { ok: true; url: string }
  | { ok: false; error: string };

/** URL de site/Google: http(s), sem credencial, sem host interno. */
export function validateDiagnosticUrl(input: string): UrlValidation {
  const normalized = normalizeCheckupUrl(input);
  if (!normalized.ok) return { ok: false, error: normalized.error };
  return { ok: true, url: normalized.url };
}

export type InstagramValidation =
  | { ok: true; handle: string; url: string }
  | { ok: false; error: string };

/** Aceita "@empresa", "empresa" ou URL do perfil; devolve handle e URL. */
export function normalizeInstagram(input: string): InstagramValidation {
  const raw = String(input ?? "").trim();
  if (!raw) return { ok: false, error: "Informe o Instagram." };
  let handle = raw;
  if (/instagram\.com/i.test(raw)) {
    const parsed = validateDiagnosticUrl(raw);
    if (!parsed.ok) return { ok: false, error: "Link do Instagram inválido." };
    const path = new URL(parsed.url).pathname.split("/").filter(Boolean);
    if (!path.length) return { ok: false, error: "Link do Instagram sem perfil." };
    handle = path[0];
  }
  handle = handle.replace(/^@/, "").trim().toLowerCase();
  if (!/^[a-z0-9._]{1,30}$/.test(handle) || handle.startsWith(".") || handle.endsWith(".")) {
    return { ok: false, error: "Instagram inválido. Exemplo: @empresa" };
  }
  return { ok: true, handle, url: `https://www.instagram.com/${handle}/` };
}

const ASSET_EXTENSION_MIME: Record<string, readonly string[]> = {
  png: ["image/png"],
  jpg: ["image/jpeg"], jpeg: ["image/jpeg"],
  webp: ["image/webp"],
  pdf: ["application/pdf"],
  txt: ["text/plain"],
  md: ["text/markdown", "text/plain"],
};
export const DIAGNOSTIC_ASSET_MIME_TYPES = [
  "image/png", "image/jpeg", "image/webp", "application/pdf",
  "text/plain", "text/markdown",
] as const;

const BLOCKED_EXTENSIONS = new Set([
  "exe", "bat", "cmd", "com", "scr", "msi", "dll", "sh", "bash", "ps1",
  "vbs", "js", "mjs", "jar", "apk", "dmg", "pkg", "deb", "rpm", "app",
  "html", "htm", "svg", "php", "py", "rb", "pl", "cgi", "asp", "aspx",
  "jsp", "swf", "bin", "run", "gadget", "wsf", "hta", "lnk", "reg",
]);

export type AssetValidation =
  | { ok: true; extension: string }
  | { ok: false; error: string };

/**
 * Anexo de evidência: só imagem (PNG/JPG/WebP), PDF e texto simples.
 * Executável e formato ativo (HTML/SVG/script) são bloqueados por
 * extensão e por MIME, mesmo disfarçados.
 */
export function validateDiagnosticAsset(input: {
  name: string; mimeType: string; sizeBytes: number;
}): AssetValidation {
  const name = String(input.name ?? "").trim();
  if (!name || name.length > 180 || /[/\\]/.test(name)) {
    return { ok: false, error: "Nome de arquivo inválido." };
  }
  const extension = name.includes(".")
    ? name.split(".").pop()?.toLowerCase() ?? "" : "";
  if (BLOCKED_EXTENSIONS.has(extension)) {
    return { ok: false, error: "Arquivo executável ou ativo não é aceito como evidência." };
  }
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    return { ok: false, error: "Arquivo vazio." };
  }
  if (input.sizeBytes > DIAGNOSTIC_ASSET_MAX_BYTES) {
    return { ok: false, error: "Arquivo acima de 15 MB." };
  }
  const allowed = ASSET_EXTENSION_MIME[extension];
  if (!allowed) {
    return { ok: false, error: "Tipo não aceito. Use PNG, JPG, WebP, PDF ou texto." };
  }
  const mime = String(input.mimeType ?? "").trim().toLowerCase();
  if (mime && !allowed.includes(mime)) {
    return { ok: false, error: "O tipo do arquivo não combina com a extensão." };
  }
  return { ok: true, extension };
}

/** Assinatura (magic bytes) dos formatos binários aceitos. */
export function diagnosticAssetSignatureMatches(
  extension: string, bytes: readonly number[],
): boolean {
  const starts = (...prefix: number[]) =>
    prefix.every((value, index) => bytes[index] === value);
  switch (extension) {
    case "png": return starts(0x89, 0x50, 0x4e, 0x47);
    case "jpg": case "jpeg": return starts(0xff, 0xd8, 0xff);
    case "webp":
      return starts(0x52, 0x49, 0x46, 0x46)
        && bytes[8] === 0x57 && bytes[9] === 0x45
        && bytes[10] === 0x42 && bytes[11] === 0x50;
    case "pdf": return starts(0x25, 0x50, 0x44, 0x46);
    default: return true; // texto: sem assinatura, só tipo/tamanho
  }
}

export function safeAssetFileName(name: string): string {
  const cleaned = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "").slice(0, 120);
  return cleaned || "arquivo";
}

/* ------------------------------------------------------------- score */

export interface ReportScore {
  value: number;
  evaluatedWeight: number;
  totalWeight: number;
  partial: boolean;
  methodVersion: string;
  label: string;
}

/**
 * Score opcional: só com Check-up real, cobertura mínima do método e
 * exibição ligada no diagnóstico. Rotulado como avaliação própria da
 * InVertex, nunca como nota oficial de Google/Meta. Oculto quando
 * configurado, sem cobertura ou sem check-up.
 */
export function scoreForReport(input: {
  showScore: boolean;
  checkup: {
    score: number | string | null;
    evaluatedWeight: number;
    totalWeight: number;
    methodVersion: string;
  } | null;
}): ReportScore | null {
  if (!input.showScore || !input.checkup) return null;
  const value = input.checkup.score === null ? null : Number(input.checkup.score);
  if (value === null || !Number.isFinite(value)) return null;
  if (input.checkup.evaluatedWeight < CHECKUP_MIN_EVALUATED_WEIGHT) return null;
  return {
    value,
    evaluatedWeight: input.checkup.evaluatedWeight,
    totalWeight: input.checkup.totalWeight,
    partial: input.checkup.evaluatedWeight < input.checkup.totalWeight,
    methodVersion: input.checkup.methodVersion,
    label: "Avaliação própria da InVertex Solutions (método do Check-up de site); "
      + "não é nota oficial do Google ou da Meta.",
  };
}

/* ---------------------------------------------- conteúdo do relatório */

export interface ReportFindingInput {
  channel: DiagnosticChannel;
  findingType: FindingType;
  title: string;
  description: string;
  evidenceReference?: string | null;
  priority: DiagnosticPriority;
  confidence?: DiagnosticConfidence;
  serviceKey?: string | null;
  internalNote?: string | null;
  clientVisible: boolean;
  needsValidation?: boolean;
  sortOrder?: number;
}

export interface ReportRecommendationInput {
  serviceKey: string;
  justification: string;
  expectedBenefit: string;
  priority: DiagnosticPriority;
  horizon: RecommendationHorizon;
  dependencies?: string | null;
  questions?: string | null;
}

export interface DiagnosticContacts {
  name?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  site?: string | null;
  instagram?: string | null;
}

export interface ReportContent {
  companyName: string;
  tradeName: string | null;
  segment: string | null;
  cityState: string | null;
  scope: DiagnosticScope;
  scopeLabel: string;
  methodologyVersion: string;
  generatedAt: string;
  channelsEvaluated: DiagnosticChannel[];
  channelsNotEvaluated: DiagnosticChannel[];
  score: ReportScore | null;
  strengths: { channel: DiagnosticChannel; title: string; description: string }[];
  opportunities: {
    channel: DiagnosticChannel; title: string; description: string;
    priority: DiagnosticPriority; evidenceReference: string | null;
  }[];
  channelSections: {
    channel: DiagnosticChannel; label: string;
    findings: {
      findingType: FindingType; title: string; description: string;
      evidenceReference: string | null; priority: DiagnosticPriority;
      needsValidation: boolean;
    }[];
  }[];
  recommendations: {
    horizon: RecommendationHorizon; horizonLabel: string;
    serviceKey: string; serviceLabel: string; serviceKind: ServiceKind;
    justification: string; expectedBenefit: string;
    priority: DiagnosticPriority;
  }[];
  contacts: DiagnosticContacts;
  limitations: string[];
}

/**
 * Monta o conteúdo EXTERNO do relatório: só achados marcados como
 * visíveis ao cliente e objetos novos sem `internalNote` (nota interna,
 * preço e estratégia nunca entram). Canal sem achado avaliável aparece
 * como não avaliado, não some do relatório.
 */
export function buildReportContent(input: {
  diagnostic: {
    companyName: string;
    tradeName?: string | null;
    segment?: string | null;
    city?: string | null;
    state?: string | null;
    scope: DiagnosticScope;
    methodologyVersion?: string | null;
    showScore: boolean;
  };
  findings: ReportFindingInput[];
  recommendations: ReportRecommendationInput[];
  contacts?: DiagnosticContacts;
  checkup?: {
    score: number | string | null;
    evaluatedWeight: number;
    totalWeight: number;
    methodVersion: string;
  } | null;
  generatedAt?: string;
}): ReportContent {
  const visible = input.findings
    .filter((finding) => finding.clientVisible)
    .slice()
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const channels = channelsForScope(input.diagnostic.scope);
  const evaluated = channels.filter((channel) => visible.some(
    (finding) => finding.channel === channel
      && finding.findingType !== "nao_avaliado",
  ));
  const notEvaluated = channels.filter((channel) => !evaluated.includes(channel));

  const channelSections = channels.map((channel) => ({
    channel,
    label: DIAGNOSTIC_CHANNEL_LABELS[channel],
    findings: visible
      .filter((finding) => finding.channel === channel)
      .map((finding) => ({
        findingType: finding.findingType,
        title: finding.title,
        description: finding.description,
        evidenceReference: finding.evidenceReference ?? null,
        priority: finding.priority,
        needsValidation: finding.needsValidation === true,
      })),
  })).filter((section) => section.findings.length > 0);

  const opportunities = visible
    .filter((finding) => finding.findingType === "ponto_atencao"
      || finding.findingType === "oportunidade")
    .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority])
    .map((finding) => ({
      channel: finding.channel,
      title: finding.title,
      description: finding.description,
      priority: finding.priority,
      evidenceReference: finding.evidenceReference ?? null,
    }));

  const recommendations = input.recommendations
    .map((recommendation) => {
      const service = serviceByKey(recommendation.serviceKey);
      if (!service) return null;
      return {
        horizon: recommendation.horizon,
        horizonLabel: HORIZON_LABELS[recommendation.horizon],
        serviceKey: service.key,
        serviceLabel: service.label,
        serviceKind: service.kind,
        justification: recommendation.justification,
        expectedBenefit: recommendation.expectedBenefit,
        priority: recommendation.priority,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);

  const limitations = [
    "Análise baseada nas fontes e materiais registrados neste diagnóstico, na data indicada.",
    "Itens marcados como não avaliados não foram analisados por falta de material ou acesso autorizado.",
    "Este documento apresenta observações e oportunidades; não promete aumento de vendas, tráfego ou seguidores.",
  ];
  if (notEvaluated.length) {
    limitations.push(
      `Avaliação parcial: ${notEvaluated.map((c) => DIAGNOSTIC_CHANNEL_LABELS[c]).join(", ")} `
      + "sem avaliação neste relatório.",
    );
  }

  return {
    companyName: input.diagnostic.companyName,
    tradeName: input.diagnostic.tradeName ?? null,
    segment: input.diagnostic.segment ?? null,
    cityState: [input.diagnostic.city, input.diagnostic.state]
      .filter(Boolean).join("/") || null,
    scope: input.diagnostic.scope,
    scopeLabel: DIAGNOSTIC_SCOPE_LABELS[input.diagnostic.scope],
    methodologyVersion: input.diagnostic.methodologyVersion
      ?? DIAGNOSTIC_METHODOLOGY_VERSION,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    channelsEvaluated: evaluated,
    channelsNotEvaluated: notEvaluated,
    score: scoreForReport({
      showScore: input.diagnostic.showScore,
      checkup: input.checkup ?? null,
    }),
    strengths: visible
      .filter((finding) => finding.findingType === "ponto_forte")
      .map((finding) => ({
        channel: finding.channel,
        title: finding.title,
        description: finding.description,
      })),
    opportunities,
    channelSections,
    recommendations,
    contacts: input.contacts ?? {},
    limitations,
  };
}
