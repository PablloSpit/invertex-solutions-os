import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import {
  mergeClientSiteSpecs, parseClientSiteSpecs, validateGenerationSelection,
  type ClientSiteSpecs, type GenerationCandidate, type GenerationMode,
  type GenerationOrigin,
} from "@/lib/domain/studio-generation";
import { parseStudioBrief } from "@/lib/domain/studio";
import { notifyProfiles } from "@/lib/server/pushNotifications";
import { requireModule } from "@/lib/server/routeGuard";
import {
  GENERATION_COLUMNS, enqueueGenerationTask, uniquePreviewSlug,
  type GenerationRow,
} from "@/lib/server/studioGeneration";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface LeadRow {
  id: string; company_name: string; niche: string | null; city: string | null;
  state: string | null; status: string; website: string | null;
  phone: string | null; email: string | null; instagram_url: string | null;
  source: string | null; address: string | null; pain: string | null;
  notes: string | null; refusal_count: number | null;
  country?: string | null; country_code?: string | null;
}
interface ClientRow {
  id: string; lead_id: string | null; company_name: string;
  city: string | null; state: string | null; email: string | null;
  phone: string | null; status: string; address: string | null;
}

const LEAD_COLUMNS =
  "id,company_name,niche,city,state,status,website,phone,email,"
  + "instagram_url,source,address,pain,notes,refusal_count,country,country_code";

/**
 * GET /api/studio/generations — gerações + candidatos reais:
 * demonstrativo = leads de lote aprovado/Frios sem site; final = clientes
 * cadastrados e leads fechados. Sem dado inventado.
 */
export async function GET() {
  const guard = await requireModule("studio", "view", "ver o Studio");
  if (!guard.ok) return guard.response;
  const { supabase } = guard;
  const [generations, demoLeads, closedLeads, clients] = await Promise.all([
    supabase.from("studio_site_generations").select(GENERATION_COLUMNS)
      .order("created_at", { ascending: false }).limit(200),
    supabase.from("leads").select(LEAD_COLUMNS)
      .in("status", ["frio", "morno", "quente", "enviado", "respondeu",
        "interessado", "em_negociacao"])
      .order("company_name").limit(500),
    supabase.from("leads").select(LEAD_COLUMNS)
      .eq("status", "fechado").order("company_name").limit(200),
    supabase.from("clients")
      .select("id,lead_id,company_name,city,state,email,phone,status")
      .eq("status", "active").order("company_name").limit(500),
  ]);
  if (generations.error) {
    return NextResponse.json(
      { ok: false, error: "Geração de sites ainda não está disponível neste ambiente (migration 041 pendente)." },
      { status: 503 });
  }
  const activeLeadIds = new Set(
    ((generations.data ?? []) as unknown as GenerationRow[])
      .filter((g) => g.mode === "demonstrativo"
        && !["bloqueado_apagado", "cancelado"].includes(g.status))
      .map((g) => g.lead_id));
  return NextResponse.json({
    ok: true,
    generations: generations.data ?? [],
    candidates: {
      demonstrativo: ((demoLeads.data ?? []) as unknown as Record<string, unknown>[])
        .filter((lead) => !String(lead.website ?? "").trim()
          && !activeLeadIds.has(lead.id as string)),
      final: {
        clients: clients.data ?? [],
        closedLeads: closedLeads.data ?? [],
      },
    },
  });
}

/**
 * POST /api/studio/generations — enfileira até 10 comércios para o
 * executor gerar: demonstrativo na fila da Muse, final de cliente na
 * fila do Claude Code com o comando oficial montado das especificações.
 * Body: { mode, origin?, leadIds?: string[], clientIds?: string[],
 * specs?: especificações do cliente digitadas na tela }
 * As especificações da tela mesclam com o briefing do projeto do
 * cliente no Studio (projects.brief), sem inventar campo vazio.
 * Nada é enviado a lead; a geração nasce "na fila" na ponte de agentes.
 */
export async function POST(request: Request) {
  const guard = await requireModule("studio", "create", "gerar sites no Studio");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ ok: false, error: "Dados inválidos." }, { status: 400 });
  }
  const mode: GenerationMode = body.mode === "final" ? "final" : "demonstrativo";
  const origin: GenerationOrigin = mode === "final"
    ? "cliente_fechado"
    : body.origin === "busca_studio" ? "busca_studio" : "frios";
  const leadIds = Array.isArray(body.leadIds)
    ? body.leadIds.filter((v): v is string => typeof v === "string") : [];
  const clientIds = Array.isArray(body.clientIds)
    ? body.clientIds.filter((v): v is string => typeof v === "string") : [];
  if (leadIds.length + clientIds.length === 0) {
    return NextResponse.json(
      { ok: false, error: "Selecione ao menos um comércio." }, { status: 400 });
  }

  const screenSpecs = parseClientSiteSpecs(body.specs);
  const candidates: (GenerationCandidate & {
    address?: string | null; pain?: string | null; notes?: string | null;
  })[] = [];
  if (leadIds.length) {
    const { data, error } = await supabase.from("leads")
      .select(LEAD_COLUMNS).in("id", leadIds);
    if (error) return NextResponse.json({ ok: false, error: friendlyError(error.message) }, { status: 500 });
    if ((data ?? []).length !== leadIds.length) {
      return NextResponse.json(
        { ok: false, error: "Algum lead selecionado não foi encontrado." }, { status: 404 });
    }
    for (const lead of (data ?? []) as unknown as LeadRow[]) {
      candidates.push({
        leadId: lead.id, companyName: lead.company_name, niche: lead.niche,
        city: lead.city, state: lead.state, status: lead.status,
        website: lead.website, phone: lead.phone, email: lead.email,
        instagramUrl: lead.instagram_url, source: lead.source,
        refusalCount: lead.refusal_count, address: lead.address,
        pain: lead.pain, notes: lead.notes,
        country: lead.country ?? null, countryCode: lead.country_code ?? null,
      });
    }
  }
  if (clientIds.length) {
    const { data, error } = await supabase.from("clients")
      .select("id,lead_id,company_name,city,state,email,phone,status,address")
      .in("id", clientIds);
    if (error) return NextResponse.json({ ok: false, error: friendlyError(error.message) }, { status: 500 });
    if ((data ?? []).length !== clientIds.length) {
      return NextResponse.json(
        { ok: false, error: "Algum cliente selecionado não foi encontrado." }, { status: 404 });
    }
    for (const client of (data ?? []) as unknown as ClientRow[]) {
      candidates.push({
        clientId: client.id, leadId: client.lead_id,
        companyName: client.company_name, city: client.city,
        state: client.state, status: "fechado", phone: client.phone,
        email: client.email, address: client.address,
      });
    }
  }

  const valid = validateGenerationSelection(candidates, mode);
  if (!valid.ok) {
    return NextResponse.json({ ok: false, error: valid.error }, { status: 400 });
  }

  // Especificações por site: briefing do projeto do cliente (base)
  // mesclado com o que foi digitado na tela da geração.
  const specsByCandidate = new Map<string, ClientSiteSpecs>();
  if (mode === "final") {
    const clientIdsAll = candidates.map((c) => c.clientId).filter(Boolean);
    const leadIdsAll = candidates.map((c) => c.leadId).filter(Boolean);
    const projectQuery = supabase.from("projects")
      .select("id,client_id,lead_id,brief,created_at")
      .order("created_at", { ascending: false }).limit(200);
    const { data: projects } = clientIdsAll.length && leadIdsAll.length
      ? await projectQuery.or(
        `client_id.in.(${clientIdsAll.join(",")}),lead_id.in.(${leadIdsAll.join(",")})`)
      : clientIdsAll.length
        ? await projectQuery.in("client_id", clientIdsAll as string[])
        : leadIdsAll.length
          ? await projectQuery.in("lead_id", leadIdsAll as string[])
          : { data: [] };
    for (const candidate of candidates) {
      const project = ((projects ?? []) as unknown as {
        client_id: string | null; lead_id: string | null; brief: unknown;
      }[]).find((row) =>
        (candidate.clientId && row.client_id === candidate.clientId)
        || (candidate.leadId && row.lead_id === candidate.leadId));
      const brief = project ? parseStudioBrief(project.brief) : null;
      const base = parseClientSiteSpecs(brief ? {
        objective: brief.objective, pages: brief.pages,
        features: brief.features, visualIdentity: brief.visualIdentity,
        colorPalette: brief.colorPalette, approvedData: brief.approvedData,
        references: brief.referenceUrls,
        pendingDecisions: brief.pendingDecisions,
      } : null);
      specsByCandidate.set(
        candidate.clientId ?? candidate.leadId ?? candidate.companyName,
        mergeClientSiteSpecs(base, screenSpecs));
    }
  }

  const created: unknown[] = [];
  const failures: { companyName: string; error: string }[] = [];
  for (const candidate of candidates) {
    const slug = await uniquePreviewSlug(supabase, candidate.companyName, candidate.city ?? null);
    const { data: generation, error } = await supabase
      .from("studio_site_generations").insert({
        lead_id: candidate.leadId ?? null,
        client_id: candidate.clientId ?? null,
        requested_by: profile.id,
        mode, origin, status: "na_fila",
        business_name: candidate.companyName,
        niche: candidate.niche ?? null,
        city: candidate.city ?? null,
        state: candidate.state ?? null,
        slug,
      }).select(GENERATION_COLUMNS).single() as unknown as {
        data: GenerationRow | null;
        error: { code?: string; message: string } | null;
      };
    if (error || !generation) {
      failures.push({
        companyName: candidate.companyName,
        error: error?.code === "23505"
          ? "Já existe geração ativa para este comércio."
          : friendlyError(error?.message ?? "Falha ao colocar na fila."),
      });
      continue;
    }
    const task = await enqueueGenerationTask(supabase, {
      generationId: generation.id, requestedBy: profile.id,
      mode, origin, candidate,
      specs: specsByCandidate.get(
        candidate.clientId ?? candidate.leadId ?? candidate.companyName),
    });
    if (task.error || !task.taskId) {
      await supabase.from("studio_site_generations")
        .update({ status: "falhou", error_message: task.error ?? "Falha na fila." })
        .eq("id", generation.id);
      failures.push({ companyName: candidate.companyName, error: task.error ?? "Falha na fila." });
      continue;
    }
    await supabase.from("studio_site_generations")
      .update({
        agent_task_id: task.taskId,
        error_message: task.blocked
          ? `Gerente de briefing: faltam ${task.briefing?.missing.join(", ")}. `
            + "Construção segurada até completar ou liberar manualmente."
          : null,
      }).eq("id", generation.id);
    if (task.blocked) {
      // Pendência no Resumo do dia/central: gerente aciona o dono só
      // porque precisa do material/decisão dele. Nada enviado ao cliente.
      await notifyProfiles([profile.id], {
        type: "aviso",
        title: `Briefing incompleto: ${candidate.companyName}`,
        body: `Gerente segurou o site. Faltam: ${task.briefing?.missing.join(", ")}.`,
        url: "/studio", tag: `studio-briefing-${generation.id}`,
      }, `studio-briefing-${generation.id}`).catch(() => undefined);
    }
    created.push({
      ...generation, agent_task_id: task.taskId,
      briefing_blocked: Boolean(task.blocked),
      briefing_missing: task.briefing?.missing ?? [],
    });
  }
  return NextResponse.json({
    ok: created.length > 0, created, failures,
  }, { status: created.length > 0 ? 201 : 400 });
}
