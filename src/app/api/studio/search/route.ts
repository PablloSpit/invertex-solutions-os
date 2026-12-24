import { NextResponse } from "next/server";
import { MAX_GENERATION_BATCH } from "@/lib/domain/studio-generation";
import { hasModulePermission } from "@/lib/server/permissions";
import { requireModule } from "@/lib/server/routeGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/studio/search — busca nova nicho+cidade dentro do Studio:
 * comércios sem site, até 10, pela fila da ponte do dono. Leads voltam
 * aguardando aprovação manual (regra vigente); depois de aprovados,
 * aparecem como candidatos demonstrativos aqui no Studio.
 * Body: { niche, city, state?, quantity? }
 */
export async function POST(request: Request) {
  const guard = await requireModule("studio", "create", "buscar comércios no Studio");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;
  if (!await hasModulePermission(supabase, profile, "buscar", "create")) {
    return NextResponse.json(
      { ok: false, error: "Sem permissão para criar busca." }, { status: 403 });
  }
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  const niche = typeof body?.niche === "string" ? body.niche.trim() : "";
  const city = typeof body?.city === "string" ? body.city.trim() : "";
  const state = typeof body?.state === "string" ? body.state.trim() || null : null;
  const quantity = Math.min(MAX_GENERATION_BATCH,
    Math.max(1, Math.floor(Number(body?.quantity) || MAX_GENERATION_BATCH)));
  if (!niche || !city) {
    return NextResponse.json(
      { ok: false, error: "Informe nicho e cidade." }, { status: 400 });
  }
  const { data: batch, error: batchError } = await supabase
    .from("search_batches")
    .insert({ origin: "studio_sites", status: "em_execucao", created_by: profile.id })
    .select("id").single();
  if (batchError) {
    return NextResponse.json({ ok: false, error: batchError.message }, { status: 500 });
  }
  const { data: task, error: taskError } = await supabase
    .from("search_tasks").insert({
      batch_id: batch.id,
      task_type: "search",
      source: "google_maps",
      niche, country: "Brasil", state, city, quantity,
      filters: {
        studio_sites: true,
        objetivo: "comercios_sem_site_para_site_demonstrativo",
        selecionar_ate: MAX_GENERATION_BATCH,
        sem_site_obrigatorio: true,
        contato_obrigatorio: true,
        atividade_max_dias: null,
        anti_repeticao: true,
        excluir_ja_existentes: true,
        consultar_chaves_antes_de_devolver: true,
        aprovacao_manual: true,
        ordenar_por_oportunidade: true,
      },
      status: "queued",
      requested_by: profile.id,
      idempotency_key: `search:${batch.id}:google_maps:studio_sites`,
    }).select("id").single();
  if (taskError) {
    await supabase.from("search_batches")
      .update({ status: "erro" }).eq("id", batch.id);
    return NextResponse.json({ ok: false, error: taskError.message }, { status: 500 });
  }
  return NextResponse.json({
    ok: true, batchId: batch.id, taskId: task.id, quantity,
    note: "Busca na fila da sua IA. Os comércios voltam aguardando aprovação manual; depois de aprovados, selecione até 10 aqui no Studio para gerar.",
  }, { status: 201 });
}
