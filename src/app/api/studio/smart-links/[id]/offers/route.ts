import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import { requireModule } from "@/lib/server/routeGuard";
import {
  MIGRATION_042_HINT, cleanPrice, cleanText, isMissingTable,
} from "@/lib/server/studioAppsLink";
import { OFFER_COLUMNS } from "../../route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function offerPatch(body: Record<string, unknown>): Record<string, unknown> | string {
  const patch: Record<string, unknown> = {};
  if ("title" in body) patch.title = cleanText(body.title, 200);
  if ("description" in body) patch.description = cleanText(body.description, 1200);
  if ("price" in body) patch.price = cleanPrice(body.price);
  if ("ctaLabel" in body) patch.cta_label = cleanText(body.ctaLabel, 80) ?? "Quero saber mais";
  if ("ctaUrl" in body) {
    const url = cleanText(body.ctaUrl, 600);
    if (url && !/^https?:\/\//i.test(url)) return "Link da oferta inválido (comece com https://).";
    patch.cta_url = url;
  }
  if ("tags" in body) {
    const raw = Array.isArray(body.tags)
      ? body.tags.join(",")
      : String(body.tags ?? "");
    patch.tags = raw.split(",").map((t) => t.trim().toLowerCase().slice(0, 40))
      .filter(Boolean).slice(0, 12);
  }
  if ("active" in body) patch.active = body.active === true;
  if ("sortOrder" in body) {
    const order = Number(body.sortOrder);
    patch.sort_order = Number.isFinite(order) ? Math.trunc(order) : 0;
  }
  return patch;
}

/** POST /api/studio/smart-links/<id>/offers — nova oferta da vitrine. */
export async function POST(
  request: Request, { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireModule("studio", "create", "criar oferta no Studio");
  if (!guard.ok) return guard.response;
  const { id } = await params;
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  if (!body || !cleanText(body.title, 200)) {
    return NextResponse.json({ ok: false, error: "Informe o título da oferta." }, { status: 400 });
  }
  const patch = offerPatch(body);
  if (typeof patch === "string") {
    return NextResponse.json({ ok: false, error: patch }, { status: 400 });
  }
  const { data, error } = await guard.supabase
    .from("studio_smart_link_offers")
    .insert({ smart_link_id: id, ...patch })
    .select(OFFER_COLUMNS).single();
  if (error) {
    return NextResponse.json(
      { ok: false, error: isMissingTable(error) ? MIGRATION_042_HINT : friendlyError(error.message) },
      { status: isMissingTable(error) ? 503 : 500 });
  }
  return NextResponse.json({ ok: true, offer: data }, { status: 201 });
}

/** PATCH .../offers — editar oferta. Body: { offerId, ...campos } */
export async function PATCH(
  request: Request, { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireModule("studio", "edit", "editar oferta no Studio");
  if (!guard.ok) return guard.response;
  const { id } = await params;
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  const offerId = cleanText(body?.offerId, 60);
  if (!body || !offerId) {
    return NextResponse.json({ ok: false, error: "Oferta não informada." }, { status: 400 });
  }
  const patch = offerPatch(body);
  if (typeof patch === "string" || !Object.keys(patch).length || patch.title === null) {
    return NextResponse.json(
      { ok: false, error: typeof patch === "string" ? patch : "Nada válido para atualizar." },
      { status: 400 });
  }
  const { data, error } = await guard.supabase
    .from("studio_smart_link_offers")
    .update(patch).eq("id", offerId).eq("smart_link_id", id)
    .select(OFFER_COLUMNS).single();
  if (error) {
    return NextResponse.json(
      { ok: false, error: isMissingTable(error) ? MIGRATION_042_HINT : friendlyError(error.message) },
      { status: isMissingTable(error) ? 503 : 500 });
  }
  return NextResponse.json({ ok: true, offer: data });
}

/** DELETE .../offers?offerId= — remove oferta da vitrine. */
export async function DELETE(
  request: Request, { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireModule("studio", "delete", "excluir oferta no Studio");
  if (!guard.ok) return guard.response;
  const { id } = await params;
  const offerId = new URL(request.url).searchParams.get("offerId");
  if (!offerId) {
    return NextResponse.json({ ok: false, error: "Oferta não informada." }, { status: 400 });
  }
  const { error } = await guard.supabase
    .from("studio_smart_link_offers")
    .delete().eq("id", offerId).eq("smart_link_id", id);
  if (error) {
    return NextResponse.json(
      { ok: false, error: isMissingTable(error) ? MIGRATION_042_HINT : friendlyError(error.message) },
      { status: isMissingTable(error) ? 503 : 500 });
  }
  return NextResponse.json({ ok: true });
}
