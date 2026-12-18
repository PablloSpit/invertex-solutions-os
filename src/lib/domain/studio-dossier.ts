import type {
  StudioBriefData, StudioClientRow, StudioContractRow, StudioLeadRow,
  StudioPaymentRow,
} from "./studio.ts";
import { summarizeStudioPayments } from "./studio.ts";

/**
 * Dossiê automático de criação do site: fechou contrato, o Studio já abre
 * com tudo que existe do contrato e da origem do lead — Google Maps
 * (endereço, avaliações, nota, fotos, problemas do perfil) ou Instagram
 * (perfil, seguidores, bio, logo, cores e imagens registradas na busca).
 * Só entra dado real registrado; o que falta vira pendência explícita,
 * nunca é inventado.
 */

export const SOURCE_LABELS: Record<string, string> = {
  google_maps: "Google Maps",
  instagram: "Instagram",
  threads: "Threads",
  facebook: "Facebook",
  google: "Google",
  manual: "Manual",
  planilha: "Planilha",
};

export interface DossierSection { title: string; lines: string[] }

export interface StudioDossier {
  sourceLabel: string;
  sections: DossierSection[];
  /** O que ainda falta coletar com o cliente/na origem. */
  missing: string[];
  /** Texto pronto para o campo de dados aprovados do briefing. */
  approvedDataText: string;
  /** Identidade visual só do que foi registrado (logo/cores/imagens). */
  visualIdentityText: string;
  colorPaletteText: string;
}

const links = (lead: StudioLeadRow | null): Record<string, unknown> =>
  (lead?.other_links && typeof lead.other_links === "object" ? lead.other_links : {});
const text = (v: unknown): string => (typeof v === "string" && v.trim() ? v.trim() : "");
const num = (v: unknown): number | null =>
  (typeof v === "number" && Number.isFinite(v) ? v : null);
const list = (v: unknown): string[] =>
  (Array.isArray(v) ? v.map(text).filter(Boolean) : text(v) ? [text(v)] : []);
const money = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function buildStudioDossier(input: {
  lead: StudioLeadRow | null;
  client: StudioClientRow | null;
  contract: StudioContractRow | null;
  payments: StudioPaymentRow[];
}): StudioDossier {
  const { lead, client, contract } = input;
  const other = links(lead);
  const source = lead?.source ?? "";
  const sourceLabel = SOURCE_LABELS[source] ?? (source || "origem não registrada");
  const sections: DossierSection[] = [];
  const missing: string[] = [];

  const name = client?.company_name ?? lead?.company_name ?? "";
  const identity = [
    name && `Empresa: ${name}`,
    lead?.niche && `Nicho: ${lead.niche}`,
    (lead?.address || lead?.city) &&
      `Endereço/cidade: ${[lead?.address, lead?.city, lead?.state].filter(Boolean).join(" · ")}`,
    (client?.phone ?? lead?.phone) && `Telefone/WhatsApp: ${client?.phone ?? lead?.phone}`,
    (client?.email ?? lead?.email) && `E-mail: ${client?.email ?? lead?.email}`,
    lead?.website && `Site atual: ${lead.website}`,
    lead?.instagram_url && `Instagram: ${lead.instagram_url}`,
    `Origem do lead: ${sourceLabel}`,
  ].filter(Boolean) as string[];
  sections.push({ title: "Empresa e contato", lines: identity });
  if (!(client?.phone ?? lead?.phone)) missing.push("Telefone/WhatsApp do cliente");
  if (!lead?.address && !lead?.city) missing.push("Endereço/cidade do estabelecimento");

  if (contract) {
    const lines = [
      `Status: ${contract.status}`,
      contract.total_amount != null && `Valor total: ${money(Number(contract.total_amount))}`,
      contract.services?.length &&
        `Serviços: ${contract.services.map((s) => `${s.name} (${money(Number(s.amount) || 0)})`).join(", ")}`,
      contract.payment_method && `Forma de pagamento: ${contract.payment_method}`,
      contract.installments && `Parcelas: ${contract.installments}x`,
      contract.deadline && `Prazo: ${contract.deadline}`,
      contract.domain_years && `Domínio: ${contract.domain_years} ano(s)`,
      contract.terms && `Condições: ${contract.terms}`,
      `Pagamento: ${summarizeStudioPayments(input.payments).label}`,
    ].filter(Boolean) as string[];
    sections.push({ title: "Contrato fechado", lines });
  } else {
    missing.push("Contrato ligado ao projeto");
  }

  // Origem Google Maps: avaliações, nota, fotos e problemas registrados.
  if (source === "google_maps" || source === "google" || other.origem_nfc || other.origem_otimizacao) {
    const reviews = num(other.avaliacoes);
    const rating = num(other.nota);
    const photos = num(other.fotos ?? other.photos);
    const problems = list(other.problemas);
    const lines = [
      reviews != null && `Avaliações no Google: ${reviews}`,
      rating != null && `Nota no Google: ${rating}`,
      photos != null && `Fotos no perfil: ${photos}`,
      other.perfil_incompleto === true && "Perfil incompleto ou com informação errada (registrado na busca)",
      other.fotos_desatualizadas === true && "Fotos desatualizadas/feias (registrado na busca)",
      problems.length && `Problemas do perfil: ${problems.join("; ")}`,
      text(other.google_maps_url) && `Perfil no Maps: ${text(other.google_maps_url)}`,
      text(other.horario) && `Horário de funcionamento: ${text(other.horario)}`,
    ].filter(Boolean) as string[];
    if (lines.length) sections.push({ title: "Perfil do Google (origem da busca)", lines });
    if (reviews == null) missing.push("Quantidade de avaliações do Google");
    if (rating == null) missing.push("Nota do Google");
    missing.push("Fotos reais do estabelecimento para o site (pedir ao cliente)");
  }

  // Origem Instagram/redes: perfil, seguidores, bio, logo, cores, imagens.
  const followers = num(other.seguidores ?? other.followers);
  const bio = text(other.bio);
  const logo = text(other.logo_url ?? other.logo);
  const colors = list(other.cores ?? other.colors);
  const images = list(other.imagens ?? other.images ?? other.fotos_url);
  if (source === "instagram" || source === "threads" || source === "facebook" || bio || logo || colors.length) {
    const lines = [
      lead?.instagram_url && `Perfil: ${lead.instagram_url}`,
      followers != null && `Seguidores registrados na busca: ${followers.toLocaleString("pt-BR")}`,
      bio && `Bio do perfil: ${bio}`,
      other.link_na_bio === false && "Sem link na bio (registrado na busca)",
      logo && `Logo registrada: ${logo}`,
      colors.length && `Cores do perfil registradas: ${colors.join(", ")}`,
      images.length && `Imagens do perfil registradas: ${images.join(" · ")}`,
    ].filter(Boolean) as string[];
    if (lines.length) sections.push({ title: "Perfil social (origem da busca)", lines });
    if (!logo) missing.push("Logo do cliente (arquivo original)");
    if (!colors.length) missing.push("Cores da marca confirmadas com o cliente");
    if (!images.length) missing.push("Imagens/fotos reais para o site (pedir ao cliente)");
  }

  if (lead?.pain) sections.push({ title: "Dor registrada na prospecção", lines: [lead.pain] });
  if (lead?.notes) sections.push({ title: "Observações do lead", lines: [lead.notes] });

  const approvedDataText = sections
    .map((s) => `${s.title}:\n${s.lines.map((l) => `- ${l}`).join("\n")}`)
    .join("\n\n");
  const visualIdentityText = [
    logo && `Logo registrada na origem: ${logo}`,
    colors.length && `Cores registradas na origem: ${colors.join(", ")}`,
    images.length && `Imagens de referência do perfil: ${images.join(" · ")}`,
  ].filter(Boolean).join("\n");
  return {
    sourceLabel, sections, missing,
    approvedDataText, visualIdentityText,
    colorPaletteText: colors.join(", "),
  };
}

/**
 * Preenche o briefing com o dossiê sem apagar o que já foi escrito:
 * campo vazio recebe o dossiê; campo preenchido fica como está.
 */
export function applyDossierToBrief(
  brief: StudioBriefData, dossier: StudioDossier,
): StudioBriefData {
  return {
    ...brief,
    approvedData: brief.approvedData.trim() ? brief.approvedData : dossier.approvedDataText,
    visualIdentity: brief.visualIdentity.trim() ? brief.visualIdentity : dossier.visualIdentityText,
    colorPalette: brief.colorPalette.trim() ? brief.colorPalette : dossier.colorPaletteText,
    pendingDecisions: brief.pendingDecisions.trim()
      ? brief.pendingDecisions
      : dossier.missing.length
        ? `Coletar com o cliente:\n${dossier.missing.map((m) => `- ${m}`).join("\n")}`
        : brief.pendingDecisions,
  };
}

/** Seção do dossiê para o texto Markdown do projeto. */
export function dossierMarkdown(dossier: StudioDossier): string {
  const lines = [`Origem do lead: ${dossier.sourceLabel}`, ""];
  for (const section of dossier.sections) {
    lines.push(`### ${section.title}`, ...section.lines.map((l) => `- ${l}`), "");
  }
  if (dossier.missing.length) {
    lines.push("### Coletar com o cliente (não inventar)",
      ...dossier.missing.map((m) => `- ${m}`));
  }
  return lines.join("\n").trim();
}
