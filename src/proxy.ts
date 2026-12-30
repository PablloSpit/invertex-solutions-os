import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured, sessionCookieOptions, supabasePublicKey, supabaseUrl } from "@/lib/supabase/config";
import { extractClientIp, isAuthorizedProfile } from "@/lib/domain/access-guard";
import { recordUnauthorizedAttempt } from "@/lib/server/accessGuard";
import { accessAreaForPath } from "@/lib/domain/products";
import { rateLimitRetryAfter, rateRuleFor } from "@/lib/domain/security";

const PUBLIC_PATHS = [
  "/login", "/acesso-negado", "/auth/callback", "/cookies",
  "/sw.js", "/offline.html", "/manifest.webmanifest", "/api/app-version", "/downloads/invertex-android.apk",
];

/**
 * Rotas de API sem sessão de navegador: a autenticação é feita na própria
 * rota — ponte das Muses pela chave Bearer do dono, cron e sync/process
 * pelo segredo interno. Sem este desvio, o proxy redirecionava a ponte
 * para a tela de login (HTML) e a chave nunca era validada.
 */
const TOKEN_API_PREFIXES = ["/api/agent/", "/api/cron/",
  "/api/whatsapp-auto/worker"];
const TOKEN_API_PATHS = ["/api/sync/process", "/api/auth/attempt", "/api/mcp",
  "/api/documents/share-download"];

/**
 * Com Supabase configurado: renova a sessão e protege as telas internas.
 * Sem Supabase (fundação local): não finge autenticação — as telas exibem o
 * estado "ambiente não conectado" e nenhum dado real é acessado.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // Limite de requisições por IP nas APIs (login e rotas públicas mais
  // apertados). Webhook/cron/ponte têm segredo próprio e ficam fora.
  const rule = rateRuleFor(pathname, request.method);
  if (rule) {
    const retry = rateLimitRetryAfter(
      `${extractClientIp(request.headers)}:${pathname.split("/").slice(0, 4).join("/")}`,
      rule);
    if (retry > 0) {
      return NextResponse.json(
        { ok: false, error: "Muitas tentativas. Aguarde e tente de novo." },
        { status: 429, headers: { "Retry-After": String(retry) } });
    }
  }
  if (!isSupabaseConfigured) return NextResponse.next();
  if (pathname.startsWith("/assinar/") || pathname.startsWith("/api/sign/")
    || pathname.startsWith("/aprovacao/")
    || pathname.startsWith("/api/aprovacao-publica/")
    || pathname.startsWith("/orcamento/")
    || pathname.startsWith("/api/orcamento-publico/")
    || pathname.startsWith("/api/webhooks/")
    || pathname.startsWith("/fideliza/") || pathname.startsWith("/api/fideliza/")
    || pathname.startsWith("/r/") || pathname.startsWith("/compartilhado/")
    || pathname.startsWith("/preview/")
    || pathname.startsWith("/app/") || pathname.startsWith("/api/app/")
    || pathname.startsWith("/link/") || pathname.startsWith("/api/link/")
    || pathname === "/portal/login" || pathname.startsWith("/portal/convite/")) {
    return NextResponse.next();
  }
  // Código e modelos 3D da AI City: arquivo estático, sem dado nenhum.
  // A página (.html) e a API continuam exigindo sessão.
  if (/^\/cidade-3d\/[\w/.-]+\.(js|css|json|txt)$/.test(pathname)) {
    return NextResponse.next();
  }
  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith("/icons/"))) {
    return NextResponse.next();
  }
  if (
    TOKEN_API_PREFIXES.some((p) => pathname.startsWith(p)) ||
    TOKEN_API_PATHS.includes(pathname)
  ) {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(supabaseUrl, supabasePublicKey, {
    cookieOptions: sessionCookieOptions,
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    // API de sessão responde JSON 401, nunca HTML de login.
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = accessAreaForPath(pathname) === "portal"
      ? "/portal/login" : "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  // Segurança: sessão sozinha não basta — perfil precisa estar ativo no
  // banco. Conta sem autorização/inativa é encerrada, registrada e vai
  // para a tela de acesso negado. Perfil ativo nunca é barrado.
  const [{ data: profile }, { data: portalUser }] = await Promise.all([
    supabase.from("profiles").select("status").eq("id", user.id).maybeSingle(),
    supabase.from("client_portal_users").select("status")
      .eq("auth_user_id", user.id).maybeSingle(),
  ]);
  const area = accessAreaForPath(pathname);
  if (isAuthorizedProfile(profile)) return response;
  if (portalUser?.status === "active") {
    if (area === "portal") return response;
    // Cliente externo tentando a área interna: nega sem encerrar a sessão
    // legítima do portal e registra a tentativa na auditoria do portal.
    await supabase.rpc("portal_audit", {
      p_action: "internal_access_denied", p_entity: "route",
      p_entity_id: pathname.slice(0, 200), p_detail: {},
    });
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { ok: false, error: "Área interna não disponível no portal." },
        { status: 403 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/portal";
    url.search = "?erro=area-interna";
    return NextResponse.redirect(url);
  }
  if (area === "portal") {
    // Sessão sem vínculo ativo (convite ainda não aceito, suspenso ou
    // revogado): aceite passa pela rota própria; o resto volta ao login
    // do portal. Nunca vira acesso interno.
    if (pathname === "/api/portal/claim") return response;
    await supabase.auth.signOut();
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { ok: false, error: "Acesso ao portal não autorizado." },
        { status: 403 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/portal/login";
    url.search = portalUser ? "?erro=suspenso" : "?erro=sem-vinculo";
    return NextResponse.redirect(url);
  }
  if (!isAuthorizedProfile(profile)) {
    const attempt = await recordUnauthorizedAttempt({
      ip: extractClientIp(request.headers),
      email: user.email,
      method: "sessao",
      reason: profile ? "inativo" : "sem_convite",
      userAgent: request.headers.get("user-agent"),
    });
    await supabase.auth.signOut();
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { ok: false, error: "Acesso não autorizado." }, { status: 403 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/acesso-negado";
    url.search = attempt.ipBlocked ? "?motivo=ip-bloqueado" : "?motivo=nao-autorizado";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
