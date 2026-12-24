import { NextResponse } from "next/server";
import {
  DEFAULT_RADAR_RULES, RADAR_CRITERION, classifyLead, summarizeRadarSources,
  validateRadarRuleUpdates, type RadarLeadInput, type RadarRule,
} from "@/lib/domain/radar";
import { hasModulePermission, loadSessionProfile } from "@/lib/server/permissions";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LEAD_COLUMNS =
  "id,company_name,niche,source,city,state,phone,email,website,instagram_url,"
  + "status,last_activity_at,last_contact_at,created_at";

async function guard(action: "view" | "edit") {
  const supabase = await createClient();
  if (!supabase) {
    return { error: NextResponse.json(
      { ok: false, error: "Supabase não conectado neste ambiente." }, { status: 503 }) };
  }
  const profile = await loadSessionProfile(supabase);
  if (!profile) {
    return { error: NextResponse.json(
      { ok: false, error: "Sessão expirada." }, { status: 401 }) };
  }
  if (!await hasModulePermission(supabase, profile, "radar", action)) {
    return { error: NextResponse.json(
      { ok: false, error: "Sem permissão para o Radar." }, { status: 403 }) };
  }
  return { supabase, profile };
}

async function loadRules(
  supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>,
): Promise<RadarRule[]> {
  const { data, error } = await supabase.from("radar_score_rules")
    .select("key,label,description,points,enabled,sort_order")
    .order("sort_order", { ascending: true });
  if (error || !data?.length) return DEFAULT_RADAR_RULES;
  return data as RadarRule[];
}

/**
 * Leads reais já coletados (RLS da sessão), classificados com motivos.
 * Sem coleta nova e sem envio de mensagem. Filtros: status, cidade,
 * nicho, faixa (alta/media/baixa). Inclui resumo de fontes e ofertas do
 * Espião Ticket com fonte/data/critério/confiança.
 */
export async function GET(request: Request) {
  const { supabase, error } = await guard("view");
  if (error || !supabase) return error;
  const params = new URL(request.url).searchParams;
  const status = params.get("status")?.trim();
  const cidade = params.get("cidade")?.trim();
  const nicho = params.get("nicho")?.trim();
  const faixa = params.get("faixa")?.trim();

  let query = supabase.from("leads").select(LEAD_COLUMNS)
    .order("created_at", { ascending: false }).limit(500);
  if (status) query = query.eq("status", status);
  if (cidade) query = query.ilike("city", `%${cidade}%`);
  if (nicho) query = query.ilike("niche", `%${nicho}%`);

  const [leadsResult, sourcesResult, offersResult, rules] = await Promise.all([
    query,
    supabase.from("leads").select("source,created_at,last_activity_at")
      .order("created_at", { ascending: false }).limit(2000),
    supabase.from("low_ticket_offers")
      .select("id,name,niche,price,days_active,active_ads,score,last_seen_at")
      .order("score", { ascending: false })
      .order("last_seen_at", { ascending: false }).limit(10),
    loadRules(supabase),
  ]);
  if (leadsResult.error) {
    return NextResponse.json(
      { ok: false, error: "Não foi possível carregar os leads do Radar." },
      { status: 500 });
  }

  const now = new Date();
  let classified = ((leadsResult.data ?? []) as unknown as RadarLeadInput[]).map((lead) => ({
    lead,
    classification: classifyLead(lead, rules, now),
  }));
  if (faixa === "alta" || faixa === "media" || faixa === "baixa") {
    classified = classified.filter((item) => item.classification.band === faixa);
  }
  classified.sort((a, b) => b.classification.score - a.classification.score);

  const offers = offersResult.error ? [] : (offersResult.data ?? []).map((offer) => ({
    ...offer,
    source: "Espião Ticket (Biblioteca de Anúncios da Meta)",
    collectedAt: offer.last_seen_at,
    criterion: "Oferta validada: anúncio ativo há 15+ dias com preço conferido na coleta.",
    confidence: (offer.days_active ?? 0) >= 15 && offer.price !== null
      ? "alta" : (offer.days_active ?? 0) >= 15 ? "media" : "baixa",
  }));

  return NextResponse.json({
    ok: true,
    criterion: RADAR_CRITERION,
    rules,
    leads: classified,
    sources: summarizeRadarSources(
      (sourcesResult.data ?? []) as Pick<RadarLeadInput, "source" | "created_at" | "last_activity_at">[],
    ),
    offers,
    offersAvailable: !offersResult.error,
  });
}

/** Salva pontos/liga-desliga das regras (permissão radar edit). */
async function saveRules(request: Request) {
  const { supabase, profile, error } = await guard("edit");
  if (error || !supabase || !profile) return error;
  const body = await request.json().catch(() => null);
  const validated = validateRadarRuleUpdates(body);
  if (!validated.ok) {
    return NextResponse.json({ ok: false, error: validated.error }, { status: 400 });
  }
  for (const update of validated.updates) {
    const { error: updateError } = await supabase.from("radar_score_rules")
      .update({
        points: update.points, enabled: update.enabled, updated_by: profile.id,
      })
      .eq("key", update.key);
    if (updateError) {
      return NextResponse.json(
        { ok: false, error: `Não foi possível salvar a regra ${update.key}.` },
        { status: 500 });
    }
  }
  await supabase.from("audit_log").insert({
    actor_profile: profile.id,
    action: "radar.rules_update",
    entity: "radar_score_rules",
    detail: { rules: validated.updates },
  });
  return NextResponse.json({ ok: true, rules: await loadRules(supabase) });
}

export const PUT = saveRules;
export const PATCH = saveRules;
