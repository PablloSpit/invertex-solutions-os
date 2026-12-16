import { err, ok, type Result } from "./types.ts";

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
}

export interface MarkdownVersion {
  version: number;
  title: string;
  content: string;
  createdAt: string;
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
  const lines = [
    `# ${brief.projectName} — instrução do projeto`,
    "",
    "## 1. Identificação e objetivo",
    `- Cliente: ${brief.clientName}`,
    `- Nicho: ${brief.niche || "[definir]"}`,
    `- Objetivo: ${brief.objective || "[definir]"}`,
    "",
    "## 2. Repositório de referência e licença",
    `- Referência: ${brief.referenceRepo || "nenhuma selecionada"}`,
    `- Licença verificada: ${brief.referenceLicense || "não aplicável / pendente"}`,
    "",
    "## 3. Ordem de execução e aprovações",
    "1. Preview primeiro, sem publicar.",
    "2. Dados reais somente após aprovação do preview.",
    "3. Publicação/domínio somente após aprovação expressa e nome confirmado.",
    "",
    "## 4. Dados comerciais aprovados",
    brief.approvedData || "[nenhum dado real aprovado ainda — usar dados fictícios rotulados no demonstrativo]",
    "",
    "## 5. Identidade visual",
    brief.visualIdentity || "[definir com o cliente]",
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
    "- Nenhum segredo no código; coletar só dado necessário; formulários com finalidade clara.",
    "",
    "## 10. Critérios de aceite",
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
