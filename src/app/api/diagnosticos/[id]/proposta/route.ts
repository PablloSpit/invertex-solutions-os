import { NextResponse } from "next/server";
import { serviceByKey } from "@/lib/domain/diagnostico";
import { auditEvent } from "@/lib/server/authAudit";
import {
  UUID_RE, loadDiagnostic, pick, requireDiagnostico, textOrNull,
} from "@/lib/server/diagnostico";
import { hasModulePermission } from "@/lib/server/permissions";
import { jsonError } from "@/lib/server/routeGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/**
 * Cria proposta em rascunho vinculada ao diagnóstico, com os serviços
 * recomendados (ou os selecionados em `serviceKeys`). Valor nasce 0 /
 * "a definir" — preço nunca é inventado. Nada é enviado ao cliente.
 */
export async function POST(request: Request, { params }: Context) {
  const guard = await requireDiagnostico("edit", "criar proposta do diagnóstico");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;
  if (!await hasModulePermission(supabase, profile, "propostas", "create")) {
    return NextResponse.json(
      { ok: false, error: "Sem permissão para criar propostas." },
      { status: 403 });
  }
  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json(
      { ok: false, error: "Diagnóstico não encontrado." }, { status: 404 });
  }
  const diagnostic = await loadDiagnostic(supabase, id);
  if (!diagnostic) {
    return NextResponse.json(
      { ok: false, error: "Diagnóstico não encontrado." }, { status: 404 });
  }
  if (!diagnostic.lead_id && !diagnostic.client_id) {
    return NextResponse.json({
      ok: false,
      error: "Vincule o diagnóstico a um lead ou cliente antes de criar a proposta.",
    }, { status: 409 });
  }
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const selected = pick(body, "serviceKeys", "service_keys");
  const selectedKeys = Array.isArray(selected)
    ? selected.filter((item): item is string => typeof item === "string")
    : null;

  const { data: recommendations } = await supabase
    .from("diagnostic_recommendations")
    .select("service_key,justification,expected_benefit,priority,horizon")
    .eq("diagnostic_id", id).order("created_at");
  const items = ((recommendations ?? []) as {
    service_key: string; justification: string; expected_benefit: string;
  }[]).filter((row) => !selectedKeys || selectedKeys.includes(row.service_key));
  if (!items.length) {
    return NextResponse.json({
      ok: false,
      error: "Sem serviço recomendado para montar a proposta. Execute a análise e revise os achados.",
    }, { status: 409 });
  }

  const { data: proposal, error } = await supabase.from("proposals").insert({
    client_id: diagnostic.client_id,
    lead_id: diagnostic.lead_id,
    title: textOrNull(pick(body, "title"), 200)
      ?? `Proposta — ${diagnostic.company_name}`,
    status: "rascunho",
    subtotal_amount: 0,
    discount_amount: 0,
    total_amount: 0,
    conditions: textOrNull(pick(body, "conditions"), 2000),
    notes: `Gerada a partir do Diagnóstico Digital ${id} `
      + `(${diagnostic.company_name}). Valores a definir antes do envio.`,
    created_by: profile.id,
  }).select("*").single();
  if (error || !proposal) {
    return jsonError(error, "Não foi possível criar a proposta.", 500);
  }
  const { error: itemsError } = await supabase.from("proposal_items").insert(
    items.map((item, index) => {
      const service = serviceByKey(item.service_key);
      return {
        proposal_id: proposal.id,
        name: service?.label ?? item.service_key,
        description: `${service?.description ?? ""} ${item.justification} `
          + `Benefício esperado: ${item.expected_benefit} Valor a definir.`,
        quantity: 1,
        unit_amount: 0,
        discount_amount: 0,
        sort_order: index,
      };
    }),
  );
  if (itemsError) {
    await supabase.from("proposals")
      .update({ deleted_at: new Date().toISOString() }).eq("id", proposal.id);
    return jsonError(itemsError, "Não foi possível montar os itens da proposta.", 500);
  }
  await supabase.from("digital_diagnostics").update({
    proposal_id: proposal.id,
    status: diagnostic.status === "convertido_cliente"
      ? diagnostic.status : "convertido_proposta",
  }).eq("id", id);
  await auditEvent(supabase, profile.id, "diagnostico.proposta.criar",
    "digital_diagnostics", id,
    { proposalId: proposal.id, items: items.length });
  return NextResponse.json(
    { ok: true, proposal, items: items.length }, { status: 201 });
}
