import { NextResponse } from "next/server";
import { canWorkTask } from "@/lib/domain/agentBridge";
import {
  LOW_TICKET_MIN_DAYS, offerDedupeKey, priceInBand, scoreOffer,
  type PriceBand,
} from "@/lib/domain/low-ticket";
import {
  notifyFavoriteEscalando, notifyFavoritePriceChanged, notifyFavoriteStopped,
} from "@/lib/server/pushNotifications";
import { authenticateAgent, requireAgentScope, fetchOwnedTask } from "@/lib/server/agentAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/agent/tasks/:id/offers — a Muse devolve as ofertas espionadas
 * na Biblioteca de Anúncios da Meta (Low Ticket Espião).
 * Servidor confere a régua: anúncio ativo 15+ dias, preço conferido na
 * página (acima de R$ 197 sai), nota 0–10 recalculada aqui. Oferta
 * repetida (mesmo link ou anunciante+nome) atualiza e grava histórico —
 * nunca duplica, nunca inventa número.
 *
 * Body: { offers: [{ name, niche, subniche, audience, productFormat,
 *   funnelFormat, price, promise, daysActive, activeAds, sameCreativeCount,
 *   sameOfferAdvertisers, advertiser, pageUrl, libraryUrl, screenshotUrl,
 *   fullScreenshotUrl, ideas: [{kind,title,audience,promise,suggestedPrice}] }] }
 */
interface OfferInput {
  name: string | null;
  niche: string | null;
  subniche: string | null;
  audience: string | null;
  productFormat: string | null;
  funnelFormat: string | null;
  price: number | null;
  promise: string | null;
  daysActive: number | null;
  activeAds: number | null;
  sameCreativeCount: number | null;
  sameOfferAdvertisers: number | null;
  advertiser: string | null;
  pageUrl: string | null;
  libraryUrl: string | null;
  screenshotUrl: string | null;
  fullScreenshotUrl: string | null;
  ideas: { kind: string | null; title: string; audience: string | null;
    promise: string | null; suggestedPrice: number | null }[];
}

function asOfferInput(value: unknown): OfferInput {
  const row = (value ?? {}) as Record<string, unknown>;
  const text = (...keys: string[]) => {
    for (const key of keys) {
      if (typeof row[key] === "string" && (row[key] as string).trim()) {
        return (row[key] as string).trim();
      }
    }
    return null;
  };
  const num = (...keys: string[]) => {
    for (const key of keys) {
      const v = row[key];
      if (typeof v === "number" && Number.isFinite(v)) return v;
      if (typeof v === "string" && v.trim() && Number.isFinite(Number(v.replace(",", ".")))) {
        return Number(v.replace(",", "."));
      }
    }
    return null;
  };
  const ideasRaw = Array.isArray(row.ideas) ? row.ideas : [];
  return {
    name: text("name", "nome"),
    niche: text("niche", "nicho"),
    subniche: text("subniche", "subnicho"),
    audience: text("audience", "publico"),
    productFormat: text("productFormat", "product_format", "formato_produto"),
    funnelFormat: text("funnelFormat", "funnel_format", "formato_funil"),
    price: num("price", "preco"),
    promise: text("promise", "promessa"),
    daysActive: num("daysActive", "days_active", "dias_ativo"),
    activeAds: num("activeAds", "active_ads", "anuncios_ativos"),
    sameCreativeCount: num("sameCreativeCount", "same_creative_count"),
    sameOfferAdvertisers: num("sameOfferAdvertisers", "same_offer_advertisers"),
    advertiser: text("advertiser", "anunciante"),
    pageUrl: text("pageUrl", "page_url", "link_pagina"),
    libraryUrl: text("libraryUrl", "library_url", "link_biblioteca"),
    screenshotUrl: text("screenshotUrl", "screenshot_url", "print"),
    fullScreenshotUrl: text("fullScreenshotUrl", "full_screenshot_url", "print_inteiro"),
    ideas: ideasRaw.flatMap((item) => {
      const idea = (item ?? {}) as Record<string, unknown>;
      const title = typeof idea.title === "string" ? idea.title.trim() : "";
      if (!title) return [];
      const price = typeof idea.suggestedPrice === "number" ? idea.suggestedPrice
        : typeof idea.suggested_price === "number" ? idea.suggested_price : null;
      return [{
        kind: typeof idea.kind === "string" ? idea.kind : null,
        title,
        audience: typeof idea.audience === "string" ? idea.audience : null,
        promise: typeof idea.promise === "string" ? idea.promise : null,
        suggestedPrice: price === null ? null : Math.min(47, Math.max(19.9, price)),
      }];
    }),
  };
}

export async function POST(
  request: Request, { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authenticateAgent(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const scopeError = requireAgentScope(auth.agent, "tasks:work");
  if (scopeError) {
    return NextResponse.json(
      { ok: false, error: scopeError.error }, { status: scopeError.status });
  }
  const { id } = await params;
  const found = await fetchOwnedTask(auth.client, auth.agent, id);
  if (!found.task) {
    return NextResponse.json(
      { ok: false, error: found.error }, { status: found.status ?? 404 },
    );
  }
  const task = found.task;
  if (!canWorkTask(auth.agent.profileId, auth.agent.keyId, {
    requestedBy: task.requested_by, status: task.status, claimedBy: task.claimed_by,
  })) {
    return NextResponse.json(
      { ok: false, error: "Assuma a tarefa (claim) antes de devolver ofertas." },
      { status: 409 },
    );
  }
  const filters = (task.filters ?? {}) as Record<string, unknown>;
  if (filters.low_ticket_espiao !== true) {
    return NextResponse.json(
      { ok: false, error: "Esta tarefa não é do Low Ticket Espião." }, { status: 400 },
    );
  }
  const minDays = typeof filters.anuncio_ativo_min_dias === "number"
    ? Math.max(LOW_TICKET_MIN_DAYS, filters.anuncio_ativo_min_dias) : LOW_TICKET_MIN_DAYS;
  const limit = task.quantity ?? 15;

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 });
  }
  const rawOffers = (body as { offers?: unknown })?.offers;
  if (!Array.isArray(rawOffers)) {
    return NextResponse.json({ ok: false, error: "Envie { offers: [...] }." }, { status: 400 });
  }

  const rejected: { name: string | null; reason: string }[] = [];
  let saved = 0; let updated = 0; let ideasSaved = 0;
  const seen = new Set<string>();

  for (const raw of rawOffers.slice(0, limit)) {
    const offer = asOfferInput(raw);
    if (!offer.name) { rejected.push({ name: null, reason: "sem nome" }); continue; }
    if (offer.daysActive === null || offer.daysActive < minDays) {
      rejected.push({ name: offer.name, reason: `anúncio ativo há menos de ${minDays} dias ou sem dias registrados` });
      continue;
    }
    const band = (typeof filters.faixa_preco === "string"
      ? filters.faixa_preco : "ate_97") as PriceBand;
    if (!priceInBand(offer.price, band)) {
      rejected.push({ name: offer.name, reason: "preço fora da faixa escolhida ou não conferido" });
      continue;
    }
    const dedupeKey = offerDedupeKey(offer);
    if (!dedupeKey) {
      rejected.push({ name: offer.name, reason: "sem link da página e sem anunciante para deduplicar" });
      continue;
    }
    if (seen.has(dedupeKey)) {
      rejected.push({ name: offer.name, reason: "repetida na mesma devolução" });
      continue;
    }
    seen.add(dedupeKey);

    const score = scoreOffer(offer);
    const now = new Date().toISOString();
    const { data: existing } = await auth.client
      .from("low_ticket_offers").select("id,active_ads,price").eq("dedupe_key", dedupeKey).maybeSingle();

    const row = {
      dedupe_key: dedupeKey,
      name: offer.name,
      niche: offer.niche, subniche: offer.subniche, audience: offer.audience,
      product_format: offer.productFormat, funnel_format: offer.funnelFormat,
      price: offer.price, promise: offer.promise,
      days_active: Math.round(offer.daysActive),
      active_ads: offer.activeAds === null ? null : Math.round(offer.activeAds),
      same_creative_count: offer.sameCreativeCount,
      same_offer_advertisers: offer.sameOfferAdvertisers,
      score, advertiser: offer.advertiser,
      page_url: offer.pageUrl, library_url: offer.libraryUrl,
      screenshot_url: offer.screenshotUrl,
      full_screenshot_url: offer.fullScreenshotUrl,
      batch_id: task.batch_id, found_by: auth.agent.profileId,
      last_seen_at: now,
    };
    const { data: upserted, error } = await auth.client
      .from("low_ticket_offers")
      .upsert(row, { onConflict: "dedupe_key" })
      .select("id").single();
    if (error || !upserted) {
      rejected.push({ name: offer.name, reason: error?.message ?? "falha ao salvar" });
      continue;
    }
    if (existing) updated += 1; else saved += 1;

    // Favorita que começou a escalar avisa quem favoritou (push).
    if (existing) {
      await notifyFavoriteEscalando(upserted.id, existing.active_ads, row.active_ads)
        .catch(() => undefined);
      await notifyFavoriteStopped(upserted.id, existing.active_ads, row.active_ads)
        .catch(() => undefined);
      await notifyFavoritePriceChanged(upserted.id, existing.price, row.price)
        .catch(() => undefined);
    }

    await auth.client.from("low_ticket_offer_history").insert({
      offer_id: upserted.id,
      days_active: row.days_active, active_ads: row.active_ads,
      price: row.price, score,
    });

    for (const idea of offer.ideas.slice(0, 3)) {
      const { error: ideaError } = await auth.client.from("low_ticket_ideas").insert({
        offer_id: upserted.id,
        kind: ["trocar_publico", "trocar_angulo", "trocar_formato"].includes(idea.kind ?? "")
          ? idea.kind : "manual",
        title: idea.title, audience: idea.audience, promise: idea.promise,
        suggested_price: idea.suggestedPrice,
        created_by: auth.agent.profileId,
      });
      if (!ideaError) ideasSaved += 1;
    }
  }

  return NextResponse.json({
    ok: true, saved, updated, ideasSaved,
    rejected, total: saved + updated,
  });
}
