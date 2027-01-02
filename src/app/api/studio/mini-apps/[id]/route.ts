import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import { requireModule } from "@/lib/server/routeGuard";
import {
  MIGRATION_042_HINT, cleanText, isMissingTable,
} from "@/lib/server/studioAppsLink";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * PATCH /api/studio/mini-apps/<id> — editar dados, ativar/desativar e
 * mudar status de registro. Body: { name?, businessName?, niche?,
 * description?, status?: 'ativo'|'inativo',
 * entry?: { id, status } }
 */
export async function PATCH(
  request: Request, { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireModule("studio", "edit", "editar mini app no Studio");
  if (!guard.ok) return guard.response;
  const { supabase } = guard;
  const { id } = await params;
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ ok: false, error: "Dados inválidos." }, { status: 400 });
  }

  const entry = body.entry as Record<string, unknown> | undefined;
  if (entry && typeof entry.id === "string") {
    const status = String(entry.status ?? "");
    if (!["novo", "em_atendimento", "concluido", "arquivado"].includes(status)) {
      return NextResponse.json({ ok: false, error: "Status de registro inválido." }, { status: 400 });
    }
    const { error } = await supabase.from("studio_mini_app_entries")
      .update({ status }).eq("id", entry.id).eq("mini_app_id", id);
    if (error) {
      return NextResponse.json(
        { ok: false, error: isMissingTable(error) ? MIGRATION_042_HINT : friendlyError(error.message) },
        { status: isMissingTable(error) ? 503 : 500 });
    }
    return NextResponse.json({ ok: true });
  }

  const patch: Record<string, unknown> = {};
  if ("name" in body) patch.name = cleanText(body.name, 160);
  if ("businessName" in body) patch.business_name = cleanText(body.businessName, 160);
  if ("niche" in body) patch.niche = cleanText(body.niche, 120);
  if ("description" in body) patch.description = cleanText(body.description, 600);
  if ("status" in body) {
    if (!["ativo", "inativo"].includes(String(body.status))) {
      return NextResponse.json({ ok: false, error: "Status inválido." }, { status: 400 });
    }
    patch.status = body.status;
  }
  if (!Object.keys(patch).length || Object.values(patch).some((v) => v === null
    && ["name", "business_name"].some((k) => k in patch && patch[k] === null))) {
    return NextResponse.json({ ok: false, error: "Nada válido para atualizar." }, { status: 400 });
  }
  const { data, error } = await supabase.from("studio_mini_apps")
    .update(patch).eq("id", id).select("id,slug,status").single();
  if (error) {
    return NextResponse.json(
      { ok: false, error: isMissingTable(error) ? MIGRATION_042_HINT : friendlyError(error.message) },
      { status: isMissingTable(error) ? 503 : 500 });
  }
  return NextResponse.json({ ok: true, app: data });
}

/** DELETE /api/studio/mini-apps/<id> — exclusão com confirmação na tela. */
export async function DELETE(
  _request: Request, { params }: { params: Promise<{ id: string }> },
) {
  const guard = await requireModule("studio", "delete", "excluir mini app no Studio");
  if (!guard.ok) return guard.response;
  const { id } = await params;
  const { error } = await guard.supabase.from("studio_mini_apps")
    .delete().eq("id", id);
  if (error) {
    return NextResponse.json(
      { ok: false, error: isMissingTable(error) ? MIGRATION_042_HINT : friendlyError(error.message) },
      { status: isMissingTable(error) ? 503 : 500 });
  }
  return NextResponse.json({ ok: true });
}
