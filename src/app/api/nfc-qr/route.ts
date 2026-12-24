import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/accessGuard";
import { requireModule, jsonError } from "@/lib/server/routeGuard";
import { appBaseUrl } from "@/lib/server/products";
import {
  normalizeDynamicCode, validateDestinationUrl, validateDynamicCode,
} from "@/lib/domain/products";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * NFC/QR dinâmico. Escrita só pelas RPCs (histórico + baixa de estoque
 * juntos). O código físico aponta para /r/<code>; trocar destino não
 * troca a placa. NFC passivo já gravado com URL final não muda daqui.
 */

export async function GET(request: Request) {
  const guard = await requireModule("produtos", "view", "NFC e QR dinâmico");
  if (!guard.ok) return guard.response;
  const { supabase } = guard;
  const ref = adminClient() ?? supabase;
  const [links, history, daily, clients, merchants, units] = await Promise.all([
    supabase.from("dynamic_links").select("*")
      .order("created_at", { ascending: false }).limit(500),
    supabase.from("dynamic_link_history").select("*")
      .order("created_at", { ascending: false }).limit(300),
    supabase.from("dynamic_link_access_daily").select("*")
      .order("access_day", { ascending: false }).limit(500),
    ref.from("clients").select("id,company_name")
      .is("deleted_at", null).order("company_name").limit(500),
    ref.from("merchants").select("id,display_name,slug,is_test,active")
      .order("display_name").limit(300),
    ref.from("inventory_units")
      .select("id,product_id,serial,qr_code,uid,status,client_id")
      .in("status", ["em_estoque", "reservado"])
      .order("created_at", { ascending: false }).limit(500),
  ]);
  if (links.error) return jsonError(links.error, "Falha ao carregar placas/QR.", 500);
  const productIds = [...new Set((units.data ?? []).map((u) => u.product_id))];
  const { data: products } = productIds.length
    ? await ref.from("inventory_products").select("id,name,sku")
      .in("id", productIds)
    : { data: [] };
  return NextResponse.json({
    ok: true, baseUrl: appBaseUrl(request),
    links: links.data ?? [], history: history.data ?? [],
    daily: daily.data ?? [], clients: clients.data ?? [],
    merchants: merchants.data ?? [], units: units.data ?? [],
    products: products ?? [],
  });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const action = String(body.action ?? "");

  if (action === "create") {
    const guard = await requireModule("produtos", "create", "criar placa/QR");
    if (!guard.ok) return guard.response;
    const code = normalizeDynamicCode(String(body.code ?? ""));
    const codeError = validateDynamicCode(code);
    const destination = String(body.destinationUrl ?? "").trim();
    const destinationError = validateDestinationUrl(destination).error ?? null;
    if (codeError || destinationError) {
      return NextResponse.json(
        { ok: false, error: codeError ?? destinationError }, { status: 400 });
    }
    const { data, error } = await guard.supabase.rpc("create_dynamic_link", {
      p_code: code,
      p_kind: String(body.kind ?? "qr"),
      p_label: String(body.label ?? "").trim(),
      p_destination_url: destination,
      p_client_id: body.clientId || null,
      p_merchant_id: body.merchantId || null,
      p_inventory_unit_id: body.inventoryUnitId || null,
      p_notes: String(body.notes ?? "").trim() || null,
      p_delivered: body.delivered === true,
    });
    if (error) return jsonError(error, "Não foi possível criar a placa/QR.");
    return NextResponse.json({
      ok: true, link: data,
      shortUrl: `${appBaseUrl(request)}/r/${code}`,
    });
  }

  if (action === "update") {
    const guard = await requireModule("produtos", "edit", "editar placa/QR");
    if (!guard.ok) return guard.response;
    const destination = body.destinationUrl
      ? String(body.destinationUrl).trim() : null;
    if (destination) {
      const destinationError = validateDestinationUrl(destination).error ?? null;
      if (destinationError) {
        return NextResponse.json(
          { ok: false, error: destinationError }, { status: 400 });
      }
    }
    const { data, error } = await guard.supabase.rpc("update_dynamic_link", {
      p_id: String(body.id ?? ""),
      p_destination_url: destination,
      p_status: body.status ? String(body.status) : null,
      p_label: body.label ? String(body.label) : null,
      p_notes: body.notes === undefined ? null : String(body.notes ?? ""),
    });
    if (error) return jsonError(error, "Não foi possível atualizar a placa/QR.");
    return NextResponse.json({ ok: true, link: data });
  }

  return NextResponse.json(
    { ok: false, error: "Ação desconhecida." }, { status: 400 });
}
