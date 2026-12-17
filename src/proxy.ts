import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured, supabasePublicKey, supabaseUrl } from "@/lib/supabase/config";

const PUBLIC_PATHS = ["/login", "/auth/callback", "/manifest.webmanifest", "/sw.js", "/offline.html"];

/**
 * Rotas de API sem sessão de navegador: a autenticação é feita na própria
 * rota — ponte das Muses pela chave Bearer do dono, cron e sync/process
 * pelo segredo interno. Sem este desvio, o proxy redirecionava a ponte
 * para a tela de login (HTML) e a chave nunca era validada.
 */
const TOKEN_API_PREFIXES = ["/api/agent/", "/api/cron/"];
const TOKEN_API_PATHS = ["/api/sync/process"];

/**
 * Com Supabase configurado: renova a sessão e protege as telas internas.
 * Sem Supabase (fundação local): não finge autenticação — as telas exibem o
 * estado "ambiente não conectado" e nenhum dado real é acessado.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (!isSupabaseConfigured) return NextResponse.next();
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
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
