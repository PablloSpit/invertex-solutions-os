import { NextResponse } from "next/server";
import { loadContractBundle } from "@/lib/data/contractDocument";
import { adminClient } from "@/lib/server/accessGuard";
import { createClient } from "@/lib/supabase/server";
import { portalMustChangePassword } from "@/lib/domain/portal-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Contrato liberado no portal. O banco decide pelo vínculo da sessão: o
 * cliente só abre o que é dele. `ver` só vale para o ADM Master.
 */
export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: auth } = supabase
    ? await supabase.auth.getUser() : { data: { user: null } };
  if (!supabase || !auth.user) {
    return NextResponse.json(
      { ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  if (portalMustChangePassword(auth.user.user_metadata)) {
    return NextResponse.json(
      { ok: false, error: "Crie sua senha definitiva para usar o portal." },
      { status: 403 });
  }
  const params = new URL(request.url).searchParams;
  const { data, error } = await supabase.rpc("portal_contract", {
    p_contract_id: params.get("id") ?? "",
    p_preview_client_id: params.get("ver") || null,
  });
  if (error) {
    return NextResponse.json(
      { ok: false, error: "Contrato não encontrado." }, { status: 404 });
  }
  // Sem assinatura, mostra o mesmo texto que o link de assinatura vai usar.
  const contract = data as { id: string; markdown?: string | null; signature?: unknown };
  const admin = contract.signature ? null : adminClient();
  if (admin) {
    const bundle = await loadContractBundle(admin, contract.id);
    if (bundle.error === undefined) contract.markdown = bundle.data.markdown;
  }
  return NextResponse.json({ ok: true, contract });
}
