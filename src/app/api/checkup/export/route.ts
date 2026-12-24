import { NextResponse } from "next/server";
import {
  checkupCsv, checkupPdf, type CheckupSnapshotRow,
} from "@/lib/server/checkup";
import { hasModulePermission, loadSessionProfile } from "@/lib/server/permissions";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Exportação CSV/PDF de um snapshot (permissão checkup export). */
export async function GET(request: Request) {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Supabase não conectado neste ambiente." }, { status: 503 });
  }
  const profile = await loadSessionProfile(supabase);
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Sessão expirada." }, { status: 401 });
  }
  if (!await hasModulePermission(supabase, profile, "checkup", "export")) {
    return NextResponse.json(
      { ok: false, error: "Sem permissão para exportar o Check-up." }, { status: 403 });
  }
  const params = new URL(request.url).searchParams;
  const id = params.get("id") ?? "";
  const format = params.get("format") ?? "csv";
  if (!UUID.test(id) || (format !== "csv" && format !== "pdf")) {
    return NextResponse.json(
      { ok: false, error: "Informe o snapshot e o formato (csv ou pdf)." },
      { status: 400 });
  }
  const { data, error } = await supabase.from("checkup_runs")
    .select("id,url,final_url,domain,company_name,status,score,score_method_version,"
      + "evaluated_weight,total_weight,checks,strengths,problems,recommendations,"
      + "error_message,created_at")
    .eq("id", id).maybeSingle();
  if (error || !data) {
    return NextResponse.json(
      { ok: false, error: "Snapshot não encontrado." }, { status: 404 });
  }
  const row = data as unknown as CheckupSnapshotRow;
  await supabase.from("audit_log").insert({
    actor_profile: profile.id,
    action: "checkup.export",
    entity: "checkup_runs",
    entity_id: row.id,
    detail: { domain: row.domain, format },
  });
  const filename = `checkup-${row.domain}.${format}`;
  if (format === "pdf") {
    return new NextResponse(new Uint8Array(checkupPdf(row)), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${filename}"`,
      },
    });
  }
  return new NextResponse(checkupCsv(row), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
    },
  });
}
