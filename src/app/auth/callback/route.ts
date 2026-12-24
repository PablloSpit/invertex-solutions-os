import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { extractClientIp } from "@/lib/domain/access-guard";
import {
  checkAccess, isIpBlocked, recordUnauthorizedAttempt,
} from "@/lib/server/accessGuard";
import { auditAuthEvent } from "@/lib/server/authAudit";

/**
 * Troca o código do OAuth/link mágico por sessão — somente para perfil
 * ativo no banco. Conta Google/e-mail sem autorização é recusada, a
 * tentativa fica registrada (IP, e-mail, data) e o IP bloqueia após
 * tentativas repetidas. Perfil ativo nunca é barrado pelo bloqueio.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const rawNext = searchParams.get("next") || "/dashboard";
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/dashboard";
  const ip = extractClientIp(request.headers);
  const userAgent = request.headers.get("user-agent");

  if (code) {
    const supabase = await createClient();
    if (supabase) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error && data.user) {
        // Portal do Cliente: sessão externa não é perfil interno. O vínculo
        // com um único cliente é conferido no proxy/RPC; aqui não encerra
        // a sessão nem ativa perfil interno.
        if (next === "/portal" || next.startsWith("/portal/")) {
          await auditAuthEvent(supabase, data.user.id, "auth.portal_login", { method: "oauth_ou_link" });
          return NextResponse.redirect(`${origin}${next}`);
        }
        const access = await checkAccess(supabase, data.user);
        if (access.authorized) {
          await auditAuthEvent(supabase, data.user.id, "auth.login", { method: "oauth_ou_link" });
          return NextResponse.redirect(`${origin}${next}`);
        }
        const blocked = await isIpBlocked(ip);
        const attempt = await recordUnauthorizedAttempt({
          ip,
          email: data.user.email,
          method: "google",
          reason: blocked ? "ip_bloqueado" : access.profile ? "inativo" : "sem_convite",
          userAgent,
        });
        await supabase.auth.signOut();
        const motivo = blocked || attempt.ipBlocked ? "ip-bloqueado" : "nao-autorizado";
        return NextResponse.redirect(`${origin}/acesso-negado?motivo=${motivo}`);
      }
    }
  }
  return NextResponse.redirect(
    `${origin}${next.startsWith("/portal") ? "/portal/login" : "/login"}?erro=acesso`);
}
