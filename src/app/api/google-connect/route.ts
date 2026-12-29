import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/accessGuard";
import { auditEvent } from "@/lib/server/authAudit";
import {
  disconnectGoogleConnection, GOOGLE_PROVIDER_LABELS, GOOGLE_PROVIDERS,
  googleConnectAuthUrl, googleConnectConfig, googleConnectMissing,
  googleConnectRedirectUri, syncGoogleConnection, type GoogleProvider,
} from "@/lib/server/googleConnect";
import { randomToken, sha256Hex } from "@/lib/server/products";
import { jsonError, requireModule } from "@/lib/server/routeGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Google Connect: iniciar OAuth, sincronizar e desconectar.
 * Só sócio (configuracoes/admin via requireModule + papel). Sem
 * credencial no servidor, responde exatamente o que falta — o botão
 * nunca só carrega e volta sem explicação.
 */
async function requirePartner(label: string) {
  const guard = await requireModule("configuracoes", "view", label);
  if (!guard.ok) return guard;
  if (guard.profile.role !== "admin_master") {
    return {
      ok: false as const,
      response: NextResponse.json(
        { ok: false, error: "Só os sócios conectam contas Google." },
        { status: 403 }),
    };
  }
  return guard;
}

function providerOf(value: unknown): GoogleProvider | null {
  return GOOGLE_PROVIDERS.includes(value as GoogleProvider)
    ? value as GoogleProvider : null;
}

export async function GET(request: Request) {
  const guard = await requirePartner("ver Google Connect");
  if (!guard.ok) return guard.response;
  const { data } = await guard.supabase.from("external_connections")
    .select("id,provider,account_label,state,last_synced_at,last_error,updated_at")
    .in("provider", [...GOOGLE_PROVIDERS])
    .order("updated_at", { ascending: false });
  return NextResponse.json({
    ok: true,
    configurado: googleConnectConfig(request) !== null,
    faltam: googleConnectMissing(),
    redirectUri: googleConnectRedirectUri(request),
    conexoes: data ?? [],
  });
}

export async function POST(request: Request) {
  const guard = await requirePartner("conectar Google");
  if (!guard.ok) return guard.response;
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const action = String(body.action ?? "iniciar");
  const provider = providerOf(body.provider);
  if (!provider) {
    return NextResponse.json(
      { ok: false, error: "Produto Google inválido." }, { status: 400 });
  }
  const admin = adminClient();
  if (!admin) {
    return NextResponse.json({
      ok: false,
      error: "Falta SUPABASE_SERVICE_ROLE_KEY no servidor para guardar a autorização cifrada.",
    }, { status: 503 });
  }
  const config = googleConnectConfig(request);

  try {
    if (action === "iniciar") {
      if (!config) {
        return NextResponse.json({
          ok: false,
          faltam: googleConnectMissing(provider),
          redirectUri: googleConnectRedirectUri(request),
          error: `Falta configurar no servidor: ${googleConnectMissing(provider).join(", ")}. `
            + "Cadastre na Vercel (Production) e faça um novo deploy agrupado.",
        }, { status: 503 });
      }
      // Reaproveita a conexão do sócio para o produto (sem duplicar a
      // cada clique, como acontecia antes).
      const { data: existing } = await admin.from("external_connections")
        .select("id").eq("provider", provider)
        .eq("owner_profile_id", guard.profile.id)
        .order("created_at", { ascending: true }).limit(1).maybeSingle();
      let connectionId = existing?.id as string | undefined;
      if (!connectionId) {
        const { data, error } = await admin.from("external_connections")
          .insert({
            provider, owner_profile_id: guard.profile.id,
            state: "nao_conectado", created_by: guard.profile.id,
            direction: provider === "google_calendar" ? "bidirecional" : null,
          }).select("id").single();
        if (error) throw new Error("Não foi possível registrar a conexão.");
        connectionId = data.id as string;
      }
      const state = randomToken(32);
      const { error: stateError } = await admin
        .from("google_connect_oauth_states").insert({
          state_hash: sha256Hex(state),
          connection_id: connectionId,
          profile_id: guard.profile.id,
          provider,
          expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
        });
      if (stateError) {
        throw new Error(
          "Falta aplicar a migration do Google Connect no banco (google_connect_oauth_states).");
      }
      await auditEvent(guard.supabase, guard.profile.id,
        "google_connect.iniciar", "external_connections", connectionId,
        { provedor: provider }).catch(() => undefined);
      return NextResponse.json({
        ok: true,
        authUrl: googleConnectAuthUrl(config, provider, state),
        aviso: `Abrindo o Google para autorizar ${GOOGLE_PROVIDER_LABELS[provider]}.`,
      });
    }

    const connectionId = typeof body.connection_id === "string"
      ? body.connection_id : null;
    if (!connectionId) {
      return NextResponse.json(
        { ok: false, error: "Conexão não informada." }, { status: 400 });
    }
    const { data: connection } = await admin.from("external_connections")
      .select("id,provider,owner_profile_id,created_by")
      .eq("id", connectionId).eq("provider", provider).maybeSingle();
    if (!connection) {
      return NextResponse.json(
        { ok: false, error: "Conexão não encontrada." }, { status: 404 });
    }

    if (action === "desconectar") {
      await disconnectGoogleConnection(admin, connectionId);
      return NextResponse.json({
        ok: true, aviso: `${GOOGLE_PROVIDER_LABELS[provider]} desconectado.`,
      });
    }
    if (action === "sincronizar") {
      if (!config) {
        return NextResponse.json({
          ok: false, faltam: googleConnectMissing(provider),
          error: `Falta configurar no servidor: ${googleConnectMissing(provider).join(", ")}.`,
        }, { status: 503 });
      }
      const result = await syncGoogleConnection(admin, config, {
        id: connectionId, provider,
        created_by: connection.created_by as string | null,
      });
      return NextResponse.json({
        ok: true, ...result,
        aviso: result.warning
          ?? `${GOOGLE_PROVIDER_LABELS[provider]} sincronizado: ${result.resources} recurso(s).`,
      });
    }
    return NextResponse.json(
      { ok: false, error: "Ação inválida." }, { status: 400 });
  } catch (error) {
    return jsonError(error, "Falha no Google Connect.");
  }
}
