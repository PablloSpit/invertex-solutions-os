import { agentServiceClient } from "@/lib/server/agentAuth";
import {
  SEARCH_SOURCES, VALE_DO_PARAIBA_CITIES, buildSocialSearchStrategy,
  nicheForDate, rotationIndexForDate, todayInSaoPaulo, valeCityForDate,
} from "@/lib/domain/search";
import { buildLowTicketTaskFilters } from "@/lib/domain/low-ticket";

/** Materializa agendamentos ativos em lote+tarefas (idempotente por dia). */
export async function materializeScheduledSearches(): Promise<{ok:boolean;date?:string;schedules?:number;created?:number;skipped?:number;error?:string;status:number}> {
  const client = agentServiceClient();
  if (!client) return { ok:false, error:"Servidor sem SUPABASE_SERVICE_ROLE_KEY.", status:503 };
  const today = todayInSaoPaulo();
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
    // Rodízio diário de nicho e, no Vale, cidade prioritária do dia com
    // cobertura regional das 39 cidades na tarefa.
    const anchor = schedule.rotation_start_date ?? null;
    const rotation: string[] = Array.isArray(schedule.niche_rotation) ? schedule.niche_rotation : [];
    const nicheOfDay = nicheForDate(rotation, schedule.niche, today, anchor) || schedule.niche;
    const isVale = schedule.region === "vale_do_paraiba";
    const valeCities: string[] = isVale
      ? ((Array.isArray(schedule.region_cities) && schedule.region_cities.length)
        ? schedule.region_cities : VALE_DO_PARAIBA_CITIES)
      : [];
    const cityOfDay = isVale ? valeCityForDate(valeCities, today, anchor) : schedule.city;
    const { data: batch, error: batchError } = await client.from("search_batches")
      .insert({ origin: isEspiao ? "low_ticket_espiao" : "programada", status: "em_execucao", created_by: schedule.created_by })
      .select("id").single();
    if (batchError || !batch) { skipped += 1; continue; }
    const quantity = Math.min(30, Math.max(1, schedule.quantity_per_source ?? 30));
    const rows = sources.map((source: string) => {
      // Fontes sociais: sinônimos do nicho do dia e varredura de todas as
      // cidades da região (prioritária é só o início), direct/perfil como
      // contato, cidade comprovada, atividade pelo post/reel mais recente,
      // exclusões de Pabllo e reposição sem duplicar (≤7 dias; FB 48h).
      const estrategiaBusca = buildSocialSearchStrategy({
        source, niche: nicheOfDay ?? "", city: cityOfDay,
        state: isVale ? "SP" : schedule.state,
        regionCities: isVale ? valeCities : undefined,
        priorityCity: cityOfDay, quantity,
      });
      return {
        batch_id: batch.id, source, niche: nicheOfDay, country: schedule.country,
        state: isVale ? "SP" : schedule.state, city: cityOfDay,
        quantity,
        requested_by: schedule.created_by, status: "queued",
        idempotency_key: `sched:${schedule.id}:${today}:${source}`,
        filters: source === "meta_ads_library"
          ? { ...buildLowTicketTaskFilters({
              niche: nicheOfDay ?? "", country: schedule.country ?? "BR",
              quantity: Math.min(30, Math.max(1, schedule.quantity_per_source ?? 15)),
              minDaysActive: 15, priceBand: "ate_97",
            }), agendamento_id: schedule.id }
          : {
          regra: SEARCH_SOURCES.find((x) => x.id === source)?.rule ?? "",
          atividade_max_dias: source === "google_maps" ? null : source === "facebook" ? 2 : 7,
          contato_obrigatorio: true, sem_site_ou_sem_link_prioridade: true,
          deduplicar: true, anti_repeticao: true, excluir_ja_existentes: true,
          consultar_chaves_antes_de_devolver: true, aprovacao_manual: true,
          oferta_maps_nfc_somente: ["São José dos Campos", "Jacareí"],
          ...(estrategiaBusca ? { estrategia_busca: estrategiaBusca } : {}),
          agendamento_id: schedule.id,
          nicho_do_dia: nicheOfDay,
          ...(rotation.length > 1 ? {
            rodizio_nichos: rotation,
            posicao_rodizio: rotationIndexForDate(rotation.length, today, anchor) + 1,
            regra_rodizio: "Um nicho por dia, na ordem da lista; hoje vale só o nicho_do_dia.",
          } : {}),
          ...(isVale ? {
            regiao: "vale_do_paraiba",
            cobertura_regional: true,
            cidades_regiao: valeCities,
            cidade_prioritaria: cityOfDay,
            regra_regiao:
              "Cobertura São José dos Campos e Vale do Paraíba inteiro: distribuir os leads " +
              "entre as cidades de cidades_regiao começando pela cidade_prioritaria do dia; " +
              "registrar a cidade real de cada lead. Oferta Maps/NFC só em São José dos " +
              "Campos e Jacareí; nas demais cidades, foco em sites.",
          } : {}),
        },
      };
    });
    const { error: taskError } = await client.from("search_tasks")
      .upsert(rows, { onConflict: "idempotency_key", ignoreDuplicates: true });
    if (taskError) { skipped += 1; continue; }
    created += 1;
  }
  return { ok:true, date:today, schedules:(schedules ?? []).length, created, skipped, status:200 };
}

