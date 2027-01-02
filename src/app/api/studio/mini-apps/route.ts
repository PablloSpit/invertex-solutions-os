import { friendlyError } from "@/lib/domain/display-text";
import { NextResponse } from "next/server";
import {
  MINI_APP_TEMPLATES, miniAppPath, miniAppSlug, miniAppTemplate,
  summarizeEntries,
} from "@/lib/domain/studio-mini-apps";
import { requireModule } from "@/lib/server/routeGuard";
import {
  MIGRATION_042_HINT, cleanText, isMissingTable, uniqueSlug,
} from "@/lib/server/studioAppsLink";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const APP_COLUMNS =
  "id,client_id,lead_id,template_key,name,business_name,niche,description,"
  + "slug,status,config,created_at,updated_at";

/**
 * GET /api/studio/mini-apps — catálogo de modelos, mini apps criados
 * com resumo real de registros e clientes para vincular.
 */
export async function GET() {
  const guard = await requireModule("studio", "view", "ver o Studio");
  if (!guard.ok) return guard.response;
  const { supabase } = guard;
  const [apps, entries, clients] = await Promise.all([
    supabase.from("studio_mini_apps").select(APP_COLUMNS)
      .order("created_at", { ascending: false }).limit(200),
    supabase.from("studio_mini_app_entries")
      .select("id,mini_app_id,title,data,amount,status,created_at")
      .order("created_at", { ascending: false }).limit(1000),
    supabase.from("clients").select("id,company_name,city,state,phone,email")
      .eq("status", "active").order("company_name").limit(500),
  ]);
  if (apps.error) {
    return NextResponse.json(
      { ok: false, error: isMissingTable(apps.error) ? MIGRATION_042_HINT : friendlyError(apps.error.message) },
      { status: isMissingTable(apps.error) ? 503 : 500 });
  }
  const entryRows = (entries.data ?? []) as {
    id: string; mini_app_id: string; title: string;
    data: Record<string, unknown>; amount: number | null;
    status: string; created_at: string;
  }[];
  return NextResponse.json({
    ok: true,
    templates: MINI_APP_TEMPLATES,
    clients: clients.data ?? [],
    apps: ((apps.data ?? []) as unknown as Record<string, unknown>[]).map((app) => {
      const own = entryRows.filter((e) => e.mini_app_id === app.id);
      return {
        ...app,
        path: miniAppPath(app.slug as string),
        summary: summarizeEntries(own),
        entries: own.slice(0, 100),
      };
    }),
  });
}

/**
 * POST /api/studio/mini-apps — gera mini app de nicho + descrição.
 * Body: { templateKey, businessName, name?, niche?, description?,
 *         clientId?, leadId? }
 */
export async function POST(request: Request) {
  const guard = await requireModule("studio", "create", "criar mini app no Studio");
  if (!guard.ok) return guard.response;
  const { supabase, profile } = guard;
  const body = await request.json().catch(() => null) as
    Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ ok: false, error: "Dados inválidos." }, { status: 400 });
  }
  const template = miniAppTemplate(String(body.templateKey ?? ""));
  const businessName = cleanText(body.businessName, 160);
  if (!template) {
    return NextResponse.json({ ok: false, error: "Escolha um modelo de mini app." }, { status: 400 });
  }
  if (!businessName) {
    return NextResponse.json({ ok: false, error: "Informe o nome do comércio." }, { status: 400 });
  }
  const slug = await uniqueSlug(
    supabase, "studio_mini_apps", miniAppSlug(businessName, template.key));
  const { data, error } = await supabase.from("studio_mini_apps").insert({
    client_id: cleanText(body.clientId, 60),
    lead_id: cleanText(body.leadId, 60),
    template_key: template.key,
    name: cleanText(body.name, 160) ?? `${template.name} · ${businessName}`,
    business_name: businessName,
    niche: cleanText(body.niche, 120),
    description: cleanText(body.description, 600) ?? template.description,
    slug,
    status: "ativo",
    config: {},
    created_by: profile.id,
  }).select(APP_COLUMNS).single();
  if (error) {
    return NextResponse.json(
      { ok: false, error: isMissingTable(error) ? MIGRATION_042_HINT : friendlyError(error.message) },
      { status: isMissingTable(error) ? 503 : 500 });
  }
  return NextResponse.json(
    { ok: true, app: { ...(data as unknown as Record<string, unknown>), path: miniAppPath(slug) } }, { status: 201 });
}
