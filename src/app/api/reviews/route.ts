import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/accessGuard";
import { requireModule, jsonError } from "@/lib/server/routeGuard";
import {
  appBaseUrl, googleBusinessConfig, googleBusinessMissing, randomToken,
  sha256Hex,
} from "@/lib/server/products";
import { googleAuthUrl } from "@/lib/server/googleBusiness";
import { validateReviewLink } from "@/lib/domain/products";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Reviews Google: estrutura real de OAuth/API. Sem credencial,
 * autorização do cliente ou location_id verificado, a tela mostra
 * pendente de configuração — nenhuma avaliação é simulada.
 */

export async function GET(request: Request) {
  const guard = await requireModule("produtos", "view", "Reviews Google");
  if (!guard.ok) return guard.response;
  const { supabase } = guard;
  const ref = adminClient() ?? supabase;
  const [connections, reviews, clients, projects] = await Promise.all([
    supabase.from("google_business_connections").select("*")
      .order("created_at", { ascending: false }).limit(300),
    supabase.from("google_reviews").select("*")
      .order("review_updated_at", { ascending: false }).limit(500),
    ref.from("clients").select("id,company_name")
      .is("deleted_at", null).order("company_name").limit(500),
    ref.from("otimizacao_google_projects")
      .select("id,client_id,business_name,status")
      .order("created_at", { ascending: false }).limit(300),
  ]);
  if (connections.error) {
    return jsonError(connections.error, "Falha ao carregar Reviews.", 500);
  }
  const config = googleBusinessConfig(request);
  return NextResponse.json({
    ok: true,
    connections: connections.data ?? [], reviews: reviews.data ?? [],
    clients: clients.data ?? [], projects: projects.data ?? [],
    configured: Boolean(config),
    missing: googleBusinessMissing(request),
    redirectUri: `${appBaseUrl(request)}/api/reviews/oauth/callback`,
    setupSteps: [
      "No Google Cloud do projeto da InVertex, ative a Business Profile Reviews API.",
      "Configure a tela de consentimento OAuth e crie credencial de aplicativo Web.",
      "Autorize exatamente o redirect URI mostrado nesta tela.",
      "Cadastre GOOGLE_BUSINESS_CLIENT_ID, GOOGLE_BUSINESS_CLIENT_SECRET e VAULT_ENCRYPTION_KEY na Vercel (somente servidor).",
      "Crie a conexão, informe o location_id numérico do perfil verificado e clique em Autorizar com Google.",
      "Quem autoriza é o dono/gerente do perfil, na conta dele. Nunca peça a senha do cliente.",
      "Depois da autorização, sincronize. Resposta só sai após rascunho e aprovação humana nesta tela.",
    ],
  });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const action = String(body.action ?? "");

  if (action === "create_connection") {
    const guard = await requireModule("produtos", "create", "criar conexão Google");
    if (!guard.ok) return guard.response;
    const reviewLink = String(body.reviewLink ?? "").trim() || null;
    if (reviewLink && validateReviewLink(reviewLink)) {
      return NextResponse.json(
        { ok: false, error: validateReviewLink(reviewLink) }, { status: 400 });
    }
    const locationId = String(body.locationId ?? "").trim() || null;
    if (locationId && !/^\d+$/.test(locationId)) {
      return NextResponse.json({
        ok: false,
        error: "location_id deve ser somente o número do local no Business Profile.",
      }, { status: 400 });
    }
    const { data, error } = await guard.supabase
      .from("google_business_connections").insert({
        display_name: String(body.displayName ?? "").trim(),
        client_id: body.clientId || null,
        otimizacao_project_id: body.projectId || null,
        location_id: locationId,
        location_name: String(body.locationName ?? "").trim() || null,
        review_link: reviewLink,
        status: googleBusinessConfig(request)
          ? "aguardando_autorizacao" : "pendente_configuracao",
        created_by: guard.profile.id,
      }).select("*").single();
    if (error) return jsonError(error, "Não foi possível criar a conexão.");
    return NextResponse.json({ ok: true, connection: data });
  }

  const guard = await requireModule("produtos", "edit", "editar Reviews Google");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;

  if (action === "update_connection") {
    const reviewLink = String(body.reviewLink ?? "").trim() || null;
    if (reviewLink && validateReviewLink(reviewLink)) {
      return NextResponse.json(
        { ok: false, error: validateReviewLink(reviewLink) }, { status: 400 });
    }
    const locationId = String(body.locationId ?? "").trim() || null;
    if (locationId && !/^\d+$/.test(locationId)) {
      return NextResponse.json(
        { ok: false, error: "location_id deve ser numérico." }, { status: 400 });
    }
    const status = String(body.status ?? "");
    const { data, error } = await supabase
      .from("google_business_connections").update({
        display_name: String(body.displayName ?? "").trim(),
        client_id: body.clientId || null,
        otimizacao_project_id: body.projectId || null,
        location_id: locationId,
        location_name: String(body.locationName ?? "").trim() || null,
        review_link: reviewLink,
        ...(status === "desativado" ? { status } : {}),
      }).eq("id", String(body.id ?? "")).select("*").single();
    if (error) return jsonError(error, "Não foi possível atualizar a conexão.");
    return NextResponse.json({ ok: true, connection: data });
  }

  if (action === "oauth_start") {
    const config = googleBusinessConfig(request);
    const admin = adminClient();
    if (!config || !admin) {
      return NextResponse.json({
        ok: false,
        error: `Pendente de configuração: faltam ${googleBusinessMissing(request).join(", ") || "SUPABASE_SERVICE_ROLE_KEY"}.`,
      }, { status: 503 });
    }
    const connectionId = String(body.id ?? "");
    const { data: connection } = await supabase
      .from("google_business_connections").select("id,status")
      .eq("id", connectionId).maybeSingle();
    if (!connection) {
      return NextResponse.json(
        { ok: false, error: "Conexão não encontrada." }, { status: 404 });
    }
    const state = randomToken();
    const { error } = await admin.from("google_oauth_states").insert({
      state_hash: sha256Hex(state), connection_id: connectionId,
      profile_id: profile.id,
      expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
    });
    if (error) return jsonError(error, "Não foi possível iniciar o OAuth.", 500);
    await supabase.from("google_business_connections")
      .update({ status: "aguardando_autorizacao", last_error: null })
      .eq("id", connectionId);
    return NextResponse.json({ ok: true, authUrl: googleAuthUrl(config, state) });
  }

  if (action === "save_draft") {
    const { data, error } = await supabase.from("google_reviews").update({
      reply_draft: String(body.draft ?? "").trim() || null,
      reply_draft_by: profile.id,
      reply_approved_by: null, reply_approved_at: null,
    }).eq("id", String(body.id ?? "")).select("*").single();
    if (error) return jsonError(error, "Não foi possível salvar o rascunho.");
    return NextResponse.json({ ok: true, review: data });
  }

  return NextResponse.json(
    { ok: false, error: "Ação desconhecida." }, { status: 400 });
}
