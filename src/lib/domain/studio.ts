import { err, ok, type Result } from "./types.ts";
import { canonicalNiche, categoryForNiche, nicheKey, STUDIO_NICHE_CATEGORIES } from "./studio-niches.ts";

export interface ProjectBrief {
  projectName: string;
  clientName: string;
  niche: string;
  objective: string;
  referenceRepo?: string;
  referenceLicense?: string;
  visualIdentity?: string;
  pages: string[];
  features: string[];
  approvedData?: string;
  pendingDecisions?: string;
  /** Dados reais interligados (lead/contrato/pagamento), quando existirem. */
  contact?: string;
  city?: string;
  contractStatus?: string;
  paymentStatus?: string;
  colorPalette?: string;
  security?: string;
  checklist?: { label: string; status: string }[];
  references?: { niche: string; repoUrl: string; license: string }[];
  /** Dossiê automático do contrato/origem do lead (studio-dossier). */
  dossier?: string;
}

export interface MarkdownVersion {
  version: number;
  title: string;
  content: string;
  createdAt: string;
}

/**
 * Briefing de criação persistido em projects.brief (jsonb, migration 010).
 * É o que a página inteira do projeto edita: objetivo, páginas,
 * funcionalidades, segurança, paleta, identidade e pendências.
 */
export interface StudioBriefData {
  objective: string;
  pages: string[];
  features: string[];
  security: string;
  colorPalette: string;
  visualIdentity: string;
  approvedData: string;
  pendingDecisions: string;
  /** URLs de referência escolhidas para este projeto (de github_references). */
  referenceUrls: string[];
}

export const EMPTY_STUDIO_BRIEF: StudioBriefData = {
  objective: "",
  pages: ["Início", "Serviços", "Sobre", "Contato"],
  features: ["Botão de WhatsApp", "Formulário de contato"],
  security: "",
  colorPalette: "",
  visualIdentity: "",
  approvedData: "",
  pendingDecisions: "",
  referenceUrls: [],
};

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((i): i is string => typeof i === "string" && i.trim() !== "") : [];

/** Lê o jsonb do briefing sem inventar: campo ausente = padrão/vazio. */
export function parseStudioBrief(value: unknown): StudioBriefData {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const pages = strList(raw.pages);
  const features = strList(raw.features);
  return {
    objective: str(raw.objective),
    pages: pages.length ? pages : [...EMPTY_STUDIO_BRIEF.pages],
    features: features.length ? features : [...EMPTY_STUDIO_BRIEF.features],
    security: str(raw.security),
    colorPalette: str(raw.colorPalette),
    visualIdentity: str(raw.visualIdentity),
    approvedData: str(raw.approvedData),
    pendingDecisions: str(raw.pendingDecisions),
    referenceUrls: strList(raw.referenceUrls),
  };
}

/**
 * Studio gera SOMENTE texto Markdown. Não existe geração automática de
 * projeto/site, clone ou deploy a partir daqui — execução é etapa separada,
 * com aprovações próprias.
 */
export function generateProjectMarkdown(brief: ProjectBrief): Result<string> {
  if (!brief.projectName.trim() || !brief.clientName.trim()) {
    return err("Informe projeto e cliente antes de gerar o texto Markdown.");
  }
  if (brief.referenceRepo && !brief.referenceLicense) {
    return err("Repositório de referência exige licença verificada registrada.");
  }
  const list = (items: string[]) => (items.length ? items.map((i) => `- ${i}`) : ["- [definir]"]);
  const referenceLines = brief.references?.length
    ? brief.references.map((r) => `- ${r.repoUrl} (nicho ${r.niche}, licença verificada: ${r.license})`)
    : brief.referenceRepo
      ? [`- ${brief.referenceRepo} (licença verificada: ${brief.referenceLicense})`]
      : ["- nenhuma selecionada — sem referência verificada para este nicho até registrar uma"];
  const checklistLines = brief.checklist?.length
    ? brief.checklist.map((c) => `- [${c.status === "aprovado" ? "x" : " "}] ${c.label} (${c.status})`)
    : CHECKLIST_ITEMS.map((label) => `- [ ] ${label} (pendente)`);
  const lines = [
    `# ${brief.projectName} — instrução do projeto`,
    "",
    "## 1. Identificação e objetivo",
    `- Cliente: ${brief.clientName}`,
    ...(brief.contact ? [`- Contato: ${brief.contact}`] : []),
    ...(brief.city ? [`- Cidade: ${brief.city}`] : []),
    `- Nicho: ${brief.niche || "[definir]"}`,
    `- Objetivo: ${brief.objective || "[definir]"}`,
    ...(brief.contractStatus ? [`- Contrato: ${brief.contractStatus}`] : []),
    ...(brief.paymentStatus ? [`- Pagamento: ${brief.paymentStatus}`] : []),
    "",
    "## 2. Repositórios de referência e licenças",
    ...referenceLines,
    "- Usar somente referência com licença permissiva verificada; manter atribuição exigida pela licença.",
    "",
    "## 3. Ordem de execução e aprovações",
    "1. Preview primeiro, sem publicar.",
    "2. Dados reais somente após aprovação do preview.",
    "3. Publicação/domínio somente após aprovação expressa e nome confirmado.",
    "",
    "## 4. Dados comerciais aprovados",
    brief.approvedData || "[nenhum dado real aprovado ainda — usar dados fictícios rotulados no demonstrativo]",
    "",
    ...(brief.dossier
      ? ["## 4.1 Dossiê do contrato e da origem do lead", brief.dossier, ""]
      : []),
    "## 5. Identidade visual e paleta de cores",
    brief.visualIdentity || "[definir com o cliente]",
    `- Paleta: ${brief.colorPalette || "[definir]"}`,
    "",
    "## 6. Páginas e seções",
    ...list(brief.pages),
    "",
    "## 7. Funcionalidades e integrações",
    ...list(brief.features),
    "",
    "## 8. SEO, acessibilidade e desempenho",
    "- Títulos/descrições por página, contraste adequado, navegação por teclado, imagens otimizadas.",
    "",
    "## 9. Segurança, privacidade e LGPD",
    brief.security || "- Nenhum segredo no código; coletar só dado necessário; formulários com finalidade clara.",
    "",
    "## 10. Checklist e critérios de aceite",
    ...checklistLines,
    "- Desktop e celular sem overflow; links/botões testados; conteúdo conferido com o cliente.",
    "",
    "## 11. Pendências e decisões",
    brief.pendingDecisions || "[nenhuma registrada]",
  ];
  return ok(lines.join("\n"));
}

export function nextMarkdownVersion(
  existing: MarkdownVersion[],
  title: string,
  content: string,
  nowIso: string,
): MarkdownVersion {
  const version = existing.reduce((max, v) => Math.max(max, v.version), 0) + 1;
  return { version, title, content, createdAt: nowIso };
}

export const CHECKLIST_ITEMS = [
  "Preview aprovado pelo cliente",
  "Dados reais conferidos (sem placeholder)",
  "Licença da referência verificada",
  "Desktop e celular sem overflow",
  "Links, botões e formulários testados",
  "SEO básico e acessibilidade conferidos",
  "Nome/domínio confirmado antes de publicar",
] as const;

export function domainExpiringSoon(expiresAtIso: string, nowIso: string, withinDays = 60): boolean {
  const diff = (new Date(expiresAtIso).getTime() - new Date(nowIso).getTime()) / 86_400_000;
  return diff >= 0 && diff <= withinDays;
}

// ------------------------------------------------- referências por nicho
/** Licenças permissivas aceitas na biblioteca (regra do Studio antigo). */
export const PERMISSIVE_LICENSES = [
  "MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "CC0-1.0", "Unlicense",
] as const;

export interface StudioReference {
  id: string;
  niche: string;
  category: string | null;
  repo_url: string;
  license: string;
  license_verified: boolean;
  demo_url: string | null;
  tech: string | null;
  kind: string | null;
  visual_verified: boolean;
  notes: string | null;
  created_at: string;
}

/** Normaliza "dono/repo" ou URL do GitHub para https://github.com/dono/repo. */
export function normalizeRepoUrl(value: string): string | null {
  const raw = value.trim().replace(/\.git$/, "").replace(/\/+$/, "");
  const match = raw.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)$/i)
    ?? raw.match(/^([\w.-]+)\/([\w.-]+)$/);
  if (!match) return null;
  return `https://github.com/${match[1]}/${match[2]}`;
}

export interface ReferenceInput {
  niche: string;
  repoUrl: string;
  license: string;
  licenseVerified: boolean;
  demoUrl?: string;
  tech?: string;
  notes?: string;
}

/**
 * Registro manual de referência: nunca inventar repo — só entra com nicho do
 * catálogo (ou texto livre de lead), URL real do GitHub, licença permissiva
 * e confirmação de que a licença foi verificada na fonte.
 */
export function validateReferenceInput(input: ReferenceInput): Result<{
  niche: string; category: string | null; repoUrl: string; license: string;
}> {
  const niche = canonicalNiche(input.niche);
  if (!niche) return err("Informe o nicho da referência.");
  const repoUrl = normalizeRepoUrl(input.repoUrl);
  if (!repoUrl) return err("Informe um repositório real do GitHub (dono/repositorio ou URL completa).");
  const license = PERMISSIVE_LICENSES.find(
    (l) => l.toLowerCase() === input.license.trim().toLowerCase());
  if (!license) {
    return err(`Licença fora da lista permissiva (${PERMISSIVE_LICENSES.join(", ")}). Sem licença permissiva, não entra na biblioteca.`);
  }
  if (!input.licenseVerified) {
    return err("Confirme que a licença foi verificada no repositório antes de registrar.");
  }
  if (input.demoUrl?.trim() && !/^https?:\/\//i.test(input.demoUrl.trim())) {
    return err("URL de demo precisa começar com http:// ou https://.");
  }
  return ok({ niche, category: categoryForNiche(niche), repoUrl, license });
}

export interface NicheCoverage {
  category: string;
  niche: string;
  verifiedCount: number;
  /** Lacuna honesta: nenhum repo verificado registrado para o nicho. */
  gap: boolean;
}

/** Cobertura dos 266 nichos: contagem só de referências com licença verificada. */
export function nicheCoverage(references: StudioReference[]): NicheCoverage[] {
  const counts = new Map<string, number>();
  for (const ref of references) {
    if (!ref.license_verified) continue;
    const key = nicheKey(ref.niche);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return STUDIO_NICHE_CATEGORIES.flatMap((c) =>
    c.niches.map((niche) => {
      const verifiedCount = counts.get(nicheKey(niche)) ?? 0;
      return { category: c.category, niche, verifiedCount, gap: verifiedCount === 0 };
    }));
}

export function searchReferences(
  references: StudioReference[],
  filters: { query?: string; niche?: string; category?: string; onlyVerified?: boolean },
): StudioReference[] {
  const query = nicheKey(filters.query ?? "");
  return references.filter((ref) => {
    if (filters.onlyVerified && !ref.license_verified) return false;
    if (filters.niche && nicheKey(ref.niche) !== nicheKey(filters.niche)) return false;
    if (filters.category && (ref.category ?? categoryForNiche(ref.niche)) !== filters.category) return false;
    if (query) {
      const haystack = nicheKey(`${ref.repo_url} ${ref.niche} ${ref.category ?? ""} ${ref.tech ?? ""} ${ref.license}`);
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

// ------------------------------------------- clientes interligados (Studio)
/** Linhas mínimas lidas das tabelas reais; a agregação é pura e testável. */
export interface StudioLeadRow {
  id: string; company_name: string; niche: string | null; city: string | null;
  state: string | null; phone: string | null; email: string | null;
  instagram_url: string | null; status: string;
  /** Origem e snapshot da busca, para o dossiê de criação do site. */
  source?: string | null; address?: string | null; website?: string | null;
  other_links?: Record<string, unknown> | null;
  pain?: string | null; notes?: string | null;
}
export interface StudioClientRow {
  id: string; lead_id: string | null; company_name: string; email: string | null;
  phone: string | null; city: string | null; state: string | null; status: string;
}
export interface StudioContractRow {
  id: string; lead_id: string | null; client_id: string | null;
  services: { name: string; amount: number }[] | null; total_amount: number | null;
  status: string; city: string | null; created_at: string;
  payment_method?: string | null; installments?: number | null;
  deadline?: string | null; terms?: string | null; domain_years?: number | null;
}
export interface StudioPaymentRow {
  id: string; project_id: string | null; client_id: string | null;
  amount: number; status: string; created_at: string;
}
export interface StudioProjectRow {
  id: string; client_id: string | null; lead_id: string | null; contract_id: string | null;
  name: string; niche: string | null; status: string; product: string | null;
  reference_repo: string | null; reference_license: string | null;
}

export interface StudioClientCard {
  key: string;
  name: string;
  clientId: string | null;
  leadId: string | null;
  contact: string;
  phone: string | null;
  email: string | null;
  instagramUrl: string | null;
  niche: string;
  city: string;
  /** De onde veio: lead interessado / contrato / pagamento / cliente. */
  origins: string[];
  leadStatus: string | null;
  contractId: string | null;
  contractStatus: string | null;
  contractTotal: number | null;
  paymentStatus: string;
  paidAmount: number;
  pendingAmount: number;
  projects: StudioProjectRow[];
}

export const STUDIO_LEAD_STATUSES = ["interessado", "em_negociacao", "fechado"] as const;

const money = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Resumo honesto de pagamento: sem registro visível, diz que não há. */
export function summarizeStudioPayments(payments: StudioPaymentRow[]): {
  label: string; paidAmount: number; pendingAmount: number;
} {
  const paid = payments.filter((p) => p.status === "pago");
  const pending = payments.filter((p) => p.status === "previsto" || p.status === "atrasado");
  const paidAmount = paid.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const pendingAmount = pending.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  if (payments.length === 0) {
    return { label: "Sem pagamento registrado", paidAmount: 0, pendingAmount: 0 };
  }
  const parts: string[] = [];
  if (paid.length) parts.push(`pago ${money(paidAmount)}`);
  if (pending.some((p) => p.status === "atrasado")) parts.push(`atrasado ${money(pendingAmount)}`);
  else if (pending.length) parts.push(`previsto ${money(pendingAmount)}`);
  if (!parts.length) parts.push(payments.map((p) => p.status).join(", "));
  return { label: parts.join(" · "), paidAmount, pendingAmount };
}

/**
 * Interliga lead interessado/em negociação/fechado + cliente + contrato +
 * pagamento + projeto em um card por cliente, sem duplicar quem já virou
 * cliente/contrato. Pagamento só com projeto entra pelo projeto.
 */
export function buildStudioClients(input: {
  leads: StudioLeadRow[];
  clients: StudioClientRow[];
  contracts: StudioContractRow[];
  payments: StudioPaymentRow[];
  projects: StudioProjectRow[];
}): StudioClientCard[] {
  const cards = new Map<string, StudioClientCard>();
  const byClient = new Map<string, StudioClientCard>();
  const byLead = new Map<string, StudioClientCard>();
  const byContract = new Map<string, StudioClientCard>();

  const ensure = (key: string, name: string): StudioClientCard => {
    let card = cards.get(key);
    if (!card) {
      card = {
        key, name, clientId: null, leadId: null, contact: "", phone: null,
        email: null, instagramUrl: null, niche: "", city: "", origins: [],
        leadStatus: null, contractId: null, contractStatus: null,
        contractTotal: null, paymentStatus: "Sem pagamento registrado",
        paidAmount: 0, pendingAmount: 0, projects: [],
      };
      cards.set(key, card);
    }
    return card;
  };
  const addOrigin = (card: StudioClientCard, origin: string) => {
    if (!card.origins.includes(origin)) card.origins.push(origin);
  };
  const fill = (card: StudioClientCard, data: Partial<StudioClientCard>) => {
    for (const [field, value] of Object.entries(data)) {
      const current = card[field as keyof StudioClientCard];
      if (value && (current === null || current === "")) {
        (card as unknown as Record<string, unknown>)[field] = value;
      }
    }
  };

  for (const lead of input.leads) {
    if (!(STUDIO_LEAD_STATUSES as readonly string[]).includes(lead.status)) continue;
    const card = ensure(`lead:${lead.id}`, lead.company_name);
    card.leadId = lead.id;
    card.leadStatus = lead.status;
    addOrigin(card, lead.status === "interessado" ? "Lead interessado" : "Lead");
    fill(card, {
      phone: lead.phone, email: lead.email, instagramUrl: lead.instagram_url,
      niche: canonicalNiche(lead.niche),
      city: [lead.city, lead.state].filter(Boolean).join("/"),
    });
    byLead.set(lead.id, card);
  }

  for (const client of input.clients) {
    const card = (client.lead_id && byLead.get(client.lead_id))
      || ensure(`client:${client.id}`, client.company_name);
    card.name = client.company_name || card.name;
    card.clientId = client.id;
    if (client.lead_id) card.leadId = client.lead_id;
    addOrigin(card, "Cliente");
    fill(card, {
      phone: client.phone, email: client.email,
      city: [client.city, client.state].filter(Boolean).join("/"),
    });
    byClient.set(client.id, card);
    if (client.lead_id) byLead.set(client.lead_id, card);
  }

  const contracts = [...input.contracts].sort((a, b) => b.created_at.localeCompare(a.created_at));
  for (const contract of contracts) {
    const card = (contract.client_id && byClient.get(contract.client_id))
      || (contract.lead_id && byLead.get(contract.lead_id))
      || ensure(`contract:${contract.id}`, "Cliente do contrato");
    addOrigin(card, "Contrato");
    if (contract.client_id) { card.clientId = contract.client_id; byClient.set(contract.client_id, card); }
    if (contract.lead_id) { card.leadId = contract.lead_id; byLead.set(contract.lead_id, card); }
    // Contrato mais recente manda no status exibido.
    if (!card.contractId) {
      card.contractId = contract.id;
      card.contractStatus = contract.status;
      card.contractTotal = contract.total_amount;
    }
    fill(card, { city: contract.city ?? "" });
    byContract.set(contract.id, card);
  }

  for (const project of input.projects) {
    const card = (project.client_id && byClient.get(project.client_id))
      || (project.lead_id && byLead.get(project.lead_id))
      || (project.contract_id && byContract.get(project.contract_id));
    if (!card) continue; // projeto avulso aparece na lista de projetos, não vira cliente inventado
    if (!card.projects.some((p) => p.id === project.id)) card.projects.push(project);
    fill(card, { niche: canonicalNiche(project.niche) });
  }

  const paymentsByCard = new Map<StudioClientCard, StudioPaymentRow[]>();
  const projectCard = new Map<string, StudioClientCard>();
  for (const card of cards.values()) {
    for (const project of card.projects) projectCard.set(project.id, card);
  }
  for (const payment of input.payments) {
    const card = (payment.client_id && byClient.get(payment.client_id))
      || (payment.project_id && projectCard.get(payment.project_id));
    if (!card) continue;
    addOrigin(card, "Pagamento");
    const list = paymentsByCard.get(card) ?? [];
    list.push(payment);
    paymentsByCard.set(card, list);
  }
  for (const [card, payments] of paymentsByCard) {
    const summary = summarizeStudioPayments(payments);
    card.paymentStatus = summary.label;
    card.paidAmount = summary.paidAmount;
    card.pendingAmount = summary.pendingAmount;
  }

  for (const card of cards.values()) {
    card.contact = [card.phone, card.email, card.instagramUrl].filter(Boolean).join(" · ");
  }
  return [...cards.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}
