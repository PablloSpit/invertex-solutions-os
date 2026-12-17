import { agentServiceClient } from "@/lib/server/agentAuth";
import { SEARCH_SOURCES } from "@/lib/domain/search";
import { buildLowTicketTaskFilters } from "@/lib/domain/low-ticket";

/** Materializa agendamentos ativos em lote+tarefas (idempotente por dia). */
export async function materializeScheduledSearches(): Promise<{ok:boolean;date?:string;schedules?:number;created?:number;skipped?:number;error?:string;status:number}> {
  const client = agentServiceClient();
  if (!client) return { ok:false, error:"Servidor sem SUPABASE_SERVICE_ROLE_KEY.", status:503 };
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const { data: schedules, error } = await client
    .from("scheduled_searches").select("*").eq("is_active", true);
  if (error) return { ok:false, error:error.message, status:500 };

  let created = 0; let skipped = 0;
  for (const schedule of schedules ?? []) {
    const sources = (schedule.sources ?? []).filter((s: string) =>
      s === "meta_ads_library" || SEARCH_SOURCES.some((x) => x.id === s));
    if (!sources.length) { skipped += 1; continue; }
    const keys = sources.map((s: string) => `sched:${schedule.id}:${today}:${s}`);
    const { data: existing } = await client.from("search_tasks")
      .select("idempotency_key").in("idempotency_key", keys);
    if ((existing ?? []).length >= sources.length) { skipped += 1; continue; }
    const isEspiao = sources.includes("meta_ads_library");
    const { data: batch, error: batchError } = await client.from("search_batches")
      .insert({ origin: isEspiao ? "low_ticket_espiao" : "programada", status: "em_execucao", created_by: schedule.created_by })
      .select("id").single();
    if (batchError || !batch) { skipped += 1; continue; }
    const rows = sources.map((source: string) => ({
      batch_id: batch.id, source, niche: schedule.niche, country: schedule.country,
      state: schedule.state, city: schedule.city,
      quantity: Math.min(30, Math.max(1, schedule.quantity_per_source ?? 30)),
      requested_by: schedule.created_by, status: "queued",
      idempotency_key: `sched:${schedule.id}:${today}:${source}`,
      filters: source === "meta_ads_library"
        ? { ...buildLowTicketTaskFilters({
            niche: schedule.niche ?? "", country: schedule.country ?? "BR",
            quantity: Math.min(30, Math.max(1, schedule.quantity_per_source ?? 15)),
            minDaysActive: 15, priceBand: "ate_97",
          }), agendamento_id: schedule.id }
        : {
        regra: SEARCH_SOURCES.find((x) => x.id === source)?.rule ?? "",
        atividade_max_dias: source === "facebook" ? 2 : 7,
        contato_obrigatorio: true, sem_site_ou_sem_link_prioridade: true,
        deduplicar: true, anti_repeticao: true, excluir_ja_existentes: true,
        consultar_chaves_antes_de_devolver: true, aprovacao_manual: true,
        oferta_maps_nfc_somente: ["São José dos Campos", "Jacareí"],
        agendamento_id: schedule.id,
      },
    }));
    const { error: taskError } = await client.from("search_tasks")
      .upsert(rows, { onConflict: "idempotency_key", ignoreDuplicates: true });
    if (taskError) { skipped += 1; continue; }
    created += 1;
  }
  return { ok:true, date:today, schedules:(schedules ?? []).length, created, skipped, status:200 };
}

