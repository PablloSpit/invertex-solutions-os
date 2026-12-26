import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildLeadNotes, normalizeConcierge, recommendOffer, validateAnswers,
  validateLeadCapture, type SmartLinkOffer,
} from "@/lib/domain/studio-smart-link";
import { extractClientIp } from "@/lib/domain/access-guard";
import { agentServiceClient } from "@/lib/server/agentAuth";
import { rateLimited } from "@/lib/server/comercioFideliza";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Link inteligente público /link/<slug>.
 * GET: página do comércio + vitrine + concierge (registra view real).
 * POST action=click: métrica de clique por oferta/botão.
 * POST action=lead: qualificação + captura virando lead no CRM
 *   (anti-duplicação por telefone: lead existente é reaproveitado e a
 *   nota ganha o novo contexto, nunca duplica).
 * POST action=agendamento: solicitação + lead no CRM.
 * Desativado/inexistente = 404. Limite por IP em todas as escritas.
 */

interface LinkRow {
  id: string; business_name: string; niche: string | null;
  headline: string | null; description: string | null;
  whatsapp: string | null; email: string | null;
  brand_color: string | null; slug: string; concierge: unknown;
}

async function loadActiveLink(slug: string) {
  const db = agentServiceClient();
  if (!db) return { error: "Servidor não configurado.", status: 503 as const };
  const { data: link } = await db.from("studio_smart_links")
    .select("id,business_name,niche,headline,description,whatsapp,email,"
      + "brand_color,slug,concierge")
    .eq("slug", slug).eq("status", "ativo").maybeSingle();
  if (!link) return { error: "Página não encontrada.", status: 404 as const };
  const { data: offers } = await db.from("studio_smart_link_offers")
    .select("id,title,description,price,cta_label,cta_url,tags,active,sort_order")
    .eq("smart_link_id", (link as unknown as LinkRow).id).eq("active", true)
    .order("sort_order").order("created_at");
  const mapped: SmartLinkOffer[] = (offers ?? []).map((o) => ({
    id: o.id as string,
    title: o.title as string,
    description: o.description as string | null,
    price: o.price === null ? null : Number(o.price),
    ctaLabel: o.cta_label as string,
    ctaUrl: o.cta_url as string | null,
    tags: (o.tags as string[]) ?? [],
    active: o.active === true,
    sortOrder: Number(o.sort_order ?? 0),
  }));
  return { db, link: link as unknown as LinkRow, offers: mapped };
}

async function recordEvent(
  db: SupabaseClient, linkId: string, eventType: string,
  patch: { offerId?: string | null; buttonKey?: string | null; leadId?: string | null } = {},
) {
  await db.from("studio_smart_link_events").insert({
    smart_link_id: linkId,
    event_type: eventType,
    offer_id: patch.offerId ?? null,
    button_key: patch.buttonKey ?? null,
    lead_id: patch.leadId ?? null,
  });
}

/** Lead no CRM sem duplicar: mesmo telefone reaproveita o registro. */
async function upsertCrmLead(
  db: SupabaseClient, link: LinkRow,
  capture: { name: string; phone: string; email: string | null },
  notes: string,
): Promise<string | null> {
  const variants = [capture.phone, `55${capture.phone}`];
  const { data: existing } = await db.from("leads")
    .select("id,notes,status").in("phone", variants)
    .order("created_at", { ascending: true }).limit(1).maybeSingle();
  if (existing) {
    const mergedNotes = [existing.notes, notes].filter(Boolean).join("\n---\n");
    await db.from("leads").update({
      notes: mergedNotes.slice(0, 4000),
      email: capture.email ?? undefined,
      status: ["aguardando_aprovacao", "frio", "morno", "sem_interesse"]
        .includes(existing.status as string)
        ? "interessado"
        : existing.status,
    }).eq("id", existing.id);
    return existing.id as string;
  }
  const { data: created, error } = await db.from("leads").insert({
    company_name: capture.name,
    niche: link.niche,
    source: "link_inteligente",
    phone: capture.phone,
    email: capture.email,
    status: "interessado",
    pain: `Chegou pelo link inteligente de ${link.business_name}.`,
    notes,
    last_activity_at: new Date().toISOString(),
  }).select("id").single();
  if (error) return null;
  return created.id as string;
}

export async function GET(
  _request: Request, { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const loaded = await loadActiveLink(slug);
  if ("error" in loaded) {
    return NextResponse.json({ ok: false, error: loaded.error }, { status: loaded.status });
  }
  await recordEvent(loaded.db, loaded.link.id, "view");
  const concierge = normalizeConcierge(loaded.link.concierge);
  return NextResponse.json({
    ok: true,
    link: {
      businessName: loaded.link.business_name,
      niche: loaded.link.niche,
      headline: loaded.link.headline,
      description: loaded.link.description,
      whatsapp: loaded.link.whatsapp,
      email: loaded.link.email,
      brandColor: loaded.link.brand_color,
      slug: loaded.link.slug,
    },
    // Modo IA só quando conectado: público sempre recebe regras hoje.
    concierge: { ...concierge, mode: "regras" as const },
    offers: loaded.offers,
  });
}

export async function POST(
  request: Request, { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const ip = extractClientIp(request.headers);
  if (rateLimited(`smart-link:${slug}:${ip}`, 30, 60_000)) {
    return NextResponse.json(
      { ok: false, error: "Muitas ações seguidas. Aguarde um minuto." },
      { status: 429 });
  }
  const loaded = await loadActiveLink(slug);
  if ("error" in loaded) {
    return NextResponse.json({ ok: false, error: loaded.error }, { status: loaded.status });
  }
  const { db, link, offers } = loaded;
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ ok: false, error: "Dados inválidos." }, { status: 400 });
  }
  const action = String(body.action ?? "");

  if (action === "click") {
    const offerId = typeof body.offerId === "string"
      && offers.some((o) => o.id === body.offerId) ? body.offerId : null;
    const buttonKey = typeof body.buttonKey === "string"
      ? body.buttonKey.slice(0, 60) : null;
    await recordEvent(db, link.id, "click", { offerId, buttonKey });
    return NextResponse.json({ ok: true });
  }

  if (action === "lead" || action === "agendamento") {
    const capture = validateLeadCapture(body);
    if (!capture.ok) {
      return NextResponse.json({ ok: false, error: capture.error }, { status: 400 });
    }
    const concierge = normalizeConcierge(link.concierge);
    const validated = validateAnswers(concierge, body.answers);
    if (!validated.ok) {
      return NextResponse.json({ ok: false, error: validated.error }, { status: 400 });
    }
    const recommended = recommendOffer(offers, validated.answers);
    const notes = buildLeadNotes({
      businessName: link.business_name,
      answers: validated.answers,
      recommendedTitle: recommended?.title ?? null,
    });
    const leadId = await upsertCrmLead(db, link, capture, notes);
    if (!leadId) {
      return NextResponse.json(
        { ok: false, error: "Não foi possível registrar. Tente de novo." },
        { status: 500 });
    }
    if (action === "lead") {
      await recordEvent(db, link.id, "lead", {
        leadId, offerId: recommended?.id ?? null,
      });
      return NextResponse.json({
        ok: true,
        message: "Recebido! O comércio te chama pelo WhatsApp.",
        recommended: recommended
          ? { id: recommended.id, title: recommended.title }
          : null,
      }, { status: 201 });
    }
    const preferredDate = typeof body.preferredDate === "string"
      && /^\d{4}-\d{2}-\d{2}$/.test(body.preferredDate)
      ? body.preferredDate : null;
    const preferredTime = typeof body.preferredTime === "string"
      && /^\d{2}:\d{2}$/.test(body.preferredTime)
      ? body.preferredTime : null;
    const { error } = await db.from("studio_smart_link_appointments").insert({
      smart_link_id: link.id,
      lead_id: leadId,
      name: capture.name,
      phone: capture.phone,
      email: capture.email,
      preferred_date: preferredDate,
      preferred_time: preferredTime,
      note: typeof body.note === "string" ? body.note.trim().slice(0, 600) || null : null,
      status: "pendente",
    });
    if (error) {
      return NextResponse.json(
        { ok: false, error: "Não foi possível solicitar. Tente de novo." },
        { status: 500 });
    }
    await recordEvent(db, link.id, "agendamento", { leadId });
    return NextResponse.json({
      ok: true,
      message: "Solicitação enviada. A confirmação chega pelo WhatsApp.",
    }, { status: 201 });
  }

  return NextResponse.json({ ok: false, error: "Ação inválida." }, { status: 400 });
}
