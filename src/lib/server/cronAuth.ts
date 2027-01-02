import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

/** Só o agendador da hospedagem, com o segredo do servidor, passa aqui. */
export function cronDenied(request: Request): NextResponse | null {
  const secret = process.env.CRON_SECRET?.trim();
  const deny = (error: string, status: number) =>
    NextResponse.json({ ok: false, error }, { status });
  if (!secret) return deny("Agendamento não configurado no servidor.", 503);
  const header = request.headers.get("authorization") ?? "";
  const given = Buffer.from(header.replace(/^bearer\s+/i, "").trim());
  const wanted = Buffer.from(secret);
  return given.length === wanted.length && timingSafeEqual(given, wanted)
    ? null : deny("Acesso negado.", 401);
}
