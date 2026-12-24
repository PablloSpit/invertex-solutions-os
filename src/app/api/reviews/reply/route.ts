import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/accessGuard";
import { requireModule, jsonError } from "@/lib/server/routeGuard";
import { googleBusinessConfig, googleBusinessMissing } from "@/lib/server/products";
import { replyGoogleReview } from "@/lib/server/googleBusiness";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Publica resposta somente com rascunho salvo e aprovação humana
 * explícita nesta chamada. Sem aprovação, nada sai para o Google.
 */
export async function POST(request: Request) {
  const guard = await requireModule("produtos", "edit", "responder avaliação");
  if (!guard.ok) return guard.response;
  const body = await request.json().catch(() => ({})) as {
    id?: string; approved?: boolean;
  };
  if (body.approved !== true) {
    return NextResponse.json({
      ok: false,
      error: "Aprovação humana obrigatória: revise o rascunho e confirme o envio.",
    }, { status: 400 });
  }
  const config = googleBusinessConfig(request);
  const admin = adminClient();
  if (!config || !admin) {
    return NextResponse.json({
      ok: false,
      error: `Pendente de configuração: faltam ${googleBusinessMissing(request).join(", ") || "SUPABASE_SERVICE_ROLE_KEY"}. Nada foi publicado.`,
    }, { status: 503 });
  }
  const { data: review } = await guard.supabase.from("google_reviews")
    .select("*").eq("id", String(body.id ?? "")).maybeSingle();
  if (!review?.reply_draft?.trim()) {
    return NextResponse.json(
      { ok: false, error: "Salve um rascunho antes de aprovar o envio." },
      { status: 400 });
  }
  const { data: connection } = await guard.supabase
    .from("google_business_connections").select("*")
    .eq("id", review.connection_id).maybeSingle();
  if (!connection) {
    return NextResponse.json(
      { ok: false, error: "Conexão não encontrada." }, { status: 404 });
  }
  try {
    const sent = await replyGoogleReview(
      admin, connection, review, review.reply_draft.trim(), config);
    const { data: updated, error } = await admin.from("google_reviews")
      .update({
        reply_comment: sent.comment, reply_updated_at: sent.updateTime,
        reply_draft: null, reply_approved_by: guard.profile.id,
        reply_approved_at: new Date().toISOString(),
      }).eq("id", review.id).select("*").single();
    if (error) {
      return NextResponse.json({
        ok: true, published: true,
        warning: "Resposta publicada no Google, mas o registro local falhou; sincronize para conferir.",
      });
    }
    await admin.from("audit_log").insert({
      actor_profile: guard.profile.id, action: "google_review_reply",
      entity: "google_reviews", entity_id: review.id, origin: "reviews",
      detail: { connectionId: connection.id },
    });
    return NextResponse.json({ ok: true, review: updated });
  } catch (error) {
    return jsonError(error, "Google recusou a resposta. Nada foi publicado.");
  }
}
