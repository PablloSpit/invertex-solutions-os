import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import {
  DEFAULT_CONCIERGE, computeMetrics, normalizeConcierge, smartLinkPath,
  smartLinkSlug,
} from "@/lib/domain/studio-smart-link";
import { requireModule } from "@/lib/server/routeGuard";
import {
  MIGRATION_042_HINT, cleanText, isMissingTable, uniqueSlug,
} from "@/lib/server/studioAppsLink";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const LINK_COLUMNS =
  "id,client_id,lead_id,business_name,niche,headline,description,whatsapp,"
  + "email,brand_color,slug,status,concierge,created_at,updated_at";
export const OFFER_COLUMNS =
  "id,smart_link_id,title,description,price,cta_label,cta_url,tags,active,"
  + "sort_order,created_at,updated_at";

/**
 * GET /api/studio/smart-links — links criados com ofertas, métricas
 * reais (views/cliques/leads/conversão), agendamentos e clientes.
 */
export async function GET() {
  const guard = await requireModule("studio", "view", "ver o Studio");
  if (!guard.ok) return guard.response;
  const { supabase } = guard;
  const [links, offers, events, appointments, clients] = await Promise.all([
    supabase.from("studio_smart_links").select(LINK_COLUMNS)
      .order("created_at", { ascending: false }).limit(200),
    supabase.from("studio_smart_link_offers").select(OFFER_COLUMNS)
      .order("sort_order").order("created_at").limit(1000),
    supabase.from("studio_smart_link_events")
      .select("smart_link_id,event_type,offer_id,button_key,created_at")
      .order("created_at", { ascending: false }).limit(20000),
    supabase.from("studio_smart_link_appointments")
      .select("id,smart_link_id,lead_id,name,phone,email,preferred_date,"
        + "preferred_time,note,status,created_at")
      .order("created_at", { ascending: false }).limit(500),
    supabase.from("clients").select("id,company_name,city,state,phone,email")
      .eq("status", "active").order("company_name").limit(500),
  ]);
  if (links.error) {
    return NextResponse.json(
      { ok: false, error: isMissingTable(links.error) ? MIGRATION_042_HINT : friendlyError(links.error.message) },
      { status: isMissingTable(links.error) ? 503 : 500 });
  }
  const offerRows = (offers.data ?? []) as unknown as Record<string, unknown>[];
  const eventRows = (events.data ?? []) as {
    smart_link_id: string; event_type: string;
    offer_id: string | null; button_key: string | null;
  }[];
  const appointmentRows = (appointments.data ?? []) as unknown as Record<string, unknown>[];
  return NextResponse.json({
    ok: true,
    clients: clients.data ?? [],
    defaultConcierge: DEFAULT_CONCIERGE,
    links: ((links.data ?? []) as unknown as Record<string, unknown>[]).map((link) => ({
      ...link,
      concierge: normalizeConcierge(link.concierge),
      path: smartLinkPath(link.slug as string),
      offers: offerRows.filter((o) => o.smart_link_id === link.id),
      appointments: appointmentRows.filter((a) => a.smart_link_id === link.id),
      metrics: computeMetrics(eventRows.filter((e) => e.smart_link_id === link.id)),
    })),
  });
}

/**
 * POST /api/studio/smart-links — cria link inteligente do comércio.
 * Body: { businessName, niche?, headline?, description?, whatsapp?,
 *         email?, brandColor?, clientId?, leadId?, concierge? }
 */
export async function POST(request: Request) {
  const guard = await requireModule("studio", "create", "criar link inteligente no Studio");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ ok: false, error: "Dados inválidos." }, { status: 400 });
  }
  const businessName = cleanText(body.businessName, 160);
  if (!businessName) {
    return NextResponse.json({ ok: false, error: "Informe o nome do comércio." }, { status: 400 });
  }
  const brandColor = cleanText(body.brandColor, 7);
  if (brandColor && !/^#[0-9A-Fa-f]{6}$/.test(brandColor)) {
    return NextResponse.json({ ok: false, error: "Cor inválida (use #RRGGBB)." }, { status: 400 });
  }
  const slug = await uniqueSlug(
    supabase, "studio_smart_links", smartLinkSlug(businessName));
  const { data, error } = await supabase.from("studio_smart_links").insert({
    client_id: cleanText(body.clientId, 60),
    lead_id: cleanText(body.leadId, 60),
    business_name: businessName,
    niche: cleanText(body.niche, 120),
    headline: cleanText(body.headline, 200),
    description: cleanText(body.description, 600),
    whatsapp: cleanText(body.whatsapp, 30),
    email: cleanText(body.email, 160),
    brand_color: brandColor,
    slug,
    status: "ativo",
    concierge: normalizeConcierge(body.concierge ?? DEFAULT_CONCIERGE),
    created_by: profile.id,
  }).select(LINK_COLUMNS).single();
  if (error) {
    return NextResponse.json(
      { ok: false, error: isMissingTable(error) ? MIGRATION_042_HINT : friendlyError(error.message) },
      { status: isMissingTable(error) ? 503 : 500 });
  }
  return NextResponse.json(
    { ok: true, link: { ...(data as unknown as Record<string, unknown>), path: smartLinkPath(slug) } }, { status: 201 });
}
