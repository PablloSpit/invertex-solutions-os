import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import { normalizeConcierge } from "@/lib/domain/studio-smart-link";
import { requireModule } from "@/lib/server/routeGuard";
import {
  MIGRATION_042_HINT, cleanText, isMissingTable,
} from "@/lib/server/studioAppsLink";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * PATCH /api/studio/smart-links/<id> — editar link, concierge,
 * ativar/desativar e decidir agendamento.
 * Body: { businessName?, niche?, headline?, description?, whatsapp?,
 *         email?, brandColor?, status?, concierge?,
 *         appointment?: { id, status } }
 */
export async function PATCH(
  request: Request, { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireModule("studio", "edit", "editar link inteligente no Studio");
  if (!guard.ok) return guard.response;
  const { supabase } = guard;
  const { id } = await params;
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ ok: false, error: "Dados inválidos." }, { status: 400 });
  }

  const appointment = body.appointment as Record<string, unknown> | undefined;
  if (appointment && typeof appointment.id === "string") {
    const status = String(appointment.status ?? "");
    if (!["pendente", "confirmado", "recusado"].includes(status)) {
      return NextResponse.json({ ok: false, error: "Status de agendamento inválido." }, { status: 400 });
    }
    const { error } = await supabase.from("studio_smart_link_appointments")
      .update({ status }).eq("id", appointment.id).eq("smart_link_id", id);
    if (error) {
      return NextResponse.json(
        { ok: false, error: isMissingTable(error) ? MIGRATION_042_HINT : friendlyError(error.message) },
        { status: isMissingTable(error) ? 503 : 500 });
    }
    return NextResponse.json({ ok: true });
  }

  const patch: Record<string, unknown> = {};
  if ("businessName" in body) patch.business_name = cleanText(body.businessName, 160);
  if ("niche" in body) patch.niche = cleanText(body.niche, 120);
  if ("headline" in body) patch.headline = cleanText(body.headline, 200);
  if ("description" in body) patch.description = cleanText(body.description, 600);
  if ("whatsapp" in body) patch.whatsapp = cleanText(body.whatsapp, 30);
  if ("email" in body) patch.email = cleanText(body.email, 160);
  if ("brandColor" in body) {
    const color = cleanText(body.brandColor, 7);
    if (color && !/^#[0-9A-Fa-f]{6}$/.test(color)) {
      return NextResponse.json({ ok: false, error: "Cor inválida (use #RRGGBB)." }, { status: 400 });
    }
    patch.brand_color = color;
  }
  if ("status" in body) {
    if (!["ativo", "inativo"].includes(String(body.status))) {
      return NextResponse.json({ ok: false, error: "Status inválido." }, { status: 400 });
    }
    patch.status = body.status;
  }
  if ("concierge" in body) patch.concierge = normalizeConcierge(body.concierge);
  if (!Object.keys(patch).length || patch.business_name === null) {
    return NextResponse.json({ ok: false, error: "Nada válido para atualizar." }, { status: 400 });
  }
  const { data, error } = await supabase.from("studio_smart_links")
    .update(patch).eq("id", id).select("id,slug,status").single();
  if (error) {
    return NextResponse.json(
      { ok: false, error: isMissingTable(error) ? MIGRATION_042_HINT : friendlyError(error.message) },
      { status: isMissingTable(error) ? 503 : 500 });
  }
  return NextResponse.json({ ok: true, link: data });
}

/** DELETE /api/studio/smart-links/<id> — exclusão com confirmação na tela. */
export async function DELETE(
  _request: Request, { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireModule("studio", "delete", "excluir link inteligente no Studio");
  if (!guard.ok) return guard.response;
  const { id } = await params;
  const { error } = await guard.supabase.from("studio_smart_links")
    .delete().eq("id", id);
  if (error) {
    return NextResponse.json(
      { ok: false, error: isMissingTable(error) ? MIGRATION_042_HINT : friendlyError(error.message) },
      { status: isMissingTable(error) ? 503 : 500 });
  }
  return NextResponse.json({ ok: true });
}
