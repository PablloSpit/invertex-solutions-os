import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  applyVisualAdjustments, assessSiteBriefing, buildBriefingRequestMessage,
  buildGenerationBrief, buildPreviewMessage, executorForMode,
  mergeClientSiteSpecs, nextGenerationStatus, parseClientSiteSpecs,
  parseVisualAdjustments, previewPath,
  type ClientSiteSpecs, type GenerationMode, type GenerationStatus,
} from "@/lib/domain/studio-generation";
import { requireModule } from "@/lib/server/routeGuard";
import {
  GENERATION_COLUMNS, enqueueGenerationTask, type GenerationRow,
} from "@/lib/server/studioGeneration";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Filtros da tarefa atual da geração (executor, specs, comando oficial). */
async function generationTaskFilters(
  supabase: SupabaseClient,
  generation: GenerationRow,
): Promise<Record<string, unknown>> {
  if (!generation.agent_task_id) return {};
  const { data } = await supabase.from("search_tasks")
    .select("filters").eq("id", generation.agent_task_id).maybeSingle();
  const filters = (data as { filters?: unknown } | null)?.filters;
  return filters && typeof filters === "object"
    ? filters as Record<string, unknown> : {};
}

/**
 * GET /api/studio/generations/:id — detalhe + HTML da versão atual para o
 * preview interno (iframe) + mensagem pronta quando publicado.
 * O HTML em revisão só aparece para quem tem studio.view; o público só
 * enxerga /preview/<slug> depois da aprovação.
 */
export async function GET(
  request: Request, { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireModule("studio", "view", "ver o Studio");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;
  const { id } = await params;
  const { data: generation, error } = await supabase
    .from("studio_site_generations").select(GENERATION_COLUMNS)
    .eq("id", id).maybeSingle() as unknown as {
      data: GenerationRow | null; error: { message: string } | null;
    };
  if (error) return NextResponse.json({ ok: false, error: friendlyError(error.message) }, { status: 500 });
  if (!generation) {
    return NextResponse.json({ ok: false, error: "Geração não encontrada." }, { status: 404 });
  }
  const { data: versions } = await supabase.from("studio_site_versions")
    .select("id,version,summary,checks,provider,status,feedback,created_at,reviewed_at")
    .eq("generation_id", id).order("version", { ascending: false });
  const current = ((versions ?? []) as unknown as {
    id: string; version: number; status: string;
  }[]).find(
    (v) => v.version === generation.current_version) ?? null;
  let html: string | null = null;
  if (current && generation.status !== "bloqueado_apagado") {
    const { data: versionRow } = await supabase.from("studio_site_versions")
      .select("html").eq("id", current.id).maybeSingle();
    html = versionRow?.html || null;
  }
  const origin = new URL(request.url).origin;
  const previewUrl = `${origin}${previewPath(generation.slug)}`;
  let message: string | null = null;
  if (generation.status === "aprovado_publicado") {
    const { data: me } = await supabase.from("profiles")
      .select("full_name").eq("id", profile.id).maybeSingle();
    message = buildPreviewMessage({
      companyName: generation.business_name, city: generation.city,
      niche: generation.niche, mode: generation.mode as GenerationMode,
      previewUrl, senderName: me?.full_name ?? "Pablo",
    });
  }
  const filters = await generationTaskFilters(supabase, generation);
  const mode = generation.mode as GenerationMode;
  const specs = parseClientSiteSpecs(filters.specs);
  // Tarefa antiga sem comando gravado: monta o oficial na hora, com o
  // dado real da geração — a tela sempre mostra o comando deste site.
  const brief = typeof filters.official_command === "string"
    ? null
    : buildGenerationBrief({
      mode,
      candidate: {
        leadId: generation.lead_id, clientId: generation.client_id,
        companyName: generation.business_name, niche: generation.niche,
        city: generation.city, state: generation.state,
        status: mode === "final" ? "fechado" : "frio",
      },
      feedback: generation.feedback,
      previousVersion: generation.current_version,
      specs,
    });
  const visualAdjustments = parseVisualAdjustments(filters.visual_adjustments);
  const briefing = assessSiteBriefing({
    mode, specs,
    candidate: {
      companyName: generation.business_name, city: generation.city,
      phone: typeof (filters.brief as { business?: { phone?: unknown } })
        ?.business?.phone === "string"
        ? (filters.brief as { business: { phone: string } }).business.phone
        : null,
    },
  });
  const briefingBlocked = filters.briefing_blocked === true
    && !filters.manual_briefing_release;
  return NextResponse.json({
    ok: true, generation, versions: versions ?? [],
    html: html ? applyVisualAdjustments(html, visualAdjustments) : html,
    previewUrl, message,
    executor: executorForMode(mode),
    specs, briefing, briefingBlocked, visualAdjustments,
    briefingMessage: briefing.missing.length
      ? buildBriefingRequestMessage({
        companyName: generation.business_name, missing: briefing.missing,
      }) : null,
    skillPlan: Array.isArray(filters.skill_plan)
      ? filters.skill_plan : brief?.skillPlan ?? [],
    officialCommand: typeof filters.official_command === "string"
      ? filters.official_command : brief?.officialCommand ?? "",
  });
}

/**
 * PATCH /api/studio/generations/:id — aprovar (publica no endereço único),
 * rejeitar com feedback, regenerar (nova tarefa na ponte) ou cancelar.
 * Body: { action: "aprovar"|"rejeitar"|"regenerar"|"cancelar", feedback? }
 */
export async function PATCH(
  request: Request, { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireModule("studio", "edit", "revisar sites do Studio");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;
  const { id } = await params;
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  const action = body?.action;
  if (!["aprovar", "rejeitar", "regenerar", "cancelar",
    "liberar_briefing", "atualizar_briefing", "salvar_ajustes"]
    .includes(String(action))) {
    return NextResponse.json({ ok: false, error: "Ação inválida." }, { status: 400 });
  }
  const feedback = typeof body?.feedback === "string"
    ? body.feedback.trim().slice(0, 2000) || null : null;
  const { data: generation, error } = await supabase
    .from("studio_site_generations").select(GENERATION_COLUMNS)
    .eq("id", id).maybeSingle() as unknown as {
      data: GenerationRow | null; error: { message: string } | null;
    };
  if (error) return NextResponse.json({ ok: false, error: friendlyError(error.message) }, { status: 500 });
  if (!generation) {
    return NextResponse.json({ ok: false, error: "Geração não encontrada." }, { status: 404 });
  }
  const nowIso = new Date().toISOString();

  // Gerente de briefing + editor visual: ações próprias, sem mudar o
  // estado de aprovação do preview.
  if (["liberar_briefing", "atualizar_briefing", "salvar_ajustes"]
    .includes(String(action))) {
    if (!generation.agent_task_id) {
      return NextResponse.json(
        { ok: false, error: "Geração sem tarefa registrada." }, { status: 409 });
    }
    const filters = await generationTaskFilters(supabase, generation);
    const currentSpecs = parseClientSiteSpecs(filters.specs);
    const candidate = {
      leadId: generation.lead_id, clientId: generation.client_id,
      companyName: generation.business_name, niche: generation.niche,
      city: generation.city, state: generation.state,
      status: generation.mode === "final" ? "fechado" : "frio",
      phone: typeof (filters.brief as { business?: { phone?: unknown } })
        ?.business?.phone === "string"
        ? (filters.brief as { business: { phone: string } }).business.phone
        : null,
    };
    let specs = currentSpecs;
    let adjustments = parseVisualAdjustments(filters.visual_adjustments);
    let manualRelease = (filters.manual_briefing_release ?? null) as
      { by: string; at: string } | null;
    if (action === "atualizar_briefing") {
      specs = mergeClientSiteSpecs(currentSpecs, parseClientSiteSpecs(body?.specs));
    }
    if (action === "salvar_ajustes") {
      adjustments = parseVisualAdjustments(body?.visualAdjustments);
    }
    if (action === "liberar_briefing") {
      manualRelease = { by: profile.id, at: nowIso };
    }
    const brief = buildGenerationBrief({
      mode: generation.mode as GenerationMode, candidate, specs,
      feedback: generation.feedback,
      previousVersion: generation.current_version,
      visualAdjustments: adjustments,
    });
    const blocked = brief.briefing.blocked && !manualRelease;
    const { error: taskError } = await supabase.from("search_tasks").update({
      // Segurada fora da fila enquanto o gerente não libera; completou
      // o briefing ou Pabllo liberou, entra na fila sozinha.
      status: blocked ? "partial" : "queued",
      filters: {
        ...filters, specs: brief.specs, briefing: brief.briefing,
        briefing_blocked: blocked,
        manual_briefing_release: manualRelease,
        visual_adjustments: adjustments,
        skill_plan: brief.skillPlan,
        official_command: brief.officialCommand, brief,
      },
    }).eq("id", generation.agent_task_id);
    if (taskError) {
      return NextResponse.json({ ok: false, error: taskError.message }, { status: 500 });
    }
    await supabase.from("studio_site_generations").update({
      error_message: blocked
        ? `Gerente de briefing: faltam ${brief.briefing.missing.join(", ")}. `
          + "Construção segurada até completar ou liberar manualmente."
        : null,
    }).eq("id", id);
    return NextResponse.json({
      ok: true, briefing: brief.briefing, briefingBlocked: blocked,
      visualAdjustments: adjustments, specs: brief.specs,
      note: action === "salvar_ajustes"
        ? "Ajustes visuais salvos no projeto e no comando oficial da próxima versão."
        : blocked
          ? `Ainda faltam: ${brief.briefing.missing.join(", ")}.`
          : manualRelease && brief.briefing.blocked
            ? "Liberado manualmente por você, com registro. Entrou na fila do executor."
            : "Briefing completo: gerente liberou e entrou na fila do executor.",
    });
  }

  const next = nextGenerationStatus(
    generation.status as GenerationStatus,
    action as "aprovar" | "rejeitar" | "regenerar" | "cancelar");
  if (!next) {
    return NextResponse.json(
      { ok: false, error: `Não dá para ${action} uma geração em "${generation.status}".` },
      { status: 409 });
  }
  const now = new Date().toISOString();

  if (action === "aprovar") {
    await supabase.from("studio_site_versions")
      .update({ status: "aprovado", reviewed_by: profile.id, reviewed_at: now })
      .eq("generation_id", id).eq("version", generation.current_version);
    const { data, error: updateError } = await supabase
      .from("studio_site_generations").update({
        status: next, approved_by: profile.id, approved_at: now,
        published_at: now, feedback: null, error_message: null,
      }).eq("id", id).select(GENERATION_COLUMNS).single() as unknown as {
        data: GenerationRow; error: { message: string } | null;
      };
    if (updateError) {
      return NextResponse.json({ ok: false, error: updateError.message }, { status: 500 });
    }
    const origin = new URL(request.url).origin;
    return NextResponse.json({
      ok: true, generation: data,
      previewUrl: `${origin}${previewPath(data.slug)}`,
    });
  }

  if (action === "rejeitar") {
    await supabase.from("studio_site_versions")
      .update({
        status: "rejeitado", feedback,
        reviewed_by: profile.id, reviewed_at: now,
      })
      .eq("generation_id", id).eq("version", generation.current_version);
    const { data, error: updateError } = await supabase
      .from("studio_site_generations")
      .update({ status: next, feedback })
      .eq("id", id).select(GENERATION_COLUMNS).single();
    if (updateError) {
      return NextResponse.json({ ok: false, error: updateError.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, generation: data });
  }

  if (action === "cancelar") {
    if (generation.agent_task_id) {
      await supabase.from("search_tasks")
        .update({ status: "cancelled", finished_at: now })
        .eq("id", generation.agent_task_id)
        .in("status", ["queued", "claimed", "running"]);
    }
    const { data, error: updateError } = await supabase
      .from("studio_site_generations").update({ status: next })
      .eq("id", id).select(GENERATION_COLUMNS).single();
    if (updateError) {
      return NextResponse.json({ ok: false, error: updateError.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, generation: data });
  }

  // Regenerar: nova tarefa na ponte do dono, com o feedback da rejeição.
  let candidate = {
    leadId: generation.lead_id, clientId: generation.client_id,
    companyName: generation.business_name, niche: generation.niche,
    city: generation.city, state: generation.state,
    status: generation.mode === "final" ? "fechado" : "frio",
    website: null, phone: null as string | null, email: null as string | null,
    instagramUrl: null as string | null, source: null,
    address: null as string | null, pain: null as string | null,
    notes: null as string | null,
  };
  if (generation.lead_id) {
    const { data: lead } = await supabase.from("leads")
      .select("company_name,niche,city,state,status,website,phone,email,instagram_url,source,address,pain,notes,refusal_count")
      .eq("id", generation.lead_id).maybeSingle();
    if (!lead) {
      return NextResponse.json({ ok: false, error: "Lead não encontrado." }, { status: 404 });
    }
    if (["bloqueado", "nunca_abordar"].includes(lead.status)
      || (lead.refusal_count ?? 0) >= 3) {
      return NextResponse.json(
        { ok: false, error: "Lead bloqueado: preview apagado, sem regenerar." },
        { status: 409 });
    }
    candidate = {
      ...candidate, companyName: lead.company_name, niche: lead.niche,
      city: lead.city, state: lead.state, status: lead.status,
      website: lead.website, phone: lead.phone, email: lead.email,
      instagramUrl: lead.instagram_url, source: lead.source,
      address: lead.address, pain: lead.pain, notes: lead.notes,
    };
  } else if (generation.client_id) {
    const { data: client } = await supabase.from("clients")
      .select("company_name,city,state,email,phone,address")
      .eq("id", generation.client_id).maybeSingle();
    if (client) {
      candidate = {
        ...candidate, companyName: client.company_name, city: client.city,
        state: client.state, phone: client.phone, email: client.email,
        address: client.address,
      };
    }
  }
  const previousFilters = await generationTaskFilters(supabase, generation);
  const previousSpecs: ClientSiteSpecs = parseClientSiteSpecs(
    previousFilters.specs);
  const task = await enqueueGenerationTask(supabase, {
    generationId: id, requestedBy: profile.id,
    mode: generation.mode as GenerationMode,
    origin: generation.origin, candidate,
    feedback: feedback ?? generation.feedback,
    previousVersion: generation.current_version,
    specs: previousSpecs,
    visualAdjustments: parseVisualAdjustments(
      previousFilters.visual_adjustments),
    manualBriefingRelease: (previousFilters.manual_briefing_release
      ?? null) as { by: string; at: string } | null,
  });
  if (task.error || !task.taskId) {
    return NextResponse.json(
      { ok: false, error: task.error ?? "Falha ao enfileirar regeneração." },
      { status: 500 });
  }
  const { data, error: updateError } = await supabase
    .from("studio_site_generations").update({
      status: next, agent_task_id: task.taskId,
      feedback: feedback ?? generation.feedback, error_message: null,
      // Regenerar site publicado tira o preview do ar até nova aprovação.
      published_at: null,
    }).eq("id", id).select(GENERATION_COLUMNS).single() as unknown as {
        data: GenerationRow; error: { message: string } | null;
      };
  if (updateError) {
    return NextResponse.json({ ok: false, error: updateError.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, generation: data });
}
