import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DIAGNOSTIC_BUCKET, DIAGNOSTIC_CHANNEL_LABELS, DIAGNOSTIC_METHODOLOGY_VERSION,
  DIAGNOSTIC_SCOPES, buildReportContent, channelNotEvaluatedFinding,
  channelsForScope, coherenceFindings, findingsFromCheckup,
  normalizeInstagram, recommendationsFromFindings, safeAssetFileName,
  validateDiagnosticUrl,
  type DeclaredComparison, type DiagnosticChannel, type DiagnosticContacts,
  type DiagnosticScope, type FindingDraft, type ReportContent,
} from "@/lib/domain/diagnostico";
import type { PermissionAction, PermissionModule } from "@/lib/domain/permissions";
import { auditEvent } from "@/lib/server/authAudit";
import { runCheckup, type CheckupRunResult } from "@/lib/server/checkup";
import { requireModule, type RouteGuardResult } from "@/lib/server/routeGuard";

/**
 * Servidor do Diagnóstico Digital.
 *
 * Análise real, sem invenção:
 * - Site: motor do Check-up (requisição real, SSRF protegido) quando há
 *   URL; snapshot salvo em checkup_runs e vinculado ao diagnóstico.
 * - Google/Instagram: nunca raspados nem acessados contornando login.
 *   Sem leitura automática possível, o canal fica `nao_avaliado` com os
 *   materiais registrados como evidência para a revisão humana. IA
 *   generativa sem provedor conectado = pendente de configuração.
 * - Integrado: coerência só entre dados declarados comparáveis
 *   (formulário x lead/cliente do CRM).
 * Falha de fonte é registrada em analysis_sources/analysis_error e vira
 * achado honesto, nunca dado inventado.
 */

export const DIAGNOSTIC_MODULE = "diagnostico";

/** Sessão + permissão do módulo 'diagnostico' (migration 038). */
export async function requireDiagnostico(
  action: PermissionAction,
  label: string,
): Promise<RouteGuardResult> {
  // O módulo entra na matriz do domínio pela frente de UI/permissões;
  // aqui a checagem vale pela linha semeada em role_permissions e pela
  // RLS (has_permission). admin_master sempre passa.
  return requireModule(DIAGNOSTIC_MODULE as PermissionModule, action, label);
}

export interface DiagnosticRow {
  id: string;
  lead_id: string | null;
  client_id: string | null;
  company_name: string;
  trade_name: string | null;
  segment: string | null;
  city: string | null;
  state: string | null;
  service_area: string | null;
  website_url: string | null;
  google_url: string | null;
  instagram_handle: string | null;
  instagram_url: string | null;
  other_urls: unknown;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  owner_id: string | null;
  assigned_to: string | null;
  lead_source: string | null;
  known_services: string | null;
  target_audience: string | null;
  commercial_goal: string | null;
  internal_notes: string | null;
  scope: DiagnosticScope;
  status: string;
  methodology_version: string;
  show_score: boolean;
  checkup_run_id: string | null;
  proposal_id: string | null;
  analysis_sources: unknown;
  analysis_error: string | null;
  created_by: string | null;
  analyzed_at: string | null;
  approved_at: string | null;
  presented_at: string | null;
  presentation_result: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export async function loadDiagnostic(
  supabase: SupabaseClient, id: string,
): Promise<DiagnosticRow | null> {
  const { data } = await supabase.from("digital_diagnostics")
    .select("*").eq("id", id).is("deleted_at", null).maybeSingle();
  return (data as DiagnosticRow | null) ?? null;
}

export async function loadDiagnosticDetail(
  supabase: SupabaseClient, id: string,
) {
  const diagnostic = await loadDiagnostic(supabase, id);
  if (!diagnostic) return null;
  const [assets, findings, recommendations, reports, checkup] = await Promise.all([
    supabase.from("diagnostic_assets").select("*")
      .eq("diagnostic_id", id).order("created_at", { ascending: true }),
    supabase.from("diagnostic_findings").select("*")
      .eq("diagnostic_id", id)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase.from("diagnostic_recommendations").select("*")
      .eq("diagnostic_id", id).order("created_at", { ascending: true }),
    supabase.from("diagnostic_reports")
      .select("id,diagnostic_id,version,storage_path,generated_by,created_at")
      .eq("diagnostic_id", id).order("version", { ascending: false }),
    diagnostic.checkup_run_id
      ? supabase.from("checkup_runs")
        .select("id,url,final_url,domain,status,score,score_method_version,evaluated_weight,total_weight,error_message,created_at")
        .eq("id", diagnostic.checkup_run_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  return {
    diagnostic,
    assets: assets.data ?? [],
    findings: findings.data ?? [],
    recommendations: recommendations.data ?? [],
    reports: reports.data ?? [],
    checkup: checkup.data ?? null,
    ai: {
      configured: false,
      note: "IA generativa pendente de configuração: nenhum provedor conectado. "
        + "A análise usa verificações reais do Check-up, materiais enviados e revisão humana; nada é simulado.",
    },
  };
}

export async function loadDiagnosticSettings(
  supabase: SupabaseClient,
): Promise<{ contacts: DiagnosticContacts; showScoreDefault: boolean; rows: unknown[] }> {
  const { data } = await supabase.from("diagnostic_settings")
    .select("key,value,description,updated_at").order("key");
  const rows = (data ?? []) as { key: string; value: unknown }[];
  const text = (key: string) => {
    const value = rows.find((row) => row.key === key)?.value;
    return typeof value === "string" && value.trim() ? value.trim() : null;
  };
  return {
    contacts: {
      name: text("contato_nome"),
      whatsapp: text("contato_whatsapp"),
      email: text("contato_email"),
      site: text("contato_site"),
      instagram: text("contato_instagram"),
    },
    showScoreDefault: rows.find((row) => row.key === "mostrar_score_padrao")
      ?.value !== false,
    rows,
  };
}

function findingRow(diagnosticId: string, finding: FindingDraft, profileId: string) {
  return {
    diagnostic_id: diagnosticId,
    channel: finding.channel,
    finding_type: finding.findingType,
    title: finding.title,
    description: finding.description,
    evidence_reference: finding.evidenceReference,
    source_type: finding.sourceType,
    source_url: finding.sourceUrl,
    observed_at: finding.observedAt,
    priority: finding.priority,
    confidence: finding.confidence,
    service_key: finding.serviceKey,
    internal_note: finding.internalNote,
    client_visible: finding.clientVisible,
    needs_validation: finding.needsValidation,
    sort_order: finding.sortOrder,
    origin: finding.origin,
    created_by: profileId,
  };
}

export interface AnalysisSourceRecord {
  channel: DiagnosticChannel;
  method: string;
  source: string;
  observedAt: string;
  status: "ok" | "parcial" | "sem_material" | "falha";
  detail: string;
}

export interface AnalysisOutcome {
  findings: FindingDraft[];
  sources: AnalysisSourceRecord[];
  checkupRunId: string | null;
  checkup: CheckupRunResult | null;
  error: string | null;
}

/**
 * Executa a análise e grava: substitui achados automáticos (manuais são
 * preservados), regenera recomendações automáticas a partir de todos os
 * achados e registra fonte/método/data de cada canal.
 */
export async function runDiagnosticAnalysis(
  supabase: SupabaseClient,
  diagnostic: DiagnosticRow,
  profileId: string,
): Promise<AnalysisOutcome> {
  const observedAt = new Date().toISOString();
  const channels = channelsForScope(diagnostic.scope);
  const findings: FindingDraft[] = [];
  const sources: AnalysisSourceRecord[] = [];
  let checkup: CheckupRunResult | null = null;
  let checkupRunId: string | null = diagnostic.checkup_run_id;
  let error: string | null = null;
  let order = 0;

  const { data: assetRows } = await supabase.from("diagnostic_assets")
    .select("channel,filename,description,created_at")
    .eq("diagnostic_id", diagnostic.id).order("created_at");
  const assets = (assetRows ?? []) as {
    channel: string; filename: string; description: string | null;
  }[];
  const assetsFor = (channel: DiagnosticChannel) => assets.filter(
    (asset) => asset.channel === channel || asset.channel === "geral");
  const assetEvidence = (channel: DiagnosticChannel) => {
    const list = assetsFor(channel);
    return list.length
      ? `Materiais fornecidos: ${list.map((a) => a.filename).join(", ")}.`
      : null;
  };

  for (const channel of channels) {
    if (channel === "site" && diagnostic.website_url) {
      try {
        checkup = await runCheckup(diagnostic.website_url);
        const { data: run, error: runError } = await supabase
          .from("checkup_runs").insert({
            url: checkup.url,
            final_url: checkup.finalUrl,
            domain: checkup.domain,
            company_name: diagnostic.company_name,
            client_id: diagnostic.client_id,
            lead_id: diagnostic.lead_id,
            status: checkup.status,
            score: checkup.score,
            score_method_version: checkup.scoreMethodVersion,
            evaluated_weight: checkup.evaluatedWeight,
            total_weight: checkup.totalWeight,
            checks: checkup.checks,
            strengths: checkup.strengths,
            problems: checkup.problems,
            recommendations: checkup.recommendations,
            error_message: checkup.errorMessage,
            created_by: profileId,
          }).select("id").single();
        if (runError || !run) {
          throw new Error("Check-up executado, mas o snapshot não foi salvo.");
        }
        checkupRunId = run.id as string;
        const siteFindings = findingsFromCheckup(checkup.checks, {
          sourceUrl: checkup.finalUrl ?? checkup.url,
          sortOffset: order,
        });
        findings.push(...siteFindings);
        order += siteFindings.length;
        sources.push({
          channel,
          method: `Motor do Check-up (método ${checkup.scoreMethodVersion}): requisição real ao site informado`,
          source: checkup.finalUrl ?? checkup.url,
          observedAt,
          status: checkup.status === "concluido" ? "ok"
            : checkup.status === "parcial" ? "parcial" : "falha",
          detail: checkup.errorMessage
            ?? `Peso avaliado ${checkup.evaluatedWeight}/${checkup.totalWeight}.`,
        });
        if (checkup.status === "erro") {
          error = `Site não respondeu nesta tentativa: ${checkup.errorMessage ?? "falha registrada"}`;
        }
      } catch (caught) {
        const message = caught instanceof Error
          ? caught.message : "Falha ao analisar o site.";
        error = message;
        sources.push({
          channel,
          method: "Motor do Check-up: requisição real ao site informado",
          source: diagnostic.website_url,
          observedAt,
          status: "falha",
          detail: message,
        });
        findings.push(channelNotEvaluatedFinding(channel, {
          observedAt,
          evidenceReference: `Fonte tentada: ${diagnostic.website_url}. Falha registrada: ${message}`,
          sourceUrl: diagnostic.website_url,
          internalNote: "Repetir a análise quando o site responder ou avaliar pelos materiais enviados.",
          sortOrder: order,
        }));
        order += 1;
      }
      continue;
    }

    if (channel === "integrado") {
      const comparisons = await declaredComparisons(supabase, diagnostic);
      const coherence = coherenceFindings(comparisons, {
        observedAt, sortOffset: order,
      });
      if (coherence.length) {
        findings.push(...coherence);
        order += coherence.length;
        sources.push({
          channel,
          method: "Comparação de dados declarados (formulário x lead/cliente do CRM)",
          source: "Cadastro do diagnóstico e CRM",
          observedAt,
          status: "ok",
          detail: `${comparisons.length} par(es) comparável(is) conferido(s).`,
        });
      } else {
        findings.push(channelNotEvaluatedFinding(channel, {
          observedAt,
          evidenceReference: "Sem par de dados declarados comparável entre formulário e CRM.",
          internalNote: "Vincular lead/cliente ou preencher nome/telefone/site nos dois lados para a leitura integrada.",
          sortOrder: order,
        }));
        order += 1;
        sources.push({
          channel,
          method: "Comparação de dados declarados (formulário x lead/cliente do CRM)",
          source: "Cadastro do diagnóstico e CRM",
          observedAt,
          status: "sem_material",
          detail: "Nenhum par comparável disponível.",
        });
      }
      continue;
    }

    // Google, Instagram e site sem URL: sem raspagem e sem IA simulada.
    const declared = channel === "google" ? diagnostic.google_url
      : channel === "instagram" ? diagnostic.instagram_url
      : diagnostic.website_url;
    const evidence = [
      declared ? `Endereço informado: ${declared}.` : null,
      assetEvidence(channel),
    ].filter(Boolean).join(" ") || null;
    const hasMaterial = Boolean(evidence);
    findings.push(channelNotEvaluatedFinding(channel, {
      observedAt,
      evidenceReference: evidence,
      sourceUrl: declared,
      internalNote: hasMaterial
        ? "Material registrado aguardando leitura na revisão humana. "
          + "IA generativa pendente de configuração; nenhum conteúdo foi interpretado automaticamente."
        : `Sem material de ${DIAGNOSTIC_CHANNEL_LABELS[channel]}: enviar prints/documentos ou preencher os dados declarados.`,
      sortOrder: order,
    }));
    order += 1;
    sources.push({
      channel,
      method: "Materiais enviados e dados declarados (sem raspagem, sem contornar login)",
      source: declared ?? "Nenhuma fonte informada",
      observedAt,
      status: hasMaterial ? "parcial" : "sem_material",
      detail: hasMaterial
        ? "Material registrado; leitura visual depende da revisão humana."
        : "Nenhum material fornecido para o canal.",
    });
  }

  // Grava: automáticos novos substituem automáticos antigos; manuais ficam.
  const { error: deleteError } = await supabase.from("diagnostic_findings")
    .delete().eq("diagnostic_id", diagnostic.id).eq("origin", "automatico");
  if (deleteError) throw new Error("Não foi possível atualizar os achados automáticos.");
  if (findings.length) {
    const { data, error: insertError } = await supabase
      .from("diagnostic_findings")
      .insert(findings.map((finding) => findingRow(diagnostic.id, finding, profileId)))
      .select("id");
    if (insertError || !data) {
      throw new Error("Não foi possível salvar os achados da análise.");
    }
  }

  // Recomendações automáticas derivadas de TODOS os achados (manuais
  // incluídos), sem duplicar serviço já recomendado manualmente.
  const { data: allFindings } = await supabase.from("diagnostic_findings")
    .select("id,finding_type,title,priority,service_key,sort_order")
    .eq("diagnostic_id", diagnostic.id).order("sort_order");
  const { data: manualRecs } = await supabase
    .from("diagnostic_recommendations")
    .select("service_key").eq("diagnostic_id", diagnostic.id)
    .eq("origin", "manual");
  const manualServices = new Set(
    (manualRecs ?? []).map((row: { service_key: string }) => row.service_key));
  const drafts = recommendationsFromFindings(
    ((allFindings ?? []) as {
      finding_type: FindingDraft["findingType"]; title: string;
      priority: FindingDraft["priority"]; service_key: string | null;
    }[]).map((row) => ({
      findingType: row.finding_type, title: row.title,
      priority: row.priority, serviceKey: row.service_key,
    })),
  ).filter((draft) => !manualServices.has(draft.serviceKey));

  await supabase.from("diagnostic_recommendations").delete()
    .eq("diagnostic_id", diagnostic.id).eq("origin", "automatico");
  if (drafts.length) {
    const findingIds = ((allFindings ?? []) as { id: string }[])
      .map((row) => row.id);
    const { error: recError } = await supabase
      .from("diagnostic_recommendations").insert(drafts.map((draft) => ({
        diagnostic_id: diagnostic.id,
        service_key: draft.serviceKey,
        finding_id: draft.findingIndex !== null
          ? findingIds[draft.findingIndex] ?? null : null,
        justification: draft.justification,
        expected_benefit: draft.expectedBenefit,
        priority: draft.priority,
        horizon: draft.horizon,
        dependencies: draft.dependencies,
        questions: draft.questions,
        origin: "automatico",
      })));
    if (recError) throw new Error("Não foi possível salvar as recomendações.");
  }
  const { error: updateError } = await supabase.from("digital_diagnostics")
    .update({
      status: "revisao_interna",
      analyzed_at: observedAt,
      methodology_version: DIAGNOSTIC_METHODOLOGY_VERSION,
      checkup_run_id: checkupRunId,
      analysis_sources: sources,
      analysis_error: error,
    })
    .eq("id", diagnostic.id);
  if (updateError) throw new Error("Análise feita, mas o diagnóstico não foi atualizado.");

  await auditEvent(supabase, profileId, "diagnostico.analisar",
    "digital_diagnostics", diagnostic.id,
    { scope: diagnostic.scope, findings: findings.length, error });
  return { findings, sources, checkupRunId, checkup, error };
}

/** Pares comparáveis formulário x CRM (só o que existe dos dois lados). */
async function declaredComparisons(
  supabase: SupabaseClient, diagnostic: DiagnosticRow,
): Promise<DeclaredComparison[]> {
  const comparisons: DeclaredComparison[] = [];
  let crm: {
    label: string; company_name?: string | null; phone?: string | null;
    website?: string | null; instagram_url?: string | null;
  } | null = null;
  if (diagnostic.lead_id) {
    const { data } = await supabase.from("leads")
      .select("company_name,phone,website,instagram_url")
      .eq("id", diagnostic.lead_id).maybeSingle();
    if (data) crm = { label: "Lead no CRM", ...data };
  } else if (diagnostic.client_id) {
    const { data } = await supabase.from("clients")
      .select("company_name,phone").eq("id", diagnostic.client_id).maybeSingle();
    if (data) crm = { label: "Cliente no CRM", ...data };
  }
  if (!crm) return comparisons;
  const pair = (
    kind: DeclaredComparison["kind"],
    formValue: string | null | undefined,
    crmValue: string | null | undefined,
  ) => {
    if (formValue?.trim() && crmValue?.trim()) {
      comparisons.push({
        kind,
        a: { label: "Formulário do diagnóstico", value: formValue },
        b: { label: crm!.label, value: crmValue },
      });
    }
  };
  pair("nome", diagnostic.company_name, crm.company_name);
  pair("telefone", diagnostic.contact_phone, crm.phone);
  pair("site", diagnostic.website_url, crm.website);
  pair("instagram", diagnostic.instagram_url, crm.instagram_url);
  return comparisons;
}

/* ------------------------------------------------------------- PDF */

const NAVY = "0.039 0.086 0.157"; // #0A1628
const BLUE = "0 0.341 1"; // #0057FF
const GRAY = "0.357 0.420 0.510"; // #5B6B82
const LIGHT = "0.933 0.949 0.976";

interface PdfLine {
  text: string;
  size: number;
  bold?: boolean;
  color?: string;
  spaceBefore?: number;
  rule?: boolean;
}

function wrapText(text: string, width: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (!words.length) return [""];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (current && (current + " " + word).length > width) {
      lines.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
    while (current.length > width) {
      lines.push(current.slice(0, width));
      current = current.slice(width);
    }
  }
  if (current) lines.push(current);
  return lines;
}

function escapePdf(text: string): string {
  return text
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "-")
    .replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

const PRIORITY_LABEL: Record<string, string> = {
  alta: "Prioridade alta", media: "Prioridade média", baixa: "Prioridade baixa",
};
const TYPE_LABEL: Record<string, string> = {
  ponto_forte: "Ponto forte", ponto_atencao: "Ponto de atenção",
  oportunidade: "Oportunidade", nao_avaliado: "Não avaliado",
};

/**
 * PDF executivo sem biblioteca (mesma técnica do Check-up): capa
 * azul-marinho, hierarquia clara, paleta InVertex, rodapé com paginação.
 * Conteúdo vem de buildReportContent — sem nota interna, sem preço,
 * sem tutorial.
 */
export function diagnosticPdf(content: ReportContent, version: number): Buffer {
  const date = new Date(content.generatedAt).toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
  });
  const body: PdfLine[] = [];
  const heading = (text: string) => body.push(
    { text, size: 15, bold: true, color: NAVY, spaceBefore: 18, rule: true });
  const subheading = (text: string) => body.push(
    { text, size: 11.5, bold: true, color: BLUE, spaceBefore: 12 });
  const paragraph = (text: string, size = 10.5) => {
    for (const line of wrapText(text, 88)) body.push({ text: line, size });
  };
  const bullet = (text: string) => {
    const wrapped = wrapText(text, 84);
    wrapped.forEach((line, index) => body.push({
      text: index === 0 ? `-  ${line}` : `    ${line}`, size: 10.5,
    }));
  };

  heading("Resumo executivo");
  paragraph(
    `Diagnóstico de presença digital de ${content.companyName}`
    + `${content.segment ? ` (${content.segment})` : ""}`
    + `${content.cityState ? `, ${content.cityState}` : ""}. `
    + `Escopo: ${content.scopeLabel}. Data: ${date}. `
    + `Metodologia: ${content.methodologyVersion}. Versão do relatório: ${version}.`,
  );
  if (content.score) {
    subheading("Indicador de maturidade do site");
    paragraph(
      `${content.score.value} de 100`
      + `${content.score.partial ? " (avaliação parcial)" : ""}`
      + ` — cobertura ${content.score.evaluatedWeight}/${content.score.totalWeight}`
      + ` do método ${content.score.methodVersion}. ${content.score.label}`,
    );
  }
  if (content.strengths.length) {
    subheading("Principais pontos fortes");
    for (const strength of content.strengths.slice(0, 6)) {
      bullet(`${strength.title}: ${strength.description}`);
    }
  }
  if (content.opportunities.length) {
    subheading("Principais oportunidades");
    for (const opportunity of content.opportunities.slice(0, 6)) {
      bullet(`${opportunity.title} (${PRIORITY_LABEL[opportunity.priority]})`);
    }
  }
  if (content.channelsNotEvaluated.length) {
    paragraph(
      "Canais sem avaliação neste relatório: "
      + content.channelsNotEvaluated
        .map((channel) => DIAGNOSTIC_CHANNEL_LABELS[channel]).join(", ")
      + ". A ausência de avaliação não significa ausência do canal.",
    );
  }

  heading("Visão geral");
  paragraph(
    "A jornada do cliente passa por descoberta, consideração, contato, "
    + "conversão e relacionamento. Este diagnóstico observa os canais "
    + "avaliados e a coerência entre eles, sempre a partir das evidências "
    + "registradas.",
  );
  bullet(`Canais avaliados: ${
    content.channelsEvaluated.length
      ? content.channelsEvaluated
        .map((channel) => DIAGNOSTIC_CHANNEL_LABELS[channel]).join(", ")
      : "nenhum canal com avaliação concluída"}.`);
  bullet(`Escopo contratado da análise: ${content.scopeLabel}.`);

  for (const section of content.channelSections) {
    heading(section.label);
    for (const finding of section.findings) {
      subheading(`${TYPE_LABEL[finding.findingType]} — ${finding.title}`);
      paragraph(finding.description);
      if (finding.evidenceReference) {
        paragraph(`Evidência: ${finding.evidenceReference}`, 9.5);
      }
      if (finding.needsValidation && finding.findingType !== "nao_avaliado") {
        paragraph("Item a validar com a empresa antes de qualquer decisão.", 9.5);
      }
    }
  }

  if (content.opportunities.length) {
    heading("Oportunidades priorizadas");
    for (const opportunity of content.opportunities) {
      subheading(`${opportunity.title} — ${PRIORITY_LABEL[opportunity.priority]}`);
      paragraph(opportunity.description);
      if (opportunity.evidenceReference) {
        paragraph(`Evidência: ${opportunity.evidenceReference}`, 9.5);
      }
    }
  }

  if (content.recommendations.length) {
    heading("Soluções recomendadas");
    paragraph(
      "Serviços da InVertex Solutions relacionados diretamente aos achados "
      + "acima. Valores e condições são definidos em proposta, após conversa "
      + "sobre prioridades.",
    );
    let lastHorizon = "";
    for (const recommendation of content.recommendations) {
      if (recommendation.horizonLabel !== lastHorizon) {
        subheading(recommendation.horizonLabel);
        lastHorizon = recommendation.horizonLabel;
      }
      bullet(`${recommendation.serviceLabel}: ${recommendation.justification} `
        + `Benefício esperado: ${recommendation.expectedBenefit}`);
    }
  }

  heading("Limitações desta análise");
  for (const limitation of content.limitations) bullet(limitation);

  heading("Próximos passos");
  paragraph(
    "O próximo passo é uma conversa para validar os itens marcados, "
    + "priorizar as oportunidades e definir o que faz sentido implementar "
    + "primeiro. A InVertex Solutions pode executar as soluções recomendadas "
    + "com acompanhamento e medição do que for implantado.",
  );
  const contactLines = [
    content.contacts.name ? `Contato: ${content.contacts.name}` : null,
    content.contacts.whatsapp ? `WhatsApp: ${content.contacts.whatsapp}` : null,
    content.contacts.email ? `E-mail: ${content.contacts.email}` : null,
    content.contacts.site ? `Site: ${content.contacts.site}` : null,
    content.contacts.instagram ? `Instagram: ${content.contacts.instagram}` : null,
  ].filter(Boolean) as string[];
  if (contactLines.length) {
    subheading("Contatos InVertex Solutions");
    for (const line of contactLines) paragraph(line);
  }

  // Paginação: capa + páginas de conteúdo com rodapé.
  const pages: PdfLine[][] = [];
  let current: PdfLine[] = [];
  let used = 0;
  const pageCapacity = 690;
  for (const line of body) {
    const height = line.size + 5 + (line.spaceBefore ?? 0);
    if (used + height > pageCapacity && current.length) {
      pages.push(current);
      current = [];
      used = 0;
    }
    current.push(line);
    used += height;
  }
  if (current.length || !pages.length) pages.push(current);
  const totalPages = pages.length + 1;

  const objects: Buffer[] = [];
  const addObject = (contentValue: string | Buffer) => {
    objects.push(Buffer.isBuffer(contentValue)
      ? contentValue : Buffer.from(contentValue, "latin1"));
    return objects.length;
  };
  const pageNumbers = pages.map((_, index) => 7 + index * 2);
  addObject("<< /Type /Catalog /Pages 2 0 R >>");
  addObject(`<< /Type /Pages /Kids [5 0 R ${pageNumbers.map((n) => `${n} 0 R`).join(" ")}] /Count ${totalPages} >>`);
  addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  // Capa (objeto 5) + conteúdo (6).
  addObject("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
    + "/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents 6 0 R >>");
  const coverOps = [
    `${NAVY} rg 0 0 595 842 re f`,
    `${BLUE} rg 56 640 64 4 re f`,
    `1 1 1 rg BT /F2 13 Tf 56 760 Td (${escapePdf("INVERTEX SOLUTIONS")}) Tj ET`,
    `1 1 1 rg BT /F1 11 Tf 56 738 Td (${escapePdf("InVertex Intelligence")}) Tj ET`,
    `1 1 1 rg BT /F2 30 Tf 56 585 Td (${escapePdf("Diagnóstico de")}) Tj ET`,
    `1 1 1 rg BT /F2 30 Tf 56 548 Td (${escapePdf("Presença Digital")}) Tj ET`,
  ];
  let coverY = 495;
  for (const line of wrapText(content.companyName, 34)) {
    coverOps.push(`1 1 1 rg BT /F2 19 Tf 56 ${coverY} Td (${escapePdf(line)}) Tj ET`);
    coverY -= 25;
  }
  const coverMeta = [
    content.tradeName,
    [content.segment, content.cityState].filter(Boolean).join(" · ") || null,
    `Escopo: ${content.scopeLabel}`,
    `Data: ${date} · Versão ${version}`,
    "Preparado pela InVertex Solutions",
  ].filter(Boolean) as string[];
  coverY -= 14;
  for (const line of coverMeta) {
    coverOps.push(`0.78 0.84 0.92 rg BT /F1 11.5 Tf 56 ${coverY} Td (${escapePdf(line)}) Tj ET`);
    coverY -= 19;
  }
  coverOps.push(
    `0.78 0.84 0.92 rg BT /F1 9 Tf 56 56 Td (${escapePdf(
      `Metodologia ${content.methodologyVersion} · Página 1 de ${totalPages}`,
    )}) Tj ET`,
  );
  const coverStream = Buffer.from(coverOps.join("\n"), "latin1");
  addObject(Buffer.concat([
    Buffer.from(`<< /Length ${coverStream.length} >>\nstream\n`, "latin1"),
    coverStream, Buffer.from("\nendstream", "latin1"),
  ]));

  pages.forEach((pageLines, pageIndex) => {
    const contentNumber = 8 + pageIndex * 2;
    addObject("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
      + `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentNumber} 0 R >>`);
    const ops: string[] = [
      `${LIGHT} rg 0 806 595 36 re f`,
      `${NAVY} rg BT /F2 9.5 Tf 48 820 Td (${escapePdf("InVertex Solutions")}) Tj ET`,
      `${GRAY} rg BT /F1 9 Tf 330 820 Td (${escapePdf(
        `Diagnóstico de Presença Digital · ${content.companyName}`.slice(0, 52),
      )}) Tj ET`,
    ];
    let y = 786;
    for (const line of pageLines) {
      y -= (line.spaceBefore ?? 0) + line.size + 5;
      if (line.rule) {
        ops.push(`${BLUE} rg 48 ${y + line.size + 4} 42 2.5 re f`);
      }
      if (line.text) {
        ops.push(
          `${line.color ?? "0.09 0.12 0.16"} rg BT /${line.bold ? "F2" : "F1"} `
          + `${line.size} Tf 48 ${y} Td (${escapePdf(line.text)}) Tj ET`,
        );
      }
    }
    ops.push(`${GRAY} rg 48 44 499 0.7 re f`);
    ops.push(
      `${GRAY} rg BT /F1 8.5 Tf 48 30 Td (${escapePdf(
        `InVertex Solutions · ${date} · Versão ${version}`,
      )}) Tj ET`,
    );
    ops.push(
      `${GRAY} rg BT /F1 8.5 Tf 470 30 Td (${escapePdf(
        `Página ${pageIndex + 2} de ${totalPages}`,
      )}) Tj ET`,
    );
    const stream = Buffer.from(ops.join("\n"), "latin1");
    addObject(Buffer.concat([
      Buffer.from(`<< /Length ${stream.length} >>\nstream\n`, "latin1"),
      stream, Buffer.from("\nendstream", "latin1"),
    ]));
  });

  const chunks: Buffer[] = [Buffer.from("%PDF-1.4\n", "latin1")];
  const offsets: number[] = [];
  let position = chunks[0].length;
  objects.forEach((object, index) => {
    offsets.push(position);
    const header = Buffer.from(`${index + 1} 0 obj\n`, "latin1");
    const footer = Buffer.from("\nendobj\n", "latin1");
    chunks.push(header, object, footer);
    position += header.length + object.length + footer.length;
  });
  const xref = [
    "xref", `0 ${objects.length + 1}`, "0000000000 65535 f ",
    ...offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n `),
    "trailer", `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    "startxref", String(position), "%%EOF", "",
  ].join("\n");
  chunks.push(Buffer.from(xref, "latin1"));
  return Buffer.concat(chunks);
}

/**
 * Gera nova versão do PDF, sobe ao bucket privado e registra a versão.
 * Exige diagnóstico aprovado (checagem na rota) e permissão export.
 */
export async function generateDiagnosticReport(
  supabase: SupabaseClient,
  diagnostic: DiagnosticRow,
  profileId: string,
): Promise<{ version: number; storagePath: string; content: ReportContent }> {
  const detail = await loadDiagnosticDetail(supabase, diagnostic.id);
  if (!detail) throw new Error("Diagnóstico não encontrado.");
  const settings = await loadDiagnosticSettings(supabase);
  const checkupRow = detail.checkup as {
    score: number | string | null; evaluated_weight: number;
    total_weight: number; score_method_version: string;
  } | null;
  const content = buildReportContent({
    diagnostic: {
      companyName: diagnostic.company_name,
      tradeName: diagnostic.trade_name,
      segment: diagnostic.segment,
      city: diagnostic.city,
      state: diagnostic.state,
      scope: diagnostic.scope,
      methodologyVersion: diagnostic.methodology_version,
      showScore: diagnostic.show_score,
    },
    findings: (detail.findings as Record<string, unknown>[]).map((row) => ({
      channel: row.channel as DiagnosticChannel,
      findingType: row.finding_type as never,
      title: String(row.title),
      description: String(row.description),
      evidenceReference: (row.evidence_reference as string | null) ?? null,
      priority: row.priority as never,
      confidence: row.confidence as never,
      serviceKey: (row.service_key as string | null) ?? null,
      internalNote: (row.internal_note as string | null) ?? null,
      clientVisible: row.client_visible === true,
      needsValidation: row.needs_validation === true,
      sortOrder: Number(row.sort_order ?? 0),
    })),
    recommendations: (detail.recommendations as Record<string, unknown>[])
      .map((row) => ({
        serviceKey: String(row.service_key),
        justification: String(row.justification),
        expectedBenefit: String(row.expected_benefit),
        priority: row.priority as never,
        horizon: row.horizon as never,
        dependencies: (row.dependencies as string | null) ?? null,
        questions: (row.questions as string | null) ?? null,
      })),
    contacts: settings.contacts,
    checkup: checkupRow ? {
      score: checkupRow.score,
      evaluatedWeight: checkupRow.evaluated_weight,
      totalWeight: checkupRow.total_weight,
      methodVersion: checkupRow.score_method_version,
    } : null,
  });

  const { data: last } = await supabase.from("diagnostic_reports")
    .select("version").eq("diagnostic_id", diagnostic.id)
    .order("version", { ascending: false }).limit(1).maybeSingle();
  const version = Number(last?.version ?? 0) + 1;
  const storagePath = `${diagnostic.id}/relatorio-v${version}-${
    safeAssetFileName(diagnostic.company_name.toLowerCase())}.pdf`;
  const pdf = diagnosticPdf(content, version);
  const { error: uploadError } = await supabase.storage
    .from(DIAGNOSTIC_BUCKET)
    .upload(storagePath, pdf, { contentType: "application/pdf", upsert: false });
  if (uploadError) {
    throw new Error("Não foi possível guardar o PDF no armazenamento privado.");
  }
  const { error: insertError } = await supabase.from("diagnostic_reports")
    .insert({
      diagnostic_id: diagnostic.id,
      version,
      storage_path: storagePath,
      generated_by: profileId,
      sections: content as unknown as Record<string, unknown>,
    });
  if (insertError) {
    await supabase.storage.from(DIAGNOSTIC_BUCKET).remove([storagePath]);
    throw new Error("Não foi possível registrar a versão do PDF.");
  }
  if (diagnostic.status === "aprovado") {
    await supabase.from("digital_diagnostics")
      .update({ status: "pdf_gerado" }).eq("id", diagnostic.id);
  }
  await auditEvent(supabase, profileId, "diagnostico.pdf.gerar",
    "digital_diagnostics", diagnostic.id, { version });
  return { version, storagePath, content };
}

export async function signedDiagnosticUrl(
  supabase: SupabaseClient, storagePath: string, expiresIn = 600,
): Promise<string | null> {
  const { data, error } = await supabase.storage.from(DIAGNOSTIC_BUCKET)
    .createSignedUrl(storagePath, expiresIn);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

/* ------------------------------------------------- payload das rotas */

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function pick(body: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) {
    if (body[key] !== undefined) return body[key];
  }
  return undefined;
}

export function textOrNull(value: unknown, max = 2000): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, max);
  return trimmed || null;
}

export function uuidOrNull(value: unknown): string | null {
  return typeof value === "string" && UUID_RE.test(value) ? value : null;
}

/**
 * Campos editáveis do diagnóstico a partir do payload (camelCase ou
 * snake_case), com validação de URL/Instagram/escopo. `partial` para
 * PATCH: só entra o que foi enviado.
 */
export function diagnosticFieldsFromPayload(
  body: Record<string, unknown>,
  options: { partial: boolean },
): { fields: Record<string, unknown>; error: string | null } {
  const fields: Record<string, unknown> = {};
  const set = (column: string, value: unknown) => { fields[column] = value; };
  const has = (...keys: string[]) => keys.some((key) => body[key] !== undefined);

  const textFields: [string, string[], number][] = [
    ["company_name", ["companyName", "company_name"], 200],
    ["trade_name", ["tradeName", "trade_name"], 200],
    ["segment", ["segment"], 120],
    ["city", ["city"], 120],
    ["service_area", ["serviceArea", "service_area"], 300],
    ["contact_name", ["contactName", "contact_name"], 200],
    ["contact_phone", ["contactPhone", "contact_phone"], 40],
    ["contact_email", ["contactEmail", "contact_email"], 200],
    ["lead_source", ["leadSource", "lead_source"], 120],
    ["known_services", ["knownServices", "known_services"], 2000],
    ["target_audience", ["targetAudience", "target_audience"], 2000],
    ["commercial_goal", ["commercialGoal", "commercial_goal"], 2000],
    ["internal_notes", ["internalNotes", "internal_notes"], 5000],
  ];
  for (const [column, keys, max] of textFields) {
    if (!options.partial || has(...keys)) {
      set(column, textOrNull(pick(body, ...keys), max));
    }
  }
  if (!options.partial || has("state")) {
    const state = textOrNull(pick(body, "state"), 2);
    set("state", state ? state.toUpperCase() : null);
  }
  for (const [column, keys] of [
    ["website_url", ["websiteUrl", "website_url", "website"]],
    ["google_url", ["googleUrl", "google_url"]],
  ] as [string, string[]][]) {
    if (!options.partial || has(...keys)) {
      const raw = textOrNull(pick(body, ...keys), 1000);
      if (!raw) { set(column, null); continue; }
      const validated = validateDiagnosticUrl(raw);
      if (!validated.ok) return { fields, error: validated.error };
      set(column, validated.url);
    }
  }
  if (!options.partial || has("instagram", "instagramHandle", "instagram_handle", "instagramUrl", "instagram_url")) {
    const raw = textOrNull(
      pick(body, "instagram", "instagramHandle", "instagram_handle",
        "instagramUrl", "instagram_url"), 300);
    if (!raw) {
      set("instagram_handle", null);
      set("instagram_url", null);
    } else {
      const normalized = normalizeInstagram(raw);
      if (!normalized.ok) return { fields, error: normalized.error };
      set("instagram_handle", normalized.handle);
      set("instagram_url", normalized.url);
    }
  }
  if (!options.partial || has("otherUrls", "other_urls")) {
    const raw = pick(body, "otherUrls", "other_urls");
    const list = Array.isArray(raw) ? raw : [];
    const urls: string[] = [];
    for (const item of list.slice(0, 20)) {
      const value = textOrNull(item, 1000);
      if (!value) continue;
      const validated = validateDiagnosticUrl(value);
      if (!validated.ok) return { fields, error: validated.error };
      urls.push(validated.url);
    }
    set("other_urls", urls);
  }
  if (!options.partial || has("scope")) {
    const rawScope = textOrNull(pick(body, "scope"), 30) ?? "completo";
    const scope = rawScope === "integrado" ? "completo" : rawScope;
    if (!(DIAGNOSTIC_SCOPES as readonly string[]).includes(scope)) {
      return { fields, error: "Escopo inválido. Use google, site, instagram ou completo." };
    }
    set("scope", scope);
  }
  if (!options.partial || has("showScore", "show_score")) {
    set("show_score", pick(body, "showScore", "show_score") !== false);
  }
  for (const [column, keys] of [
    ["lead_id", ["leadId", "lead_id"]],
    ["client_id", ["clientId", "client_id"]],
    ["owner_id", ["ownerId", "owner_id"]],
    ["assigned_to", ["assignedTo", "assigned_to"]],
  ] as [string, string[]][]) {
    if (has(...keys)) set(column, uuidOrNull(pick(body, ...keys)));
  }
  if (!options.partial && !fields.company_name) {
    return { fields, error: "Informe o nome da empresa." };
  }
  return { fields, error: null };
}
