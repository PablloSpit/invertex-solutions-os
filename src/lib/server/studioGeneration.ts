import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildGenerationBrief, previewSlug,
  type GenerationCandidate, type GenerationMode, type GenerationOrigin,
} from "@/lib/domain/studio-generation";

/** Servidor da geração de sites no Studio (migration 041). */

export const GENERATION_COLUMNS =
  "id,lead_id,client_id,project_id,requested_by,mode,origin,status,"
  + "business_name,niche,city,state,slug,current_version,agent_task_id,"
  + "feedback,error_message,approved_by,approved_at,published_at,"
  + "deleted_at,created_at,updated_at";

/** Slug único: nome do comércio; colisão ganha cidade e depois sufixo curto. */
export async function uniquePreviewSlug(
  supabase: SupabaseClient, businessName: string, city: string | null,
): Promise<string> {
  const base = previewSlug(businessName);
  const candidates = [
    base,
    city ? previewSlug(`${businessName} ${city}`) : `${base}-2`,
  ];
  for (const slug of candidates) {
    const { data } = await supabase.from("studio_site_generations")
      .select("id").eq("slug", slug).maybeSingle();
    if (!data) return slug;
  }
  for (let n = 2; n < 50; n += 1) {
    const slug = `${base}-${n}`;
    const { data } = await supabase.from("studio_site_generations")
      .select("id").eq("slug", slug).maybeSingle();
    if (!data) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/**
 * Cria a tarefa da ponte para a IA do dono (requested_by = quem pediu;
 * a chave de outra pessoa nunca vê). O briefing viaja em filters, só com
 * dado real do cadastro.
 */
export async function enqueueGenerationTask(
  supabase: SupabaseClient,
  input: {
    generationId: string;
    requestedBy: string;
    mode: GenerationMode;
    origin: GenerationOrigin;
    candidate: GenerationCandidate & {
      address?: string | null; pain?: string | null; notes?: string | null;
    };
    feedback?: string | null;
    previousVersion?: number;
  },
): Promise<{ taskId?: string; error?: string }> {
  const brief = buildGenerationBrief({
    mode: input.mode, candidate: input.candidate,
    feedback: input.feedback, previousVersion: input.previousVersion,
  });
  const { data, error } = await supabase.from("search_tasks").insert({
    task_type: "site_generation",
    source: null,
    niche: input.candidate.niche ?? null,
    city: input.candidate.city ?? null,
    state: input.candidate.state ?? null,
    quantity: 1,
    status: "queued",
    requested_by: input.requestedBy,
    filters: {
      studio_generation: true,
      generation_id: input.generationId,
      mode: input.mode,
      origin: input.origin,
      brief,
      return_endpoint: "/api/agent/tasks/{id}/site",
    },
  }).select("id").single();
  if (error) return { error: error.message };
  return { taskId: data.id as string };
}

export interface GenerationRow {
  id: string; lead_id: string | null; client_id: string | null;
  project_id: string | null; requested_by: string | null;
  mode: GenerationMode; origin: GenerationOrigin;
  status: import("@/lib/domain/studio-generation").GenerationStatus;
  business_name: string; niche: string | null; city: string | null;
  state: string | null; slug: string; current_version: number;
  agent_task_id: string | null; feedback: string | null;
  error_message: string | null; approved_by: string | null;
  approved_at: string | null; published_at: string | null;
  deleted_at: string | null; created_at: string; updated_at: string;
}
