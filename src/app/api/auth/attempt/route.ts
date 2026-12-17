import { NextResponse, type NextRequest } from "next/server";
import {
  extractClientIp, isPlausibleEmail, normalizeEmail,
} from "@/lib/domain/access-guard";
import { isIpBlocked, recordUnauthorizedAttempt } from "@/lib/server/accessGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Registra tentativa de login por e-mail recusada (link mágico para e-mail
 * sem convite: shouldCreateUser=false). O IP vem da requisição, nunca do
 * corpo — ninguém bloqueia o IP de outra pessoa por aqui. Resposta sempre
 * genérica, sem revelar se o e-mail existe.
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({})) as { email?: string };
  const email = normalizeEmail(body.email);
  if (!isPlausibleEmail(email)) {
    return NextResponse.json({ ok: true, blocked: false });
  }
  const ip = extractClientIp(request.headers);
  const alreadyBlocked = await isIpBlocked(ip);
  const attempt = await recordUnauthorizedAttempt({
    ip,
    email,
    method: "email",
    reason: alreadyBlocked ? "ip_bloqueado" : "sem_convite",
    userAgent: request.headers.get("user-agent"),
  });
  return NextResponse.json({
    ok: true,
    blocked: alreadyBlocked || attempt.ipBlocked,
  });
}
