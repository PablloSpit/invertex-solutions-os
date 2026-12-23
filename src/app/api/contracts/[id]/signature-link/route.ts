import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createSignatureLink } from "@/lib/server/contractSignature";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Gera link de assinatura simples do contrato (sessão obrigatória). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ ok: false, error: "Supabase não conectado." }, { status: 503 });
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
  const { id } = await params;
  const result = await createSignatureLink(id, auth.user.id);
  if (result.error || !result.token) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 500 });
  }
  const origin = new URL(request.url).origin;
  return NextResponse.json({ ok: true, url: `${origin}/assinar/${result.token}` });
}
